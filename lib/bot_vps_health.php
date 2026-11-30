<?php
/** Live ping of self-hosted bot bridges. Not loaded on the traffic hot path. */

function bot_vps_health_cache_path(): string {
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.bot_vps_health.json';
}

/** @return list<string> */
function bot_vps_hosts_for_pool(array $pool): array {
    $out = [];
    $add = static function (string $h) use (&$out): void {
        $h = function_exists('panel_domain_normalize') ? panel_domain_normalize($h) : trim($h);
        if ($h === '' || in_array($h, $out, true)) {
            return;
        }
        $out[] = $h;
    };
    $add((string)($pool['bridge_host'] ?? ''));
    if (function_exists('bot_parse_discovery_proxy_ips')) {
        foreach (bot_parse_discovery_proxy_ips($pool['discovery_proxy_ips'] ?? '[]') as $ip) {
            $add((string)$ip);
        }
    }
    return $out;
}

function bot_vps_health_http_get(string $url, int $timeoutSec = 1): ?string {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch === false) {
            return null;
        }
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => min(2, $timeoutSec),
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => ['Accept: text/plain'],
        ]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($body === false || $code < 200 || $code >= 400) {
            return null;
        }
        return (string)$body;
    }
    $ctx = stream_context_create([
        'http' => ['timeout' => $timeoutSec, 'ignore_errors' => true],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $body = @file_get_contents($url, false, $ctx);
    return is_string($body) ? $body : null;
}

function bot_vps_probe_host(string $host, string $preferScheme = 'http'): array {
    $host = function_exists('panel_domain_normalize') ? panel_domain_normalize($host) : trim($host);
    if (filter_var($host, FILTER_VALIDATE_IP)) {
        if (!function_exists('cfmd_ip_is_public') || !cfmd_ip_is_public($host)) {
            return ['ok' => 0, 'ms' => 0];
        }
    } elseif (!function_exists('cfmd_host_is_public') || !cfmd_host_is_public($host)) {
        return ['ok' => 0, 'ms' => 0];
    }
    $urlHost = $host;
    if (filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
        $urlHost = '[' . $host . ']';
    }
    $schemes = filter_var($host, FILTER_VALIDATE_IP)
        ? ['http']
        : ($preferScheme === 'https' ? ['https', 'http'] : ['http', 'https']);
    foreach ($schemes as $sch) {
        $url = $sch . '://' . $urlHost . '/cfmd-bridge-health';
        $t0 = microtime(true);
        $body = bot_vps_health_http_get($url, 1);
        $ms = (int)max(0, round((microtime(true) - $t0) * 1000));
        if (is_string($body) && preg_match('/\bok\b/i', $body)) {
            return ['ok' => 1, 'ms' => $ms];
        }
    }
    return ['ok' => 0, 'ms' => 0];
}

/**
 * @return array<string,array{ok:int,ms:int,ts:int}>
 */
function bot_vps_health_map(array $pool, bool $refresh = false): array {
    $hosts = bot_vps_hosts_for_pool($pool);
    $now = time();
    $all = [];
    $raw = @file_get_contents(bot_vps_health_cache_path());
    $file = is_string($raw) ? json_decode($raw, true) : null;
    if (is_array($file) && isset($file['hosts']) && is_array($file['hosts'])) {
        $all = $file['hosts'];
    }
    $out = [];
    $stale = false;
    foreach ($hosts as $h) {
        $row = is_array($all[$h] ?? null) ? $all[$h] : null;
        $age = $row ? ($now - (int)($row['ts'] ?? 0)) : 999;
        if ($refresh || $row === null || $age > 60) {
            $stale = true;
        }
        $out[$h] = [
            'ok' => (int)($row['ok'] ?? 0),
            'ms' => (int)($row['ms'] ?? 0),
            'ts' => (int)($row['ts'] ?? 0),
        ];
    }
    if (!$stale && !$refresh) {
        return $out;
    }
    if (PHP_SAPI !== 'cli') {
        $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($pool['token'] ?? '')) ?? '';
        if ($token !== '' && function_exists('spawn_background_php') && function_exists('cfmd_spawn_throttle')
            && cfmd_spawn_throttle('vps_' . $token, 20, 1)) {
            spawn_background_php(dirname(__DIR__) . '/cron/bot_vps_health_refresh.php', [$token]);
        }
        return $out;
    }
    $scheme = strtolower(trim((string)($pool['bridge_scheme'] ?? 'http')));
    if ($scheme !== 'https') {
        $scheme = 'http';
    }
    foreach ($hosts as $h) {
        $row = is_array($all[$h] ?? null) ? $all[$h] : null;
        $age = $row ? ($now - (int)($row['ts'] ?? 0)) : 999;
        if (!$refresh && $row !== null && $age <= 60) {
            continue;
        }
        $probe = bot_vps_probe_host($h, $scheme);
        $all[$h] = [
            'ok' => !empty($probe['ok']) ? 1 : 0,
            'ms' => (int)($probe['ms'] ?? 0),
            'ts' => $now,
        ];
        $out[$h] = $all[$h];
    }
    @file_put_contents(
        bot_vps_health_cache_path(),
        json_encode(['ts' => $now, 'hosts' => $all], JSON_UNESCAPED_SLASHES),
        LOCK_EX
    );
    return $out;
}
