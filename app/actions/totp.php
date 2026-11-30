<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── 2FA (TOTP) ─────────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'totp_status') {
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'      => 1,
        'enabled' => dash_user_totp_enabled($pdo, (int)$dashUser['id']),
    ]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'totp_setup') {
    header('Content-Type: application/json; charset=utf-8');
    if (dash_user_totp_enabled($pdo, (int)$dashUser['id'])) {
        echo json_encode(['error' => 'totp already enabled']);
        exit;
    }
    $secret = totp_generate_secret();
    $_SESSION['dash_totp_setup_secret'] = $secret;
    $uri = totp_provisioning_uri($secret, (string)$dashUser['username'], 'icarus');
    echo json_encode(['ok' => 1, 'secret' => $secret, 'uri' => $uri], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'totp_enable') {
    header('Content-Type: application/json; charset=utf-8');
    $secret = (string)($_SESSION['dash_totp_setup_secret'] ?? '');
    $code = trim((string)($_POST['code'] ?? ''));
    if ($secret === '' || !totp_verify($secret, $code)) {
        echo json_encode(['ok' => 0, 'error' => 'invalid code']);
        exit;
    }
    $pdo->prepare("UPDATE dash_users SET totp_secret = ?, totp_enabled = 1 WHERE id = ?")
        ->execute([$secret, (int)$dashUser['id']]);
    unset($_SESSION['dash_totp_setup_secret']);
    dash_audit($pdo, $dashUser, 'totp_enable', '');
    echo json_encode(['ok' => 1]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'totp_disable') {
    header('Content-Type: application/json; charset=utf-8');
    $pass = (string)($_POST['password'] ?? '');
    $code = trim((string)($_POST['code'] ?? ''));
    $stmt = $pdo->prepare("SELECT password_hash, totp_secret FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([(int)$dashUser['id']]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row || !password_verify($pass, $row['password_hash'])) {
        echo json_encode(['ok' => 0, 'error' => 'wrong password']);
        exit;
    }
    if (!totp_verify((string)$row['totp_secret'], $code)) {
        echo json_encode(['ok' => 0, 'error' => 'invalid code']);
        exit;
    }
    $pdo->prepare("UPDATE dash_users SET totp_secret = '', totp_enabled = 0 WHERE id = ?")
        ->execute([(int)$dashUser['id']]);
    dash_audit($pdo, $dashUser, 'totp_disable', '');
    echo json_encode(['ok' => 1]);
    exit;
}
