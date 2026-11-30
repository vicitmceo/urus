<?php
// domains. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── PANEL DOMAINS ────────────────────────────────────────────────────────────

function panel_domain_normalize(string $raw): string {
    $raw = trim(strtolower($raw));
    $raw = preg_replace('#^https?://#i', '', $raw);
    $raw = rtrim($raw, '/');
    return $raw;
}



/** embed | payload | admin | bridge */
function panel_domain_norm_kind(string $kind): string {
    $k = strtolower(trim($kind));
    return in_array($k, ['payload', 'admin', 'bridge'], true) ? $k : 'embed';
}



function panel_domain_list(PDO $pdo): array {
    try {
        $stmt = $pdo->query("SELECT id, domain, COALESCE(kind, 'embed') AS kind, created_at FROM panel_domains ORDER BY id ASC");
        $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
        foreach ($rows as &$row) {
            $row['kind'] = panel_domain_norm_kind((string)($row['kind'] ?? 'embed'));
        }
        unset($row);
        return $rows;
    } catch (Exception $e) {
        return [];
    }
}



/** Кол-во потоков на каждом домене: ['example.com' => 3, ...] */
function panel_domain_stream_counts(PDO $pdo): array {
    try {
        $rows = $pdo->query("SELECT domain_ids FROM files WHERE domain_ids != '' AND domain_ids != '[]'")->fetchAll(PDO::FETCH_COLUMN);
    } catch (Exception $e) {
        return [];
    }
    $counts = [];
    foreach ($rows as $raw) {
        $ids = json_decode((string)$raw, true);
        if (!is_array($ids)) continue;
        foreach ($ids as $id) {
            $id = (string)$id;
            $counts[$id] = ($counts[$id] ?? 0) + 1;
        }
    }
    return $counts;
}



function panel_domain_add(PDO $pdo, string $domain, string $kind = 'embed'): array {
    $domain = panel_domain_normalize($domain);
    if ($domain === '') return ['error' => 'empty'];
    if (strlen($domain) > 253) return ['error' => 'too_long'];
    $kind = panel_domain_norm_kind($kind);
    if (function_exists('user_domain_taken') && user_domain_taken($pdo, $domain)) {
        return ['error' => 'exists'];
    }
    try {
        $pdo->prepare("INSERT INTO panel_domains (domain, kind) VALUES (?, ?)")->execute([$domain, $kind]);
        return ['ok' => 1, 'domain' => $domain, 'kind' => $kind, 'id' => (int)$pdo->lastInsertId()];
    } catch (Exception $e) {
        return ['error' => 'exists'];
    }
}



function panel_domain_set_kind(PDO $pdo, int $id, string $kind): array {
    if ($id < 1) return ['error' => 'no id'];
    $kind = panel_domain_norm_kind($kind);
    $st = $pdo->prepare("SELECT domain, COALESCE(kind, 'embed') AS kind FROM panel_domains WHERE id = ? LIMIT 1");
    $st->execute([$id]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return ['error' => 'not found'];
    }
    $pdo->prepare("UPDATE panel_domains SET kind = ? WHERE id = ?")->execute([$kind, $id]);
    $oldKind = panel_domain_norm_kind((string)($row['kind'] ?? 'embed'));
    if ($oldKind === 'embed' && $kind !== 'embed') {
        panel_rebind_stream_script_domains($pdo, panel_domain_normalize((string)($row['domain'] ?? '')));
    }
    return ['ok' => 1, 'kind' => $kind];
}



/** Убрать с потоков домен, который больше не script, подставить текущий script-бейдж. */
function panel_rebind_stream_script_domains(PDO $pdo, string $removed = ''): void {
    $removed = panel_domain_normalize($removed);
    $allow = panel_embed_host_set($pdo);
    $first = $allow ? (string)array_key_first($allow) : '';
    try {
        $rows = $pdo->query("SELECT token, domain_ids FROM files")->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        return;
    }
    foreach ($rows as $row) {
        $token = (string)($row['token'] ?? '');
        if ($token === '') {
            continue;
        }
        $ids = json_decode((string)($row['domain_ids'] ?? '[]'), true);
        if (!is_array($ids)) {
            $ids = [];
        }
        $clean = [];
        foreach ($ids as $d) {
            $d = panel_domain_normalize((string)$d);
            if ($d === '' || $d === $removed || !isset($allow[$d])) {
                continue;
            }
            $clean[$d] = true;
        }
        if (!$clean && $first !== '') {
            $clean[$first] = true;
        }
        $next = array_keys($clean);
        if (json_encode(array_values($ids)) === json_encode($next)) {
            continue;
        }
        try {
            $pdo->prepare("UPDATE files SET domain_ids = ? WHERE token = ?")
                ->execute([json_encode($next), $token]);
        } catch (Throwable $e) {
        }
    }
}



