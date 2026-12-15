<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * Product catalogue (a simple post type) and an optional sample shop for demos.
 * Prices are saved with every product but are only shown on the site when LeadLeak's
 * "show prices" change is live. The sample brands and products are made up.
 * ------------------------------------------------------------------------------------------- */

function llc_register_product_type() {
	register_post_type('ll_product', array(
		'label'        => 'Products',
		'labels'       => array('singular_name' => 'Product'),
		'public'       => true,
		'has_archive'  => false,
		'show_in_rest' => true,
		'menu_icon'    => 'dashicons-cart',
		'supports'     => array('title', 'editor', 'excerpt', 'thumbnail'),
		'rewrite'      => array('slug' => 'product'),
	));
	register_taxonomy('ll_category', 'll_product', array(
		'label'        => 'Product categories',
		'hierarchical' => true,
		'public'       => true,
		'show_in_rest' => true,
		'rewrite'      => array('slug' => 'product-category'),
	));
}
add_action('init', 'llc_register_product_type');

add_action('add_meta_boxes', function () {
	add_meta_box('llc_price', 'Price', function ($post) {
		wp_nonce_field('llc_price_save', 'llc_price_nonce');
		echo '<label>Price in rupees <input type="number" min="0" step="1" name="llc_price" value="' . esc_attr(get_post_meta($post->ID, '_llc_price', true)) . '"></label>';
	}, 'll_product', 'side');
});

add_action('save_post_ll_product', function ($post_id) {
	if (!isset($_POST['llc_price_nonce']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['llc_price_nonce'])), 'llc_price_save') || !current_user_can('edit_post', $post_id)) {
		return;
	}
	$price = isset($_POST['llc_price']) ? absint($_POST['llc_price']) : '';
	update_post_meta($post_id, '_llc_price', $price === 0 ? '' : $price);
});

function llc_demo_products() {
	return array(
		'mobiles'    => array(
			array('Orbix A1 (4 GB / 64 GB)', 6999, 'Everyday phone with a large battery and a 6.5 inch screen.'),
			array('Zenbit Lite 5G (4 GB / 128 GB)', 8999, 'Entry level 5G phone with a dual camera.'),
			array('Orbix A2 (6 GB / 128 GB)', 9999, 'Smooth screen, fast charging and a clean software experience.'),
			array('Nova S5 (6 GB / 128 GB)', 12999, 'Slim body, 50 megapixel camera and a 90 Hz screen.'),
			array('Zenbit Pro 5G (8 GB / 128 GB)', 15999, 'Strong performance for games and video.'),
			array('Nova X (8 GB / 256 GB)', 24999, 'AMOLED screen, stabilised camera and fast charging.'),
			array('Orbix Edge (12 GB / 256 GB)', 34999, 'Flagship-style camera system with a bright curved display.'),
			array('Zenbit Ultra (12 GB / 512 GB)', 49999, 'Top performance, large storage and a long-lasting battery.'),
		),
		'laptops'    => array(
			array('Orbix Book 14 (8 GB / 256 GB SSD)', 29990, 'Light everyday laptop for study and office work.'),
			array('Nova Slim 15 (8 GB / 512 GB SSD)', 38990, 'Thin 15 inch laptop with a full HD screen.'),
			array('Zenbit Student 14 (16 GB / 512 GB SSD)', 44990, 'Plenty of memory for multitasking and online classes.'),
			array('Orbix Book Plus (16 GB / 512 GB SSD)', 49990, 'Fast processor and a backlit keyboard.'),
			array('Nova Creator 15 (16 GB / 1 TB SSD)', 64990, 'Colour accurate screen for design and editing.'),
			array('Zenbit Gamer 15 (16 GB / 512 GB SSD)', 69990, 'Dedicated graphics for gaming.'),
			array('Orbix Pro 16 (32 GB / 1 TB SSD)', 89990, 'Workstation-class laptop for demanding work.'),
		),
		'appliances' => array(
			array('Nova 32 inch Smart TV', 12990, 'HD smart TV with built-in streaming apps.'),
			array('Orbix 43 inch 4K Smart TV', 24990, 'Ultra HD screen with voice remote.'),
			array('Zenbit 253 L Refrigerator', 21490, 'Double door, frost free with a large freezer.'),
			array('Nova 7 kg Washing Machine', 18990, 'Front loading with quick wash and steam clean.'),
			array('Orbix 1.5 Ton Split AC', 34990, 'Inverter air conditioner with fast cooling.'),
			array('Zenbit 20 L Microwave', 8990, 'Solo microwave with auto cook menus.'),
			array('Nova 3-Jar Mixer Grinder', 3490, 'Powerful motor with three stainless steel jars.'),
			array('Orbix 4 L Air Fryer', 5990, 'Cook with little oil. Touch controls and timer.'),
		),
	);
}

