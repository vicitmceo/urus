<?php
// panel. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function dashboard_path(string $suffix = ''): string {
    $base = '/' . trim(DASHBOARD_SLUG, '/');
    if ($suffix === '') return $base;
    return rtrim($base, '/') . '/' . ltrim($suffix, '/');
}



function panel_request_host(): string {
    return request_public_host();
}



function panel_host_kind(PDO $pdo, string $host): ?string {
    $host = panel_domain_normalize($host);
    if ($host === '') {
        return null;
    }
    foreach (panel_domain_list($pdo) as $row) {
        if (panel_domain_normalize((string)($row['domain'] ?? '')) === $host) {
            return panel_domain_norm_kind((string)($row['kind'] ?? 'embed'));
        }
    }
    try {
        ensure_user_domains_table($pdo);
        $st = $pdo->prepare("SELECT kind FROM user_domains WHERE domain = ? LIMIT 1");
        $st->execute([$host]);
        $k = strtolower((string)($st->fetchColumn() ?: ''));
        if ($k !== '') {
            return $k === 'payload' ? 'payload' : 'embed';
        }
    } catch (Throwable $e) {
        cfmd_log('routing', 'panel_host_kind user_domains lookup failed for ' . $host, $e);
    }
    return null;
}



/** Tor HS hostname for /dashboard only. File is public hostname, not a key. */
function panel_admin_onion_hosts(): array {
    $out = [];
    $paths = ['/etc/cfmd-onion/dash.onion'];
    if (defined('CFMD_ROOT')) {
        $paths[] = CFMD_ROOT . '/storage/dash.onion';
    }
    foreach ($paths as $p) {
        if (!is_file($p)) {
            continue;
        }
        $h = panel_domain_normalize(trim((string)@file_get_contents($p)));
        if ($h !== '' && substr($h, -6) === '.onion' && !in_array($h, $out, true)) {
            $out[] = $h;
        }
    }
    return $out;
}



function panel_request_is_admin_onion(): bool {
    $host = panel_request_host();
    return $host !== '' && in_array($host, panel_admin_onion_hosts(), true);
}



/** IPs allowed to send Host: dash.onion (localhost HS or cheap dash-proxy VPS). */
function panel_dash_proxy_peers(): array {
    $out = ['127.0.0.1', '::1'];
    $paths = ['/etc/cfmd-onion/dash-proxy.ips'];
    if (defined('CFMD_ROOT')) {
        $paths[] = CFMD_ROOT . '/storage/dash-proxy.ips';
    }
    foreach ($paths as $p) {
        if (!is_file($p)) {
            continue;
        }
        foreach (preg_split('/\R+/', (string)@file_get_contents($p)) ?: [] as $line) {
            $ip = trim($line);
            if ($ip === '' || $ip[0] === '#') {
                continue;
            }
            if (filter_var($ip, FILTER_VALIDATE_IP) && !in_array($ip, $out, true)) {
                $out[] = $ip;
            }
        }
    }
    return $out;
}



function panel_admin_hosts(PDO $pdo): array {
    $out = [];
    if (defined('PANEL_ADMIN_HOSTS')) {
        $raw = trim((string)PANEL_ADMIN_HOSTS);
        if ($raw !== '' && $raw !== '*') {
            foreach (explode(',', $raw) as $h) {
                $h = panel_domain_normalize(trim($h));
                if ($h !== '' && !in_array($h, $out, true)) {
                    $out[] = $h;
                }
            }
        }
    }
    foreach (panel_domain_list($pdo) as $row) {
        if (strtolower((string)($row['kind'] ?? '')) !== 'admin') {
            continue;
        }
        $d = panel_domain_normalize((string)($row['domain'] ?? ''));
        if ($d !== '' && !in_array($d, $out, true)) {
            $out[] = $d;
        }
    }
    foreach (panel_admin_onion_hosts() as $h) {
        if (!in_array($h, $out, true)) {
            $out[] = $h;
        }
    }
    return $out;
}



/** /dashboard и stats API — только admin-host. payload/embed/bridge — НИКОГДА. */
function panel_host_allows_dashboard(?PDO $pdo = null): bool {
    $host = panel_request_host();
    if ($host === '') {
        return false;
    }
    $loop = bot_is_loopback_host($host);
    try {
        $pdo = $pdo ?? open_stats_pdo(false);
    } catch (Throwable $e) {
        return $loop;
    }
    $kind = panel_host_kind($pdo, $host);
    if ($kind === 'payload' || $kind === 'embed' || $kind === 'bridge') {
        return false;
    }
    $admins = panel_admin_hosts($pdo);
    if ($admins) {
        return in_array($host, $admins, true);
    }
    if (panel_domain_list($pdo)) {
        return $loop || $kind === 'admin';
    }
    try {
        ensure_user_domains_table($pdo);
        $n = (int)$pdo->query("SELECT COUNT(*) FROM user_domains")->fetchColumn();
        if ($n > 0) {
            return $loop || $kind === 'admin';
        }
    } catch (Throwable $e) {
    }
    return $loop || $kind === null || $kind === 'admin';
}