function panel_payload_hosts(PDO $pdo): array {
    try {
        $stmt = $pdo->query("SELECT domain FROM panel_domains WHERE kind = 'payload' ORDER BY id ASC");
        $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_COLUMN) : [];
    } catch (Exception $e) {
        return [];
    }
    $out = [];
    foreach ($rows as $d) {
        $d = panel_domain_normalize((string)$d);
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    return $out;
}



function panel_bridge_hosts(PDO $pdo): array {
    try {
        $stmt = $pdo->query("SELECT domain FROM panel_domains WHERE kind = 'bridge' ORDER BY id ASC");
        $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_COLUMN) : [];
    } catch (Exception $e) {
        return [];
    }
    $out = [];
    foreach ($rows as $d) {
        $d = panel_domain_normalize((string)$d);
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    return $out;
}



function panel_bridge_host(PDO $pdo, string $fallback = ''): string {
    $list = panel_bridge_hosts($pdo);
    if ($list) {
        return $list[0];
    }
    return panel_domain_normalize($fallback);
}



function panel_payload_host(PDO $pdo, string $fallback, string $salt = ''): string {
    $list = panel_payload_hosts($pdo);
    if (!$list) {
        return panel_domain_normalize($fallback);
    }
    if (count($list) === 1 || $salt === '') {
        return $list[0];
    }
    return $list[abs(crc32($salt)) % count($list)];
}



function panel_embed_host_set(PDO $pdo): array {
    $out = [];
    foreach (panel_domain_list($pdo) as $row) {
        $k = strtolower((string)($row['kind'] ?? 'embed'));
        if (in_array($k, ['payload', 'admin', 'bridge'], true)) {
            continue;
        }
        $d = panel_domain_normalize((string)($row['domain'] ?? ''));
        if ($d !== '') {
            $out[$d] = true;
        }
    }
    return $out;
}



function panel_embed_host(PDO $pdo, string $fallback = ''): string {
    $set = panel_embed_host_set($pdo);
    if ($set) {
        return (string)array_key_first($set);
    }
    $fb = panel_domain_normalize($fallback);
    if ($fb === '') {
        return '';
    }
    $kind = panel_host_kind($pdo, $fb);
    if (in_array((string)$kind, ['admin', 'payload', 'bridge'], true)) {
        return '';
    }
    return $fb;
}



function panel_domain_delete(PDO $pdo, int $id): array {
    $pdo->prepare("DELETE FROM panel_domains WHERE id = ?")->execute([$id]);
    return ['ok' => 1];
}



function ensure_user_domains_table(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS user_domains (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_tg_id INTEGER NOT NULL,
                domain      TEXT NOT NULL UNIQUE,
                kind        TEXT NOT NULL DEFAULT 'embed',
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Throwable $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_user_domains_owner ON user_domains(owner_tg_id)");
    } catch (Throwable $e) {}
}



function user_domain_list(PDO $pdo, int $tgId): array {
    if ($tgId <= 0) {
        return [];
    }
    ensure_user_domains_table($pdo);
    try {
        $st = $pdo->prepare("SELECT id, domain, COALESCE(kind, 'embed') AS kind, created_at FROM user_domains WHERE owner_tg_id = ? ORDER BY id ASC");
        $st->execute([$tgId]);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        return [];
    }
    foreach ($rows as &$row) {
        $k = strtolower((string)($row['kind'] ?? 'embed'));
        $row['kind'] = $k === 'payload' ? 'payload' : 'embed';
        $row['owner_tg_id'] = $tgId;
    }
    unset($row);
    return $rows;
}



function user_domain_taken(PDO $pdo, string $domain, int $exceptId = 0): bool {
    $domain = panel_domain_normalize($domain);
    if ($domain === '') {
        return false;
    }
    try {
        $st = $pdo->prepare("SELECT id FROM panel_domains WHERE domain = ? LIMIT 1");
        $st->execute([$domain]);
        if ($st->fetchColumn()) {
            return true;
        }
    } catch (Throwable $e) {}
    ensure_user_domains_table($pdo);
    try {
        $st = $pdo->prepare("SELECT id FROM user_domains WHERE domain = ? LIMIT 1");
        $st->execute([$domain]);
        $id = (int)($st->fetchColumn() ?: 0);
        return $id > 0 && $id !== $exceptId;
    } catch (Throwable $e) {
        return false;
    }
}



