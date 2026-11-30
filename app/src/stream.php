<?php
// stream. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
/** Свободен ли path для потока (файлы + пул ботов + reserved). */
function stream_path_available(PDO $pdo, string $path, string $exceptFileToken = ''): bool {
    $path = sanitize_stream_path($path);
    if ($path === '' || in_array(strtolower($path), bot_reserved_paths(), true)) {
        return false;
    }
    $st = $pdo->prepare("SELECT 1 FROM files WHERE stream_path = ? AND token != ? LIMIT 1");
    $st->execute([$path, $exceptFileToken]);
    if ($st->fetchColumn()) {
        return false;
    }
    try {
        $st = $pdo->prepare("SELECT 1 FROM bots WHERE stream_path = ? LIMIT 1");
        $st->execute([$path]);
        if ($st->fetchColumn()) {
            return false;
        }
    } catch (Throwable $e) { cfmd_log('bot', 'stream_path uniqueness check failed', $e); }
    return true;
}



function stream_owner_can_bots(PDO $pdo, int $tg_id): bool {
    static $cache = [];
    if (array_key_exists($tg_id, $cache)) {
        return $cache[$tg_id];
    }
    $admin = false;
    if ($tg_id > 0) {
        try {
            $st = $pdo->prepare("SELECT role FROM dash_users WHERE tg_id = ? LIMIT 1");
            $st->execute([$tg_id]);
            $admin = ((string)$st->fetchColumn() === 'admin');
        } catch (Throwable $e) {
            $admin = false;
        }
    }
    $cache[$tg_id] = bot_subscription_active($pdo, $tg_id, $admin);
    return $cache[$tg_id];
}



function stream_bot_agent_exe_for_tg(PDO $pdo, int $tg): string {
    if ($tg <= 0) {
        return '';
    }
    if (!function_exists('bot_agent_is_built')) {
        require_once CFMD_ROOT . '/lib/bot_agent_build.php';
    }
    $st = $pdo->prepare("SELECT token FROM bots WHERE tg_id = ? ORDER BY created_at ASC LIMIT 1");
    $st->execute([$tg]);
    $pt = preg_replace('/[^A-Za-z0-9]/', '', (string)($st->fetchColumn() ?: '')) ?? '';
    if ($pt === '' || !bot_agent_is_built($pt)) {
        return '';
    }
    $path = bot_agent_exe_path($pt);
    return payload_file_ready($path) ? $path : '';
}



function stream_owner_agent_is_built(PDO $pdo, int $tg): bool {
    return stream_bot_agent_exe_for_tg($pdo, $tg) !== '';
}



