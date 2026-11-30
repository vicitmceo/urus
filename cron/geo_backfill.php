<?php
/**
 * CLI: fill empty stats_ip countries via ip-api batch, then rebuild country dim.
 *   php cron/geo_backfill.php
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}

require_once __DIR__ . '/../app/config.php';

$pdo = open_stats_pdo(false);
if (function_exists('stats_agg_ensure_schema')) {
    stats_agg_ensure_schema($pdo);
}

$limit = 100;
$rounds = 15;
$filled = 0;

for ($i = 0; $i < $rounds; $i++) {
    $st = $pdo->query("
        SELECT DISTINCT ip FROM stats_ip
        WHERE (country_code IS NULL OR country_code = '' OR country = '' OR country = 'Unknown')
          AND ip != ''
        LIMIT {$limit}
    ");
    $ips = $st ? ($st->fetchAll(PDO::FETCH_COLUMN) ?: []) : [];
    if (!$ips) {
        break;
    }
    $payload = json_encode(array_map(static fn($ip) => ['query' => $ip], $ips));
    $ctx = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/json\r\n",
            'content' => $payload,
            'timeout' => 8,
        ],
    ]);
    $raw = @file_get_contents('http://ip-api.com/batch?fields=status,country,countryCode,city,query', false, $ctx);
    $rows = json_decode((string)$raw, true);
    if (!is_array($rows)) {
        fwrite(STDERR, "batch failed round {$i}\n");
        sleep(2);
        continue;
    }
    $updIp = $pdo->prepare("UPDATE stats_ip SET country=?, country_code=?, city=? WHERE ip=?");
    // LIMIT prevents unbounded write on IPs with millions of rows.
    // Multiple cron runs will catch remaining rows.
    $updStats = $pdo->prepare("UPDATE stats SET country=?, country_code=?, city=? WHERE ip=? AND (country_code='' OR country='' OR country='Unknown') LIMIT 5000");
    foreach ($rows as $g) {
        if (($g['status'] ?? '') !== 'success') {
            continue;
        }
        $ip = (string)($g['query'] ?? '');
        $cc = strtolower((string)($g['countryCode'] ?? ''));
        if ($ip === '' || strlen($cc) !== 2) {
            continue;
        }
        $country = (string)($g['country'] ?? strtoupper($cc));
        $city = (string)($g['city'] ?? '');
        $updIp->execute([$country, $cc, $city, $ip]);
        if (function_exists('geo_cache_store')) {
            geo_cache_store($ip, ['country' => $country, 'country_code' => $cc, 'city' => $city]);
        }
        $filled++;
    }
    echo "round " . ($i + 1) . " filled={$filled}\n";
    sleep(2);
}

if (function_exists('stats_agg_rebuild_country_dim')) {
    stats_agg_rebuild_country_dim($pdo, null);
    echo "country dim upserted from stats_ip_country\n";
}
echo "done filled={$filled}\n";