function user_domain_add(PDO $pdo, int $tgId, string $domain, string $kind = 'embed'): array {
    if ($tgId <= 0) {
        return ['error' => 'no_user'];
    }
    $domain = panel_domain_normalize($domain);
    if ($domain === '') {
        return ['error' => 'empty'];
    }
    if (strlen($domain) > 253) {
        return ['error' => 'too_long'];
    }
    $kind = strtolower($kind) === 'payload' ? 'payload' : 'embed';
    if (user_domain_taken($pdo, $domain)) {
        return ['error' => 'exists'];
    }
    ensure_user_domains_table($pdo);
    try {
        $pdo->prepare("INSERT INTO user_domains (owner_tg_id, domain, kind) VALUES (?,?,?)")
            ->execute([$tgId, $domain, $kind]);
        return ['ok' => 1, 'domain' => $domain, 'kind' => $kind, 'id' => (int)$pdo->lastInsertId()];
    } catch (Throwable $e) {
        return ['error' => 'exists'];
    }
}



function user_domain_set_kind(PDO $pdo, int $tgId, int $id, string $kind): array {
    if ($tgId <= 0 || $id < 1) {
        return ['error' => 'no id'];
    }
    $kind = strtolower($kind) === 'payload' ? 'payload' : 'embed';
    ensure_user_domains_table($pdo);
    $st = $pdo->prepare("UPDATE user_domains SET kind = ? WHERE id = ? AND owner_tg_id = ?");
    $st->execute([$kind, $id, $tgId]);
    if ($st->rowCount() < 1) {
        return ['error' => 'not_found'];
    }
    return ['ok' => 1, 'kind' => $kind];
}



function user_domain_delete(PDO $pdo, int $tgId, int $id): array {
    if ($tgId <= 0 || $id < 1) {
        return ['error' => 'no id'];
    }
    ensure_user_domains_table($pdo);
    $st = $pdo->prepare("DELETE FROM user_domains WHERE id = ? AND owner_tg_id = ?");
    $st->execute([$id, $tgId]);
    return ['ok' => 1];
}