add_action('admin_post_llc_demo', function () {
	if (!current_user_can('manage_options')) {
		wp_die('You are not allowed to do this.', 403);
	}
	check_admin_referer('llc_demo');
	llc_seed_demo();
	wp_safe_redirect(add_query_arg(array('page' => 'leadleak', 'demo' => 1), admin_url('options-general.php')));
	exit;
});

function llc_seed_demo() {
	if (get_option('llc_demo')) {
		return;
	}
	update_option('llc_settings', array(
		'business_name' => 'Metro Digital Mart',
		'phone'         => '90000 00000',
		'whatsapp'      => '90000 00000',
		'address'       => '12, Sample Street, T. Nagar',
		'city'          => 'Chennai',
		'map_query'     => 'T. Nagar, Chennai',
		'email'         => get_option('admin_email'),
	), false);
	update_option('blogname', 'Metro Digital Mart');
	update_option('blogdescription', '');
	update_option('blog_public', '1');
	if (!get_option('permalink_structure')) {
		update_option('permalink_structure', '/%postname%/');
	}
	llc_register_product_type();

	foreach (array('mobiles' => 'Mobiles', 'laptops' => 'Laptops', 'appliances' => 'Home appliances') as $slug => $name) {
		if (!term_exists($slug, 'll_category')) {
			wp_insert_term($name, 'll_category', array('slug' => $slug));
		}
	}
	foreach (llc_demo_products() as $cat => $items) {
		foreach ($items as $item) {
			$id = wp_insert_post(array(
				'post_type'    => 'll_product',
				'post_status'  => 'publish',
				'post_title'   => $item[0],
				'post_excerpt' => $item[2],
				'post_content' => '<p>' . esc_html($item[2]) . ' Visit the showroom to see it, or contact us to check stock.</p>',
			));
			if ($id && !is_wp_error($id)) {
				wp_set_object_terms($id, $cat, 'll_category');
				update_post_meta($id, '_llc_price', $item[1]);
			}
		}
	}

	$pages = array(
		'welcome' => array('Welcome', '<p>Metro Digital Mart is a family-run store for mobiles, laptops and home appliances in Chennai. Visit the showroom, or browse what we stock.</p><h2>What we sell</h2><ul><li>Mobiles from everyday phones to flagships</li><li>Laptops for study, work and gaming</li><li>TVs, refrigerators, washing machines, air conditioners and kitchen appliances</li></ul><p><a href="/shop/">Browse the shop</a></p><p>Questions? Call us on 90000 00000 or visit us in T. Nagar.</p>'),
		'shop'    => array('Shop', '<p>Everything we stock, from the lowest to the highest price.</p>[leadleak_products]'),
		'about'   => array('About us', '<p>We started as a small phone repair counter and now stock mobiles, laptops and appliances from several brands. Our team helps you pick the right one for your budget.</p><p><em>This is a sample shop created to test LeadLeak. The business, products and prices are not real.</em></p>'),
		'contact' => array('Contact', '<p>Visit us at 12, Sample Street, T. Nagar, Chennai.</p><p>Phone: 90000 00000</p><p>Open every day, 10 am to 9 pm.</p>'),
	);
	$ids = array();
	foreach ($pages as $slug => $page) {
		if (get_page_by_path($slug, OBJECT, 'page')) {
			continue;
		}
		$ids[$slug] = wp_insert_post(array('post_type' => 'page', 'post_status' => 'publish', 'post_title' => $page[0], 'post_name' => $slug, 'post_content' => $page[1]));
	}
	if (!empty($ids['welcome'])) {
		update_option('show_on_front', 'page');
		update_option('page_on_front', (int) $ids['welcome']);
	}
	foreach (array(array('hello-world', 'post'), array('sample-page', 'page')) as $default) {
		$post = get_page_by_path($default[0], OBJECT, $default[1]);
		if ($post) {
			wp_delete_post($post->ID, true);
		}
	}
	update_option('llc_demo', 1, false);
	flush_rewrite_rules();
}
