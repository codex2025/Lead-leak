<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * Settings page: the connection key for LeadLeak, and the business facts the plugin may use.
 * LeadLeak never invents these; it only uses what is saved here.
 * ------------------------------------------------------------------------------------------- */

add_action('admin_menu', function () {
	add_options_page('LeadLeak', 'LeadLeak', 'manage_options', 'leadleak', 'llc_settings_page');
});

add_action('admin_post_llc_save', function () {
	if (!current_user_can('manage_options')) {
		wp_die('You are not allowed to do this.', 403);
	}
	check_admin_referer('llc_save');
	$in  = isset($_POST['llc']) && is_array($_POST['llc']) ? wp_unslash($_POST['llc']) : array();
	$out = array();
	foreach (array('business_name' => 80, 'phone' => 20, 'whatsapp' => 20, 'address' => 200, 'city' => 60, 'map_query' => 200) as $key => $max) {
		$out[$key] = isset($in[$key]) ? llc_text($in[$key], $max) : '';
	}
	$out['email'] = isset($in['email']) && is_email($in['email']) ? sanitize_email($in['email']) : get_option('admin_email');
	update_option('llc_settings', $out, false);
	wp_safe_redirect(add_query_arg(array('page' => 'leadleak', 'saved' => 1), admin_url('options-general.php')));
	exit;
});

add_action('admin_post_llc_newkey', function () {
	if (!current_user_can('manage_options')) {
		wp_die('You are not allowed to do this.', 403);
	}
	check_admin_referer('llc_newkey');
	update_option('llc_key', llc_new_key(), false);
	wp_safe_redirect(add_query_arg(array('page' => 'leadleak', 'newkey' => 1), admin_url('options-general.php')));
	exit;
});

/** Takes everything LeadLeak added off the site: live changes, waiting preview, its pages and the lead counts. */
function llc_reset_all() {
	foreach ((array) get_option('llc_live_pages', array()) as $id) {
		if (get_post_meta((int) $id, '_llc_managed', true)) {
			wp_trash_post((int) $id);
		}
	}
	foreach (array('llc_live', 'llc_live_pages', 'llc_draft', 'llc_backup', 'llc_stats') as $option) {
		delete_option($option);
	}
	llc_purge_cache();
}

add_action('admin_post_llc_reset', function () {
	if (!current_user_can('manage_options')) {
		wp_die('You are not allowed to do this.', 403);
	}
	check_admin_referer('llc_reset');
	llc_reset_all();
	wp_safe_redirect(add_query_arg(array('page' => 'leadleak', 'reset' => 1), admin_url('options-general.php')));
	exit;
});

foreach (array('publish', 'discard') as $llc_what) {
	add_action('admin_post_llc_draft_' . $llc_what, function () use ($llc_what) {
		if (!current_user_can('manage_options')) {
			wp_die('You are not allowed to do this.', 403);
		}
		check_admin_referer('llc_draft_' . $llc_what);
		if ($llc_what === 'publish') {
			llc_rest_publish();
		} else {
			delete_option('llc_draft');
		}
		wp_safe_redirect(add_query_arg(array('page' => 'leadleak'), admin_url('options-general.php')));
		exit;
	});
}

