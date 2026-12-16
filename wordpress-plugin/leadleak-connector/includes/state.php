<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * Settings (what the business is) and changes (what LeadLeak asked to switch on).
 * ------------------------------------------------------------------------------------------- */

function llc_new_key() {
	return 'llk_' . wp_generate_password(32, false, false);
}

function llc_settings() {
	$saved    = get_option('llc_settings', array());
	$defaults = array(
		'business_name' => get_bloginfo('name'),
		'phone'         => '',
		'whatsapp'      => '',
		'address'       => '',
		'city'          => '',
		'map_query'     => '',
		'email'         => get_option('admin_email'),
	);
	return wp_parse_args(is_array($saved) ? $saved : array(), $defaults);
}

function llc_digits($value) {
	return preg_replace('/\D+/', '', (string) $value);
}

function llc_with_country($digits) {
	return strlen($digits) === 10 ? '91' . $digits : $digits;
}

function llc_tel() {
	$d = llc_with_country(llc_digits(llc_settings()['phone']));
	return $d ? '+' . $d : '';
}

function llc_wa_number() {
	$s = llc_settings();
	return llc_with_country(llc_digits($s['whatsapp'] ? $s['whatsapp'] : $s['phone']));
}

function llc_map_query() {
	$s = llc_settings();
	if ($s['map_query']) {
		return $s['map_query'];
	}
	return trim($s['business_name'] . ' ' . $s['address'] . ' ' . $s['city']);
}

function llc_text($value, $max) {
	$value = sanitize_text_field(wp_strip_all_tags((string) $value));
	return function_exists('mb_substr') ? mb_substr($value, 0, $max) : substr($value, 0, $max);
}

/**
 * Keeps only the changes this plugin understands, as plain text and switches. Anything else in the
 * request is ignored, so a request can never carry code, HTML or an unknown setting into the site.
 */
function llc_clean_changes($in) {
	$out = array();
	if (!is_array($in)) {
		return $out;
	}
	foreach (array('title' => 70, 'description' => 170, 'whatsapp_text' => 140, 'banner' => 160) as $key => $max) {
		if (!empty($in[$key]) && is_string($in[$key])) {
			$out[$key] = llc_text($in[$key], $max);
		}
	}
	if (!empty($in['share']) && is_array($in['share'])) {
		$share = array();
		if (!empty($in['share']['title'])) {
			$share['title'] = llc_text($in['share']['title'], 90);
		}
		if (!empty($in['share']['description'])) {
			$share['description'] = llc_text($in['share']['description'], 200);
		}
		if ($share) {
			$out['share'] = $share;
		}
	}
	foreach (array('schema', 'whatsapp', 'call', 'map', 'enquiry_form', 'show_prices') as $key) {
		if (!empty($in[$key])) {
			$out[$key] = true;
		}
	}
	if (!empty($in['faq']) && is_array($in['faq'])) {
		$faq = array();
		foreach (array_slice($in['faq'], 0, 8) as $item) {
			if (is_array($item) && !empty($item['q']) && !empty($item['a'])) {
				$faq[] = array('q' => llc_text($item['q'], 150), 'a' => llc_text($item['a'], 600));
			}
		}
		if ($faq) {
			$out['faq'] = $faq;
		}
	}
	if (!empty($in['sections']) && is_array($in['sections'])) {
		$sections = array();
		foreach (array_slice($in['sections'], 0, 4) as $item) {
			if (is_array($item) && !empty($item['heading']) && !empty($item['body'])) {
				$button     = isset($item['button']) && in_array($item['button'], array('whatsapp', 'call', 'enquiry'), true) ? $item['button'] : 'none';
				$sections[] = array('heading' => llc_text($item['heading'], 80), 'body' => llc_text($item['body'], 500), 'button' => $button);
			}
		}
		if ($sections) {
			$out['sections'] = $sections;
		}
	}
	if (!empty($in['pages']) && is_array($in['pages'])) {
		$pages = array();
		foreach (array_slice($in['pages'], 0, 4) as $page) {
			if (!is_array($page) || empty($page['slug']) || empty($page['title'])) {
				continue;
			}
			$slug = sanitize_title(llc_text($page['slug'], 60));
			if (!$slug) {
				continue;
			}
			$pages[] = array(
				'slug'      => $slug,
				'title'     => llc_text($page['title'], 80),
				'intro'     => isset($page['intro']) ? llc_text($page['intro'], 400) : '',
				'category'  => isset($page['category']) ? sanitize_title($page['category']) : '',
				'max_price' => isset($page['max_price']) ? min(10000000, absint($page['max_price'])) : 0,
			);
		}
		if ($pages) {
			$out['pages'] = $pages;
		}
	}
	return $out;
}

