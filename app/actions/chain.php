<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'chain_get') {
    header('Content-Type: application/json; charset=utf-8');
    $cfg = function_exists('chain_cfg') ? chain_cfg($pdo) : [];
    if (!function_exists('dash_is_admin') || !dash_is_admin($dashUser)) {
        $cfg['contract'] = $cfg['contract'] ?? '';
        $cfg['rpc'] = $cfg['rpc'] ?? '';
        unset($cfg['wrap']);
    }
    echo json_encode(['ok' => 1, 'cfg' => $cfg], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'chain_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    if (!function_exists('chain_cfg_save')) {
        echo json_encode(['error' => 'no chain']);
        exit;
    }
    echo json_encode(chain_cfg_save($pdo, [
        'on' => $_POST['on'] ?? 0,
        'rpc' => $_POST['rpc'] ?? '',
        'contract' => $_POST['contract'] ?? '',
        'inner' => $_POST['inner'] ?? '',
        'fn' => $_POST['fn'] ?? 'get()',
        'selector' => $_POST['selector'] ?? '',
    ]), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
