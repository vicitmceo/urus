<?php
// notify. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function cfmd_log(string $tag, string $msg, ?Throwable $e = null): void {
    $line = date('Y-m-d H:i:s') . " [{$tag}] {$msg}";
    if ($e !== null) {
        $line .= ' | ' . get_class($e) . ': ' . $e->getMessage()
               . ' @ ' . basename($e->getFile()) . ':' . $e->getLine();
    }
    @file_put_contents(
        CFMD_ROOT . '/storage/error.log',
        $line . "\n",
        FILE_APPEND | LOCK_EX
    );
}



/** CLI php, never php-fpm / apache module (those hang if used as PHP_BINARY). */
function cfmd_php_cli(): string {
    $bin = (string)PHP_BINARY;
    $bad = stripos($bin, 'fpm') !== false
        || stripos($bin, 'cgi') !== false
        || stripos($bin, 'apache') !== false
        || $bin === '';
    if (!$bad && is_file($bin)) {
        return $bin;
    }
    foreach (['/usr/bin/php8.3', '/usr/bin/php8.2', '/usr/bin/php8.1', '/usr/bin/php', 'php'] as $c) {
        if ($c === 'php' || is_file($c)) {
            return $c;
        }
    }
    return 'php';
}



/** Фоновый php-скрипт (geo / notify / build) без блокировки ответа. */
function spawn_background_php(string $scriptAbs, array $args = []): void {
    if (!is_file($scriptAbs)) {
        return;
    }
    $bin = cfmd_php_cli();
    $cmd = escapeshellarg($bin) . ' ' . escapeshellarg($scriptAbs);
    foreach ($args as $a) {
        $cmd .= ' ' . escapeshellarg((string)$a);
    }
    if (PHP_OS_FAMILY === 'Windows') {
        @pclose(@popen('start /B "" ' . $cmd . ' 2>NUL', 'r'));
        return;
    }
    @exec('nohup ' . $cmd . ' >/dev/null 2>&1 &');
}



/**
 * Атомарный throttle для фоновых PHP-спавнов.
 * Хранит window_start + counter в файле. Возвращает true если можно спавнить.
 *
 * Ключевые отличия от прошлой реализации:
 *   - `fopen c+` + `flock LOCK_EX` — атомарно (нет TOCTOU race).
 *   - Скользящее окно: если прошло `windowSec` с window_start → сбрасываем.
 *   - Хранит counter как text: "ts=<epoch>;n=<int>".
 */
function cfmd_spawn_throttle(string $tag, int $windowSec, int $maxPerWindow): bool {
    $dir = CFMD_ROOT . '/storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $safe = preg_replace('/[^a-z0-9_]/i', '_', $tag) ?: 'default';
    $f = $dir . '/.spawn_throttle_' . $safe;
    $fp = @fopen($f, 'c+');
    if ($fp === false) {
        // Не смогли открыть файл — не блокируем, но и не льём шторм.
        // Один запрос из тысячи допустим (лимит будет случайным).
        return random_int(0, 15) === 0;
    }
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return random_int(0, 15) === 0;
    }
    $raw = stream_get_contents($fp) ?: '';
    $ts = 0;
    $n = 0;
    if ($raw !== '' && preg_match('/ts=(\d+);n=(\d+)/', $raw, $m)) {
        $ts = (int)$m[1];
        $n = (int)$m[2];
    }
    $now = time();
    if ($ts <= 0 || ($now - $ts) >= $windowSec) {
        // окно закрыто → новое окно
        $ts = $now;
        $n = 0;
    }
    $allow = $n < $maxPerWindow;
    if ($allow) {
        $n++;
    }
    rewind($fp);
    ftruncate($fp, 0);
    fwrite($fp, "ts={$ts};n={$n}");
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $allow;
}



/** Ограничить шторм geo_update процессов: 30 за минуту. */
function spawn_geo_update(int $rowId, string $ip): void {
    if (!cfmd_spawn_throttle('geo', 60, 30)) {
        return;
    }
    spawn_background_php(CFMD_APP . '/geo_update.php', [$rowId, $ip]);
}



/**
 * notify_execute: цель — Telegram уведомление владельцу.
 * Один worker может запустить обход всех notify-подписчиков этого токена,
 * поэтому нам не нужно >20 параллельных процессов даже на 1000 rps.
 * 20 за минуту = 1 каждые 3 секунды — с запасом.
 */
function spawn_notify_execute(string $token, string $ip): void {
    if (!cfmd_spawn_throttle('notify_exec', 60, 80)) {
        return;
    }
    spawn_background_php(CFMD_APP . '/notify_execute.php', [$token, $ip]);
}



// ─── DASH NOTIFICATIONS ───────────────────────────────────────────────────────

