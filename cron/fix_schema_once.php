<?php
/**
 * CLI-only: create agg tables / missing stats_ip columns, write skip-flags.
 * Run with Apache STOPPED so nothing else holds metadata locks.
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}
@set_time_limit(0);
require_once dirname(__DIR__) . '/app/config.php';

$pdo = open_stats_pdo(true);
if (function_exists('stats_agg_ensure_schema')) {
    stats_agg_ensure_schema($pdo);
}

$dir = dirname(__DIR__) . '/storage';
if (!is_dir($dir)) {
    @mkdir($dir, 0755, true);
}
@file_put_contents($dir . '/.schema_ver', (string)(defined('STATS_SCHEMA_VER') ? STATS_SCHEMA_VER : 38));
@file_put_contents($dir . '/.stats_agg_schema_ok', date('c'));
@file_put_contents($dir . '/.mysql_hot_idx', 'skip-web ' . date('c'));
@file_put_contents($dir . '/.mysql_bigint_ids', date('c'));
@file_put_contents($dir . '/.stats_idx_ok', 'skip-web ' . date('c'));
if (function_exists('files_backfill_defaults')) {
    files_backfill_defaults($pdo);
}

echo "schema ok\n";