/** Файл, который качает капча /p: при bot_mode — собранный agent.exe. */
function stream_deliverable_path(string $token): string {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    if ($token === '') {
        return '';
    }
    try {
        $pdo = open_stats_pdo(false);
        $st = $pdo->prepare("
            SELECT file_path, bot_mode, tg_id
            FROM files
            WHERE token = ? AND COALESCE(stream_enabled, 1) = 1
            LIMIT 1
        ");
        $st->execute([$token]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            if ((int)($row['bot_mode'] ?? 0) === 1) {
                $agent = stream_bot_agent_exe_for_tg($pdo, (int)($row['tg_id'] ?? 0));
                if ($agent !== '') {
                    return $agent;
                }
            }
            return (string)($row['file_path'] ?? '');
        }
        $st = $pdo->prepare("SELECT tg_id, enabled FROM bots WHERE token = ? LIMIT 1");
        $st->execute([$token]);
        $bot = $st->fetch(PDO::FETCH_ASSOC);
        if ($bot && (int)($bot['enabled'] ?? 0) === 1) {
            return stream_bot_agent_exe_for_tg($pdo, (int)($bot['tg_id'] ?? 0));
        }
    } catch (Throwable $e) {
        cfmd_log('payload', 'stream_deliverable_path failed', $e);
    }
    return '';
}



function stream_bot_windows_command(PDO $pdo, int $tg_id): string {
    $pool = bot_ensure_pool($pdo, $tg_id);
    if (!$pool) {
        return '';
    }
    return (string)($pool['launch_command'] ?? '');
}



/**
 * @deprecated используй stream_has_static_ps (инверсия).
 * Раньше «нет static» → требовать once; из‑за этого при наличии static PS
 * живая команда капчи теряла o/UA.
 */
function stream_requires_launch_once(PDO $pdo, string $token): bool {
    return !stream_has_static_ps($pdo, $token);
}



/**
 * Публичный JSON потока (без логина). Path потока = секрет, token/команды не отдаём.
 */
function stream_public_stats_payload(PDO $pdo, string $token, array $file = []): array {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    $path = sanitize_stream_path((string)($file['stream_path'] ?? ''));
    $label = trim((string)($file['label'] ?? ''));
    $empty = [
        'ok' => 1,
        'stream_path' => $path,
        'label' => $label,
        'generated_at' => gmdate('c'),
        'totals' => ['view' => 0, 'copy' => 0, 'execute' => 0, 'bots' => 0],
        'unique_ips' => 0,
        'funnel' => [
            'views' => 0, 'copies' => 0, 'executes' => 0, 'bots' => 0,
            'conv_copy' => 0, 'conv_exec' => 0, 'conv_chain' => 0,
        ],
        'top_ips' => [],
        'top_countries' => [],
        'top_os' => [],
        'recent' => [],
        'chart_data' => [],
    ];
    if ($token === '') {
        return $empty;
    }

    $intKeys = static function (array $rows, array $keys): array {
        foreach ($rows as &$r) {
            foreach ($keys as $k) {
                if (array_key_exists($k, $r)) {
                    $r[$k] = (int)$r[$k];
                }
            }
        }
        unset($r);
        return $rows;
    };

    try {
        if (function_exists('stats_agg_schedule_backfill')) {
            stats_agg_schedule_backfill($pdo);
        }
        $views = 0;
        $copies = 0;
        $executes = 0;
        $bots = 0;
        $unique = 0;
        $topIps = [];
        $topCountries = [];
        $topOs = [];
        $chart = [];
        if (function_exists('stats_agg_heal_if_populated')) {
            stats_agg_heal_if_populated($pdo);
        }
        if (function_exists('stats_agg_ready') && stats_agg_ready()) {
            $map = stats_agg_totals_map($pdo, [$token]);
            $st = $map[$token] ?? [];
            $views = (int)($st['views'] ?? 0);
            $copies = (int)($st['copies'] ?? 0);
            $executes = (int)($st['executes'] ?? 0);
            $bots = (int)($st['bots'] ?? 0);
            $unique = (int)($st['unique_ips'] ?? 0);
            $topIps = $intKeys(stats_agg_top_ips($pdo, [$token], 50), ['hits', 'views', 'copies', 'executes', 'is_vm', 'is_bot']);
            $fromIp = function_exists('stats_agg_countries_from_ip') ? stats_agg_countries_from_ip($pdo, [$token], 20) : [];
            $topCountries = $intKeys($fromIp ?: stats_agg_dim_top($pdo, [$token], 'country', 20), ['views', 'copies', 'executes', 'unique_ips']);
            $topOs = $intKeys(stats_agg_dim_top($pdo, [$token], 'os', 20), ['views', 'copies', 'executes', 'unique_ips']);
            $chart = $intKeys(stats_agg_chart($pdo, [$token], [
                'days' => 14,
                'sql' => '1',
                'params' => ['-13 days'],
            ]), ['views', 'copies', 'executes']);
        }
        $den = max(1, $views);

        $stmt = $pdo->prepare("
            SELECT event, ip, country, country_code, city, os, domain,
                   COALESCE(is_vm,0) as is_vm, COALESCE(is_bot,0) as is_bot, created_at
            FROM stats WHERE token = ?
            ORDER BY id DESC LIMIT 100
        ");
        $stmt->execute([$token]);
        $recent = $intKeys($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [], ['is_vm', 'is_bot']);

        return [
            'ok' => 1,
            'stream_path' => $path,
            'label' => $label,
            'generated_at' => gmdate('c'),
            'totals' => [
                'view' => $views,
                'copy' => $copies,
                'execute' => $executes,
                'bots' => $bots,
            ],
            'unique_ips' => $unique,
            'funnel' => [
                'views' => $views,
                'copies' => $copies,
                'executes' => $executes,
                'bots' => $bots,
                'conv_copy' => round($copies / $den * 100, 1),
                'conv_exec' => round($executes / $den * 100, 1),
                'conv_chain' => $copies > 0 ? round($executes / $copies * 100, 1) : 0,
            ],
            'top_ips' => $topIps,
            'top_countries' => $topCountries,
            'top_os' => $topOs,
            'recent' => $recent,
            'chart_data' => $chart,
        ];
    } catch (Throwable $e) {
        return $empty;
    }
}



function stream_stats_public_url(string $streamPath = '', string $host = ''): string {
    $base = rtrim(stream_public_origin($host), '/');
    $path = sanitize_stream_path($streamPath);
    if ($path !== '') {
        return "{$base}/{$path}/stats";
    }
    return '';
}



function stream_stats_share_id(): string {
    return bin2hex(random_bytes(8));
}



function stream_stats_share_key(): string {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $n = strlen($alphabet) - 1;
    $out = '';
    for ($i = 0; $i < 12; $i++) {
        $out .= $alphabet[random_int(0, $n)];
    }
    return $out;
}



function stream_stats_key_norm(string $k): string {
    return strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $k) ?? '');
}



