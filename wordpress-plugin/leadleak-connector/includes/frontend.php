<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * What visitors see. Every addition is controlled by the active changes: the live ones for
 * everybody, or the draft for someone holding the secret preview link.
 * ------------------------------------------------------------------------------------------- */

/** Indian digit grouping: 124999 becomes ₹1,24,999. */
function llc_inr($amount) {
	$n    = (string) (int) $amount;
	$last = substr($n, -3);
	$rest = substr($n, 0, -3);
	if ($rest !== '') {
		$rest = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest);
		$n    = $rest . ',' . $last;
	}
	return '₹' . $n;
}

add_action('init', function () {
	if (isset($_GET['ll_preview']) && llc_is_preview() && !headers_sent()) {
		$token = sanitize_text_field(wp_unslash($_GET['ll_preview']));
		setcookie('ll_preview', $token, time() + 2 * HOUR_IN_SECONDS, COOKIEPATH ? COOKIEPATH : '/', COOKIE_DOMAIN, is_ssl(), true);
		$_COOKIE['ll_preview'] = $token;
	}
});

add_action('send_headers', function () {
	if (llc_is_preview()) {
		if (!defined('DONOTCACHEPAGE')) {
			define('DONOTCACHEPAGE', true);
		}
		nocache_headers();
		header('X-LiteSpeed-Cache-Control: no-cache');
		header('X-Robots-Tag: noindex, nofollow');
	}
});

/* ---- Search title and description, share preview, business details ----------------------- */

add_filter('pre_get_document_title', function ($title) {
	$a = llc_active();
	return !empty($a['title']) && is_front_page() && !llc_seo_plugin() ? $a['title'] : $title;
}, 20);

function llc_og_image() {
	$icon = get_site_icon_url(1200);
	if ($icon) {
		return $icon;
	}
	if (is_singular() && has_post_thumbnail()) {
		return get_the_post_thumbnail_url(null, 'large');
	}
	return LLC_URL . 'assets/share-card.png';
}

function llc_current_url() {
	if (is_front_page()) {
		return home_url('/');
	}
	return is_singular() ? get_permalink() : home_url('/');
}

add_action('wp_head', function () {
	$a = llc_active();
	if (llc_is_preview()) {
		echo '<meta name="robots" content="noindex, nofollow">' . "\n";
	}
	if (llc_seo_plugin()) {
		return;
	}
	$settings = llc_settings();
	$front    = is_front_page();

	$desc = '';
	if (!empty($a['description'])) {
		if ($front) {
			$desc = $a['description'];
		} elseif (is_singular()) {
			$excerpt = wp_strip_all_tags(get_the_excerpt());
			$desc    = strlen($excerpt) >= 50 ? mb_substr($excerpt, 0, 160) : '';
		}
	}
	if ($desc !== '') {
		echo '<meta name="description" content="' . esc_attr($desc) . '">' . "\n";
	}

	if (!empty($a['share'])) {
		$title = $front && !empty($a['share']['title']) ? $a['share']['title'] : wp_get_document_title();
		$sdesc = $front && !empty($a['share']['description']) ? $a['share']['description'] : ($desc !== '' ? $desc : '');
		echo '<meta property="og:type" content="website">' . "\n";
		echo '<meta property="og:site_name" content="' . esc_attr($settings['business_name']) . '">' . "\n";
		echo '<meta property="og:title" content="' . esc_attr($title) . '">' . "\n";
		if ($sdesc !== '') {
			echo '<meta property="og:description" content="' . esc_attr($sdesc) . '">' . "\n";
		}
		echo '<meta property="og:url" content="' . esc_url(llc_current_url()) . '">' . "\n";
		echo '<meta property="og:image" content="' . esc_url(llc_og_image()) . '">' . "\n";
		echo '<meta name="twitter:card" content="summary_large_image">' . "\n";
	}

	if (!empty($a['schema']) && $front) {
		$ld = array(
			'@context' => 'https://schema.org',
			'@type'    => 'Store',
			'name'     => $settings['business_name'],
			'url'      => home_url('/'),
			'image'    => llc_og_image(),
		);
		if (!empty($a['description'])) {
			$ld['description'] = $a['description'];
		}
		if (llc_tel() !== '') {
			$ld['telephone'] = llc_tel();
		}
		if ($settings['address'] !== '' || $settings['city'] !== '') {
			$ld['address'] = array_filter(array(
				'@type'           => 'PostalAddress',
				'streetAddress'   => $settings['address'],
				'addressLocality' => $settings['city'],
				'addressCountry'  => 'IN',
			));
		}
		if (llc_map_query() !== '') {
			$ld['hasMap'] = 'https://www.google.com/maps/search/?api=1&query=' . rawurlencode(llc_map_query());
		}
		echo '<script type="application/ld+json">' . wp_json_encode($ld, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) . '</script>' . "\n";
	}
}, 1);

