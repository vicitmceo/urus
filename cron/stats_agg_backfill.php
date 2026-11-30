<?php
/**
 * One-shot rebuild of stats_totals / stats_daily / stats_dim / stats_ip.
 * Spawned in the background so dashboard HTTP requests never scan the raw log.
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}
@set_time_limit(0);
@ignore_user_abort(true);

require_once __DIR__ . '/../app/config.php';

$pdo = open_stats_pdo(false);
if (function_exists('stats_agg_backfill_if_needed')) {
    stats_agg_backfill_if_needed($pdo);
}
