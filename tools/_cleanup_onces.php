<?php
chdir(dirname(__DIR__));
require_once __DIR__ . '/../app/config.php';

$pdo = open_stats_pdo(false);
$pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
@ini_set('max_execution_time', '0');
@set_time_limit(0);

$batch = 20000;
$maxBatches = 800;
$deleted = 0;

echo "=== LAUNCH_ONCES STATS ===\n";
$total = (int)$pdo->query('SELECT COUNT(*) FROM launch_onces')->fetchColumn();
$used = (int)$pdo->query('SELECT COUNT(*) FROM launch_onces WHERE used_at IS NOT NULL')->fetchColumn();
echo "total: " . number_format($total) . "\n";
echo "used: " . number_format($used) . "\n";

echo "=== CLEANUP ===\n";
$sql = "DELETE FROM launch_onces
        WHERE used_at IS NULL
          AND created_at < DATE_SUB(NOW(), INTERVAL 1 HOUR)
        LIMIT {$batch}";

for ($i = 0; $i < $maxBatches; $i++) {
    $tries = 0;
    while (true) {
        try {
            $n = $pdo->exec($sql);
            break;
        } catch (Throwable $e) {
            $tries++;
            $msg = $e->getMessage();
            if ($tries < 8 && (str_contains($msg, '1205') || str_contains($msg, 'Lock wait'))) {
                echo "batch {$i}: lock wait, retry {$tries}\n";
                sleep(min(20, 2 * $tries));
                continue;
            }
            echo "STOP after " . number_format($deleted) . ": {$msg}\n";
            exit(1);
        }
    }
    $n = (int)$n;
    $deleted += $n;
    echo "batch {$i}: deleted {$n} (total: " . number_format($deleted) . ")\n";
    if ($n < $batch) {
        break;
    }
    usleep(150000);
}

echo "DONE deleted=" . number_format($deleted) . "\n";
