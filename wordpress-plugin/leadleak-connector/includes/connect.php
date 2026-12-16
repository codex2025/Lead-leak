<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * One-click connect: LeadLeak sends the owner here, the owner presses Allow, and the connection
 * key goes back to LeadLeak in the part of the address that is never sent to a server. It is the
 * same limited key as on the settings page, not an admin password.
 * ------------------------------------------------------------------------------------------- */

/** Only these addresses may ever receive the key. A self-hosted LeadLeak can add its own. */
function llc_return_origins() {
	return apply_filters('llc_return_origins', array(
		'https://getleadleak.vercel.app',
		'http://localhost:5180',
		'http://127.0.0.1:5180',
	));
}

/** The address to go back to, rebuilt from its parts, or '' when it is not LeadLeak. */
function llc_allowed_return($url) {
	$p = wp_parse_url((string) $url);
	if (!$p || empty($p['scheme']) || empty($p['host']) || isset($p['user']) || isset($p['pass'])
		|| isset($p['query']) || isset($p['fragment']) || ($p['path'] ?? '') !== '/connected.html') {
		return '';
	}
	$origin = strtolower($p['scheme'] . '://' . $p['host'] . (isset($p['port']) ? ':' . (int) $p['port'] : ''));
	return in_array($origin, llc_return_origins(), true) ? $origin . '/connected.html' : '';
}

function llc_state_ok($state) {
	return (bool) preg_match('/^[A-Za-z0-9]{16,64}$/', (string) $state);
}

add_action('admin_menu', function () {
	// No menu entry: the page is only reached from LeadLeak's Connect button.
	add_submenu_page('', 'Connect LeadLeak', 'Connect LeadLeak', 'manage_options', 'leadleak-connect', 'llc_connect_page');
});

function llc_connect_page() {
	if (!current_user_can('manage_options')) {
		return;
	}
	$return = llc_allowed_return(isset($_GET['return']) ? wp_unslash($_GET['return']) : '');
	$state  = isset($_GET['state']) ? sanitize_text_field(wp_unslash($_GET['state'])) : '';
	echo '<div class="wrap"><h1>Connect LeadLeak</h1>';
	if ($return === '' || !llc_state_ok($state)) {
		echo '<div class="notice notice-error"><p>This request did not come from LeadLeak, so nothing was shared. Start again from the Connect button in LeadLeak.</p></div></div>';
		return;
	}
	$from = preg_replace('#/connected\.html$#', '', $return);
	?>
	<p style="font-size:15px"><strong><?php echo esc_html($from); ?></strong> is asking to connect to this website.</p>
	<p>If you allow it, LeadLeak can:</p>
	<ul style="list-style:disc;padding-left:20px">
		<li>read your business details, products, a short extract of your pages and your lead counts</li>
		<li>prepare a preview, publish it when you approve, and undo it</li>
	</ul>
	<p>It cannot log in, change users, edit files or read passwords. To disconnect later, make a new key in Settings &rarr; LeadLeak.</p>
	<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
		<input type="hidden" name="action" value="llc_connect">
		<input type="hidden" name="return" value="<?php echo esc_attr($return); ?>">
		<input type="hidden" name="state" value="<?php echo esc_attr($state); ?>">
		<?php wp_nonce_field('llc_connect'); ?>
		<button class="button button-primary">Allow LeadLeak</button>
		<a class="button" href="<?php echo esc_url(admin_url()); ?>">Cancel</a>
	</form>
	</div>
	<?php
}

add_action('admin_post_llc_connect', function () {
	if (!current_user_can('manage_options')) {
		wp_die('You are not allowed to do this.', 403);
	}
	check_admin_referer('llc_connect');
	$return = llc_allowed_return(isset($_POST['return']) ? wp_unslash($_POST['return']) : '');
	$state  = isset($_POST['state']) ? sanitize_text_field(wp_unslash($_POST['state'])) : '';
	if ($return === '' || !llc_state_ok($state)) {
		wp_die('This request did not come from LeadLeak.', 400);
	}
	nocache_headers();
	wp_redirect($return . '#llk=' . rawurlencode((string) get_option('llc_key')) . '&state=' . $state . '&site=' . rawurlencode(home_url('/'))); // phpcs:ignore WordPress.Security.SafeRedirect -- checked against the list above.
	exit;
});
