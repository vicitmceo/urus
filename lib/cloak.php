<?php
/**
 * Cloak: known bot / crawler / scanner IPs (GoodBots + sefinek trusted-ips-whitelist).
 * Lists: botlists/merged.txt (run update_botlists.php to refresh).
 */

function ip_matches_cidr(string $ip, string $cidr): bool {
    if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
        return false;
    }
    if (strpos($cidr, '/') === false) {
        return $ip === $cidr;
    }
    [$subnet, $maskStr] = explode('/', $cidr, 2);
    $mask = (int)$maskStr;
    if ($mask < 0 || $mask > 32) {
        return false;
    }
    $ipLong     = ip2long($ip);
    $subnetLong = ip2long($subnet);
    if ($ipLong === false || $subnetLong === false) {
        return false;
    }
    $maskLong = $mask === 0 ? 0 : (~((1 << (32 - $mask)) - 1));
    return ($ipLong & $maskLong) === ($subnetLong & $maskLong);
}

function cloak_botlists_enabled(): bool {
    return !defined('CLOAK_BOTLISTS') || CLOAK_BOTLISTS;
}

function cloak_project_root(): string {
    return basename(__DIR__) === 'lib' ? dirname(__DIR__) : __DIR__;
}

function cloak_merged_file(): string {
    return cloak_project_root() . '/botlists/merged.txt';
}

function cloak_load_merged(): void {
    static $loaded = false;
    static $exact = [];
    static $cidrs = [];

    if ($loaded) {
        return;
    }
    $loaded = true;

    $file = cloak_merged_file();
    if (!is_file($file)) {
        $GLOBALS['_cloak_exact'] = [];
        $GLOBALS['_cloak_cidrs'] = [];
        return;
    }

    foreach (file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') {
            continue;
        }
        if (strpos($line, '/') !== false) {
            $cidrs[] = $line;
        } else {
            $exact[$line] = true;
        }
    }

    $GLOBALS['_cloak_exact'] = $exact;
    $GLOBALS['_cloak_cidrs'] = $cidrs;
}

function cloak_is_listed_bot(string $ip): bool {
    if (!cloak_botlists_enabled() || $ip === '') {
        return false;
    }
    // Локальная сеть / RFC1918 — не клоаким (иначе ломается тест и LAN)
    if (function_exists('is_private_ip') && is_private_ip($ip)) {
        return false;
    }

    cloak_load_merged();
    $exact = $GLOBALS['_cloak_exact'] ?? [];
    $cidrs = $GLOBALS['_cloak_cidrs'] ?? [];

    if (isset($exact[$ip])) {
        return true;
    }

    foreach ($cidrs as $cidr) {
        if (ip_matches_cidr($ip, $cidr)) {
            return true;
        }
    }

    return false;
}

function cloak_lists_meta(): array {
    $file = cloak_merged_file();
    if (!is_file($file)) {
        return ['entries' => 0, 'updated_at' => null, 'file' => $file];
    }
    $updated = cloak_project_root() . '/botlists/updated_at.txt';
    return [
        'entries'    => count(file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: []),
        'updated_at' => is_file($updated) ? trim((string)file_get_contents($updated)) : null,
        'file'       => $file,
    ];
}
