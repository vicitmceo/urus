<?php
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require_once dirname(__DIR__) . '/app/config.php';
require_once dirname(__DIR__) . '/lib/bot_vps_health.php';

$token = preg_replace('/[^A-Za-z0-9]/', '', (string)($argv[1] ?? '')) ?? '';
if ($token === '') {
    exit(1);
}
try {
    $pdo = open_stats_pdo(false);
    $st = $pdo->prepare('SELECT * FROM bots WHERE token = ? LIMIT 1');
    $st->execute([$token]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
} catch (Throwable $e) {
    exit(1);
}
if (!is_array($pool)) {
    exit(0);
}
bot_vps_health_map($pool, true);
