<?php
/**
 * Plugin Name:       LeadLeak Connector
 * Description:       Lets LeadLeak add the missing basics to your website (search title and description, share preview, business details for Google, call and WhatsApp buttons, map, enquiry form, prices, FAQ) after you approve a preview, and undo them.
 * Version:           0.3.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * License:           GPLv2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       leadleak-connector
 *
 * What it can do is fixed and small. It cannot run code, edit files or change users. LeadLeak reads
 * a short extract of your published pages so it can write about your business. Everything it adds is a setting that is switched on or off, so Undo puts the site back.
 */

if (!defined('ABSPATH')) {
	exit;
}

define('LLC_VERSION', '0.3.0');
define('LLC_DIR', plugin_dir_path(__FILE__));
define('LLC_URL', plugin_dir_url(__FILE__));

require_once LLC_DIR . 'includes/state.php';
require_once LLC_DIR . 'includes/rest.php';
require_once LLC_DIR . 'includes/frontend.php';
require_once LLC_DIR . 'includes/admin.php';
require_once LLC_DIR . 'includes/stats.php';
require_once LLC_DIR . 'includes/connect.php';
require_once LLC_DIR . 'includes/abilities.php';
require_once LLC_DIR . 'includes/demo.php';

register_activation_hook(__FILE__, 'llc_activate');

function llc_activate() {
	if (!get_option('llc_key')) {
		update_option('llc_key', llc_new_key(), false);
	}
	llc_register_product_type();
	flush_rewrite_rules();
}
