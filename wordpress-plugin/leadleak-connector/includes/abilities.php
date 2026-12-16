<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * WordPress abilities (6.9 and newer), so AI agents can use LeadLeak through the official MCP
 * Adapter plugin. An agent can read and can prepare a preview. It cannot publish or undo: the
 * owner does that, here in WordPress or in LeadLeak.
 * ------------------------------------------------------------------------------------------- */

add_action('wp_abilities_api_categories_init', function () {
	wp_register_ability_category('leadleak', array(
		'label'       => 'LeadLeak',
		'description' => 'Website fixes that bring more enquiries. Agents prepare previews; the owner publishes.',
	));
});

function llc_ability_meta($readonly) {
	return array(
		'show_in_rest' => true,
		'mcp'          => array('public' => true, 'type' => 'tool'),
		'annotations'  => array('readonly' => $readonly, 'destructive' => false, 'idempotent' => $readonly),
	);
}

function llc_ability_allowed() {
	return current_user_can('manage_options');
}

add_action('wp_abilities_api_init', function () {
	wp_register_ability('leadleak/get-site', array(
		'label'               => 'Read the business and its pages',
		'description'         => 'Business details, products with prices, short extracts of published pages and the changes that are live. Use only these facts when writing for this site.',
		'category'            => 'leadleak',
		'execute_callback'    => 'llc_rest_site',
		'permission_callback' => 'llc_ability_allowed',
		'meta'                => llc_ability_meta(true),
	));
	wp_register_ability('leadleak/get-leads', array(
		'label'               => 'Read the lead counts',
		'description'         => 'Call taps, WhatsApp taps, direction clicks and enquiries for the last 7 and 30 days.',
		'category'            => 'leadleak',
		'execute_callback'    => 'llc_rest_stats',
		'permission_callback' => 'llc_ability_allowed',
		'meta'                => llc_ability_meta(true),
	));
	$text = array('type' => 'string');
	$flag = array('type' => 'boolean');
	wp_register_ability('leadleak/prepare-preview', array(
		'label'               => 'Prepare a preview of website changes',
		'description'         => 'Adds changes to a preview that only the holder of its secret link can see. Nothing goes live: give the preview link to the owner, who publishes it in Settings, LeadLeak. Never invent prices, offers or promises.',
		'category'            => 'leadleak',
		'input_schema'        => array(
			'type'                 => 'object',
			'properties'           => array(
				'banner'        => $text,
				'title'         => $text,
				'description'   => $text,
				'whatsapp_text' => $text,
				'call'          => $flag,
				'whatsapp'      => $flag,
				'map'           => $flag,
				'enquiry_form'  => $flag,
				'show_prices'   => $flag,
				'schema'        => $flag,
				'sections'      => array('type' => 'array', 'items' => array('type' => 'object', 'properties' => array('heading' => $text, 'body' => $text, 'button' => array('type' => 'string', 'enum' => array('whatsapp', 'call', 'enquiry', 'none'))))),
				'faq'           => array('type' => 'array', 'items' => array('type' => 'object', 'properties' => array('q' => $text, 'a' => $text))),
			),
			'additionalProperties' => false,
		),
		'execute_callback'    => 'llc_ability_preview',
		'permission_callback' => 'llc_ability_allowed',
		'meta'                => llc_ability_meta(false),
	));
});

/** New changes are laid on top of the waiting preview, or of what is live. */
function llc_ability_preview($input) {
	$new = llc_clean_changes((array) $input);
	if (!$new) {
		return new WP_Error('llc_empty', 'There is nothing to change.', array('status' => 400));
	}
	$draft = llc_draft();
	$base  = $draft ? $draft['changes'] : llc_live();
	return llc_make_draft(array_merge($base, $new));
}
