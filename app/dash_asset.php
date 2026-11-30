<?php
require_once __DIR__ . '/config.php';
require_once dirname(__DIR__) . '/lib/dash_ui.php';

$which = strtolower((string)($_GET['asset'] ?? ''));
if ($which !== 'js') {
    panel_http_gone();
}
dash_enforce_admin_host();
dash_boot_session();
if (empty($_SESSION['dash_user_id'])) {
    panel_http_gone();
}
if (!dash_ui_ensure_pack()) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Unavailable');
}
$path = dash_ui_app_js_path();
$body = (string)@file_get_contents($path);
header_remove('X-Powered-By');
header('Content-Type: application/javascript; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, no-store');
header('Content-Length: ' . (string)strlen($body));
echo $body;
