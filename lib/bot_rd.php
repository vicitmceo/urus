<?php
function bot_rd_dir(): string {
    $d = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'bot_rd';
    if (!is_dir($d)) {
        @mkdir($d, 0755, true);
    }
    return $d;
}

function bot_blob_dir(): string {
    $d = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'bot_blobs';
    if (!is_dir($d)) {
        @mkdir($d, 0755, true);
    }
    return $d;
}

function bot_rd_id(string $aid): string {
    return preg_replace('/[^a-zA-Z0-9]/', '', $aid) ?? '';
}

function bot_rd_watch_path(string $aid): string {
    return bot_rd_dir() . DIRECTORY_SEPARATOR . bot_rd_id($aid) . '.watch';
}

function bot_rd_frame_path(string $aid): string {
    return bot_rd_dir() . DIRECTORY_SEPARATOR . bot_rd_id($aid) . '.jpg';
}

function bot_rd_meta_path(string $aid): string {
    return bot_rd_dir() . DIRECTORY_SEPARATOR . bot_rd_id($aid) . '.meta';
}

function bot_rd_inbox_path(string $aid): string {
    return bot_rd_dir() . DIRECTORY_SEPARATOR . bot_rd_id($aid) . '.in';
}

function bot_rd_set_watch(string $aid, int $quality = 1): void {
    $aid = bot_rd_id($aid);
    if ($aid === '') {
        return;
    }
    if ($quality <= 0) {
        @unlink(bot_rd_watch_path($aid));
        return;
    }
    $quality = $quality >= 2 ? 2 : 1;
    file_put_contents(bot_rd_watch_path($aid), $quality . ' ' . (string)time());
}

function bot_rd_watch_level(string $aid): int {
    $aid = bot_rd_id($aid);
    if ($aid === '') {
        return 0;
    }
    $p = bot_rd_watch_path($aid);
    if (!is_file($p)) {
        return 0;
    }
    $raw = trim((string)@file_get_contents($p));
    $parts = preg_split('/\s+/', $raw) ?: [];
    $lvl = (int)($parts[0] ?? 0);
    $ts = (int)($parts[1] ?? 0);
    if ($ts > 0 && (time() - $ts) > 15) {
        @unlink($p);
        return 0;
    }
    return $lvl >= 2 ? 2 : ($lvl === 1 ? 1 : 0);
}

function bot_rd_save_frame(string $aid, string $jpeg, int $w, int $h, int $sw, int $sh): void {
    $aid = bot_rd_id($aid);
    if ($aid === '' || strlen($jpeg) < 32) {
        return;
    }
    $tmp = bot_rd_frame_path($aid) . '.tmp';
    file_put_contents($tmp, $jpeg);
    @rename($tmp, bot_rd_frame_path($aid));
    file_put_contents(bot_rd_meta_path($aid), json_encode([
        'w' => $w,
        'h' => $h,
        'sw' => $sw,
        'sh' => $sh,
        'ts' => time(),
        'n' => strlen($jpeg),
    ]));
}

function bot_rd_push_input(string $aid, string $line): void {
    $aid = bot_rd_id($aid);
    $line = trim(str_replace(["\r", "\n"], ' ', $line));
    if ($aid === '' || $line === '') {
        return;
    }
    $p = bot_rd_inbox_path($aid);
    $fh = @fopen($p, 'ab');
    if (!$fh) {
        return;
    }
    @flock($fh, LOCK_EX);
    $sz = (int)@filesize($p);
    if ($sz > 80000) {
        ftruncate($fh, 0);
    }
    fwrite($fh, $line . "\n");
    fflush($fh);
    @flock($fh, LOCK_UN);
    fclose($fh);
}

function bot_rd_take_input(string $aid): string {
    $aid = bot_rd_id($aid);
    if ($aid === '') {
        return '';
    }
    $p = bot_rd_inbox_path($aid);
    if (!is_file($p)) {
        return '';
    }
    $fh = @fopen($p, 'c+b');
    if (!$fh) {
        return '';
    }
    @flock($fh, LOCK_EX);
    $raw = stream_get_contents($fh) ?: '';
    ftruncate($fh, 0);
    rewind($fh);
    @flock($fh, LOCK_UN);
    fclose($fh);
    $lines = [];
    foreach (preg_split("/\n+/", $raw) ?: [] as $ln) {
        $ln = trim($ln);
        if ($ln !== '') {
            $lines[] = $ln;
        }
    }
    if (count($lines) > 80) {
        $lines = array_slice($lines, -80);
    }
    return implode(';', $lines);
}

function bot_blob_put(string $bytes, string $name = ''): ?string {
    if ($bytes === '' || strlen($bytes) > 24 * 1048576) {
        return null;
    }
    $id = bin2hex(random_bytes(16));
    $dir = bot_blob_dir();
    file_put_contents($dir . DIRECTORY_SEPARATOR . $id . '.bin', $bytes);
    file_put_contents($dir . DIRECTORY_SEPARATOR . $id . '.json', json_encode([
        'name' => substr($name, 0, 180),
        'n' => strlen($bytes),
        'ts' => time(),
    ]));
    return $id;
}

function bot_blob_path(string $id): string {
    $id = preg_replace('/[^a-f0-9]/', '', strtolower($id)) ?? '';
    if (strlen($id) !== 32) {
        return '';
    }
    return bot_blob_dir() . DIRECTORY_SEPARATOR . $id . '.bin';
}

function bot_blob_url(PDO $pdo, array $pool, string $blobId): string {
    $path = sanitize_stream_path((string)($pool['stream_path'] ?? ''));
    $proto = request_scheme() . '://';
    $hosts = function_exists('bot_stage_hosts') ? bot_stage_hosts($pdo) : [(string)($_SERVER['HTTP_HOST'] ?? 'localhost')];
    $host = (string)($hosts[0] ?? 'localhost');
    return rtrim($proto . $host, '/') . '/bot/' . $path . '/b/' . $blobId;
}