function user_domain_hosts(PDO $pdo, int $tgId, string $kind): array {
    $kind = strtolower($kind) === 'payload' ? 'payload' : 'embed';
    $out = [];
    foreach (user_domain_list($pdo, $tgId) as $row) {
        if (($row['kind'] ?? '') !== $kind) {
            continue;
        }
        $d = panel_domain_normalize((string)($row['domain'] ?? ''));
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    return $out;
}



function user_embed_host(PDO $pdo, int $tgId, string $fallback = ''): string {
    $list = user_domain_hosts($pdo, $tgId, 'embed');
    return $list[0] ?? panel_domain_normalize($fallback);
}



function user_payload_host(PDO $pdo, int $tgId, string $fallback = ''): string {
    $list = user_domain_hosts($pdo, $tgId, 'payload');
    return $list[0] ?? panel_domain_normalize($fallback);
}



/**
 * Find dashboard user by bridge install token.
 * Returns ['tg_id' => int, 'bridge_proxy_ips' => string] or null.
 */
function user_by_bridge_token(PDO $pdo, string $token): ?array {
    $token = preg_replace('/[^a-f0-9]/i', '', $token);
    if (strlen($token) < 16) return null;
    try {
        $st = $pdo->prepare("SELECT tg_id, bridge_proxy_ips FROM dash_users WHERE bridge_install_token = ? LIMIT 1");
        $st->execute([$token]);
        $row = $st->fetch(\PDO::FETCH_ASSOC);
        return $row ?: null;
    } catch (Throwable $e) {
        return null;
    }
}



/** curl|bash для пользовательской nginx-прокладки под личные script/payload домены. */
function user_domain_bridge_install_cmd(PDO $pdo, int $tgId): array {
    $scriptRel = 'deploy/install-domain-bridge.sh';
    $empty = [
        'upstream' => '',
        'script_domains' => [],
        'payload_domains' => [],
        'install_curl' => '',
        'install_local' => '',
        'script_path' => $scriptRel,
        'bridge_token' => '',
    ];
    if ($tgId <= 0) {
        return $empty;
    }
    $token = user_bridge_token($pdo, $tgId);
    $scripts = user_domain_hosts($pdo, $tgId, 'embed');
    $payloads = user_domain_hosts($pdo, $tgId, 'payload');
    $bridgeHosts = function_exists('panel_bridge_hosts') ? panel_bridge_hosts($pdo) : [];
    $adminHosts = function_exists('panel_admin_hosts') ? panel_admin_hosts($pdo) : [];
    $upHost = $bridgeHosts[0]
        ?? ($adminHosts[0] ?? panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost')));
    if ($upHost === '') {
        $upHost = 'localhost';
    }
    $upstream = request_scheme() . '://' . $upHost;
    $installCurl = '';
    $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? ''));
    if ($reqHost !== '' && $token !== '') {
        $scriptUrl = request_scheme() . '://' . $reqHost
            . '/' . $scriptRel . '?token=' . urlencode($token);
        $installCurl = linux_fetch_pipe_bash($scriptUrl, '');
    }
    $hop = function_exists('panel_bridge_hop_install_cmd')
        ? panel_bridge_hop_install_cmd($pdo)
        : ['configured' => false, 'install_cmd' => ''];
    $onion = function_exists('panel_bridge_onion_install_cmd')
        ? panel_bridge_onion_install_cmd($pdo, $scripts, $payloads, $token)
        : ['configured' => false, 'install_cmd' => '', 'install_curl' => ''];
    $hidden = !empty($hop['configured']) || !empty($onion['configured']);
    $preferred = $installCurl;
    $scriptPath = $scriptRel;
    if (!empty($hop['configured'])) {
        $preferred = (string)($hop['install_cmd'] ?? '');
        $scriptPath = 'deploy/install-domain-bridge-wg.sh';
    } elseif (!empty($onion['configured'])) {
        $preferred = (string)($onion['install_curl'] ?? $onion['install_cmd'] ?? '');
        $scriptPath = 'deploy/install-domain-bridge-onion.sh';
    }

    return [
        'upstream' => $hidden ? '' : $upstream,
        'script_domains' => $scripts,
        'payload_domains' => $payloads,
        'install_curl' => $preferred,
        'install_local' => (string)($hop['install_cmd'] ?? $onion['install_cmd'] ?? ''),
        'script_path' => $scriptPath,
        'bridge_token' => $token,
        'onion_install_cmd' => (string)($onion['install_cmd'] ?? ''),
        'onion_configured' => !empty($onion['configured']),
        'hop_configured' => !empty($hop['configured']),
    ];
}

function panel_bridge_token(PDO $pdo): string {
    if (!function_exists('dash_meta_get')) {
        return '';
    }
    $tok = preg_replace('/[^a-f0-9]/i', '', dash_meta_get($pdo, 'panel_bridge_token')) ?? '';
    if (strlen($tok) >= 32) {
        return $tok;
    }
    $tok = bin2hex(random_bytes(16));
    dash_meta_set($pdo, 'panel_bridge_token', $tok);
    return $tok;
}

function panel_bridge_token_ok(PDO $pdo, string $token): bool {
    $token = preg_replace('/[^a-f0-9]/i', '', $token) ?? '';
    $saved = panel_bridge_token($pdo);
    return $token !== '' && $saved !== '' && hash_equals($saved, $token);
}

function panel_bridge_ips_get(PDO $pdo): array {
    if (!function_exists('dash_meta_get')) {
        return [];
    }
    $raw = dash_meta_get($pdo, 'panel_bridge_ips');
    return function_exists('bot_parse_discovery_proxy_ips')
        ? bot_parse_discovery_proxy_ips($raw)
        : [];
}

function panel_bridge_ip_add(PDO $pdo, string $ip): array {
    $ip = function_exists('bot_normalize_ip') ? bot_normalize_ip($ip) : trim($ip);
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP) || !cfmd_ip_is_public($ip)) {
        return ['error' => 'invalid ip'];
    }
    $ips = panel_bridge_ips_get($pdo);
    if (!in_array($ip, $ips, true)) {
        $ips[] = $ip;
    }
    $enc = function_exists('bot_encode_discovery_proxy_ips')
        ? bot_encode_discovery_proxy_ips($ips)
        : json_encode(array_values($ips));
    dash_meta_set($pdo, 'panel_bridge_ips', $enc);
    if (function_exists('known_user_bridge_ips_invalidate')) {
        known_user_bridge_ips_invalidate();
    }
    return ['ok' => 1, 'ips' => $ips];
}

