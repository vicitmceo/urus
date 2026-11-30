<?php
/**
 * Serial crypt-build worker. HTTP only enqueues; this process compiles one job at a time.
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}
@set_time_limit(0);
@ignore_user_abort(true);

require_once __DIR__ . '/../app/config.php';
require_once __DIR__ . '/../app/build_runner.php';

$lockPath = __DIR__ . '/../storage/.build_worker.lock';
$dir = dirname($lockPath);
if (!is_dir($dir)) {
    @mkdir($dir, 0755, true);
}
$fp = @fopen($lockPath, 'c');
if (!$fp || !flock($fp, LOCK_EX | LOCK_NB)) {
    if (is_resource($fp)) {
        fclose($fp);
    }
    exit(0);
}

$pdo = open_stats_pdo(false);
init_dash_builds_db($pdo);
build_expire_stale_runs($pdo);

while (true) {
    $stmt = $pdo->query("SELECT id FROM dash_builds WHERE status = 'queued' ORDER BY id ASC LIMIT 1");
    $id = (int)($stmt ? $stmt->fetchColumn() : 0);
    if ($id <= 0) {
        break;
    }
    try {
        build_execute_job($pdo, $id);
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('build_worker', 'job failed', $e);
        }
        try {
            $pdo->prepare("UPDATE dash_builds SET status = 'fail', error_msg = ?, finished_at = datetime('now') WHERE id = ? AND status IN ('queued','running')")
                ->execute([substr($e->getMessage(), 0, 240), $id]);
        } catch (Throwable $e2) {
        }
    }
}

flock($fp, LOCK_UN);
fclose($fp);
