<?php
// payload. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function file_bot_command_owner(PDO $pdo, string $token): ?int {
    try {
        $st = $pdo->prepare("SELECT bot_mode, tg_id FROM files WHERE token = ? LIMIT 1");
        $st->execute([$token]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return null;
    }
    if (!$row || !(int)($row['bot_mode'] ?? 0)) {
        return null;
    }
    $tg = (int)($row['tg_id'] ?? 0);
    return $tg > 0 ? $tg : null;
}



function file_uses_bot_commands(PDO $pdo, string $token): bool {
    return file_bot_command_owner($pdo, $token) !== null;
}



function payload_join(string $dir, string $name): string {
    $dir = rtrim(str_replace('\\', '/', $dir), '/');
    $name = ltrim(str_replace('\\', '/', $name), '/');
    return $dir === '' ? $name : ($dir . '/' . $name);
}



function payload_db_path(string $path): string {
    $path = str_replace('\\', '/', trim($path));
    if ($path === '') {
        return '';
    }
    $real = @realpath($path);
    if (is_string($real) && $real !== '') {
        return str_replace('\\', '/', $real);
    }
    return $path;
}



function payload_norm_path(string $path): string {
    $out = payload_db_path($path);
    if ($out !== '' && PHP_OS_FAMILY === 'Windows') {
        $out = strtolower($out);
    }
    return $out;
}



function payload_same_path(string $a, string $b): bool {
    $na = payload_norm_path($a);
    $nb = payload_norm_path($b);
    return $na !== '' && $na === $nb;
}



function payload_file_ready(?string $path): bool {
    return is_string($path) && $path !== '' && is_file($path) && filesize($path) > 0;
}



/**
 * Записать upload в dest так, чтобы на Windows не стереть только что залитый файл
 * (I:/x и I:\x — один файл; unlink старого пути убивал новый).
 */
function payload_install_upload(string $tmpPath, string $dest, bool $unlinkSource = true): bool {
    $dir = dirname($dest);
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        return false;
    }
    $staging = $dest . '.up-' . bin2hex(random_bytes(4));
    $ok = @move_uploaded_file($tmpPath, $staging);
    if (!$ok) {
        $ok = @copy($tmpPath, $staging);
        if ($ok && $unlinkSource) {
            @unlink($tmpPath);
        }
    }
    if (!$ok || !payload_file_ready($staging)) {
        @unlink($staging);
        return false;
    }

    $bak = $dest . '.bak';
    if (is_file($dest)) {
        @unlink($bak);
        if (!@rename($dest, $bak)) {
            @unlink($dest);
        }
    }
    if (!@rename($staging, $dest)) {
        $copied = @copy($staging, $dest);
        @unlink($staging);
        if (!$copied) {
            if (is_file($bak) && !is_file($dest)) {
                @rename($bak, $dest);
            }
            return false;
        }
    }
    if (is_file($bak)) {
        @unlink($bak);
    }
    @chmod($dest, 0644);
    return payload_file_ready($dest);
}



function payload_token_glob(string $dir, string $token): array {
    $dir = rtrim(str_replace('\\', '/', $dir), '/');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
    if ($token === '' || $dir === '' || !is_dir($dir)) {
        return [];
    }
    $found = glob($dir . '/' . $token . '.*') ?: [];
    if (PHP_OS_FAMILY === 'Windows') {
        $native = glob(str_replace('/', DIRECTORY_SEPARATOR, $dir) . DIRECTORY_SEPARATOR . $token . '.*') ?: [];
        $found = array_values(array_unique(array_merge($found, $native)));
    }
    return $found;
}



function payload_unlink_other_ext(string $dest, string $token): void {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
    if ($token === '') {
        return;
    }
    foreach (payload_token_glob(dirname($dest), $token) as $leftover) {
        $base = basename($leftover);
        if (str_contains($base, '.up-') || str_ends_with($base, '.bak')) {
            @unlink($leftover);
            continue;
        }
        if (!payload_same_path($leftover, $dest)) {
            @unlink($leftover);
        }
    }
}



function payload_unlink_token_files(string $hintPath, string $token): void {
    $dir = is_dir($hintPath) ? $hintPath : dirname($hintPath);
    foreach (payload_token_glob($dir, $token) as $leftover) {
        @unlink($leftover);
    }
}



function files_ensure_defaults(PDO $pdo, string $token): void {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    if ($token === '') {
        return;
    }
    $codes = encode_blocked_countries(default_blocked_countries());
    try {
        $pdo->prepare("
            UPDATE files SET blocked_countries = ?
            WHERE token = ?
              AND (blocked_countries IS NULL OR blocked_countries = '' OR blocked_countries = '[]')
        ")->execute([$codes, $token]);
    } catch (Throwable $e) {
    }
    try {
        $ids = stream_get_domain_ids($pdo, $token);
        if (!$ids) {
            stream_set_domain_ids($pdo, $token, []);
        }
    } catch (Throwable $e) {
    }
}



function files_backfill_defaults(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.files_defaults_v1';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    $codes = encode_blocked_countries(default_blocked_countries());
    try {
        $pdo->prepare("
            UPDATE files SET blocked_countries = ?
            WHERE blocked_countries IS NULL OR blocked_countries = '' OR blocked_countries = '[]'
        ")->execute([$codes]);
    } catch (Throwable $e) {
    }
    try {
        $st = $pdo->query("SELECT token, domain_ids FROM files");
        foreach (($st ? $st->fetchAll(PDO::FETCH_ASSOC) : []) as $row) {
            $raw = (string)($row['domain_ids'] ?? '');
            $ids = json_decode($raw, true);
            if (!is_array($ids) || !$ids) {
                stream_set_domain_ids($pdo, (string)($row['token'] ?? ''), []);
            }
        }
    } catch (Throwable $e) {
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, date('c'));
    $done = true;
}



function files_backfill_script_hosts(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.files_script_host_v1';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    try {
        panel_rebind_stream_script_domains($pdo, '');
    } catch (Throwable $e) {
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, date('c'));
    $done = true;
}



function file_owner_tg_id(PDO $pdo, string $token): int {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    if ($token === '') {
        return 0;
    }
    try {
        $st = $pdo->prepare("SELECT tg_id FROM files WHERE token = ? LIMIT 1");
        $st->execute([$token]);
        return (int)($st->fetchColumn() ?: 0);
    } catch (Throwable $e) {
        return 0;
    }
}