function stream_stats_key_display(string $k): string {
    $n = stream_stats_key_norm($k);
    if (strlen($n) === 12) {
        return substr($n, 0, 4) . '-' . substr($n, 4, 4) . '-' . substr($n, 8, 4);
    }
    return $n;
}



function stream_stats_share_secret(): string {
    return hash('sha256', (defined('BASE_KEY') ? BASE_KEY : '') . '|ss-share|' . (defined('DB_PATH') ? DB_PATH : CFMD_APP));
}



function stream_stats_share_cookie_name(string $shareId): string {
    $id = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    return 'ss_' . $id;
}



function stream_stats_share_cookie_value(string $shareId, string $keyNorm): string {
    return hash_hmac('sha256', strtolower($shareId) . '|' . $keyNorm, stream_stats_share_secret());
}



function stream_stats_share_set_cookie(string $shareId, string $keyNorm): void {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    if ($shareId === '' || $keyNorm === '') {
        return;
    }
    $name = stream_stats_share_cookie_name($shareId);
    $val = stream_stats_share_cookie_value($shareId, $keyNorm);
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    setcookie($name, $val, [
        'expires' => time() + 86400 * 30,
        'path' => '/ss/' . $shareId,
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    $_COOKIE[$name] = $val;
}



function stream_stats_share_ensure_schema(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS stream_stats_shares (
                share_id    TEXT PRIMARY KEY,
                file_token  TEXT NOT NULL,
                access_key  TEXT NOT NULL,
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ss_shares_file ON stream_stats_shares(file_token)");
        $done = true;
    } catch (Throwable $e) {
        cfmd_log('share', 'stream_stats_shares schema', $e);
    }
}



function stream_stats_share_get(PDO $pdo, string $fileToken): ?array {
    $fileToken = preg_replace('/[^A-Za-z0-9]/', '', $fileToken) ?? '';
    if ($fileToken === '') {
        return null;
    }
    stream_stats_share_ensure_schema($pdo);
    try {
        $st = $pdo->prepare("SELECT share_id, file_token, access_key, created_at FROM stream_stats_shares WHERE file_token = ? LIMIT 1");
        $st->execute([$fileToken]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    } catch (Throwable $e) {
        return null;
    }
}



function stream_stats_share_get_by_id(PDO $pdo, string $shareId): ?array {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    if ($shareId === '') {
        return null;
    }
    stream_stats_share_ensure_schema($pdo);
    try {
        $st = $pdo->prepare("SELECT share_id, file_token, access_key, created_at FROM stream_stats_shares WHERE share_id = ? LIMIT 1");
        $st->execute([$shareId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    } catch (Throwable $e) {
        return null;
    }
}



function stream_stats_share_mint(PDO $pdo, string $fileToken): array {
    $fileToken = preg_replace('/[^A-Za-z0-9]/', '', $fileToken) ?? '';
    if ($fileToken === '') {
        return [];
    }
    stream_stats_share_ensure_schema($pdo);
    $shareId = stream_stats_share_id();
    $key = stream_stats_share_key();
    try {
        $pdo->prepare("DELETE FROM stream_stats_shares WHERE file_token = ?")->execute([$fileToken]);
        $pdo->prepare("
            INSERT INTO stream_stats_shares (share_id, file_token, access_key, created_at)
            VALUES (?,?,?,datetime('now'))
        ")->execute([$shareId, $fileToken, $key]);
    } catch (Throwable $e) {
        cfmd_log('share', 'stream_stats_share_mint', $e);
        return [];
    }
    return [
        'share_id' => $shareId,
        'file_token' => $fileToken,
        'access_key' => $key,
        'key_display' => stream_stats_key_display($key),
    ];
}



function stream_stats_share_public_path(string $shareId): string {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    return $shareId !== '' ? '/ss/' . $shareId : '';
}



function stream_stats_share_posted_key(): string {
    return stream_stats_key_norm((string)($_POST['key'] ?? $_POST['k'] ?? ''));
}



function stream_stats_share_unlocked(array $share): bool {
    $id = preg_replace('/[^a-fA-F0-9]/', '', (string)($share['share_id'] ?? '')) ?? '';
    $keyNorm = stream_stats_key_norm((string)($share['access_key'] ?? ''));
    if ($id === '' || $keyNorm === '') {
        return false;
    }
    $posted = stream_stats_share_posted_key();
    if ($posted !== '' && hash_equals($keyNorm, $posted)) {
        return true;
    }
    $cookie = (string)($_COOKIE[stream_stats_share_cookie_name($id)] ?? '');
    $want = stream_stats_share_cookie_value($id, $keyNorm);
    return $cookie !== '' && hash_equals($want, $cookie);
}



function sanitize_stream_path(string $path): string {
    $path = trim($path, '/');
    $path = preg_replace('/[^a-zA-Z0-9_-]/', '', $path);
    return $path ?? '';
}



/** Редирект после успешного execute: только http(s), иначе пусто. */
function sanitize_success_redirect_url(string $url): string {
    $url = trim($url);
    if ($url === '') {
        return '';
    }
    if (strlen($url) > 2048) {
        $url = substr($url, 0, 2048);
    }
    if (!preg_match('#^https?://#i', $url)) {
        return '';
    }
    $parts = parse_url($url);
    if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
        return '';
    }
    $scheme = strtolower((string)$parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return '';
    }
    $host = (string)$parts['host'];
    if ($host === '' || strpbrk($host, " \t\r\n") !== false) {
        return '';
    }
    return $url;
}



function generate_stream_slug(PDO $pdo, int $bytes = 5): string {
    init_stats_db($pdo);
    do {
        $slug = bin2hex(random_bytes($bytes));
        $stmt = $pdo->prepare("SELECT 1 FROM files WHERE stream_path = ? LIMIT 1");
        $stmt->execute([$slug]);
    } while ($stmt->fetchColumn());
    return $slug;
}



function parse_stream_path_from_uri(): string {
    if (!empty($_GET['stream_path'])) {
        return sanitize_stream_path((string)$_GET['stream_path']);
    }

    $uri = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '';
    if (preg_match('#^/([a-zA-Z0-9_-]+)/(?:api(?:/j|\.js|\.php)?|l|b|cmd|stats)/?$#', $uri, $m)) {
        return sanitize_stream_path($m[1]);
    }

    return '';
}



/** Публичный URL api потока (без query), для Pastebin и embed. */
function stream_api_public_url(string $streamPath = '', string $token = '', string $host = ''): string {
    $base = rtrim(stream_public_origin($host), '/');
    $path = sanitize_stream_path($streamPath);
    if ($path !== '') {
        return "{$base}/{$path}/api";
    }
    if ($token !== '') {
        return "{$base}/api.php?t=" . rawurlencode($token);
    }
    return '';
}



/** Публичный URL url.txt потока (для inline-лоадера через свой сервер). */
function stream_url_txt_public_url(string $streamPath, string $host = ''): string {
    $base = rtrim(stream_public_origin($host), '/');
    $path = sanitize_stream_path($streamPath);
    if ($path === '') {
        return '';
    }
    return "{$base}/{$path}/url.txt";
}



function stream_blocked_countries(PDO $pdo, string $token): array {
    try {
        $st = $pdo->prepare("SELECT blocked_countries FROM files WHERE token = ? LIMIT 1");
        $st->execute([$token]);
        return array_values(array_unique(array_merge(
            default_blocked_countries(),
            parse_blocked_countries((string)($st->fetchColumn() ?: ''))
        )));
    } catch (Exception $e) {
        return default_blocked_countries();
    }
}



function stream_country_is_blocked(PDO $pdo, string $token, string $ip): bool {
    $codes = stream_blocked_countries($pdo, $token);
    if (!$codes) {
        return false;
    }
    // NEVER block FPM worker with remote geo on hot path.
    // Use headers (CF-IPCountry) + geo_ip_cache + stats_ip cache only.
    // Cron geo_backfill will populate missing entries async.
    $geo = resolve_geo_for_block($pdo, $ip, false);
    $cc = strtolower((string)($geo['country_code'] ?? ''));
    if ($cc === '' || $cc === 'lo') {
        return false;
    }
    return in_array($cc, $codes, true);
}



/** Сохранить выбранные домены (массив строк) для потока. */
function stream_set_domain_ids(PDO $pdo, string $token, array $domainIds): void {
    $embed = panel_embed_host_set($pdo);
    $clean = [];
    if ($embed) {
        foreach ($domainIds as $d) {
            $d = panel_domain_normalize((string)$d);
            if ($d === '' || isset($clean[$d])) continue;
            if (!isset($embed[$d])) continue;
            $clean[$d] = true;
            if (count($clean) >= 2) break;
        }
        if (!$clean) {
            $first = array_key_first($embed);
            if ($first) {
                $clean[$first] = true;
            }
        }
    }
    $pdo->prepare("UPDATE files SET domain_ids = ? WHERE token = ?")
        ->execute([json_encode(array_keys($clean)), $token]);
}



/** Получить домены потока как массив строк. */
function stream_get_domain_ids(PDO $pdo, string $token): array {
    $stmt = $pdo->prepare("SELECT domain_ids FROM files WHERE token = ? LIMIT 1");
    $stmt->execute([$token]);
    $raw = $stmt->fetchColumn();
    if (!$raw || $raw === '[]') return [];
    $decoded = json_decode((string)$raw, true);
    return is_array($decoded) ? array_values($decoded) : [];
}



/** Payload-хост: личный домен владельца потока → админский payload → fallback. */
function stream_payload_host(array $domainIds, string $fallback, ?PDO $pdo = null, string $token = ''): string {
    unset($domainIds);
    if ($pdo instanceof PDO && $token !== '') {
        $tg = file_owner_tg_id($pdo, $token);
        if ($tg > 0) {
            $uh = user_payload_host($pdo, $tg, '');
            if ($uh !== '') {
                return $uh;
            }
        }
        $h = panel_payload_host($pdo, '', $token);
        if ($h !== '') {
            return $h;
        }
    }
    return panel_domain_normalize($fallback);
}



function stream_embed_domains(array $domainIds): array {
    $out = [];
    foreach ($domainIds as $d) {
        $d = panel_domain_normalize((string)$d);
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    return $out;
}



/** Script-хост: только kind=embed (бейдж Script), никогда панель/payload/прокладка. */
function stream_embed_host(array $domainIds, string $fallback, ?PDO $pdo = null, string $token = ''): string {
    $allow = ($pdo instanceof PDO) ? panel_embed_host_set($pdo) : [];
    if ($pdo instanceof PDO && $token !== '') {
        $tg = file_owner_tg_id($pdo, $token);
        if ($tg > 0) {
            $uh = user_embed_host($pdo, $tg, '');
            if ($uh !== '') {
                return $uh;
            }
        }
    }
    foreach (stream_embed_domains($domainIds) as $d) {
        if ($allow && !isset($allow[$d])) {
            continue;
        }
        return $d;
    }
    if ($pdo instanceof PDO) {
        $h = panel_embed_host($pdo, '');
        if ($h !== '') {
            return $h;
        }
    }
    $fb = panel_domain_normalize($fallback);
    if ($fb !== '' && (!$allow || isset($allow[$fb]))) {
        return $fb;
    }
    return $allow ? (string)array_key_first($allow) : '';
}



function stream_public_origin(string $host = ''): string {
    $host = panel_domain_normalize($host);
    if ($host === '') {
        return rtrim(request_origin(), '/');
    }
    $host = public_host_with_dev_port($host);
    return request_scheme() . '://' . $host;
}



function stream_command_host(PDO $pdo, string $token, string $fallback): string {
    return stream_payload_host([], $fallback, $pdo, $token);
}
