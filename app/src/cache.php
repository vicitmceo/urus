<?php
// cache. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function dash_cache_dir(): string {
    return CFMD_ROOT . '/storage/dash_cache';
}



function dash_cache_get(string $key, int $ttlSec = 300): ?string {
    $f = dash_cache_dir() . '/' . hash('sha256', $key) . '.json';
    if (!is_file($f)) {
        return null;
    }
    $mtime = @filemtime($f);
    if ($mtime === false || (time() - $mtime) >= $ttlSec) {
        return null;
    }
    $raw = @file_get_contents($f);
    return ($raw !== false && $raw !== '') ? $raw : null;
}



function dash_cache_set(string $key, string $json): void {
    $dir = dash_cache_dir();
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents($dir . '/' . hash('sha256', $key) . '.json', $json, LOCK_EX);
}



function dash_cache_flush(): void {
    $dir = dash_cache_dir();
    if (!is_dir($dir)) {
        return;
    }
    foreach (glob($dir . '/*.json') ?: [] as $f) {
        @unlink($f);
    }
}
