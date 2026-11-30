<?php
// dash. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function dash_grant_bot_subscription(PDO $pdo, int $tg_id, int $days): string {
    $stmt = $pdo->prepare("SELECT expires_at FROM bot_subscriptions WHERE tg_id = ?");
    $stmt->execute([$tg_id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    $base = ($row && strtotime((string)($row['expires_at'] ?? '')) > time())
        ? strtotime((string)$row['expires_at'])
        : time();
    $expires = date('Y-m-d H:i:s', $base + ($days * 86400));
    $pdo->prepare("
        INSERT INTO bot_subscriptions (tg_id, expires_at) VALUES (?,?)
        ON CONFLICT(tg_id) DO UPDATE SET expires_at = excluded.expires_at
    ")->execute([$tg_id, $expires]);
    return $expires;
}



function dash_can_access_bot(PDO $pdo, array $user, string $token): bool {
    if (dash_is_admin($user)) {
        return true;
    }
    $st = $pdo->prepare("SELECT 1 FROM bots WHERE token = ? AND tg_id = ? LIMIT 1");
    $st->execute([$token, (int)$user['tg_id']]);
    return (bool)$st->fetchColumn();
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
    $username = trim($username);
    $user = null;
    try {
        $stmt = $pdo->prepare("SELECT * FROM dash_users WHERE LOWER(username) = LOWER(?) LIMIT 1");
        $stmt->execute([$username]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    } catch (Throwable $e) {
        cfmd_log('auth', 'username lookup failed', $e);
        try {
            $stmt = $pdo->prepare("SELECT * FROM dash_users WHERE username = ? LIMIT 1");
            $stmt->execute([$username]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
        } catch (Throwable $e2) {
            cfmd_log('auth', 'username lookup retry failed', $e2);
            return ['ok' => false, 'reason' => 'auth'];
        }
    }
    $hash = (string)($user['password_hash'] ?? '');
    if (dash_login_throttled()) {
        usleep(350000);
        return ['ok' => false, 'reason' => 'auth'];
    }
    if (!$user || $hash === '' || !password_verify($password, $hash)) {
        dash_login_fail();
        return ['ok' => false, 'reason' => 'auth'];
    }
    if (!dash_user_ip_allowed($user)) {
        dash_login_fail();
        return ['ok' => false, 'reason' => 'ip', 'client_ip' => get_client_ip()];
    }
    $totpRequired = !empty($user['totp_enabled']) && (string)($user['totp_secret'] ?? '') !== '';
    unset($user['password_hash'], $user['totp_secret']);
    if (!$totpRequired) {
        dash_login_ok();
    }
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
    if (dash_login_throttled()) {
        usleep(350000);
        return ['ok' => false, 'reason' => 'totp'];
    }
    if (!totp_verify((string)$user['totp_secret'], $code)) {
        dash_login_fail();
        return ['ok' => false, 'reason' => 'totp'];
    }
    if (!dash_user_ip_allowed($user)) {
        dash_login_fail();
        return ['ok' => false, 'reason' => 'ip', 'client_ip' => get_client_ip()];
    }
    unset($user['password_hash'], $user['totp_secret']);
    dash_login_ok();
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
    try {
        $stmt = $pdo->prepare("SELECT * FROM dash_users WHERE id = ? LIMIT 1");
    $stmt->execute([$id]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$user) {
            return null;
        }
        unset($user['password_hash'], $user['totp_secret']);
        return $user;
    } catch (Throwable $e) {
        cfmd_log('auth', 'dash_user_by_id failed', $e);
        throw $e;
    }
}



function dash_set_session(array $user): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_regenerate_id(true);
    }
    $_SESSION['dash_user_id'] = (int)$user['id'];
    $_SESSION['dash_role']    = $user['role'];
    $_SESSION['dash_tg_id']   = (int)$user['tg_id'];
    $_SESSION['dash_username']= $user['username'];
    $_SESSION['dash_bind_host'] = panel_request_host();
}



function dash_clear_session(): void {
    unset(
        $_SESSION['dash_user_id'],
        $_SESSION['dash_role'],
        $_SESSION['dash_tg_id'],
        $_SESSION['dash_username'],
        $_SESSION['dash_2fa_user_id'],
        $_SESSION['dash_2fa_expires'],
        $_SESSION['dash_totp_setup_secret'],
        $_SESSION['dash_bind_host']
    );
}



function dash_session_bind_check(): void {
    $host = panel_request_host();
    $bound = (string)($_SESSION['dash_bind_host'] ?? '');
    if ($bound !== '' && !hash_equals($bound, $host)) {
        dash_clear_session();
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
    }
    $_SESSION['dash_bind_host'] = $host;
}



function dash_csrf_token(): string {
    $tok = (string)($_SESSION['dash_csrf'] ?? '');
    if ($tok === '' || strlen($tok) < 16) {
        $_SESSION['dash_csrf'] = bin2hex(random_bytes(16));
        $tok = $_SESSION['dash_csrf'];
    }
    return $tok;
}



function dash_csrf_ok(?string $got): bool {
    $want = (string)($_SESSION['dash_csrf'] ?? '');
    return $want !== '' && is_string($got) && hash_equals($want, $got);
}



function dash_login_rl_file(string $ip): string {
    $dir = CFMD_ROOT . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.dash_login_rl';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir . DIRECTORY_SEPARATOR . hash('sha256', $ip) . '.json';
}



function dash_login_throttled(): bool {
    $ip = get_direct_remote_addr();
    if ($ip === '' || bot_is_loopback_addr($ip)) {
        return false;
    }
    $f = dash_login_rl_file($ip);
    if (!is_file($f)) {
        return false;
    }
    $j = json_decode((string)@file_get_contents($f), true);
    if (!is_array($j)) {
        return false;
    }
    if ((int)($j['lock'] ?? 0) > time()) {
        return true;
    }
    $n = (int)($j['n'] ?? 0);
    $from = (int)($j['t'] ?? 0);
    return $n >= 8 && (time() - $from) < 900;
}



function dash_login_fail(): void {
    $ip = get_direct_remote_addr();
    if ($ip === '' || bot_is_loopback_addr($ip)) {
        return;
    }
    $f = dash_login_rl_file($ip);
    $j = is_file($f) ? (json_decode((string)@file_get_contents($f), true) ?: []) : [];
    $from = (int)($j['t'] ?? 0);
    $n = (int)($j['n'] ?? 0);
    if ($from < time() - 900) {
        $n = 0;
        $from = time();
    }
    $n++;
    @file_put_contents($f, json_encode([
        'n' => $n,
        't' => $from,
        'lock' => $n >= 8 ? time() + 900 : 0,
    ]), LOCK_EX);
}



function dash_login_ok(): void {
    $ip = get_direct_remote_addr();
    if ($ip === '') {
        return;
    }
    $f = dash_login_rl_file($ip);
    if (is_file($f)) {
        @unlink($f);
    }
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
        dash_boot_session();
    }
    $id = (int)($_SESSION['dash_user_id'] ?? 0);
    session_write_close();
    if (!$id) {
        http_response_code(403);
        echo json_encode(['error' => 'Forbidden']);
        exit;
    }
    $user = dash_user_by_id($pdo, $id);
    if (!$user) {
        http_response_code(403);
        echo json_encode(['error' => 'Forbidden']);
        exit;
    }
    if (!dash_user_ip_allowed($user)) {
        http_response_code(403);
        echo json_encode(['error' => 'ip_not_allowed']);
        exit;
    }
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



function dash_can_use_template(PDO $pdo, array $user, int $tplId): bool {
    if ($tplId <= 0) {
        return false;
    }
    $stmt = $pdo->prepare("SELECT owner_tg_id FROM templates WHERE id = ? LIMIT 1");
    $stmt->execute([$tplId]);
    $owner = $stmt->fetchColumn();
    if ($owner === false) {
        return false;
    }
    if ($owner === null || $owner === '') {
        return true; // пресет
    }
    if (dash_is_admin($user)) {
        return true;
    }
    return (int)$owner === (int)$user['tg_id'];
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



function dash_plan_to_days(string $plan): int {
    static $map = ['day' => 1, 'week' => 7, '2weeks' => 14, 'month' => 30, '3months' => 90];
    $plan = trim($plan);
    if ($plan === '') {
        return 0;
    }
    if (isset($map[$plan])) {
        return $map[$plan];
    }
    $n = (int)$plan;
    return ($n >= 1 && $n <= 9999) ? $n : 0;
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
            'sql'    => db_is_mysql()
                ? " AND {$col} >= DATE_FORMAT(NOW(),'%Y-%m-%d 00:00:00')"
                : " AND {$col} >= datetime('now','start of day')",
            'params' => [],
            'label'  => $label,
            'days'   => 1,
        ];
    }
    if (db_is_mysql()) {
    return [
            'sql'    => " AND {$col} >= DATE_SUB(NOW(), INTERVAL " . (int)$days . " DAY)",
            'params' => [],
            'label'  => $label,
            'days'   => $days,
        ];
    }
    return [
        'sql'    => " AND {$col} >= date('now', ?)",
        'params' => ['-' . $days . ' days'],
        'label'  => $label,
        'days'   => $days,
    ];
}



function dash_sanitize_bot_token(string $token): string {
    $token = trim($token);
    if (!preg_match('/^\d{5,16}:[A-Za-z0-9_-]{30,80}$/', $token)) {
        return '';
    }
    return $token;
}



function dash_mask_bot_token(string $token): string {
    $token = trim($token);
    if ($token === '') {
        return '';
    }
    $id = explode(':', $token, 2)[0];
    return $id . ':••••••••';
}



function dash_telegram_api(string $token, string $method, array $params = [], int $timeout = 8): ?array {
    $token = trim($token);
    if ($token === '' || !preg_match('/^[A-Za-z0-9_]+$/', $method)) {
        return null;
    }
    $url = 'https://api.telegram.org/bot' . $token . '/' . $method;
    $body = json_encode($params, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $raw = false;
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => $body,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => $timeout,
            CURLOPT_CONNECTTIMEOUT => min(8, $timeout),
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $raw = curl_exec($ch);
    }
    if ($raw === false || $raw === null || $raw === '') {
    $ctx = stream_context_create(['http' => [
        'method'  => 'POST',
            'header'  => "Content-Type: application/json\r\n",
            'content' => $body,
            'timeout' => $timeout,
            'ignore_errors' => true,
        ]]);
        $raw = @file_get_contents($url, false, $ctx);
    }
    if ($raw === false || $raw === '') {
        return null;
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : null;
}



function dash_telegram_send($chatId, string $text, string $botToken = ''): bool {
    return dash_telegram_send_ex($chatId, $text, $botToken) !== null;
}



/** @return array{ok:int,message_id:int,chat_id:string}|null */
function dash_telegram_send_ex($chatId, string $text, string $botToken = ''): ?array {
    $token = trim($botToken) !== '' ? trim($botToken) : (string)TELEGRAM_BOT_TOKEN;
    $chat = trim((string)$chatId);
    if ($chat === '' || $chat === '0' || $token === '') {
        return null;
    }
    $res = dash_telegram_api($token, 'sendMessage', [
        'chat_id'    => $chat,
        'text'       => $text,
        'parse_mode' => 'HTML',
    ]);
    if (empty($res['ok'])) {
        return null;
    }
    $mid = (int)($res['result']['message_id'] ?? 0);
    $cid = (string)($res['result']['chat']['id'] ?? $chat);
    return ['ok' => 1, 'message_id' => $mid, 'chat_id' => $cid];
}



function dash_telegram_edit($chatId, int $messageId, string $text, string $botToken = ''): bool {
    $token = trim($botToken) !== '' ? trim($botToken) : (string)TELEGRAM_BOT_TOKEN;
    $chat = trim((string)$chatId);
    if ($chat === '' || $chat === '0' || $token === '' || $messageId < 1) {
        return false;
    }
    $res = dash_telegram_api($token, 'editMessageText', [
        'chat_id'    => $chat,
        'message_id' => $messageId,
        'text'       => $text,
        'parse_mode' => 'HTML',
    ]);
    if (!empty($res['ok'])) {
        return true;
    }
    $desc = strtolower((string)($res['description'] ?? ''));
    return str_contains($desc, 'not modified');
}



/** Chat ID для admin-audit (create/grant). Settings override → TELEGRAM_AUDIT_CHAT. */
function dash_admin_audit_chat_id(?PDO $pdo = null): string {
    try {
        $pdo = $pdo ?? open_stats_pdo(false);
        $meta = trim(dash_meta_get($pdo, 'admin_audit_chat_id'));
        if ($meta !== '' && $meta !== '0') {
            return $meta;
        }
    } catch (Throwable $e) {}
    if (defined('TELEGRAM_AUDIT_CHAT') && (string)TELEGRAM_AUDIT_CHAT !== '' && (string)TELEGRAM_AUDIT_CHAT !== '0') {
        return (string)TELEGRAM_AUDIT_CHAT;
    }
    return '';
}



function dash_admin_audit_chat_set(PDO $pdo, string $chatId): string {
    $chat = trim($chatId);
    if ($chat === '' || $chat === '0') {
        dash_meta_set($pdo, 'admin_audit_chat_id', '');
        return '';
    }
    if (!preg_match('/^-?\d{5,20}$/', $chat)) {
        throw new InvalidArgumentException('invalid chat id');
    }
    dash_meta_set($pdo, 'admin_audit_chat_id', $chat);
    return $chat;
}



/** Сообщение только в один audit-чат (не в личные execute-чаты юзеров). */
function dash_notify_admin_audit(?PDO $pdo, string $text): bool {
    try {
        $pdo = $pdo ?? open_stats_pdo(false);
    } catch (Throwable $e) {
        return false;
    }
    $chat = dash_admin_audit_chat_id($pdo);
    if ($chat === '') {
        return false;
    }
    $token = (string)TELEGRAM_BOT_TOKEN;
    if ($token === '') {
        return false;
    }
    return dash_telegram_send($chat, $text, $token);
}



function dash_notify_user_created(PDO $pdo, array $admin, string $username, int $subDays, int $botDays = 0): void {
    $adminName = htmlspecialchars((string)($admin['username'] ?? 'admin'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $userName = htmlspecialchars($username, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $lines = [
        "👤 <b>New user</b>",
        "Admin: <code>{$adminName}</code>",
        "User: <code>{$userName}</code>",
        "Days: <b>" . max(0, $subDays) . "</b>",
    ];
    if ($botDays > 0) {
        $lines[] = "Bot days: <b>{$botDays}</b>";
    }
    dash_notify_admin_audit($pdo, implode("\n", $lines));
}



function dash_notify_grant_sub(PDO $pdo, array $admin, string $username, int $days, string $expiresAt = '', string $kind = 'panel'): void {
    $adminName = htmlspecialchars((string)($admin['username'] ?? 'admin'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $userName = htmlspecialchars($username, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $title = $kind === 'bot' ? 'Grant bot sub' : 'Grant sub';
    $lines = [
        "➕ <b>{$title}</b>",
        "Admin: <code>{$adminName}</code>",
        "User: <code>{$userName}</code>",
        "Days: <b>" . max(0, $days) . "</b>",
    ];
    if ($expiresAt !== '') {
        $exp = htmlspecialchars(substr($expiresAt, 0, 19), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $lines[] = "Until: <code>{$exp}</code>";
    }
    dash_notify_admin_audit($pdo, implode("\n", $lines));
}



function dash_notify_handle_update(PDO $pdo, int $userId, string $botToken, array $update): void {
    $msg = $update['message'] ?? $update['edited_message'] ?? null;
    if (!is_array($msg)) {
        return;
    }
    $text = trim((string)($msg['text'] ?? ''));
    $chat = is_array($msg['chat'] ?? null) ? $msg['chat'] : [];
    $chatId = $chat['id'] ?? null;
    if ($chatId === null || $text === '') {
        return;
    }
    $cmd = strtolower((string)explode(' ', explode('@', $text, 2)[0], 2)[0]);
    if ($cmd !== '/chatid' && $cmd !== '/start') {
        return;
    }
    $type = (string)($chat['type'] ?? '');
    $title = (string)($chat['title'] ?? $chat['username'] ?? $chat['first_name'] ?? '');
    $title = htmlspecialchars($title, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $typeSafe = htmlspecialchars($type, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $chatStr = (string)$chatId;
    $isPanel = $userId <= 0;

    if ($cmd === '/start') {
        if ($isPanel) {
            $reply = "icarus panel bot.\n"
                . "• <b>Execute</b> — each user sets THEIR bot in Settings → Telegram.\n"
                . "• <b>Audit</b> (create/grant) — add me to a channel/group and send /chatid.\n\n"
                . "This chat: <code>{$chatStr}</code>";
        } else {
            $reply = "icarus execute notify bot.\n"
                . "Send /chatid — I'll reply with the id and save it to your Settings.\n\n"
                . "This chat: <code>{$chatStr}</code>";
        }
    } else {
        $reply = "chat_id: <code>{$chatStr}</code>\n"
            . "type: <code>{$typeSafe}</code>";
        if ($title !== '') {
            $reply .= "\n{$title}";
        }
        if ($isPanel) {
            $reply .= "\n\nSaved as <b>Audit chat</b> (create user / grant_sub).";
            if (preg_match('/^-?\d{5,20}$/', $chatStr)) {
                try {
                    dash_admin_audit_chat_set($pdo, $chatStr);
                } catch (Throwable $e) {
                    cfmd_log('notify', 'admin_audit_chat_id update failed', $e);
                }
            }
        } else {
            $reply .= "\n\nSaved to the panel. Enable “notify on execute”.";
            if ($userId > 0 && preg_match('/^-?\d{5,20}$/', $chatStr)) {
                try {
                    $pdo->prepare("UPDATE dash_users SET notify_chat_id = ? WHERE id = ?")->execute([$chatStr, $userId]);
                } catch (Exception $e) {
                    cfmd_log('notify', 'notify_chat_id update failed', $e);
                }
            }
        }
    }
    dash_telegram_send($chatStr, $reply, $botToken);
}



function dash_notify_lock_path(): string {
    $dir = CFMD_ROOT . '/storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir . '/notify_bots.lock';
}



function dash_ensure_notify_poller(): void {
    static $tried = false;
    if ($tried) {
        return;
    }
    $tried = true;
    try {
        $lockPath = dash_notify_lock_path();
        // На Windows start /B плодит дубли → 409 Conflict. Poller запускай вручную:
        //   php cron/notify_bots.php
        if (PHP_OS_FAMILY === 'Windows') {
            return;
        }
        $fh = @fopen($lockPath, 'c+');
        if (!$fh) {
            return;
        }
        $got = @flock($fh, LOCK_EX | LOCK_NB);
        if ($got) {
            @flock($fh, LOCK_UN);
        }
        fclose($fh);
        if (!$got) {
            return;
        }
        spawn_background_php(CFMD_ROOT . '/cron/notify_bots.php');
    } catch (Throwable $e) {
        cfmd_log('notify', 'dash_ensure_notify_poller failed', $e);
    }
}



function dash_notify_set_webhook(string $botToken, string $secret): bool {
    return false;
}



function dash_ensure_user_extra_columns(?PDO $pdo = null): void {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    try {
        $pdo = $pdo ?? open_stats_pdo(false);
        $mysql = function_exists('db_is_mysql') && (db_is_mysql() || !empty($pdo->useMysqlSql));
        $cols = $mysql
            ? [
                'notify_fields'    => 'TEXT NULL',
                'bridge_proxy_ips' => "TEXT NOT NULL DEFAULT '[]'",
                'bridge_install_token' => "VARCHAR(64) NOT NULL DEFAULT ''",
            ]
            : [
                'notify_fields'    => "TEXT NOT NULL DEFAULT ''",
                'bridge_proxy_ips' => "TEXT NOT NULL DEFAULT '[]'",
                'bridge_install_token' => "VARCHAR(64) NOT NULL DEFAULT ''",
            ];
        foreach ($cols as $name => $def) {
            try {
                $pdo->exec($mysql
                    ? "ALTER TABLE dash_users ADD COLUMN `{$name}` {$def}"
                    : "ALTER TABLE dash_users ADD COLUMN {$name} {$def}");
            } catch (Throwable $e) {
            }
        }
    } catch (Throwable $e) {
    }
}



function dash_ensure_notify_fields_column(?PDO $pdo = null): void {
    dash_ensure_user_extra_columns($pdo);
}



function dash_notify_fields_defaults(): array {
    return [
        'file'      => 1,
        'ip'        => 1,
        'stream'    => 1,
        'geo'       => 0,
        'os'        => 0,
        'result'    => 1,
        'wait'      => 0,
        'live'      => 1,
        'stage_cmd' => 1,
        'stage_dl'  => 1,
        'stage_run' => 1,
    ];
}



/** @return array{file:int,ip:int,stream:int,geo:int,os:int,result:int,wait:int,live:int,stage_cmd:int,stage_dl:int,stage_run:int} */
function dash_notify_fields_parse($raw): array {
    $out = dash_notify_fields_defaults();
    if (is_array($raw)) {
        $data = $raw;
    } else {
        $raw = trim((string)$raw);
        if ($raw === '') {
            return $out;
        }
        $data = json_decode($raw, true);
        if (!is_array($data)) {
            return $out;
        }
    }
    foreach ($out as $k => $_) {
        if (array_key_exists($k, $data)) {
            $out[$k] = !empty($data[$k]) ? 1 : 0;
        }
    }
    if (array_key_exists('result', $data ?? []) && !array_key_exists('stage_run', $data ?? [])) {
        $out['stage_run'] = $out['result'];
    }
    if (array_key_exists('stage_run', $data ?? [])) {
        $out['result'] = $out['stage_run'];
    }
    if (!array_key_exists('live', $data)) {
        $out['live'] = 1;
        $out['wait'] = 0;
    }
    return $out;
}



function dash_notify_fields_encode(array $fields): string {
    return json_encode(dash_notify_fields_parse($fields), JSON_UNESCAPED_UNICODE);
}



function dash_notify_result_label(string $event, string $reason = ''): string {
    if ($event === 'launch_ok') {
        return '✅ launched';
    }
    if ($event === 'launch_fail') {
        $reason = function_exists('stats_launch_reason_normalize')
            ? stats_launch_reason_normalize($reason)
            : strtolower(trim($reason));
        if ($reason === 'download') {
            return '❌ download failed';
        }
        if ($reason === 'msi') {
            return '❌ MSI error';
        }
        if ($reason === 'run') {
            return '❌ did not start';
        }
        return '❌ fail' . ($reason !== '' ? (': ' . $reason) : '');
    }
    return '⏳ no launch signal';
}



function dash_notify_wait_ips(PDO $pdo, string $token, string $ip, string $cut): array {
    $ips = stats_ip_aliases($ip);
    try {
        $st = $pdo->prepare("
            SELECT DISTINCT ip FROM stats
            WHERE token = ? AND event IN ('execute','download') AND created_at >= ?
        ");
        $st->execute([$token, $cut]);
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) ?: [] as $other) {
            $other = trim((string)$other);
            if ($other === '') {
                continue;
            }
            foreach (stats_ip_aliases($other) as $alias) {
                $ips[] = $alias;
            }
        }
    } catch (Throwable $e) {
    }
    return array_values(array_unique(array_filter($ips)));
}



function dash_notify_wait_launch(PDO $pdo, string $token, string $ip, int $timeoutSec = 180): ?array {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    $ip = substr(trim($ip), 0, 64);
    if ($token === '' || $ip === '' || $timeoutSec < 1) {
        return null;
    }
    $deadline = time() + $timeoutSec;
    $cut = stats_db_since($pdo, 300);
    $ips = dash_notify_wait_ips($pdo, $token, $ip, $cut);
    if (!$ips) {
        $ips = [$ip];
    }
    $ph = implode(',', array_fill(0, count($ips), '?'));
    while (true) {
        try {
            ensure_stats_launch_reason($pdo);
            $st = $pdo->prepare("
                SELECT event, COALESCE(launch_reason,'') AS reason
                FROM stats
                WHERE token = ? AND event IN ('launch_ok','launch_fail')
                  AND created_at >= ?
                  AND ip IN ({$ph})
                ORDER BY id DESC
                LIMIT 1
            ");
            $st->execute(array_merge([$token, $cut], $ips));
            $row = $st->fetch(PDO::FETCH_ASSOC);
            if ($row) {
                return [
                    'event'  => (string)$row['event'],
                    'reason' => (string)$row['reason'],
                ];
            }
        } catch (Throwable $e) {
            // keep waiting
        }
        if (time() >= $deadline) {
            try {
                $st = $pdo->prepare("
                    SELECT event, COALESCE(launch_reason,'') AS reason
                    FROM stats
                    WHERE token = ? AND event IN ('launch_ok','launch_fail')
                      AND created_at >= ?
                    ORDER BY id DESC
                    LIMIT 1
                ");
                $st->execute([$token, $cut]);
                $row = $st->fetch(PDO::FETCH_ASSOC);
                if ($row) {
                    return [
                        'event'  => (string)$row['event'],
                        'reason' => (string)$row['reason'],
                    ];
                }
            } catch (Throwable $e) {
            }
            return null;
        }
        usleep(1500000);
    }
}



/** Geo/OS snapshot for notify (best-effort). */
function dash_notify_context(PDO $pdo, string $token, string $ip): array {
    $out = ['country' => '', 'city' => '', 'os' => '', 'domain' => ''];
    try {
        $st = $pdo->prepare("
            SELECT country, city, os, domain
            FROM stats
            WHERE token = ? AND ip = ?
            ORDER BY id DESC
            LIMIT 1
        ");
        $st->execute([$token, $ip]);
        $row = $st->fetch(PDO::FETCH_ASSOC) ?: [];
        $out['country'] = trim((string)($row['country'] ?? ''));
        $out['city'] = trim((string)($row['city'] ?? ''));
        $out['os'] = trim((string)($row['os'] ?? ''));
        $out['domain'] = trim((string)($row['domain'] ?? ''));
    } catch (Throwable $e) {}
    return $out;
}



function dash_notify_stage_download_label($state): string {
    if ($state === true) {
        return '✅ arrived';
    }
    if ($state === false) {
        return '❌ download failed';
    }
    return '⏳ downloading';
}



function dash_notify_stage_launch_label(?array $launch): string {
    if (!$launch) {
        return '⏳ waiting';
    }
    $ev = (string)($launch['event'] ?? '');
    if ($ev === '') {
        return '⏳ no signal';
    }
    return dash_notify_result_label($ev, (string)($launch['reason'] ?? ''));
}



/** @return array{cmd:bool,download:?bool,launch:?array} */
function dash_notify_progress_normalize(?array $launch, array $progress = []): array {
    $cmd = array_key_exists('cmd', $progress) ? !empty($progress['cmd']) : true;
    $dl = array_key_exists('download', $progress) ? $progress['download'] : null;
    if ($dl !== null) {
        $dl = (bool)$dl;
    }
    $ln = array_key_exists('launch', $progress) ? $progress['launch'] : $launch;
    if (is_array($ln)) {
        $ev = (string)($ln['event'] ?? '');
        $reason = function_exists('stats_launch_reason_normalize')
            ? stats_launch_reason_normalize((string)($ln['reason'] ?? ''))
            : strtolower(trim((string)($ln['reason'] ?? '')));
        $ln['reason'] = $reason;
        if ($ev === 'launch_ok' && $dl === null) {
            $dl = true;
        } elseif ($ev === 'launch_fail') {
            if ($reason === 'download') {
                $dl = false;
            } elseif ($dl === null) {
                $dl = true;
            }
        }
    } else {
        $ln = null;
    }
    return ['cmd' => $cmd, 'download' => $dl, 'launch' => $ln];
}



function dash_notify_build_message(array $row, string $ip, array $fields, ?array $launch, array $ctx = [], array $progress = []): string {
    $label = htmlspecialchars((string)($row['label'] ?: substr((string)($row['token'] ?? ''), 0, 12)), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $streamRaw = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($row['stream_path'] ?? ''));
    $path = $streamRaw !== '' ? '/' . $streamRaw . '/api' : '';
    $ipSafe = htmlspecialchars($ip, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $p = dash_notify_progress_normalize($launch, $progress);
    $ln = $p['launch'];
    $ev = is_array($ln) ? (string)($ln['event'] ?? '') : '';

    $showCmd = !empty($fields['stage_cmd']);
    $showDl = !empty($fields['stage_dl']);
    $showRun = !empty($fields['stage_run']) || !empty($fields['result']);
    $showStages = $showCmd || $showDl || $showRun;

    $title = '⚡ <b>Execute</b>';
    if ($ev === 'launch_ok') {
        $title .= ' · ✅';
    } elseif ($ev === 'launch_fail') {
        $title .= ' · ❌';
    } elseif ($p['download'] === true && $showDl) {
        $title .= ' · 📦';
    } elseif ($showStages && $showRun && $ln === null) {
        $title .= ' · ⏳';
    }

    $lines = [$title];
    if (!empty($fields['file'])) {
        $lines[] = 'File: <b>' . $label . '</b>';
    }
    if (!empty($fields['ip'])) {
        $lines[] = 'IP: <code>' . $ipSafe . '</code>';
    }
    if (!empty($fields['stream']) && $path !== '') {
        $lines[] = 'Stream: <code>' . htmlspecialchars($path, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</code>';
    }
    if (!empty($fields['geo'])) {
        $geo = trim(($ctx['country'] ?? '') . (($ctx['city'] ?? '') !== '' ? (', ' . $ctx['city']) : ''));
        if ($geo !== '') {
            $lines[] = 'Geo: ' . htmlspecialchars($geo, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        }
    }
    if (!empty($fields['os']) && ($ctx['os'] ?? '') !== '') {
        $lines[] = 'OS: <code>' . htmlspecialchars((string)$ctx['os'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</code>';
    }
    if ($showStages) {
        $lines[] = '';
        $lines[] = '<b>Status</b>';
        if ($showCmd) {
            $lines[] = 'Command: <b>' . ($p['cmd'] ? '✅ entered' : '⏳') . '</b>';
        }
        if ($showDl) {
            $lines[] = 'File: <b>' . dash_notify_stage_download_label($p['download']) . '</b>';
        }
        if ($showRun) {
            $lines[] = 'Launch: <b>' . dash_notify_stage_launch_label($ln) . '</b>';
        }
    } elseif (!empty($fields['result'])) {
        if ($ln) {
            $lines[] = 'Result: <b>' . dash_notify_result_label($ev, (string)($ln['reason'] ?? '')) . '</b>';
        } elseif (!empty($fields['wait'])) {
            $lines[] = 'Result: <b>' . dash_notify_result_label('', '') . '</b>';
        } else {
            $lines[] = 'Result: <b>📋 Execute</b> <i>(not waiting for launch)</i>';
        }
    }
    return implode("\n", $lines);
}



/** @return array{event:string,reason:string,ip:string}|null */
function dash_notify_find_event(PDO $pdo, string $token, array $ips, string $cut, array $events, bool $anyIp = false): ?array {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    $events = array_values(array_filter(array_map('strval', $events)));
    if ($token === '' || !$events) {
        return null;
    }
    try {
        if (function_exists('ensure_stats_launch_reason')) {
            ensure_stats_launch_reason($pdo);
        }
        $evPh = implode(',', array_fill(0, count($events), '?'));
        $row = null;
        if ($ips) {
            $ph = implode(',', array_fill(0, count($ips), '?'));
            $st = $pdo->prepare("
                SELECT event, COALESCE(launch_reason,'') AS reason, ip
                FROM stats
                WHERE token = ? AND created_at >= ? AND event IN ({$evPh}) AND ip IN ({$ph})
                ORDER BY id DESC
                LIMIT 1
            ");
            $st->execute(array_merge([$token, $cut], $events, array_values($ips)));
            $row = $st->fetch(PDO::FETCH_ASSOC) ?: null;
        }
        if (!$row && $anyIp) {
            $st = $pdo->prepare("
                SELECT event, COALESCE(launch_reason,'') AS reason, ip
                FROM stats
                WHERE token = ? AND created_at >= ? AND event IN ({$evPh})
                ORDER BY id DESC
                LIMIT 1
            ");
            $st->execute(array_merge([$token, $cut], $events));
            $row = $st->fetch(PDO::FETCH_ASSOC) ?: null;
        }
        if (!$row) {
            return null;
        }
        return [
            'event'  => (string)$row['event'],
            'reason' => (string)$row['reason'],
            'ip'     => (string)($row['ip'] ?? ''),
        ];
    } catch (Throwable $e) {
        return null;
    }
}



function dash_notify_apply_found(array $progress, ?array $found): array {
    if (!$found) {
        return $progress;
    }
    $ev = (string)($found['event'] ?? '');
    if ($ev === 'download') {
        $progress['download'] = true;
        return $progress;
    }
    if ($ev === 'launch_ok' || $ev === 'launch_fail') {
        $progress['launch'] = $found;
        $reason = function_exists('stats_launch_reason_normalize')
            ? stats_launch_reason_normalize((string)($found['reason'] ?? ''))
            : strtolower(trim((string)($found['reason'] ?? '')));
        if ($reason === 'download') {
            $progress['download'] = false;
        } elseif (($progress['download'] ?? null) === null) {
            $progress['download'] = true;
        }
    }
    return $progress;
}



function dash_notify_targets_edit(array $targets, string $msg): void {
    foreach ($targets as $t) {
        $mid = (int)($t['mid'] ?? 0);
        if ($mid < 1) {
            continue;
        }
        dash_telegram_edit((string)$t['chat'], $mid, $msg . (string)($t['extra'] ?? ''), (string)($t['token'] ?? ''));
    }
}



function dash_notify_progress_done(array $fields, array $progress): bool {
    $needDl = !empty($fields['stage_dl']);
    $needRun = !empty($fields['stage_run']) || !empty($fields['result']);
    if ($needRun) {
        return is_array($progress['launch'] ?? null);
    }
    if ($needDl) {
        return ($progress['download'] ?? null) !== null;
    }
    return true;
}



function dash_notify_execute(PDO $pdo, string $token, string $ip, string $event): void {
    if ($event !== 'execute') {
        return;
    }
    init_dash_users_db($pdo);

    $stmt = $pdo->prepare("
        SELECT f.token, f.label, f.stream_path, d.notify_chat_id, d.notify_execute, d.notify_bot_token,
               d.notify_fields, d.username, f.tg_id
        FROM files f
        LEFT JOIN dash_users d ON d.tg_id = f.tg_id
        WHERE f.token = ? LIMIT 1
    ");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return;
    }

    $fields = dash_notify_fields_parse($row['notify_fields'] ?? '');
    $live = !empty($fields['live']);
    $wait = !empty($fields['wait']);
    $needRun = !empty($fields['stage_run']) || !empty($fields['result']);
    $progress = ['cmd' => true, 'download' => null, 'launch' => null];

    $ctx = [];
    if (!empty($fields['geo']) || !empty($fields['os'])) {
        $ctx = dash_notify_context($pdo, $token, $ip);
    }

    if (!$live && $wait && $needRun) {
        $progress['launch'] = dash_notify_wait_launch($pdo, $token, $ip, 180);
        $progress = dash_notify_apply_found($progress, $progress['launch']);
    }

    $msg = dash_notify_build_message($row, $ip, $fields, $progress['launch'], $ctx, $progress);
    $targets = [];

    $userToken = trim((string)($row['notify_bot_token'] ?? ''));
    $sendToken = $userToken !== '' ? $userToken : (string)TELEGRAM_BOT_TOKEN;
    if ((int)($row['notify_execute'] ?? 0) && (string)($row['notify_chat_id'] ?? '0') !== '0' && $sendToken !== '') {
        $sent = dash_telegram_send_ex($row['notify_chat_id'], $msg, $sendToken);
        if ($sent && (int)$sent['message_id'] > 0) {
            $targets[] = [
                'chat'  => (string)$sent['chat_id'],
                'mid'   => (int)$sent['message_id'],
                'token' => $sendToken,
                'extra' => '',
            ];
        }
    }
    if (TELEGRAM_ADMIN_CHAT) {
        $owner = htmlspecialchars((string)($row['username'] ?? ('tg:' . $row['tg_id'])), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        $extra = "\nClient: <code>{$owner}</code>";
        $sent = dash_telegram_send_ex((string)TELEGRAM_ADMIN_CHAT, $msg . $extra);
        if ($sent && (int)$sent['message_id'] > 0) {
            $targets[] = [
                'chat'  => (string)$sent['chat_id'],
                'mid'   => (int)$sent['message_id'],
                'token' => (string)TELEGRAM_BOT_TOKEN,
                'extra' => $extra,
            ];
        }
    }

    if (!$live || !$targets || dash_notify_progress_done($fields, $progress)) {
        return;
    }

    $deadline = time() + 180;
    $cut = stats_db_since($pdo, 300);
    $lastMsg = $msg;
    while (time() < $deadline && !dash_notify_progress_done($fields, $progress)) {
        $ips = dash_notify_wait_ips($pdo, $token, $ip, $cut);
        if (!$ips) {
            $ips = [$ip];
        }
        if (($progress['download'] ?? null) === null) {
            $progress = dash_notify_apply_found(
                $progress,
                dash_notify_find_event($pdo, $token, $ips, $cut, ['download'])
            );
        }
        if (($progress['launch'] ?? null) === null && $needRun) {
            $progress = dash_notify_apply_found(
                $progress,
                dash_notify_find_event($pdo, $token, $ips, $cut, ['launch_ok', 'launch_fail'])
            );
        }
        if (!empty($fields['geo']) || !empty($fields['os'])) {
            $ctx = dash_notify_context($pdo, $token, $ip);
        }
        $newMsg = dash_notify_build_message($row, $ip, $fields, $progress['launch'], $ctx, $progress);
        if ($newMsg !== $lastMsg) {
            dash_notify_targets_edit($targets, $newMsg);
            $lastMsg = $newMsg;
        }
        if (dash_notify_progress_done($fields, $progress)) {
            return;
        }
        usleep(1500000);
    }

    if (($progress['launch'] ?? null) === null && $needRun) {
        $progress = dash_notify_apply_found(
            $progress,
            dash_notify_find_event($pdo, $token, [], $cut, ['launch_ok', 'launch_fail'], true)
        );
        if (($progress['launch'] ?? null) === null) {
            $progress['launch'] = ['event' => '', 'reason' => ''];
        }
    } elseif (($progress['download'] ?? null) === null && !empty($fields['stage_dl']) && !$needRun) {
        $progress = dash_notify_apply_found(
            $progress,
            dash_notify_find_event($pdo, $token, [], $cut, ['download'], true)
        );
    }
    $newMsg = dash_notify_build_message($row, $ip, $fields, $progress['launch'], $ctx, $progress);
    if ($newMsg !== $lastMsg) {
        dash_notify_targets_edit($targets, $newMsg);
    }
}



function dash_notify_public_state(array $row): array {
    $token = trim((string)($row['notify_bot_token'] ?? ''));
    $chat = (string)($row['notify_chat_id'] ?? '0');
    return [
        'notify_chat_id'   => $chat === '0' ? '' : $chat,
        'notify_execute'   => !empty($row['notify_execute']) ? 1 : 0,
        'notify_bot_set'   => $token !== '' ? 1 : 0,
        'notify_bot_mask'  => dash_mask_bot_token($token),
        'notify_fields'    => dash_notify_fields_parse($row['notify_fields'] ?? ''),
    ];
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



function dash_user_ip_allowed(array $user): bool {
    if (function_exists('panel_request_is_admin_onion') && panel_request_is_admin_onion()) {
        return true;
    }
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
