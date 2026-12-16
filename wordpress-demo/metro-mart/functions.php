<?php
// Metro Mart: theme for LeadLeak's made-up demo shop. Loads the stylesheet; nothing else.
if (!defined('ABSPATH')) {
	exit;
}

add_action('after_setup_theme', function () {
	add_theme_support('title-tag');
	add_theme_support('wp-block-styles');
});

add_action('wp_enqueue_scripts', function () {
	wp_enqueue_style('metro-mart', get_stylesheet_uri(), array(), wp_get_theme()->get('Version'));
});
