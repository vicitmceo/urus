<?php
/**
 * Plain-text URL потока для заливки на Pastebin: /{stream}/url.txt
 */
require_once __DIR__ . '/config.php';
if (function_exists('panel_deny_payload_on_admin_host')) {
    panel_deny_payload_on_admin_host();
}

$path = sanitize_stream_path((string)($_GET['stream_path'] ?? ''));
if ($path === '') {
    http_response_code(404);
    exit;
}

header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}
echo stream_api_public_url($path);
