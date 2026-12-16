<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * REST API used by LeadLeak. Every route needs the connection key shown on the plugin's settings
 * page, sent in the X-LeadLeak-Key header. The key can use only the routes below, except /hit, which visitors' browsers call to count a tap.
 * ------------------------------------------------------------------------------------------- */

add_action('rest_api_init', function () {
	$ns   = 'leadleak/v1';
	$auth = 'llc_rest_auth';
	register_rest_route($ns, '/ping', array('methods' => 'GET', 'callback' => 'llc_rest_ping', 'permission_callback' => $auth));
	register_rest_route($ns, '/site', array('methods' => 'GET', 'callback' => 'llc_rest_site', 'permission_callback' => $auth));
	register_rest_route($ns, '/draft', array('methods' => 'POST', 'callback' => 'llc_rest_draft', 'permission_callback' => $auth));
	register_rest_route($ns, '/publish', array('methods' => 'POST', 'callback' => 'llc_rest_publish', 'permission_callback' => $auth));
	register_rest_route($ns, '/undo', array('methods' => 'POST', 'callback' => 'llc_rest_undo', 'permission_callback' => $auth));
	register_rest_route($ns, '/stats', array('methods' => 'GET', 'callback' => 'llc_rest_stats', 'permission_callback' => $auth));
	register_rest_route($ns, '/hit', array('methods' => 'POST', 'callback' => 'llc_rest_hit', 'permission_callback' => '__return_true'));
});

function llc_client_ip() {
	return isset($_SERVER['REMOTE_ADDR']) ? sanitize_text_field(wp_unslash($_SERVER['REMOTE_ADDR'])) : 'unknown';
}

function llc_rest_auth(WP_REST_Request $request) {
	$bucket = 'llc_fail_' . md5(llc_client_ip());
	if ((int) get_transient($bucket) >= 10) {
		return new WP_Error('llc_locked', 'Too many wrong keys. Try again in 10 minutes.', array('status' => 429));
	}
	$given = (string) $request->get_header('x_leadleak_key');
	$key   = (string) get_option('llc_key');
	if ($key !== '' && $given !== '' && hash_equals($key, $given)) {
		return true;
	}
	set_transient($bucket, (int) get_transient($bucket) + 1, 10 * MINUTE_IN_SECONDS);
	return new WP_Error('llc_forbidden', 'The connection key is wrong.', array('status' => 403));
}

function llc_rest_ping() {
	$draft = llc_draft();
	return array(
		'ok'          => true,
		'plugin'      => LLC_VERSION,
		'wordpress'   => get_bloginfo('version'),
		'name'        => get_bloginfo('name'),
		'url'         => home_url('/'),
		'seo_plugin'  => llc_seo_plugin(),
		'pretty_urls' => (bool) get_option('permalink_structure'),
		'indexable'   => (bool) get_option('blog_public'),
		'has_draft'   => (bool) $draft,
		'has_live'    => (bool) llc_live(),
	);
}

function llc_rest_site() {
	$settings = llc_settings();
	$products = array();
	$cats     = array();
	$query    = new WP_Query(array('post_type' => 'll_product', 'posts_per_page' => 200, 'post_status' => 'publish', 'no_found_rows' => true));
	foreach ($query->posts as $post) {
		$terms = get_the_terms($post->ID, 'll_category');
		$term  = $terms && !is_wp_error($terms) ? $terms[0] : null;
		$price = get_post_meta($post->ID, '_llc_price', true);
		$price = $price === '' ? null : (int) $price;
		$products[] = array(
			'title'    => $post->post_title,
			'category' => $term ? $term->slug : '',
			'price'    => $price,
			'url'      => get_permalink($post),
		);
		if ($term) {
			$cats[$term->slug] = $term->name;
		}
	}
	$pages = array();
	foreach (get_pages(array('number' => 50)) as $page) {
		// A short extract so LeadLeak can write about this business in particular. Protected pages are left out.
		$text = '';
		if ($page->post_password === '' && !get_post_meta($page->ID, '_llc_managed', true)) {
			$text = trim(preg_replace('/\s+/', ' ', wp_strip_all_tags(strip_shortcodes($page->post_content))));
			$text = function_exists('mb_substr') ? mb_substr($text, 0, 600) : substr($text, 0, 600);
		}
		$pages[] = array('title' => $page->post_title, 'slug' => $page->post_name, 'url' => get_permalink($page), 'text' => $text);
	}
	return array(
		'business'   => array(
			'name'    => $settings['business_name'],
			'tagline' => get_bloginfo('description'),
			'phone'   => $settings['phone'],
			'whatsapp' => $settings['whatsapp'],
			'address' => $settings['address'],
			'city'    => $settings['city'],
			'email'   => $settings['email'] !== '',
			'map'     => llc_map_query() !== '',
		),
		'products'   => $products,
		'categories' => $cats,
		'pages'      => $pages,
		'live'       => llc_live(),
	);
}

