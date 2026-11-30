<?php
/**
 * Ночная чистка. Одна пачка — 200 строк, между пачками пауза,
 * чтобы панель и боты не ждали блокировку на десятки тысяч строк.
 *   php cron/cleanup_old_stats.php
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}

require_once __DIR__ . '/../app/config.php';

if (!db_is_mysql()) {
    echo "sqlite skip\n";
    exit(0);
}

$pdo = open_stats_pdo(false);
$batch = 200;
$rounds = 25;
$cut = date('Y-m-d H:i:s', time() - 30 * 86400);

$purge = static function (PDO $pdo, string $sql) use ($batch, $rounds, $cut): int {
    $st = $pdo->prepare($sql);
    $n = 0;
    for ($i = 0; $i < $rounds; $i++) {
        $st->execute([$cut]);
        $c = (int)$st->rowCount();
        $n += $c;
        if ($c < $batch) {
            break;
        }
        usleep(150000);
    }
    return $n;
};

$stats = $purge($pdo, "DELETE FROM stats WHERE created_at < ? LIMIT {$batch}");
$ips = $purge($pdo, "DELETE FROM stats_ip WHERE last_seen < ? LIMIT {$batch}");
echo "deleted stats={$stats} stats_ip={$ips}\n";