function llc_settings_page() {
	if (!current_user_can('manage_options')) {
		return;
	}
	$s     = llc_settings();
	$draft = llc_draft();
	$live  = llc_live();
	$field = function ($name, $label, $hint = '') use ($s) {
		echo '<tr><th scope="row"><label for="llc_' . esc_attr($name) . '">' . esc_html($label) . '</label></th><td>'
			. '<input class="regular-text" id="llc_' . esc_attr($name) . '" name="llc[' . esc_attr($name) . ']" value="' . esc_attr($s[$name]) . '">'
			. ($hint ? '<p class="description">' . esc_html($hint) . '</p>' : '') . '</td></tr>';
	};
	?>
	<div class="wrap">
		<h1>LeadLeak Connector</h1>
		<?php if (isset($_GET['saved'])) : ?><div class="notice notice-success"><p>Saved.</p></div><?php endif; ?>
		<?php if (isset($_GET['newkey'])) : ?><div class="notice notice-success"><p>A new connection key was made. The old one no longer works.</p></div><?php endif; ?>
		<?php if (isset($_GET['demo'])) : ?><div class="notice notice-success"><p>The sample shop was created. Open the site to see it.</p></div><?php endif; ?>

		<?php if (isset($_GET['reset'])) : ?><div class="notice notice-success"><p>Everything LeadLeak added has been removed.</p></div><?php endif; ?>
		<?php if ($draft) : ?>
			<div class="notice notice-info inline"><p><strong>A preview is waiting for you.</strong> It was prepared by LeadLeak or an AI agent and is not live.
				<a href="<?php echo esc_url(add_query_arg('ll_preview', $draft['token'], home_url('/'))); ?>" target="_blank" rel="noopener">Look at the preview</a></p>
				<?php foreach (array('publish' => 'Publish it', 'discard' => 'Throw it away') as $what => $label) : ?>
					<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>" style="display:inline-block;margin:0 8px 8px 0">
						<input type="hidden" name="action" value="llc_draft_<?php echo esc_attr($what); ?>">
						<?php wp_nonce_field('llc_draft_' . $what); ?>
						<button class="button<?php echo $what === 'publish' ? ' button-primary' : ''; ?>"><?php echo esc_html($label); ?></button>
					</form>
				<?php endforeach; ?>
			</div>
		<?php endif; ?>
		<?php $week = llc_totals(7); ?>
		<h2>Leads in the last 7 days</h2>
		<p><?php echo esc_html(sprintf('%d call taps, %d WhatsApp taps, %d direction clicks, %d enquiries.', $week['call'], $week['whatsapp'], $week['directions'], $week['enquiry'])); ?></p>

		<h2>1. Connect to LeadLeak</h2>
		<p>Copy this key into LeadLeak when it asks. It lets LeadLeak prepare a preview, publish it after you approve, and undo it. It cannot do anything else on your site.</p>
		<p><input type="text" readonly class="large-text code" value="<?php echo esc_attr((string) get_option('llc_key')); ?>" onclick="this.select()"></p>
		<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
			<input type="hidden" name="action" value="llc_newkey">
			<?php wp_nonce_field('llc_newkey'); ?>
			<button class="button">Make a new key</button>
		</form>
		<p>Status: <?php echo $draft ? 'a preview is waiting for approval.' : ($live ? 'LeadLeak changes are live.' : 'no changes yet.'); ?>
			<?php echo llc_seo_plugin() ? ' ' . esc_html(llc_seo_plugin()) . ' is installed, so LeadLeak will leave titles and descriptions to it.' : ''; ?></p>

		<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
			<input type="hidden" name="action" value="llc_reset">
			<?php wp_nonce_field('llc_reset'); ?>
			<button class="button" onclick="return confirm('Remove everything LeadLeak added to this site? Your own pages are not touched.');">Remove all LeadLeak changes</button>
		</form>

		<h2>2. Your business details</h2>
		<p>LeadLeak uses only these facts for the phone button, WhatsApp button, map, enquiry emails and business details for Google. It never makes them up.</p>
		<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
			<input type="hidden" name="action" value="llc_save">
			<?php wp_nonce_field('llc_save'); ?>
			<table class="form-table" role="presentation">
				<?php
				$field('business_name', 'Business name');
				$field('phone', 'Phone number', 'For the Call button, for example 98765 43210.');
				$field('whatsapp', 'WhatsApp number', 'Leave empty to use the phone number.');
				$field('address', 'Street address');
				$field('city', 'City');
				$field('map_query', 'Map search (optional)', 'What Google Maps should look for. Empty uses name, address and city.');
				$field('email', 'Email for enquiries', 'Enquiries from the form are sent here.');
				?>
			</table>
			<?php submit_button('Save details'); ?>
		</form>

		<h2>3. Sample shop (for demos only)</h2>
		<p>Creates a small mobiles, laptops and appliances shop with sample products, so LeadLeak has something to improve. It does not touch pages that already exist.</p>
		<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
			<input type="hidden" name="action" value="llc_demo">
			<?php wp_nonce_field('llc_demo'); ?>
			<button class="button" <?php echo get_option('llc_demo') ? 'disabled' : ''; ?>><?php echo get_option('llc_demo') ? 'Sample shop already created' : 'Create the sample shop'; ?></button>
		</form>
	</div>
	<?php
}