function panel_bridge_ip_del(PDO $pdo, string $ip): array {
    $ip = function_exists('bot_normalize_ip') ? bot_normalize_ip($ip) : trim($ip);
    $ips = array_values(array_filter(panel_bridge_ips_get($pdo), static function ($row) use ($ip) {
        return (string)$row !== $ip;
    }));
    $enc = function_exists('bot_encode_discovery_proxy_ips')
        ? bot_encode_discovery_proxy_ips($ips)
        : json_encode($ips);
    dash_meta_set($pdo, 'panel_bridge_ips', $enc);
    if (function_exists('known_user_bridge_ips_invalidate')) {
        known_user_bridge_ips_invalidate();
    }
    return ['ok' => 1, 'ips' => $ips];
}

/** Публичный IPv4 этой машины. Прокладка payload ходит сюда, мимо Cloudflare. */
function panel_origin_ip(): string {
    $addr = trim((string)($_SERVER['SERVER_ADDR'] ?? ''));
    if (filter_var($addr, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
        return $addr;
    }
    $errno = 0;
    $errstr = '';
    $sock = @stream_socket_client('udp://1.1.1.1:53', $errno, $errstr, 1);
    if (is_resource($sock)) {
        $name = (string)stream_socket_get_name($sock, false);
        fclose($sock);
        $ip = trim((string)preg_replace('/:\d+$/', '', $name));
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return $ip;
        }
    }
    return '';
}

/** Прокладка только для общих payload. На VPS, прямо на IP этой машины. */
function panel_domain_bridge_install_cmd(PDO $pdo): array {
    $scriptRel = 'deploy/install-domain-bridge.sh';
    $token = panel_bridge_token($pdo);
    $scripts = [];
    $payloads = [];
    foreach (panel_domain_list($pdo) as $row) {
        $kind = strtolower((string)($row['kind'] ?? 'embed'));
        $d = panel_domain_normalize((string)($row['domain'] ?? ''));
        if ($d === '') {
            continue;
        }
        if ($kind === 'payload') {
            $payloads[] = $d;
        } elseif ($kind === 'embed') {
            $scripts[] = $d;
        }
    }
    $admins = function_exists('panel_admin_hosts') ? panel_admin_hosts($pdo) : [];
    $upHost = $admins[0] ?? panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? ''));
    $upstream = $upHost !== '' ? (request_scheme() . '://' . $upHost) : '';
    $installCurl = '';
    $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? ''));
    if ($reqHost !== '' && $token !== '') {
        $scriptUrl = request_scheme() . '://' . $reqHost . '/' . $scriptRel . '?token=' . urlencode($token);
        $installCurl = function_exists('linux_fetch_pipe_bash') ? linux_fetch_pipe_bash($scriptUrl, '') : '';
    }
    $hop = panel_bridge_hop_install_cmd($pdo);
    $onion = panel_bridge_onion_install_cmd($pdo, $scripts, $payloads, $token);
    $hidden = !empty($hop['configured']) || !empty($onion['configured']);
    $preferred = '';
    if (!empty($hop['configured'])) {
        $preferred = (string)($hop['install_cmd'] ?? '');
    } elseif (!empty($onion['configured'])) {
        $preferred = (string)($onion['install_curl'] ?? $onion['install_cmd'] ?? '');
    } else {
        $preferred = $installCurl;
    }
    return [
        'upstream' => $hidden ? '' : $upstream,
        'script_domains' => $scripts,
        'payload_domains' => $payloads,
        'install_curl' => $preferred,
        'ips' => panel_bridge_ips_get($pdo),
        'onion' => $onion,
        'hop' => $hop,
    ];
}


// ─── FAST HOP (WG, no Tor) ─────────────────────────────────────────────────────

function panel_hop_endpoint_get(PDO $pdo): string {
    return function_exists('dash_meta_get') ? trim(dash_meta_get($pdo, 'wg_middle_endpoint')) : '';
}

function panel_hop_pub_get(PDO $pdo): string {
    return function_exists('dash_meta_get') ? trim(dash_meta_get($pdo, 'wg_middle_pub')) : '';
}