/* ---- Products, prices ------------------------------------------------------------------- */

add_shortcode('leadleak_products', function ($atts) {
	$atts = shortcode_atts(array('category' => '', 'max' => 0, 'min' => 0), $atts, 'leadleak_products');
	$a    = llc_active();
	$args = array(
		'post_type'      => 'll_product',
		'post_status'    => 'publish',
		'posts_per_page' => 60,
		'no_found_rows'  => true,
		'meta_key'       => '_llc_price',
		'orderby'        => 'meta_value_num',
		'order'          => 'ASC',
	);
	if ($atts['category'] !== '') {
		$args['tax_query'] = array(array('taxonomy' => 'll_category', 'field' => 'slug', 'terms' => sanitize_title($atts['category'])));
	}
	$range = array();
	if ((int) $atts['max'] > 0) {
		$range[] = array('key' => '_llc_price', 'value' => (int) $atts['max'], 'compare' => '<=', 'type' => 'NUMERIC');
	}
	if ((int) $atts['min'] > 0) {
		$range[] = array('key' => '_llc_price', 'value' => (int) $atts['min'], 'compare' => '>=', 'type' => 'NUMERIC');
	}
	if ($range) {
		$args['meta_query'] = $range;
	}
	$query = new WP_Query($args);
	if (!$query->have_posts()) {
		return '<p>No products here yet.</p>';
	}
	$out = '<ul class="llc-products">';
	foreach ($query->posts as $post) {
		$terms = get_the_terms($post->ID, 'll_category');
		$cat   = $terms && !is_wp_error($terms) ? $terms[0]->name : '';
		$out  .= '<li><a href="' . esc_url(get_permalink($post)) . '"><strong>' . esc_html($post->post_title) . '</strong></a>';
		if ($cat) {
			$out .= ' <span class="llc-cat">' . esc_html($cat) . '</span>';
		}
		if ($post->post_excerpt) {
			$out .= '<span class="llc-desc">' . esc_html($post->post_excerpt) . '</span>';
		}
		if (!empty($a['show_prices'])) {
			$price = get_post_meta($post->ID, '_llc_price', true);
			if ($price !== '') {
				$out .= '<span class="llc-price">' . esc_html(llc_inr($price)) . '</span>';
			}
		}
		$out .= '</li>';
	}
	return $out . '</ul>';
});

/* ---- Enquiry form, map ------------------------------------------------------------------- */

function llc_form_html() {
	$sent = isset($_GET['llc_sent']) ? '<p class="llc-sent" role="status">Thank you. We have your enquiry and will get back to you soon.</p>' : '';
	return '<section class="llc-enquiry" id="enquiry"><h2>Send us an enquiry</h2>' . $sent
		. '<form class="llc-form" method="post" action="' . esc_url(admin_url('admin-post.php')) . '">'
		. '<input type="hidden" name="action" value="llc_enquiry">'
		. '<div class="llc-hp" aria-hidden="true"><label>Leave this empty <input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>'
		. '<p><label>Your name<br><input type="text" name="name" required maxlength="80" autocomplete="name"></label></p>'
		. '<p><label>Phone number<br><input type="tel" name="phone" required maxlength="20" autocomplete="tel"></label></p>'
		. '<p><label>What are you looking for?<br><textarea name="message" rows="4" required maxlength="800"></textarea></label></p>'
		. '<p><button type="submit">Send enquiry</button></p></form></section>';
}

function llc_sections_html($a) {
	$out = '';
	foreach ($a['sections'] as $item) {
		$link = '';
		if ($item['button'] === 'whatsapp' && llc_wa_number() !== '') {
			$link = '<a href="' . esc_url('https://wa.me/' . llc_wa_number() . '?text=' . rawurlencode($item['heading'])) . '">Ask on WhatsApp</a>';
		} elseif ($item['button'] === 'call' && llc_tel() !== '') {
			$link = '<a href="' . esc_url('tel:' . llc_tel()) . '">Call us</a>';
		} elseif ($item['button'] === 'enquiry' && !empty($a['enquiry_form'])) {
			$link = '<a href="#enquiry">Send an enquiry</a>';
		}
		$out .= '<section class="llc-section"><h2>' . esc_html($item['heading']) . '</h2><p>' . esc_html($item['body']) . '</p>'
			. ($link !== '' ? '<p class="llc-section-link">' . $link . '</p>' : '') . '</section>';
	}
	return $out;
}

/** The banner sits at the very top. Themes without wp_body_open get it from the footer instead. */
function llc_banner() {
	static $shown = false;
	$a = llc_active();
	if ($shown || empty($a['banner'])) {
		return;
	}
	$shown = true;
	echo '<div class="llc-banner">' . esc_html($a['banner']) . '</div>';
}
add_action('wp_body_open', 'llc_banner', 5);
add_action('wp_footer', 'llc_banner', 1);