/* ----------------------------------------------------------------------------------------------
 * Draft (waiting for approval) and live (published) changes.
 * ------------------------------------------------------------------------------------------- */

function llc_draft() {
	$draft = get_option('llc_draft', array());
	return is_array($draft) && !empty($draft['token']) && (int) ($draft['expires'] ?? 0) > time() ? $draft : array();
}

function llc_live() {
	$live = get_option('llc_live', array());
	return is_array($live) ? $live : array();
}

/** True when this request carries the secret preview token (in the link, or in the cookie the link sets). */
function llc_is_preview() {
	static $result = null;
	if ($result !== null) {
		return $result;
	}
	$result = false;
	$token  = '';
	if (isset($_GET['ll_preview'])) {
		$token = sanitize_text_field(wp_unslash($_GET['ll_preview']));
	} elseif (isset($_COOKIE['ll_preview'])) {
		$token = sanitize_text_field(wp_unslash($_COOKIE['ll_preview']));
	}
	$draft = llc_draft();
	if ($token !== '' && $draft && hash_equals($draft['token'], $token)) {
		$result = true;
	}
	return $result;
}

/** What the visitor of this request sees: the draft for someone holding the preview link, else what is live. */
function llc_active() {
	if (llc_is_preview()) {
		$draft = llc_draft();
		return isset($draft['changes']) && is_array($draft['changes']) ? $draft['changes'] : array();
	}
	return llc_live();
}

function llc_seo_plugin() {
	if (defined('WPSEO_VERSION')) {
		return 'Yoast SEO';
	}
	if (defined('RANK_MATH_VERSION')) {
		return 'Rank Math';
	}
	if (defined('AIOSEO_VERSION')) {
		return 'All in One SEO';
	}
	return '';
}

function llc_purge_cache() {
	wp_cache_flush();
	do_action('litespeed_purge_all');
	do_action('wpfc_clear_all_cache');
	if (function_exists('rocket_clean_domain')) {
		rocket_clean_domain();
	}
	if (function_exists('w3tc_flush_all')) {
		w3tc_flush_all();
	}
}

/* ----------------------------------------------------------------------------------------------
 * Pages the changes create (FAQ and budget pages).
 * ------------------------------------------------------------------------------------------- */

function llc_page_defs($changes) {
	$defs = array();
	if (!empty($changes['faq'])) {
		$body = '';
		foreach ($changes['faq'] as $item) {
			$body .= '<h2>' . esc_html($item['q']) . '</h2><p>' . esc_html($item['a']) . '</p>';
		}
		$defs[] = array('slug' => 'faq', 'title' => 'Frequently asked questions', 'content' => $body);
	}
	if (!empty($changes['pages'])) {
		foreach ($changes['pages'] as $page) {
			$content = '';
			if ($page['intro'] !== '') {
				$content .= '<p>' . esc_html($page['intro']) . '</p>';
			}
			$content .= '[leadleak_products' . ($page['category'] ? ' category="' . esc_attr($page['category']) . '"' : '') . ($page['max_price'] ? ' max="' . (int) $page['max_price'] . '"' : '') . ']';
			$defs[] = array('slug' => $page['slug'], 'title' => $page['title'], 'content' => $content);
		}
	}
	return $defs;
}

/** Existing page with this slug that the owner made: never replaced. */
function llc_owner_page($slug) {
	$page = get_page_by_path($slug, OBJECT, 'page');
	return $page && !get_post_meta($page->ID, '_llc_managed', true) ? $page : null;
}

/** Creates or updates the pages for live changes. Returns the IDs of the pages it manages. */
function llc_sync_pages($changes) {
	$ids = array();
	foreach (llc_page_defs($changes) as $def) {
		if (llc_owner_page($def['slug'])) {
			continue;
		}
		$existing = get_page_by_path($def['slug'], OBJECT, 'page');
		$args     = array(
			'post_type'    => 'page',
			'post_status'  => 'publish',
			'post_title'   => $def['title'],
			'post_name'    => $def['slug'],
			'post_content' => $def['content'],
		);
		if ($existing) {
			$args['ID'] = $existing->ID;
			$id         = wp_update_post($args, true);
		} else {
			$id = wp_insert_post($args, true);
		}
		if (!is_wp_error($id) && $id) {
			update_post_meta($id, '_llc_managed', 1);
			$ids[] = (int) $id;
		}
	}
	return $ids;
}
