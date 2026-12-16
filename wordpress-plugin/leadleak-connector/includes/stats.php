<?php
if (!defined('ABSPATH')) {
	exit;
}

/* ----------------------------------------------------------------------------------------------
 * Lead counter: how often visitors tapped Call, WhatsApp or Directions, and how many enquiries
 * were sent. Only daily totals are kept, for 90 days. Nothing about the visitor is stored.
 * ------------------------------------------------------------------------------------------- */

function llc_stats() {
	$stats = get_option('llc_stats');
	return is_array($stats) && isset($stats['days']) ? $stats : array('since' => current_time('Y-m-d'), 'days' => array());
}

function llc_count($type) {
	if (!in_array($type, array('call', 'whatsapp', 'directions', 'enquiry'), true)) {
		return;
	}
	$stats = llc_stats();
	$day   = current_time('Y-m-d');
	$stats['days'][$day][$type] = (int) ($stats['days'][$day][$type] ?? 0) + 1;
	ksort($stats['days']);
	$stats['days'] = array_slice($stats['days'], -90, null, true);
	update_option('llc_stats', $stats, false);
}

/** Totals for the last $days days, today included. */
function llc_totals($days) {
	$stats  = llc_stats();
	$from   = gmdate('Y-m-d', strtotime(current_time('Y-m-d') . ' -' . ($days - 1) . ' days'));
	$totals = array('call' => 0, 'whatsapp' => 0, 'directions' => 0, 'enquiry' => 0);
	foreach ($stats['days'] as $day => $counts) {
		if ($day >= $from) {
			foreach ($totals as $type => $n) {
				$totals[$type] = $n + (int) ($counts[$type] ?? 0);
			}
		}
	}
	return $totals;
}

function llc_rest_stats() {
	return array('since' => llc_stats()['since'], 'week' => llc_totals(7), 'month' => llc_totals(30));
}

/** Public: a visitor's browser reports one tap. Limited per connection so the numbers stay honest. */
function llc_rest_hit(WP_REST_Request $request) {
	$bucket = 'llc_hit_' . md5(llc_client_ip());
	$count  = (int) get_transient($bucket);
	$type   = sanitize_key((string) $request->get_param('type'));
	if ($count < 20 && $type !== 'enquiry') {
		set_transient($bucket, $count + 1, HOUR_IN_SECONDS);
		llc_count($type);
	}
	return array('ok' => true);
}

add_action('init', function () {
	if (!get_option('llc_stats')) {
		update_option('llc_stats', llc_stats(), false);
	}
});

add_action('wp_footer', function () {
	if (llc_is_preview()) {
		return;
	}
	$url = add_query_arg('rest_route', '/leadleak/v1/hit', home_url('/'));
	?>
<script>
(function () {
	var url = <?php echo wp_json_encode($url, JSON_HEX_TAG | JSON_HEX_AMP); ?>;
	document.addEventListener('click', function (e) {
		var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
		if (!a || !navigator.sendBeacon) { return; }
		var h = a.getAttribute('href') || '';
		var type = /^tel:/i.test(h) ? 'call' : /wa\.me\/|api\.whatsapp\.com/i.test(h) ? 'whatsapp' : /google\.[a-z.]+\/maps/i.test(h) ? 'directions' : '';
		if (type) { navigator.sendBeacon(url, new URLSearchParams({ type: type })); }
	}, true);
})();
</script>
	<?php
}, 30);