/** All hosts that belong to this panel (admin/payload/embed/bridge + user domains). */
function panel_owned_hosts(PDO $pdo): array {
    $out = [];
    foreach (panel_domain_list($pdo) as $row) {
        $d = panel_domain_normalize((string)($row['domain'] ?? ''));
        if ($d !== '') {
            $out[$d] = true;
        }
    }
    foreach (panel_admin_hosts($pdo) as $d) {
        if ($d !== '') {
            $out[$d] = true;
        }
    }
    try {
        ensure_user_domains_table($pdo);
        $st = $pdo->query("SELECT domain FROM user_domains");
        foreach (($st ? $st->fetchAll(PDO::FETCH_COLUMN) : []) as $d) {
            $d = panel_domain_normalize((string)$d);
            if ($d !== '') {
                $out[$d] = true;
            }
        }
    } catch (Throwable $e) {
    }
    return array_keys($out);
}



/** Явно помеченный admin-хост — только панель, без payload/bot/share. */
function panel_host_is_admin_only(?PDO $pdo = null): bool {
    $host = panel_request_host();
    if ($host === '' || bot_is_loopback_host($host)) {
        return false;
    }
    // Fast-path: явный список из константы PANEL_ADMIN_HOSTS (не требует БД).
    // Работает даже при недоступной БД → payload на admin-host не откроется.
    if (defined('PANEL_ADMIN_HOSTS')) {
        $raw = trim((string)PANEL_ADMIN_HOSTS);
        if ($raw !== '' && $raw !== '*') {
            foreach (explode(',', $raw) as $h) {
                $h = panel_domain_normalize(trim($h));
                if ($h !== '' && $h === $host) {
                    return true;
                }
            }
        }
    }
    try {
        $pdo = $pdo ?? open_stats_pdo(false);
    } catch (Throwable $e) {
        // Fail-closed: если БД недоступна и хост НЕ в whitelist —
        // считать «не admin» безопаснее чем блокировать весь payload.
        cfmd_log('routing', 'panel_host_is_admin_only: DB unavailable for host=' . $host, $e);
        return false;
    }
    if (panel_host_kind($pdo, $host) === 'admin') {
        return true;
    }
    $admins = panel_admin_hosts($pdo);
    return $admins !== [] && in_array($host, $admins, true);
}



function panel_deny_payload_on_admin_host(): void {
    if (!panel_host_is_admin_only()) {
        return;
    }
    panel_http_gone();
}



/** loopback/IP без порта в БД → подставить порт из текущего HTTP_HOST (serve.bat). */
function public_host_with_dev_port(string $host): string {
    $host = panel_domain_normalize($host);
    if ($host === '' || str_contains($host, ':') || str_starts_with($host, '[')) {
        return $host;
    }
    if (!bot_is_loopback_host($host)) {
        return $host;
    }
    $req = trim(explode(',', (string)($_SERVER['HTTP_HOST'] ?? ''))[0]);
    if ($req === '' || !str_contains($req, ':')) {
        return $host;
    }
    if (bot_is_loopback_host($req)) {
        return panel_domain_normalize($req);
    }
    return $host;
}



function panel_internal_hosts(?PDO $pdo = null): array {
    static $memo = null;
    if (is_array($memo)) {
        return $memo;
    }
    $file = CFMD_ROOT . '/storage/.panel_internal_hosts';
    if (is_file($file) && (time() - (int)filemtime($file)) < 90) {
        $j = json_decode((string)@file_get_contents($file), true);
        if (is_array($j)) {
            $memo = [];
            foreach ($j as $h) {
                $h = function_exists('panel_domain_normalize') ? panel_domain_normalize((string)$h) : strtolower(trim((string)$h));
                if ($h !== '') {
                    $memo[] = $h;
                }
            }
            return $memo;
        }
    }
    $set = [];
    try {
        $pdo = $pdo ?? (function_exists('open_stats_pdo') ? open_stats_pdo(false) : null);
        if ($pdo instanceof PDO) {
            foreach (function_exists('panel_bridge_hosts') ? panel_bridge_hosts($pdo) : [] as $h) {
                $set[$h] = true;
            }
            foreach (function_exists('panel_admin_hosts') ? panel_admin_hosts($pdo) : [] as $h) {
                $set[$h] = true;
            }
        }
    } catch (Throwable $e) {
    }
    $memo = array_keys($set);
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($file, json_encode(array_values($memo)));
    return $memo;
}



function is_panel_internal_host(string $host, ?PDO $pdo = null): bool {
    $host = function_exists('panel_domain_normalize') ? panel_domain_normalize($host) : strtolower(trim($host));
    return $host !== '' && in_array($host, panel_internal_hosts($pdo), true);
}



function host_usable_for_victim(string $host, ?PDO $pdo = null): bool {
    $host = function_exists('panel_domain_normalize') ? panel_domain_normalize($host) : strtolower(trim($host));
    if ($host === '' || $host === 'localhost' || filter_var($host, FILTER_VALIDATE_IP)) {
        return false;
    }
    return !is_panel_internal_host($host, $pdo);
}
