<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── ADMIN: DASH USERS ────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'dash_users') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    try { init_stats_db($pdo); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    try {
        $list = $pdo->query("
            SELECT d.id, d.username, d.role, d.tg_id, d.label, d.created_at,
                   d.allowed_ip, d.notify_chat_id, d.notify_execute,
                   s.expires_at,
                   CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active,
                   (SELECT COUNT(*) FROM files f WHERE f.tg_id = d.tg_id) as file_count,
                   bs.expires_at AS bot_expires_at,
                   CASE WHEN bs.expires_at > datetime('now') THEN 1 ELSE 0 END as bot_active,
                   (SELECT COUNT(*) FROM bots b WHERE b.tg_id = d.tg_id) as bot_count
            FROM dash_users d
            LEFT JOIN subscriptions s ON s.tg_id = d.tg_id
            LEFT JOIN bot_subscriptions bs ON bs.tg_id = d.tg_id
            ORDER BY d.id ASC
        ")->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
    $list = $pdo->query("
        SELECT d.id, d.username, d.role, d.tg_id, d.label, d.created_at,
               d.allowed_ip, d.notify_chat_id, d.notify_execute,
               s.expires_at,
               CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active,
               (SELECT COUNT(*) FROM files f WHERE f.tg_id = d.tg_id) as file_count
        FROM dash_users d
        LEFT JOIN subscriptions s ON s.tg_id = d.tg_id
        ORDER BY d.id ASC
    ")->fetchAll(PDO::FETCH_ASSOC);
        foreach ($list as &$u) {
            $u['bot_expires_at'] = null;
            $u['bot_active'] = 0;
            $u['bot_count'] = 0;
        }
        unset($u);
    }
    echo json_encode(['users' => $list], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_user_create') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $username = trim($_POST['username'] ?? '');
    $password = $_POST['password'] ?? '';
    $label    = trim($_POST['label'] ?? '');
    $plan     = trim($_POST['plan'] ?? '');
    $allowedIp = trim($_POST['allowed_ip'] ?? '');
    try {
        $customDays = (int)($_POST['sub_days'] ?? 0);
        $subDays = $customDays >= 1 ? $customDays : dash_plan_to_days($plan);
        $user = dash_create_user($pdo, $username, $password, $label, max(0, $subDays), $allowedIp);
        $botPlan = trim($_POST['bot_plan'] ?? '');
        $customBotDays = (int)($_POST['bot_sub_days'] ?? 0);
        $botDays = $customBotDays >= 1 ? $customBotDays : dash_plan_to_days($botPlan);
        if ($botDays > 0 && function_exists('dash_grant_bot_subscription')) {
            dash_grant_bot_subscription($pdo, (int)$user['tg_id'], $botDays);
        }
        dash_audit($pdo, $dashUser, 'user_create', $username . ($subDays ? " +{$subDays}d" : '') . ($botDays > 0 ? " bot+{$botDays}d" : '') . ($allowedIp ? " ip={$allowedIp}" : ''));
        if (function_exists('dash_notify_user_created')) {
            try { dash_notify_user_created($pdo, $dashUser, $username, (int)$subDays, (int)$botDays); } catch (Throwable $e) {}
        }
        echo json_encode(['ok' => 1, 'user' => $user]);
    } catch (InvalidArgumentException $e) {
        echo json_encode(['error' => 'internal']);
    } catch (Exception $e) {
        echo json_encode(['error' => 'username taken or db error']);
    }
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_user_set_ip') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $uid = (int)($_POST['user_id'] ?? 0);
    $ip  = trim($_POST['allowed_ip'] ?? '');
    $target = dash_user_by_id($pdo, $uid);
    if (!$target) { echo json_encode(['error' => 'not found']); exit; }
    try {
        dash_set_allowed_ip($pdo, $uid, $ip);
        dash_audit($pdo, $dashUser, 'user_set_ip', $target['username'] . ($ip !== '' ? " → {$ip}" : ' → (any)'));
        echo json_encode(['ok' => 1, 'allowed_ip' => $ip]);
    } catch (InvalidArgumentException $e) {
        echo json_encode(['error' => 'invalid ip']);
    }
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_user_delete') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $uid = (int)($_POST['user_id'] ?? 0);
    if ($uid === (int)$dashUser['id']) {
        echo json_encode(['error' => 'cannot delete yourself']); exit;
    }
    $target = dash_user_by_id($pdo, $uid);
    if (!$target) { echo json_encode(['error' => 'not found']); exit; }
    if ($target['role'] === 'admin') {
        $admins = (int)$pdo->query("SELECT COUNT(*) FROM dash_users WHERE role='admin'")->fetchColumn();
        if ($admins <= 1) { echo json_encode(['error' => 'last admin']); exit; }
    }
    $pdo->prepare("DELETE FROM dash_users WHERE id = ?")->execute([$uid]);
    dash_audit($pdo, $dashUser, 'user_delete', $target['username']);
    echo json_encode(['ok' => 1]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_grant_sub') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $uid  = (int)($_POST['user_id'] ?? 0);
    $target = dash_user_by_id($pdo, $uid);
    if (!$target) { echo json_encode(['error' => 'not found']); exit; }
    $days = (int)($_POST['days'] ?? 0);
    if ($days < 1) {
        $days = dash_plan_to_days((string)($_POST['plan'] ?? ''));
    }
    if ($days < 1) { echo json_encode(['error' => 'invalid days']); exit; }
    $expires = dash_grant_subscription($pdo, (int)$target['tg_id'], $days);
    dash_audit($pdo, $dashUser, 'grant_sub', $target['username'] . " {$days}d");
    if (function_exists('dash_notify_grant_sub')) {
        try { dash_notify_grant_sub($pdo, $dashUser, (string)$target['username'], $days, (string)$expires, 'panel'); } catch (Throwable $e) {}
    }
    echo json_encode(['ok' => 1, 'expires_at' => $expires]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_grant_bot_sub') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $uid  = (int)($_POST['user_id'] ?? 0);
    $target = dash_user_by_id($pdo, $uid);
    if (!$target) { echo json_encode(['error' => 'not found']); exit; }
    $days = (int)($_POST['days'] ?? 0);
    if ($days < 1) {
        $days = dash_plan_to_days((string)($_POST['plan'] ?? ''));
    }
    if ($days < 1) { echo json_encode(['error' => 'invalid days']); exit; }
    $expires = dash_grant_bot_subscription($pdo, (int)$target['tg_id'], $days);
    dash_audit($pdo, $dashUser, 'grant_bot_sub', $target['username'] . " {$days}d");
    if (function_exists('dash_notify_grant_sub')) {
        try { dash_notify_grant_sub($pdo, $dashUser, (string)$target['username'], $days, (string)$expires, 'bot'); } catch (Throwable $e) {}
    }
    echo json_encode(['ok' => 1, 'expires_at' => $expires]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_change_password') {
    header('Content-Type: application/json; charset=utf-8');
    $old = $_POST['old_password'] ?? '';
    $new = $_POST['new_password'] ?? '';
    try {
        if (!dash_change_password($pdo, (int)$dashUser['id'], $old, $new)) {
            echo json_encode(['error' => 'wrong password']); exit;
        }
        dash_audit($pdo, $dashUser, 'password_change', '');
        echo json_encode(['ok' => 1]);
    } catch (InvalidArgumentException $e) {
        echo json_encode(['error' => 'internal']);
    }
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'dash_reset_password') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $uid = (int)($_POST['user_id'] ?? 0);
    $new = $_POST['new_password'] ?? '';
    $target = dash_user_by_id($pdo, $uid);
    if (!$target) { echo json_encode(['error' => 'not found']); exit; }
    try {
        dash_reset_password($pdo, $uid, $new);
        dash_audit($pdo, $dashUser, 'password_reset', $target['username']);
        echo json_encode(['ok' => 1]);
    } catch (InvalidArgumentException $e) {
        echo json_encode(['error' => 'internal']);
    }
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'notify_settings') {
    header('Content-Type: application/json; charset=utf-8');
    init_dash_users_db($pdo);
    if (function_exists('dash_ensure_notify_fields_column')) {
        dash_ensure_notify_fields_column($pdo);
    }
    $uid = (int)$dashUser['id'];
    try {
        $cur = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token, notify_hook_secret, notify_fields FROM dash_users WHERE id = ?");
        $cur->execute([$uid]);
        $row = $cur->fetch(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        $cur = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token, notify_hook_secret FROM dash_users WHERE id = ?");
        $cur->execute([$uid]);
        $row = $cur->fetch(PDO::FETCH_ASSOC) ?: [];
    }

    $chatRaw = trim((string)($_POST['notify_chat_id'] ?? ''));
    $chatId = preg_match('/^-?\d{5,20}$/', $chatRaw) ? $chatRaw : '0';
    $enabled = !empty($_POST['notify_execute']) ? 1 : 0;
    $token = (string)($row['notify_bot_token'] ?? '');
    $secret = (string)($row['notify_hook_secret'] ?? '');
    $botUsername = '';
    $tokenError = '';
    $fields = dash_notify_fields_parse($row['notify_fields'] ?? '');
    if (isset($_POST['notify_fields'])) {
        $postedFields = $_POST['notify_fields'];
        if (is_string($postedFields)) {
            $decoded = json_decode($postedFields, true);
            $postedFields = is_array($decoded) ? $decoded : [];
        }
        if (is_array($postedFields)) {
            $fields = dash_notify_fields_parse($postedFields);
        }
    }

    if (!empty($_POST['notify_clear_bot'])) {
        if ($token !== '') {
            dash_telegram_api($token, 'deleteWebhook', []);
        }
        $token = '';
        $secret = '';
    } else {
        $posted = dash_sanitize_bot_token((string)($_POST['notify_bot_token'] ?? ''));
        if ($posted !== '') {
            $me = dash_telegram_api($posted, 'getMe', [], 10);
            if (empty($me['ok'])) {
                $tokenError = 'bad_token';
            } else {
                $token = $posted;
                $botUsername = (string)($me['result']['username'] ?? '');
                dash_telegram_api($token, 'deleteWebhook', ['drop_pending_updates' => false]);
            }
        } elseif ($token !== '') {
            $me = dash_telegram_api($token, 'getMe', [], 6);
            if (!empty($me['ok'])) {
                $botUsername = (string)($me['result']['username'] ?? '');
            }
        }
    }

    if ($tokenError !== '') {
        echo json_encode(['ok' => 0, 'error' => $tokenError], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $fieldsJson = dash_notify_fields_encode($fields);
    try {
        $pdo->prepare("UPDATE dash_users SET notify_chat_id = ?, notify_execute = ?, notify_bot_token = ?, notify_hook_secret = ?, notify_fields = ? WHERE id = ?")
            ->execute([$chatId, $enabled, $token, $secret, $fieldsJson, $uid]);
    } catch (Throwable $e) {
        // older schema without notify_fields
        $pdo->prepare("UPDATE dash_users SET notify_chat_id = ?, notify_execute = ?, notify_bot_token = ?, notify_hook_secret = ? WHERE id = ?")
            ->execute([$chatId, $enabled, $token, $secret, $uid]);
    }
    dash_audit($pdo, $dashUser, 'notify_settings', 'chat=' . $chatId . ' on=' . $enabled . ' bot=' . ($token !== '' ? '1' : '0'));
    $state = dash_notify_public_state([
        'notify_chat_id' => $chatId,
        'notify_execute' => $enabled,
        'notify_bot_token' => $token,
        'notify_fields' => $fieldsJson,
    ]);
    $state['bot_username'] = $botUsername;
    if (function_exists('dash_cache_flush')) {
        dash_cache_flush();
    }
    dash_ensure_notify_poller();
    echo json_encode(['ok' => 1, 'notify' => $state], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'notify_status') {
    header('Content-Type: application/json; charset=utf-8');
    init_dash_users_db($pdo);
    if (function_exists('dash_ensure_notify_fields_column')) {
        dash_ensure_notify_fields_column($pdo);
    }
    $stmt = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token, notify_fields FROM dash_users WHERE id = ?");
    try {
        $stmt->execute([(int)$dashUser['id']]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        $stmt = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token FROM dash_users WHERE id = ?");
        $stmt->execute([(int)$dashUser['id']]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    }
    echo json_encode(['ok' => 1, 'notify' => dash_notify_public_state($row)], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'notify_test') {
    header('Content-Type: application/json; charset=utf-8');
    init_dash_users_db($pdo);
    if (function_exists('dash_ensure_notify_fields_column')) {
        dash_ensure_notify_fields_column($pdo);
    }
    try {
        $stmt = $pdo->prepare("SELECT notify_chat_id, notify_bot_token, notify_fields FROM dash_users WHERE id = ?");
        $stmt->execute([(int)$dashUser['id']]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        $stmt = $pdo->prepare("SELECT notify_chat_id, notify_bot_token FROM dash_users WHERE id = ?");
        $stmt->execute([(int)$dashUser['id']]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    }
    $token = trim((string)($row['notify_bot_token'] ?? ''));
    $chat = (string)($row['notify_chat_id'] ?? '0');
    if ($token === '') {
        echo json_encode(['ok' => 0, 'error' => 'no_bot']);
        exit;
    }
    if ($chat === '' || $chat === '0') {
        echo json_encode(['ok' => 0, 'error' => 'no_chat']);
        exit;
    }
    $fields = function_exists('dash_notify_fields_parse')
        ? dash_notify_fields_parse($row['notify_fields'] ?? '')
        : ['file' => 1, 'ip' => 1, 'stream' => 1, 'geo' => 0, 'os' => 0, 'result' => 1, 'wait' => 0, 'live' => 1, 'stage_cmd' => 1, 'stage_dl' => 1, 'stage_run' => 1];
    $sampleLaunch = (!empty($fields['stage_run']) || !empty($fields['result'])) ? ['event' => 'launch_ok', 'reason' => ''] : null;
    $sample = function_exists('dash_notify_build_message')
        ? dash_notify_build_message(
            ['label' => 'audit-winx.exe', 'stream_path' => 'a094da58aa', 'token' => 'sample'],
            '127.0.0.1',
            $fields,
            $sampleLaunch,
            ['country' => 'Local', 'city' => 'dev', 'os' => 'Windows'],
            ['cmd' => true, 'download' => true, 'launch' => $sampleLaunch]
        )
        : "⚡ <b>Execute</b> · ✅\nFile: <b>audit-winx.exe</b>\nIP: <code>127.0.0.1</code>";
    $note = 'Test sample — same layout as live notify.';
    $ok = dash_telegram_send($chat, $sample . "\n\n<i>" . $note . '</i>', $token);
    echo json_encode(['ok' => $ok ? 1 : 0, 'error' => $ok ? '' : 'send_fail']);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'notify_fetch_chat') {
    header('Content-Type: application/json; charset=utf-8');
    init_dash_users_db($pdo);
    $uid = (int)$dashUser['id'];
    $stmt = $pdo->prepare("SELECT notify_bot_token, notify_hook_secret FROM dash_users WHERE id = ?");
    $stmt->execute([$uid]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];
    $token = trim((string)($row['notify_bot_token'] ?? ''));
    $posted = dash_sanitize_bot_token((string)($_POST['notify_bot_token'] ?? ''));
    if ($posted !== '') {
        $token = $posted;
    }
    if ($token === '') {
        echo json_encode(['ok' => 0, 'error' => 'no_bot']);
        exit;
    }
    $secret = (string)($row['notify_hook_secret'] ?? '');
    dash_telegram_api($token, 'deleteWebhook', []);
    $res = dash_telegram_api($token, 'getUpdates', ['limit' => 50, 'timeout' => 0], 12);
    $found = null;
    $updates = $res['result'] ?? [];
    if (is_array($updates)) {
        for ($i = count($updates) - 1; $i >= 0; $i--) {
            $m = $updates[$i]['message'] ?? null;
            if (!is_array($m)) {
                continue;
            }
            $text = trim((string)($m['text'] ?? ''));
            $cmd = strtolower((string)explode(' ', explode('@', $text, 2)[0], 2)[0]);
            if ($cmd !== '/chatid' && $cmd !== '/start') {
                continue;
            }
            if (isset($m['chat']['id'])) {
                $found = (string)$m['chat']['id'];
                break;
            }
        }
    }
    if ($secret !== '') {
        dash_notify_set_webhook($token, $secret);
    }
    if ($found === null) {
        echo json_encode(['ok' => 0, 'error' => 'not_found']);
        exit;
    }
    echo json_encode(['ok' => 1, 'chat_id' => $found]);
    exit;
}