function panel_hop_endpoint_set(PDO $pdo, string $endpoint): void {
    if (function_exists('dash_meta_set')) {
        dash_meta_set($pdo, 'wg_middle_endpoint', trim($endpoint));
    }
}

function panel_hop_pub_set(PDO $pdo, string $pub): void {
    if (function_exists('dash_meta_set')) {
        dash_meta_set($pdo, 'wg_middle_pub', trim($pub));
    }
}

/** Middle WG endpoint + pubkey — proxy VPS never gets main IP. */
function panel_bridge_hop_install_cmd(PDO $pdo): array {
    $end = panel_hop_endpoint_get($pdo);
    $pub = panel_hop_pub_get($pdo);
    $ok = $end !== '' && $pub !== '';
    $cmd = '';
    if ($ok) {
        $cmd = "# 1) на MIDDLE — выдать ключи для этого proxy:\n"
            . "sudo bash install-wg-edge-peer.sh\n\n"
            . "# 2) то, что напечатает скрипт — на PROXY VPS\n"
            . "#    (там будет --endpoint " . $end . " и --middle-pub)\n"
            . "# 3) DNS A доменов → IP proxy, этот IP добавь в прокладки";
    }
    return [
        'endpoint' => $end,
        'middle_pub' => $pub,
        'configured' => $ok,
        'install_cmd' => $cmd,
    ];
}


// ─── ONION BRIDGE (hidden origin) ──────────────────────────────────────────────

/** Get/set middle .onion addresses used for edge/bridge install commands. */
function panel_onion_a_get(PDO $pdo): string {
    return function_exists('dash_meta_get') ? trim(dash_meta_get($pdo, 'onion_edge_a')) : '';
}

function panel_onion_b_get(PDO $pdo): string {
    return function_exists('dash_meta_get') ? trim(dash_meta_get($pdo, 'onion_edge_b')) : '';
}

function panel_onion_a_set(PDO $pdo, string $onion): void {
    if (function_exists('dash_meta_set')) {
        dash_meta_set($pdo, 'onion_edge_a', trim(strtolower($onion)));
    }
}

function panel_onion_b_set(PDO $pdo, string $onion): void {
    if (function_exists('dash_meta_set')) {
        dash_meta_set($pdo, 'onion_edge_b', trim(strtolower($onion)));
    }
}

/**
 * Onion bridge install — no origin IP, no panel URL in the VPS config.
 * Optional $scripts/$payloads override the domain list; $token builds curl|bash.
 */
function panel_bridge_onion_install_cmd(PDO $pdo, ?array $scripts = null, ?array $payloads = null, string $token = ''): array {
    $onionA = panel_onion_a_get($pdo);
    $onionB = panel_onion_b_get($pdo);

    if ($scripts === null || $payloads === null) {
        $scripts = [];
        $payloads = [];
        foreach (panel_domain_list($pdo) as $row) {
            $kind = strtolower((string)($row['kind'] ?? 'embed'));
            $d = panel_domain_normalize((string)($row['domain'] ?? ''));
            if ($d === '') {
                continue;
            }
            if ($kind === 'payload') {
                $payloads[] = $d;
            } elseif ($kind === 'embed') {
                $scripts[] = $d;
            }
        }
    }

    $cmd = '';
    $installCurl = '';
    if ($onionA !== '') {
        $parts = ['sudo bash install-domain-bridge-onion.sh'];
        $parts[] = '--onion-a ' . escapeshellarg($onionA);
        if ($onionB !== '') {
            $parts[] = '--onion-b ' . escapeshellarg($onionB);
        }
        foreach (array_merge($scripts, $payloads) as $d) {
            $parts[] = '--domain ' . escapeshellarg($d);
        }
        $cmd = implode(" \\\n  ", $parts);
        $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? ''));
        $tok = $token !== '' ? $token : panel_bridge_token($pdo);
        if ($reqHost !== '' && $tok !== '' && function_exists('linux_fetch_pipe_bash')) {
            $scriptUrl = request_scheme() . '://' . $reqHost
                . '/deploy/install-domain-bridge-onion.sh?token=' . urlencode($tok);
            $installCurl = linux_fetch_pipe_bash($scriptUrl, '');
        }
    }

    return [
        'onion_a' => $onionA,
        'onion_b' => $onionB,
        'install_cmd' => $cmd,
        'install_curl' => $installCurl,
        'configured' => $onionA !== '',
        'script_domains' => $scripts,
        'payload_domains' => $payloads,
    ];
}
