<?php
/**
 * Auto-recrypt cron worker.
 *
 * CLI:
 *   php crypt_cron.php
 *
 * Cron example every 10 minutes:
 *   0,10,20,30,40,50 * * * * cd /path/to/cfmd && php crypt_cron.php >> /var/log/crypt_cron.log 2>&1
 *
 * Or HTTP (set CRYPT_CRON_KEY in config.php):
 *   curl "https://your-domain/dashboard/stats?action=crypt_cron&key=YOUR_KEY"
 */

require_once __DIR__ . '/../app/config.php';
require_once __DIR__ . '/../app/build_runner.php';

$pdo = open_stats_pdo();
init_dash_builds_db($pdo);

$limit = 3;
if (PHP_SAPI === 'cli') {
    foreach ($argv as $arg) {
        if (str_starts_with($arg, '--limit=')) {
            $limit = max(1, min(10, (int)substr($arg, 8)));
        }
    }
} else {
    header('Content-Type: text/plain; charset=utf-8');
    $key = defined('CRYPT_CRON_KEY') ? (string)CRYPT_CRON_KEY : '';
    if ($key === '' || !hash_equals($key, (string)($_GET['key'] ?? ''))) {
        http_response_code(403);
        echo "forbidden\n";
        exit(1);
    }
    $limit = max(1, min(10, (int)($_GET['limit'] ?? 3)));
}

@ini_set('max_execution_time', '3600');
set_time_limit(3600);

$results = crypt_run_due_jobs($pdo, $limit);
echo date('c') . ' ran ' . count($results) . " job(s)\n";
foreach ($results as $row) {
    $user = $row['username'] ?? ('uid:' . ($row['user_id'] ?? '?'));
    if (!empty($row['skipped'])) {
        echo "  {$user}: skipped ({$row['skipped']})\n";
        continue;
    }
    $res = $row['result'] ?? [];
    if (!empty($res['ok'])) {
        echo "  {$user}: ok → " . ($res['output_token'] ?? '') . "\n";
    } else {
        echo "  {$user}: fail → " . ($res['error'] ?? 'unknown') . "\n";
    }
}
