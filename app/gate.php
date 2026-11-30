<?php
require_once __DIR__ . '/config.php';

if (!empty($_GET['gone'])) {
    panel_http_gone();
}

$host = panel_request_host();
if ($host === '') {
    panel_http_gone();
}
if (bot_is_loopback_host($host)) {
    readfile(dirname(__DIR__) . '/index.html');
    exit;
}

$pdo = null;
try {
    $pdo = open_stats_pdo(false);
    $kind = panel_host_kind($pdo, $host);
} catch (Throwable $e) {
    $kind = 'payload';
}

if ($kind === 'payload' || $kind === 'embed' || $kind === 'bridge' || $kind === 'admin' || !panel_host_allows_dashboard($pdo)) {
    panel_http_gone();
}

readfile(dirname(__DIR__) . '/index.html');