function dash_notif_ensure_table(PDO $pdo): void {
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS dash_notifications (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                target_tg_id INTEGER NOT NULL DEFAULT 0,
                kind       TEXT NOT NULL DEFAULT 'info',
                title      TEXT NOT NULL DEFAULT '',
                body       TEXT NOT NULL DEFAULT '',
                color      TEXT NOT NULL DEFAULT '',
                sender_id  INTEGER NOT NULL DEFAULT 0,
                auto_tag   TEXT NOT NULL DEFAULT '',
                read_at    TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
        try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_notif_target ON dash_notifications(target_tg_id)"); } catch (Throwable $e) {}
    } catch (Throwable $e) {}
}



/** Insert a notification. target_tg_id=0 means broadcast to everyone. */
function dash_notif_create(PDO $pdo, int $targetTgId, string $kind, string $title, string $body, string $color = '', int $senderId = 0, string $autoTag = ''): int {
    dash_notif_ensure_table($pdo);
    $stmt = $pdo->prepare("
        INSERT INTO dash_notifications (target_tg_id, kind, title, body, color, sender_id, auto_tag)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ");
    $stmt->execute([$targetTgId, $kind, $title, $body, $color, $senderId, $autoTag]);
    return (int)$pdo->lastInsertId();
}



/** Fetch unread + recent notifications for a user. */
function dash_notif_list(PDO $pdo, int $tgId, int $limit = 30): array {
    dash_notif_ensure_table($pdo);
    $stmt = $pdo->prepare("
        SELECT * FROM dash_notifications
        WHERE target_tg_id IN (0, ?)
        ORDER BY created_at DESC
        LIMIT ?
    ");
    $stmt->execute([$tgId, $limit]);
    return $stmt->fetchAll(PDO::FETCH_ASSOC);
}



/** Count unread notifications for a user. */
function dash_notif_unread_count(PDO $pdo, int $tgId): int {
    dash_notif_ensure_table($pdo);
    $stmt = $pdo->prepare("
        SELECT COUNT(*) FROM dash_notifications
        WHERE target_tg_id IN (0, ?) AND read_at = ''
    ");
    $stmt->execute([$tgId]);
    return (int)$stmt->fetchColumn();
}



/** Mark a single notification as read. */
function dash_notif_dismiss(PDO $pdo, int $id, int $tgId): void {
    dash_notif_ensure_table($pdo);
    $stmt = $pdo->prepare("UPDATE dash_notifications SET read_at = datetime('now') WHERE id = ? AND target_tg_id IN (0, ?) AND read_at = ''");
    $stmt->execute([$id, $tgId]);
}



/** Mark all notifications as read for a user. */
function dash_notif_dismiss_all(PDO $pdo, int $tgId): void {
    dash_notif_ensure_table($pdo);
    $stmt = $pdo->prepare("UPDATE dash_notifications SET read_at = datetime('now') WHERE target_tg_id IN (0, ?) AND read_at = ''");
    $stmt->execute([$tgId]);
}



/**
 * Auto-generate subscription expiry warnings (3d, 2d, 1d).
 * Called on each dashboard load — idempotent via auto_tag.
 */
function dash_notif_auto_sub_expiry(PDO $pdo): void {
    dash_notif_ensure_table($pdo);
    $now = time();
    $thresholds = [3, 2, 1];
    try {
        $rows = $pdo->query("
            SELECT s.tg_id, s.expires_at
            FROM subscriptions s
            WHERE s.expires_at > datetime('now')
              AND s.expires_at <= datetime('now', '+4 days')
        ")->fetchAll(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        return;
    }
    foreach ($rows as $row) {
        $tgId = (int)$row['tg_id'];
        $exp = strtotime($row['expires_at']);
        if (!$exp) continue;
        $daysLeft = (int)ceil(($exp - $now) / 86400);
        if ($daysLeft < 0) $daysLeft = 0;
        $colors = [3 => '#f0c878', 2 => '#e89050', 1 => '#e05050'];
        $kinds  = [3 => 'warning', 2 => 'warning', 1 => 'urgent'];
        $tf = function_exists('dash_t') ? 'dash_t' : null;
        $titles = [
            3 => $tf ? $tf('notif_sub_expire_3') : 'Subscription expires in 3 days',
            2 => $tf ? $tf('notif_sub_expire_2') : 'Subscription expires in 2 days',
            1 => $tf ? $tf('notif_sub_expire_1') : 'Subscription expires tomorrow!',
        ];
        $expDate = date('d.m.Y H:i', $exp);
        foreach ($thresholds as $d) {
            if ($daysLeft > $d) continue;
            $tag = "sub_expiry_{$tgId}_{$d}d";
            $exists = $pdo->prepare("SELECT 1 FROM dash_notifications WHERE auto_tag = ? LIMIT 1");
            $exists->execute([$tag]);
            if ($exists->fetchColumn()) continue;
            dash_notif_create(
                $pdo,
                $tgId,
                $kinds[$d] ?? 'warning',
                $titles[$d] ?? '',
                $expDate,
                $colors[$d] ?? '#f0c878',
                0,
                $tag
            );
        }
    }
}