function llc_map_html() {
	$q = llc_map_query();
	if ($q === '') {
		return '';
	}
	return '<section class="llc-map"><h2>Find us</h2>'
		. '<p><a href="' . esc_url('https://www.google.com/maps/search/?api=1&query=' . rawurlencode($q)) . '">Get directions on Google Maps</a></p>'
		. '<iframe title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="' . esc_url('https://www.google.com/maps?q=' . rawurlencode($q) . '&output=embed') . '" width="100%" height="320" style="border:0"></iframe></section>';
}

function llc_is_contact_page() {
	return is_page() && strpos((string) get_post_field('post_name', get_queried_object_id()), 'contact') !== false;
}

add_filter('the_content', function ($content) {
	if (!in_the_loop() || !is_main_query()) {
		return $content;
	}
	$a = llc_active();
	if (is_singular('ll_product') && !empty($a['show_prices'])) {
		$price = get_post_meta(get_the_ID(), '_llc_price', true);
		if ($price !== '') {
			$content .= '<p class="llc-price-big"><strong>Price: ' . esc_html(llc_inr($price)) . '</strong></p>';
		}
	}
	if (is_front_page() && !empty($a['sections'])) {
		$content .= llc_sections_html($a);
	}
	if (is_front_page() && !empty($a['enquiry_form'])) {
		$content .= llc_form_html();
	}
	if (llc_is_contact_page()) {
		if (!empty($a['map'])) {
			$content .= llc_map_html();
		}
		if (!empty($a['enquiry_form']) && !is_front_page()) {
			$content .= llc_form_html();
		}
	}
	return $content;
}, 20);

add_action('admin_post_nopriv_llc_enquiry', 'llc_handle_enquiry');
add_action('admin_post_llc_enquiry', 'llc_handle_enquiry');

function llc_handle_enquiry() {
	$back = wp_get_referer() ? wp_get_referer() : home_url('/');
	$back = remove_query_arg('llc_sent', $back);
	$done = add_query_arg('llc_sent', '1', $back) . '#enquiry';
	if (!empty($_POST['website'])) {
		wp_safe_redirect($done);
		exit;
	}
	$bucket = 'llc_enq_' . md5(llc_client_ip());
	if ((int) get_transient($bucket) >= 5) {
		wp_die('Too many enquiries from this connection. Please call us instead.', 'Please wait', array('response' => 429));
	}
	$name    = isset($_POST['name']) ? llc_text(wp_unslash($_POST['name']), 80) : '';
	$phone   = isset($_POST['phone']) ? llc_text(wp_unslash($_POST['phone']), 20) : '';
	$message = isset($_POST['message']) ? sanitize_textarea_field(wp_unslash($_POST['message'])) : '';
	$message = function_exists('mb_substr') ? mb_substr($message, 0, 800) : substr($message, 0, 800);
	if ($name === '' || $phone === '' || $message === '') {
		wp_safe_redirect($back);
		exit;
	}
	set_transient($bucket, (int) get_transient($bucket) + 1, HOUR_IN_SECONDS);
	$settings = llc_settings();
	$to       = is_email($settings['email']) ? $settings['email'] : get_option('admin_email');
	llc_count('enquiry');
	wp_mail($to, 'New enquiry from ' . $name . ' (' . get_bloginfo('name') . ')', "Name: $name\nPhone: $phone\n\n$message\n");
	wp_safe_redirect($done);
	exit;
}

/* ---- Call and WhatsApp buttons, links to new pages, preview bar ------------------------- */

add_action('wp_footer', function () {
	$a = llc_active();

	if (llc_is_preview()) {
		echo '<div class="llc-preview" role="status">LeadLeak preview. These changes are not live yet. Go back to LeadLeak to approve or change them.</div>';
	}

	$defs = llc_page_defs($a);
	if ($defs) {
		echo '<nav class="llc-more" aria-label="More pages"><strong>More</strong> ';
		$links = array();
		foreach ($defs as $def) {
			$url     = home_url('/' . $def['slug'] . '/');
			$links[] = '<a href="' . esc_url($url) . '">' . esc_html($def['title']) . '</a>';
		}
		echo implode(' · ', $links) . '</nav>';
	}

	if (!empty($a['map']) && !llc_is_contact_page() && llc_map_query() !== '') {
		echo '<p class="llc-directions"><a href="' . esc_url('https://www.google.com/maps/search/?api=1&query=' . rawurlencode(llc_map_query())) . '">Get directions to our shop on Google Maps</a></p>';
	}

	$buttons = '';
	if (!empty($a['call']) && llc_tel() !== '') {
		$buttons .= '<a class="llc-call" href="' . esc_url('tel:' . llc_tel()) . '">Call us</a>';
	}
	if (!empty($a['whatsapp']) && llc_wa_number() !== '') {
		$text     = !empty($a['whatsapp_text']) ? $a['whatsapp_text'] : 'Hi, I have an enquiry about a product.';
		$buttons .= '<a class="llc-wa" href="' . esc_url('https://wa.me/' . llc_wa_number() . '?text=' . rawurlencode($text)) . '">WhatsApp</a>';
	}
	if ($buttons !== '') {
		echo '<div class="llc-bar">' . $buttons . '</div>'; // phpcs:ignore WordPress.Security.EscapeOutput -- built from escaped parts above.
	}
}, 5);

