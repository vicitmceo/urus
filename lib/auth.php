<?php
/**
 * Authentication, user management and access control
 * Auto-extracted from config.php
 */


function init_dash_users_db(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS subscriptions (
            tg_id      INTEGER PRIMARY KEY,
            expires_at TEXT NOT NULL
        )
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS files (
            token     TEXT PRIMARY KEY,
            tg_id     INTEGER NOT NULL,
            file_path TEXT NOT NULL,
            label     TEXT NOT NULL
        )
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role          TEXT NOT NULL DEFAULT 'user',
            tg_id         INTEGER NOT NULL UNIQUE,
            label         TEXT NOT NULL DEFAULT '',
            created_at    TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");

    $count = (int)$pdo->query("SELECT COUNT(*) FROM dash_users")->fetchColumn();
    if ($count === 0 && trim((string)DASHBOARD_PASSWORD) !== '') {
        $tgId = dash_next_tg_id($pdo);
        $stmt = $pdo->prepare("INSERT INTO dash_users (username, password_hash, role, tg_id, label) VALUES (?,?,?,?,?)");
        $stmt->execute([
            'admin',
            password_hash(DASHBOARD_PASSWORD, PASSWORD_DEFAULT),
            'admin',
            $tgId,
            'Administrator',
        ]);
    }

    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_audit (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL DEFAULT 0,
            username   TEXT NOT NULL DEFAULT '',
            action     TEXT NOT NULL,
            details    TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");
    foreach (['notify_chat_id INTEGER NOT NULL DEFAULT 0', 'notify_execute INTEGER NOT NULL DEFAULT 0'] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN allowed_ip TEXT NOT NULL DEFAULT ''"); } catch (Exception $e) {}
    foreach (['totp_secret TEXT NOT NULL DEFAULT \'\'', 'totp_enabled INTEGER NOT NULL DEFAULT 0'] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN look_presets TEXT NOT NULL DEFAULT '[]'"); } catch (Exception $e) {}
    foreach ([
        "notify_bot_token TEXT NOT NULL DEFAULT ''",
        "notify_hook_secret TEXT NOT NULL DEFAULT ''",
    ] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
}


function dash_next_tg_id(PDO $pdo): int {
    $maxDash = (int)$pdo->query("SELECT COALESCE(MAX(tg_id), 899999999) FROM dash_users WHERE tg_id >= 900000000")->fetchColumn();
    $maxFiles = (int)$pdo->query("SELECT COALESCE(MAX(tg_id), 899999999) FROM files WHERE tg_id >= 900000000")->fetchColumn();
    return max(900000000, $maxDash, $maxFiles) + 1;
}


function dash_login(PDO $pdo, string $username, string $password): ?array {
    $auth = dash_authenticate($pdo, $username, $password);
    return $auth['ok'] ? $auth['user'] : null;
}


function dash_authenticate(PDO $pdo, string $username, string $password): array {
    init_dash_users_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_users WHERE username = ? COLLATE NOCASE LIMIT 1");
    $stmt->execute([trim($username)]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$user || !password_verify($password, $user['password_hash'])) {
        return ['ok' => false, 'reason' => 'auth'];
    }
    if (!dash_user_ip_allowed($user)) {
        return ['ok' => false, 'reason' => 'ip', 'client_ip' => get_client_ip()];
    }
    $totpRequired = !empty($user['totp_enabled']) && (string)($user['totp_secret'] ?? '') !== '';
    unset($user['password_hash'], $user['totp_secret']);
    return ['ok' => true, 'user' => $user, 'totp_required' => $totpRequired];
}


function dash_verify_totp_login(PDO $pdo, int $userId, string $code): array {
    init_dash_users_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([$userId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$user || empty($user['totp_enabled']) || (string)($user['totp_secret'] ?? '') === '') {
        return ['ok' => false, 'reason' => 'auth'];
    }
    if (!totp_verify((string)$user['totp_secret'], $code)) {
        return ['ok' => false, 'reason' => 'totp'];
    }
    if (!dash_user_ip_allowed($user)) {
        return ['ok' => false, 'reason' => 'ip', 'client_ip' => get_client_ip()];
    }
    unset($user['password_hash'], $user['totp_secret']);
    return ['ok' => true, 'user' => $user];
}


function dash_user_totp_enabled(PDO $pdo, int $userId): bool {
    $stmt = $pdo->prepare("SELECT totp_enabled, totp_secret FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row && !empty($row['totp_enabled']) && (string)($row['totp_secret'] ?? '') !== '';
}


function dash_user_by_id(PDO $pdo, int $id): ?array {
    init_dash_users_db($pdo);
    $stmt = $pdo->prepare("
        SELECT id, username, role, tg_id, label, created_at, allowed_ip, notify_chat_id, notify_execute, totp_enabled
        FROM dash_users WHERE id = ? LIMIT 1
    ");
    $stmt->execute([$id]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    return $user ?: null;
}


function dash_set_session(array $user): void {
    $_SESSION['dash_user_id'] = (int)$user['id'];
    $_SESSION['dash_role']    = $user['role'];
    $_SESSION['dash_tg_id']   = (int)$user['tg_id'];
    $_SESSION['dash_username']= $user['username'];
}


function dash_clear_session(): void {
    unset(
        $_SESSION['dash_user_id'],
        $_SESSION['dash_role'],
        $_SESSION['dash_tg_id'],
        $_SESSION['dash_username'],
        $_SESSION['dash_2fa_user_id'],
        $_SESSION['dash_2fa_expires'],
        $_SESSION['dash_totp_setup_secret']
    );
}


function dash_set_2fa_pending(int $userId): void {
    $_SESSION['dash_2fa_user_id'] = $userId;
    $_SESSION['dash_2fa_expires'] = time() + 300;
}


function dash_get_2fa_pending(): int {
    $id = (int)($_SESSION['dash_2fa_user_id'] ?? 0);
    $exp = (int)($_SESSION['dash_2fa_expires'] ?? 0);
    if ($id <= 0 || $exp < time()) {
        unset($_SESSION['dash_2fa_user_id'], $_SESSION['dash_2fa_expires']);
        return 0;
    }
    return $id;
}


function dash_clear_2fa_pending(): void {
    unset($_SESSION['dash_2fa_user_id'], $_SESSION['dash_2fa_expires']);
}


function dash_api_user(PDO $pdo): array {
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }
    init_dash_users_db($pdo);
    $id = (int)($_SESSION['dash_user_id'] ?? 0);
    if (!$id) {
        http_response_code(403);
        echo json_encode(['error' => 'Forbidden']);
        exit;
    }
    $user = dash_user_by_id($pdo, $id);
    if (!$user) {
        dash_clear_session();
        http_response_code(403);
        echo json_encode(['error' => 'Forbidden']);
        exit;
    }
    if (!dash_user_ip_allowed($user)) {
        dash_clear_session();
        http_response_code(403);
        echo json_encode(['error' => 'ip_not_allowed']);
        exit;
    }
    session_write_close();
    return $user;
}


function dash_is_admin(array $user): bool {
    return ($user['role'] ?? '') === 'admin';
}


function dash_require_admin(array $user): void {
    if (!dash_is_admin($user)) {
        http_response_code(403);
        echo json_encode(['error' => 'admin only']);
        exit;
    }
}


function dash_user_tokens(PDO $pdo, array $user): ?array {
    if (dash_is_admin($user)) return null;
    $stmt = $pdo->prepare("SELECT token FROM files WHERE tg_id = ?");
    $stmt->execute([(int)$user['tg_id']]);
    return $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
}


function dash_can_access_token(PDO $pdo, array $user, string $token): bool {
    if (dash_is_admin($user)) return true;
    $stmt = $pdo->prepare("SELECT 1 FROM files WHERE token = ? AND tg_id = ? LIMIT 1");
    $stmt->execute([$token, (int)$user['tg_id']]);
    return (bool)$stmt->fetchColumn();
}

function parse_look_presets(?string $raw): array {
    if ($raw === null || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        return [];
    }
    $out = [];
    foreach ($data as $row) {
        if (!is_array($row) || empty($row['id']) || empty($row['name'])) {
            continue;
        }
        $theme = parse_template_theme(json_encode([
            'blur' => $row['blur'] ?? null,
            'overlay' => $row['overlay'] ?? null,
            'accent' => $row['accent'] ?? null,
        ]));
        $out[] = [
            'id' => (string)$row['id'],
            'name' => substr(trim((string)$row['name']), 0, 60),
            'blur' => $theme['blur'],
            'overlay' => $theme['overlay'],
            'accent' => $theme['accent'],
        ];
    }
    return $out;
}


function dash_get_look_presets(PDO $pdo, array $user): array {
    $stmt = $pdo->prepare("SELECT look_presets FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([(int)$user['id']]);
    return parse_look_presets((string)($stmt->fetchColumn() ?: '[]'));
}


function dash_save_look_presets(PDO $pdo, array $user, array $presets): void {
    $clean = parse_look_presets(json_encode($presets, JSON_UNESCAPED_UNICODE));
    $pdo->prepare("UPDATE dash_users SET look_presets = ? WHERE id = ?")
        ->execute([json_encode($clean, JSON_UNESCAPED_UNICODE), (int)$user['id']]);
}


function builtin_look_presets(): array {
    return [
        ['id' => 'builtin_soft', 'name' => 'Soft', 'blur' => 8, 'overlay' => 0.28, 'accent' => '#4285f4', 'builtin' => 1],
        ['id' => 'builtin_glass', 'name' => 'Glass', 'blur' => 18, 'overlay' => 0.4, 'accent' => '#1a73e8', 'builtin' => 1],
        ['id' => 'builtin_heavy', 'name' => 'Heavy', 'blur' => 28, 'overlay' => 0.72, 'accent' => '#111111', 'builtin' => 1],
        ['id' => 'builtin_ms', 'name' => 'Microsoft', 'blur' => 10, 'overlay' => 0.35, 'accent' => '#0078d4', 'builtin' => 1],
        ['id' => 'builtin_cf', 'name' => 'Cloudflare', 'blur' => 12, 'overlay' => 0.45, 'accent' => '#f6821f', 'builtin' => 1],
        ['id' => 'builtin_dg', 'name' => 'DDoS-Guard', 'blur' => 12, 'overlay' => 0.5, 'accent' => '#00a86b', 'builtin' => 1],
    ];
}


function dash_grant_subscription(PDO $pdo, int $tg_id, int $days): string {
    $stmt = $pdo->prepare("SELECT expires_at FROM subscriptions WHERE tg_id = ?");
    $stmt->execute([$tg_id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    $base = ($row && strtotime($row['expires_at']) > time())
        ? strtotime($row['expires_at'])
        : time();
    $expires = date('Y-m-d H:i:s', $base + ($days * 86400));
    $pdo->prepare("
        INSERT INTO subscriptions (tg_id, expires_at) VALUES (?,?)
        ON CONFLICT(tg_id) DO UPDATE SET expires_at = excluded.expires_at
    ")->execute([$tg_id, $expires]);
    return $expires;
}


function dash_create_user(PDO $pdo, string $username, string $password, string $label = '', int $subDays = 0, string $allowedIp = ''): array {
    $username = preg_replace('/[^a-zA-Z0-9_\-]/', '', trim($username));
    if (strlen($username) < 3) {
        throw new InvalidArgumentException('username too short');
    }
    if (strlen($password) < 4) {
        throw new InvalidArgumentException('password too short');
    }
    $allowedIp = trim($allowedIp);
    if ($allowedIp !== '' && !filter_var($allowedIp, FILTER_VALIDATE_IP)) {
        throw new InvalidArgumentException('invalid ip');
    }
    $tgId = dash_next_tg_id($pdo);
    $stmt = $pdo->prepare("INSERT INTO dash_users (username, password_hash, role, tg_id, label, allowed_ip) VALUES (?,?,?,?,?,?)");
    $stmt->execute([
        $username,
        password_hash($password, PASSWORD_DEFAULT),
        'user',
        $tgId,
        $label !== '' ? $label : $username,
        $allowedIp,
    ]);
    $user = dash_user_by_id($pdo, (int)$pdo->lastInsertId());
    if ($subDays > 0) {
        dash_grant_subscription($pdo, $tgId, $subDays);
    }
    return $user;
}


function dash_set_allowed_ip(PDO $pdo, int $userId, string $ip): bool {
    $ip = trim($ip);
    if ($ip !== '' && !filter_var($ip, FILTER_VALIDATE_IP)) {
        throw new InvalidArgumentException('invalid ip');
    }
    $stmt = $pdo->prepare("UPDATE dash_users SET allowed_ip = ? WHERE id = ?");
    $stmt->execute([$ip, $userId]);
    return $stmt->rowCount() > 0;
}


function dash_change_password(PDO $pdo, int $userId, string $oldPass, string $newPass): bool {
    if (strlen($newPass) < 4) {
        throw new InvalidArgumentException('password too short');
    }
    $stmt = $pdo->prepare("SELECT password_hash FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([$userId]);
    $hash = $stmt->fetchColumn();
    if (!$hash || !password_verify($oldPass, $hash)) {
        return false;
    }
    $pdo->prepare("UPDATE dash_users SET password_hash = ? WHERE id = ?")
        ->execute([password_hash($newPass, PASSWORD_DEFAULT), $userId]);
    return true;
}


function dash_reset_password(PDO $pdo, int $targetId, string $newPass): bool {
    if (strlen($newPass) < 4) {
        throw new InvalidArgumentException('password too short');
    }
    $stmt = $pdo->prepare("UPDATE dash_users SET password_hash = ? WHERE id = ?");
    $stmt->execute([password_hash($newPass, PASSWORD_DEFAULT), $targetId]);
    return $stmt->rowCount() > 0;
}


function dash_audit(PDO $pdo, array $user, string $action, string $details = ''): void {
    init_dash_users_db($pdo);
    $pdo->prepare("INSERT INTO dash_audit (user_id, username, action, details) VALUES (?,?,?,?)")
        ->execute([(int)$user['id'], $user['username'] ?? '', $action, $details]);
}


function dash_parse_period(?string $period = null, ?string $from = null, ?string $to = null): array {
    $period = $period ?? '14';
    $col = 'created_at';

    if ($period === 'custom' && $from && $to) {
        $f = preg_match('/^\d{4}-\d{2}-\d{2}$/', $from) ? $from . ' 00:00:00' : null;
        $t = preg_match('/^\d{4}-\d{2}-\d{2}$/', $to)   ? $to   . ' 23:59:59' : null;
        if ($f && $t) {
            return [
                'sql'    => " AND {$col} >= ? AND {$col} <= ?",
                'params' => [$f, $t],
                'label'  => $from . ' — ' . $to,
                'days'   => max(1, (int)ceil((strtotime($t) - strtotime($f)) / 86400)),
            ];
        }
    }

    $labelKey = [
        'today' => 'period_today',
        '7'     => 'period_7',
        '14'    => 'period_14',
        '30'    => 'period_30',
        '90'    => 'period_90',
        'all'   => 'period_all',
    ];
    $daysMap = [
        'today' => 0,
        '7'     => 7,
        '14'    => 14,
        '30'    => 30,
        '90'    => 90,
        'all'   => -1,
    ];
    $days = $daysMap[$period] ?? 14;
    if (isset($labelKey[$period]) && function_exists('dash_t')) {
        $label = dash_t($labelKey[$period]);
    } elseif (function_exists('dash_t')) {
        $label = dash_t('chart_period_days', ['n' => $days]);
    } else {
        $label = $days . ' дней';
    }

    if ($days < 0) {
        return ['sql' => '', 'params' => [], 'label' => $label, 'days' => 14];
    }
    if ($days === 0) {
        return [
            'sql'    => " AND {$col} >= datetime('now','start of day')",
            'params' => [],
            'label'  => $label,
            'days'   => 1,
        ];
    }
    return [
        'sql'    => " AND {$col} >= date('now', ?)",
        'params' => ['-' . $days . ' days'],
        'label'  => $label,
        'days'   => $days,
    ];
}


function dash_telegram_send(int $chatId, string $text): void {
    if (!$chatId || !TELEGRAM_BOT_TOKEN) return;
    $url = 'https://api.telegram.org/bot' . TELEGRAM_BOT_TOKEN . '/sendMessage';
    $payload = http_build_query([
        'chat_id'    => $chatId,
        'text'       => $text,
        'parse_mode' => 'HTML',
    ]);
    $ctx = stream_context_create(['http' => [
        'method'  => 'POST',
        'header'  => "Content-Type: application/x-www-form-urlencoded\r\n",
        'content' => $payload,
        'timeout' => 3,
    ]]);
    @file_get_contents($url, false, $ctx);
}


function dash_notify_execute(PDO $pdo, string $token, string $ip, string $event): void {
    if ($event !== 'execute') return;

    $stmt = $pdo->prepare("
        SELECT f.label, f.stream_path, d.notify_chat_id, d.notify_execute, d.username, f.tg_id
        FROM files f
        LEFT JOIN dash_users d ON d.tg_id = f.tg_id
        WHERE f.token = ? LIMIT 1
    ");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) return;

    $label = $row['label'] ?: substr($token, 0, 12);
    $path  = $row['stream_path'] ? '/' . $row['stream_path'] . '/api' : '';
    $msg   = "⚡ <b>Execute</b>\n"
           . "Файл: {$label}\n"
           . "IP: <code>{$ip}</code>"
           . ($path ? "\nПоток: {$path}" : '');

    if ((int)($row['notify_execute'] ?? 0) && (int)($row['notify_chat_id'] ?? 0)) {
        dash_telegram_send((int)$row['notify_chat_id'], $msg);
    }
    if (TELEGRAM_ADMIN_CHAT) {
        $owner = $row['username'] ?? ('tg:' . $row['tg_id']);
        dash_telegram_send((int)TELEGRAM_ADMIN_CHAT, $msg . "\nКлиент: {$owner}");
    }
}


function dash_scope_sql(PDO $pdo, array $user, string $tokenColumn = 'token'): array {
    $tokens = dash_user_tokens($pdo, $user);
    if ($tokens === null) {
        return ['sql' => '', 'params' => []];
    }
    if (!$tokens) {
        return ['sql' => ' AND 1=0', 'params' => []];
    }
    $ph = implode(',', array_fill(0, count($tokens), '?'));
    return ['sql' => " AND {$tokenColumn} IN ({$ph})", 'params' => $tokens];
}


function dash_proxy_ips(): array {
    if (!defined('DASH_PROXY_IPS')) {
        return [];
    }
    $raw = trim(DASH_PROXY_IPS);
    if ($raw === '' || $raw === '*') {
        return [];
    }
    return array_values(array_filter(array_map('trim', explode(',', $raw))));
}


function dash_enforce_proxy_access(): void {
    $allowed = dash_proxy_ips();
    if (!$allowed) {
        return;
    }
    $remote = get_direct_remote_addr();
    foreach ($allowed as $ip) {
        if ($ip === $remote) {
            return;
        }
    }
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    exit('Forbidden');
}


function dash_user_ip_allowed(array $user): bool {
    $rule = trim($user['allowed_ip'] ?? '');
    if ($rule === '' || $rule === '*') {
        return true;
    }
    if (!filter_var($rule, FILTER_VALIDATE_IP)) {
        return false;
    }
    $client = get_client_ip();
    return $client !== '' && $client === $rule;
}

