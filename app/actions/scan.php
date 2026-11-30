<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── ANTITOTAL: API KEY (admin) ───────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'antitotal_key') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $key = trim((string)($_POST['antitotal_api_key'] ?? ''));
    if ($key !== '') {
        dash_meta_set($pdo, 'antitotal_api_key', $key);
        dash_audit($pdo, $dashUser, 'antitotal_key_set', 'updated');
    }
    echo json_encode([
        'ok'         => 1,
        'configured' => antitotal_api_configured($pdo),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── ADMIN AUDIT CHAT (create user / grant_sub) ───────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'admin_audit_chat') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    echo json_encode([
        'ok' => 1,
        'chat_id' => dash_admin_audit_chat_id($pdo),
        'bot_ready' => trim((string)TELEGRAM_BOT_TOKEN) !== '' ? 1 : 0,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'admin_audit_chat_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    try {
        $chat = dash_admin_audit_chat_set($pdo, (string)($_POST['chat_id'] ?? ''));
        dash_audit($pdo, $dashUser, 'admin_audit_chat', $chat !== '' ? $chat : 'cleared');
        echo json_encode(['ok' => 1, 'chat_id' => $chat], JSON_UNESCAPED_UNICODE);
    } catch (InvalidArgumentException $e) {
        echo json_encode(['error' => 'invalid_chat']);
    }
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'admin_audit_chat_test') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $posted = trim((string)($_POST['chat_id'] ?? ''));
    if ($posted !== '') {
        try { dash_admin_audit_chat_set($pdo, $posted); } catch (InvalidArgumentException $e) {
            echo json_encode(['ok' => 0, 'error' => 'invalid_chat']);
            exit;
        }
    }
    $ok = dash_notify_admin_audit($pdo, dash_t('notify_audit_test'));
    echo json_encode(['ok' => $ok ? 1 : 0, 'error' => $ok ? '' : 'send_fail', 'chat_id' => dash_admin_audit_chat_id($pdo)], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── ANTITOTAL: SCAN STATUS ───────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'scan_status') {
    header('Content-Type: application/json; charset=utf-8');
    $userId = (int)$dashUser['id'];
    $cooldown = dash_scan_cooldown_remaining($pdo, $userId);
    $last = dash_scan_last($pdo, $userId);
    echo json_encode([
        'ok'             => 1,
        'configured'     => antitotal_api_configured($pdo),
        'cooldown_sec'   => $cooldown,
        'can_scan'       => antitotal_api_configured($pdo) && $cooldown <= 0,
        'cooldown_hours' => (int)(defined('ANTITOTAL_SCAN_COOLDOWN') ? ANTITOTAL_SCAN_COOLDOWN : 18000) / 3600,
        'last'           => $last,
        'files'          => dash_scan_files_for_user($pdo, $dashUser),
        'last_error'     => dash_scan_last_error($pdo, $userId),
        'curl_enabled'   => antitotal_scan_transport_available(),
        'curl_mode'      => antitotal_scan_transport_mode(),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── ANTITOTAL: RUN SCAN ──────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'scan_run') {
    header('Content-Type: application/json; charset=utf-8');
    @ini_set('max_execution_time', '200');
    set_time_limit(200);
    ignore_user_abort(true);

    $userId = (int)$dashUser['id'];

    if (!antitotal_api_configured($pdo)) {
        echo json_encode(['error' => 'antitotal_not_configured']);
        exit;
    }

    $cooldown = dash_scan_cooldown_remaining($pdo, $userId);
    if ($cooldown > 0) {
        echo json_encode([
            'error'        => 'scan_cooldown',
            'cooldown_sec' => $cooldown,
        ]);
        exit;
    }

    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['token'] ?? ''));
    if ($token === '') {
        echo json_encode(['error' => 'no_token']);
        exit;
    }

    $resolved = dash_scan_resolve_file($pdo, $dashUser, $token);
    if (!empty($resolved['error'])) {
        $out = ['error' => $resolved['error']];
        if (!empty($resolved['size'])) {
            $out['size'] = (int)$resolved['size'];
            $out['max'] = (int)($resolved['max'] ?? 0);
        }
        dash_scan_log_error($pdo, $userId, $resolved['error']);
        echo json_encode($out, JSON_UNESCAPED_UNICODE);
        exit;
    }

    $started = microtime(true);
    $result = antitotal_scan_file($pdo, $resolved['path'], $resolved['name']);
    $wallSec = round(microtime(true) - $started, 2);

    if (!empty($result['error'])) {
        $detail = (string)($result['detail'] ?? $result['error']);
        dash_scan_log_error($pdo, $userId, $detail);
        $out = ['error' => $result['error'], 'detail' => $detail, 'wall_sec' => $wallSec];
        if (!empty($result['http'])) {
            $out['http'] = (int)$result['http'];
        }
        echo json_encode($out, JSON_UNESCAPED_UNICODE);
        exit;
    }

    dash_scan_clear_error($pdo, $userId);
    $saved = dash_scan_save($pdo, $userId, $result['data'], $resolved['token']);
    dash_audit($pdo, $dashUser, 'scan_run', ($saved['filename'] ?? $resolved['name']) . ' ' . ($saved['detections'] ?? 0) . '/' . ($saved['total_engines'] ?? 0));

    echo json_encode([
        'ok'           => 1,
        'scan'         => $saved,
        'cooldown_sec' => dash_scan_cooldown_remaining($pdo, $userId),
        'can_scan'     => false,
        'wall_sec'     => $wallSec,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
