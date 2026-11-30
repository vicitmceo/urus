<?php
require_once __DIR__ . '/config.php';

dash_enforce_admin_host();

$secret = strtolower(preg_replace('/[^a-f0-9]/', '', (string)($_GET['secret'] ?? '')));
if (strlen($secret) !== 32) {
    panel_http_gone();
}

$headerSecret = (string)($_SERVER['HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN'] ?? '');
if ($headerSecret !== '' && !hash_equals($secret, $headerSecret)) {
    http_response_code(403);
    exit;
}

$raw = file_get_contents('php://input') ?: '';
$update = json_decode($raw, true);
if (!is_array($update)) {
    http_response_code(200);
    exit;
}

$pdo = open_stats_pdo(false);
init_dash_users_db($pdo);
$stmt = $pdo->prepare("SELECT id, notify_bot_token FROM dash_users WHERE notify_hook_secret = ? LIMIT 1");
$stmt->execute([$secret]);
$row = $stmt->fetch(PDO::FETCH_ASSOC);
if (!$row || trim((string)$row['notify_bot_token']) === '') {
    panel_http_gone();
}

dash_notify_handle_update($pdo, (int)$row['id'], (string)$row['notify_bot_token'], $update);
http_response_code(200);
