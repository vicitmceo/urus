<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
if (isset($_POST['action']) && $_POST['action'] === 'tab_status_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    if (!function_exists('dash_tab_status_save')) {
        echo json_encode(['ok' => 0, 'error' => 'no tabs']);
        exit;
    }
    $tab = preg_replace('/[^a-z]/', '', strtolower((string)($_POST['tab'] ?? ''))) ?? '';
    $status = (string)($_POST['status'] ?? 'ok');
    $title = trim((string)($_POST['title'] ?? ''));
    $text = trim((string)($_POST['text'] ?? ''));
    $tabs = dash_tab_status_save($tab, $status, $title, $text);
    echo json_encode(['ok' => 1, 'tabs' => $tabs], JSON_UNESCAPED_UNICODE);
    exit;
}
