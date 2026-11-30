<?php
// Запускается в фоне: php geo_update.php <row_id> <ip>
require_once __DIR__ . '/../app/config.php';

$rowId = isset($argv[1]) ? (int)$argv[1] : 0;
$ip    = isset($argv[2]) ? trim($argv[2]) : '';

if (!$rowId || !$ip) {
    exit(1);
}

$geo = get_geo($ip);
$cc = strtolower(trim((string)($geo['country_code'] ?? '')));
if ($cc === '' || $cc === 'lo' || $cc === 'xx' || $cc === 't1') {
    exit(0);
}

$pdo = open_stats_pdo(false);
$stmt = $pdo->prepare("UPDATE stats SET country=?, country_code=?, city=? WHERE id=?");
db_retry(function () use ($stmt, $geo, $rowId) {
    $stmt->execute([$geo['country'], $geo['country_code'], $geo['city'], $rowId]);
}, 'geo_update');
try {
    $row = $pdo->prepare("SELECT token, ip FROM stats WHERE id=?");
    $row->execute([$rowId]);
    $hit = $row->fetch(PDO::FETCH_ASSOC);
    if ($hit && function_exists('stats_agg_ensure_schema')) {
        stats_agg_ensure_schema($pdo);
        $pdo->prepare("
            UPDATE stats_ip SET country=?, country_code=?, city=?
            WHERE token=? AND ip=?
        ")->execute([
            $geo['country'], $geo['country_code'], $geo['city'],
            $hit['token'], $hit['ip'],
        ]);
        // Do not rebuild country dim from stats_ip — that full-scan locks captcha writes.
    }
} catch (Throwable $e) {
}
