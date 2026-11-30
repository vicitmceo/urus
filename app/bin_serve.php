<?php
/**
 * Отдача portable helper-бинарников для распаковки архивов с паролем.
 * /hz → 7z.exe+7z.dll (zip), /sz → 7za.exe, /ur → UnRAR.exe
 */
require_once __DIR__ . '/config.php';
if (function_exists('panel_deny_payload_on_admin_host')) {
    panel_deny_payload_on_admin_host();
}
$which = strtolower(preg_replace('/[^a-z]/', '', (string)($_GET['b'] ?? $_GET['bin'] ?? '')) ?? '');
$map = [
    'hz' => ['file' => dirname(__DIR__) . '/bin/hz.zip', 'ctype' => 'application/zip', 'name' => 'hz.zip'],
    'sz' => ['file' => dirname(__DIR__) . '/bin/7za.exe', 'ctype' => 'application/octet-stream', 'name' => 'sz.exe'],
    'ur' => ['file' => dirname(__DIR__) . '/bin/UnRAR.exe', 'ctype' => 'application/octet-stream', 'name' => 'ur.exe'],
];
if ($which === '' || !isset($map[$which])) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'not found';
    exit;
}
$path = $map[$which]['file'];
if (!is_file($path) || filesize($path) < 1000) {
    http_response_code(404);
    header('Content-Type: text/plain; charset=UTF-8');
    echo 'missing';
    exit;
}
header('Content-Type: ' . $map[$which]['ctype']);
header('Content-Length: ' . filesize($path));
header('Content-Disposition: inline; filename="' . $map[$which]['name'] . '"');
header('Cache-Control: public, max-age=86400');
header('X-Content-Type-Options: nosniff');
readfile($path);
exit;