function llc_rest_draft(WP_REST_Request $request) {
	$body = $request->get_json_params();
	return llc_make_draft(llc_clean_changes(is_array($body) && isset($body['changes']) ? $body['changes'] : array()));
}

/** Saves already-cleaned changes as the waiting preview. Used by the REST route and by AI agents. */
function llc_make_draft($changes) {
	if (!$changes) {
		return new WP_Error('llc_empty', 'There is nothing to change.', array('status' => 400));
	}
	$notes    = array();
	$settings = llc_settings();
	if (!empty($changes['call']) && llc_tel() === '') {
		unset($changes['call']);
		$notes[] = 'No phone number is saved in the LeadLeak settings, so the call button was left out.';
	}
	if (!empty($changes['whatsapp']) && llc_wa_number() === '') {
		unset($changes['whatsapp']);
		$notes[] = 'No WhatsApp or phone number is saved in the LeadLeak settings, so the WhatsApp button was left out.';
	}
	if (!empty($changes['map']) && llc_map_query() === '') {
		unset($changes['map']);
		$notes[] = 'No address is saved in the LeadLeak settings, so the map was left out.';
	}
	if (llc_seo_plugin()) {
		foreach (array('title', 'description', 'share', 'schema') as $key) {
			if (isset($changes[$key])) {
				unset($changes[$key]);
			}
		}
		$notes[] = llc_seo_plugin() . ' already manages the title, description, share preview and business details, so those were left to it.';
	}
	if (!empty($changes['pages'])) {
		$kept = array();
		foreach ($changes['pages'] as $page) {
			if (llc_owner_page($page['slug'])) {
				$notes[] = 'A page called “' . $page['slug'] . '” already exists and was left as it is.';
			} else {
				$kept[] = $page;
			}
		}
		$changes['pages'] = $kept;
		if (!$kept) {
			unset($changes['pages']);
		}
	}
	if (!empty($changes['faq']) && llc_owner_page('faq')) {
		unset($changes['faq']);
		$notes[] = 'A page called “faq” already exists and was left as it is.';
	}
	if (!$changes) {
		return new WP_Error('llc_nothing', 'Nothing could be changed: ' . implode(' ', $notes), array('status' => 422));
	}

	$token = wp_generate_password(24, false, false);
	update_option('llc_draft', array('changes' => $changes, 'token' => $token, 'expires' => time() + DAY_IN_SECONDS, 'created' => time()), false);

	$preview = add_query_arg('ll_preview', $token, home_url('/'));
	$pages   = array();
	foreach (llc_page_defs($changes) as $def) {
		$pages[] = array('title' => $def['title'], 'url' => add_query_arg('ll_preview', $token, home_url('/' . $def['slug'] . '/')));
	}
	return array('ok' => true, 'changes' => $changes, 'preview_url' => $preview, 'preview_pages' => $pages, 'notes' => $notes, 'expires_in' => DAY_IN_SECONDS);
}

function llc_rest_publish() {
	$draft = llc_draft();
	if (!$draft) {
		return new WP_Error('llc_no_draft', 'There is no preview waiting for approval, or it has expired.', array('status' => 409));
	}
	$before_pages = get_option('llc_live_pages', array());
	$contents     = array();
	foreach ((array) $before_pages as $id) {
		$post = get_post((int) $id);
		if ($post) {
			$contents[(int) $id] = $post->post_content;
		}
	}
	update_option('llc_backup', array('changes' => llc_live(), 'pages' => array_values((array) $before_pages), 'contents' => $contents, 'at' => time()), false);
	$ids = llc_sync_pages($draft['changes']);
	update_option('llc_live', $draft['changes'], false);
	update_option('llc_live_pages', $ids, false);
	delete_option('llc_draft');
	llc_purge_cache();
	$urls = array();
	foreach ($ids as $id) {
		$urls[] = get_permalink($id);
	}
	return array('ok' => true, 'published_at' => gmdate('c'), 'pages' => $urls);
}

function llc_rest_undo() {
	$backup = get_option('llc_backup');
	if (!is_array($backup)) {
		return new WP_Error('llc_no_backup', 'There is nothing to undo.', array('status' => 409));
	}
	$current = (array) get_option('llc_live_pages', array());
	$kept    = array_map('intval', (array) ($backup['pages'] ?? array()));
	foreach ($current as $id) {
		if (!in_array((int) $id, $kept, true)) {
			wp_trash_post((int) $id);
		}
	}
	foreach ((array) ($backup['contents'] ?? array()) as $id => $content) {
		if (get_post((int) $id)) {
			wp_update_post(array('ID' => (int) $id, 'post_content' => $content));
		}
	}
	update_option('llc_live', is_array($backup['changes'] ?? null) ? $backup['changes'] : array(), false);
	update_option('llc_live_pages', $kept, false);
	delete_option('llc_backup');
	delete_option('llc_draft');
	llc_purge_cache();
	return array('ok' => true, 'undone_at' => gmdate('c'));
}