add_action('wp_head', function () {
	$a   = llc_active();
	$css = '.llc-products{list-style:none;padding:0;margin:1.5em 0}.llc-products li{padding:.9em 0;border-bottom:1px solid #d9d9d9}.llc-cat{font-size:.8em;opacity:.7;margin-left:.5em}.llc-desc{display:block;opacity:.8;margin-top:.2em}.llc-price{display:block;font-weight:700;margin-top:.2em}'
		. '.llc-form input,.llc-form textarea{width:100%;max-width:520px;padding:.6em;box-sizing:border-box}.llc-form button{padding:.7em 1.4em;cursor:pointer}.llc-hp{position:absolute;left:-9999px}.llc-sent{font-weight:700}'
		. '.llc-more,.llc-directions{padding:1em 1.5em;text-align:center}.llc-banner{background:#1b2733;color:#fff;padding:.7em 1em;text-align:center;font-weight:700}.llc-section{margin:2em 0}.llc-section-link a{font-weight:700}';
	if (!empty($a['call']) || !empty($a['whatsapp'])) {
		$css .= '.llc-bar{position:fixed;left:0;right:0;bottom:0;z-index:99999;display:flex}.llc-bar a{flex:1;text-align:center;padding:.9em 1em;color:#fff;font-weight:700;text-decoration:none}.llc-call{background:#1b2733}.llc-wa{background:#1a7f4b}body{padding-bottom:3.4em}';
	}
	if (llc_is_preview()) {
		$css .= '.llc-preview{position:fixed;top:0;left:0;right:0;z-index:100000;background:#b83c08;color:#fff;padding:.5em 1em;text-align:center;font:600 14px/1.4 system-ui,sans-serif}body{margin-top:2.4em}';
	}
	echo '<style id="llc-css">' . $css . '</style>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput -- static strings.
}, 2);

/* ---- Preview of pages that do not exist yet ---------------------------------------------- */

add_action('template_redirect', function () {
	if (!llc_is_preview() || !is_404()) {
		return;
	}
	$path = isset($_SERVER['REQUEST_URI']) ? wp_parse_url(wp_unslash($_SERVER['REQUEST_URI']), PHP_URL_PATH) : '';
	$path = trim((string) $path, '/');
	$base = trim((string) wp_parse_url(home_url('/'), PHP_URL_PATH), '/');
	if ($base !== '' && strpos($path, $base) === 0) {
		$path = trim(substr($path, strlen($base)), '/');
	}
	foreach (llc_page_defs(llc_active()) as $def) {
		if ($def['slug'] === $path) {
			llc_virtual_page($def);
			return;
		}
	}
}, 0);

function llc_virtual_page($def) {
	global $wp_query, $post;
	$now  = current_time('mysql');
	$post = new WP_Post((object) array(
		'ID'                => -1,
		'post_author'       => 0,
		'post_date'         => $now,
		'post_date_gmt'     => get_gmt_from_date($now),
		'post_modified'     => $now,
		'post_modified_gmt' => get_gmt_from_date($now),
		'post_content'      => $def['content'],
		'post_title'        => $def['title'],
		'post_excerpt'      => '',
		'post_status'       => 'publish',
		'comment_status'    => 'closed',
		'ping_status'       => 'closed',
		'post_name'         => $def['slug'],
		'post_type'         => 'page',
		'post_parent'       => 0,
		'menu_order'        => 0,
		'filter'            => 'raw',
	));
	wp_cache_add(-1, $post, 'posts');
	$wp_query->post              = $post;
	$wp_query->posts             = array($post);
	$wp_query->queried_object    = $post;
	$wp_query->queried_object_id = -1;
	$wp_query->post_count        = 1;
	$wp_query->found_posts       = 1;
	$wp_query->max_num_pages     = 1;
	$wp_query->is_404            = false;
	$wp_query->is_page           = true;
	$wp_query->is_singular       = true;
	$wp_query->is_single         = false;
	$wp_query->is_home           = false;
	$wp_query->is_archive        = false;
	$GLOBALS['wp_the_query']     = $wp_query;
	status_header(200);
}
