<?php
// Фон: php notify_execute.php <token> <ip>
@set_time_limit(240);
@ignore_user_abort(true);
require_once __DIR__ . '/../app/config.php';

$token = preg_replace('/[^A-Za-z0-9]/', '', $argv[1] ?? '');
$ip = (string)($argv[2] ?? '');
if ($token === '') {
    exit(0);
}

$pdo = open_stats_pdo(false);
dash_notify_execute($pdo, $token, $ip, 'execute');
