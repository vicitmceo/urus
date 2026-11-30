<?php
/**
 * Copy data from users_data.db (SQLite) into PostgreSQL.
 * Usage (on the server, after install-postgres.sh and setting PG_* in config.php):
 *   php deploy/migrate-sqlite-to-pg.php
 *
 * Does not switch DB_DRIVER. After success, set define('DB_DRIVER', 'pgsql').
 */
if (PHP_SAPI !== 'cli') {
    fwrite(STDERR, "CLI only\n");
    exit(1);
}

$root = dirname(__DIR__);
require_once $root . '/app/config.php';

$sqlitePath = defined('DB_PATH') ? DB_PATH : ($root . '/users_data.db');
if (!is_file($sqlitePath)) {
    fwrite(STDERR, "SQLite not found: {$sqlitePath}\n");
    exit(1);
}
if (PG_PASS === '') {
    fwrite(STDERR, "Set PG_PASS in config.php first (from install-postgres.sh output).\n");
    exit(1);
}

$src = new PDO('sqlite:' . $sqlitePath);
$src->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$dsn = 'pgsql:host=' . PG_HOST . ';port=' . PG_PORT . ';dbname=' . PG_DB;
$dst = new PDO($dsn, PG_USER, PG_PASS);
$dst->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

if (function_exists('pg_init_schema')) {
    pg_init_schema($dst, true);
}

function sqlite_columns(PDO $src, string $table): array {
    $cols = [];
    try {
        $st = $src->query("PRAGMA table_info(" . $table . ")");
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $cols[] = (string)$row['name'];
        }
    } catch (Throwable $e) {
        return [];
    }
    return $cols;
}

function pg_columns(PDO $dst, string $table): array {
    $st = $dst->prepare("
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ?
        ORDER BY ordinal_position
    ");
    $st->execute([$table]);
    return $st->fetchAll(PDO::FETCH_COLUMN) ?: [];
}

function migrate_table(PDO $src, PDO $dst, string $table, array $serialTables = []): int {
    $srcCols = sqlite_columns($src, $table);
    if ($srcCols === []) {
        echo "  skip {$table} (not in sqlite)\n";
        return 0;
    }
    $dstCols = pg_columns($dst, $table);
    if ($dstCols === []) {
        echo "  skip {$table} (not in postgres)\n";
        return 0;
    }
    $cols = array_values(array_intersect($srcCols, $dstCols));
    if ($cols === []) {
        echo "  skip {$table} (no shared columns)\n";
        return 0;
    }
    $quoted = array_map(static fn($c) => '"' . str_replace('"', '""', $c) . '"', $cols);
    $colSql = implode(',', $quoted);
    $ph = implode(',', array_fill(0, count($cols), '?'));

    $countSrc = (int)$src->query("SELECT COUNT(*) FROM {$table}")->fetchColumn();
    echo "  {$table}: {$countSrc} rows… ";

    $sel = $src->query("SELECT {$colSql} FROM {$table}");
    $ins = $dst->prepare("INSERT INTO {$table} ({$colSql}) VALUES ({$ph}) ON CONFLICT DO NOTHING");
    $n = 0;
    $dst->beginTransaction();
    while ($row = $sel->fetch(PDO::FETCH_ASSOC)) {
        $vals = [];
        foreach ($cols as $c) {
            $vals[] = $row[$c] ?? null;
        }
        try {
            $ins->execute($vals);
            $n++;
        } catch (Throwable $e) {
            echo "\n    warn row: " . $e->getMessage() . "\n";
        }
    }
    $dst->commit();

    if (in_array($table, $serialTables, true) && in_array('id', $cols, true)) {
        try {
            $dst->exec("SELECT setval(pg_get_serial_sequence('{$table}', 'id'), COALESCE((SELECT MAX(id) FROM {$table}), 1), true)");
        } catch (Throwable $e) {}
    }
    echo "copied {$n}\n";
    return $n;
}

$tables = [
    'files',
    'templates',
    'subscriptions',
    'stats',
    'geo_ip_cache',
    'panel_domains',
    'launch_onces',
    'bot_subscriptions',
    'bots',
    'bot_agents',
    'bot_jobs',
    'dash_users',
    'dash_scans',
    'dash_meta',
    'dash_audit',
    'dash_builds',
    'dash_crypt_payloads',
    'dash_crypt_config',
];
$serial = ['stats', 'templates', 'panel_domains', 'bot_jobs', 'dash_users', 'dash_scans', 'dash_audit', 'dash_builds', 'dash_crypt_payloads'];

echo "SQLite: {$sqlitePath}\n";
echo "Postgres: " . PG_HOST . "/" . PG_DB . "\n\n";

$total = 0;
foreach ($tables as $t) {
    $total += migrate_table($src, $dst, $t, $serial);
}

$usedFile = $root . '/storage/used_ids.json';
if (!is_file($usedFile)) {
    $usedFile = $root . '/used_ids.json';
}
if (is_file($usedFile)) {
    $arr = json_decode((string)file_get_contents($usedFile), true);
    if (is_array($arr)) {
        $ins = $dst->prepare("INSERT INTO used_ids (key) VALUES (?) ON CONFLICT DO NOTHING");
        $n = 0;
        foreach ($arr as $k) {
            $k = (string)$k;
            if ($k === '') continue;
            $ins->execute([$k]);
            $n++;
        }
        echo "  used_ids.json: {$n} keys\n";
        $total += $n;
    }
}

echo "\nDone. Rows attempted: {$total}\n";
echo "Next: set define('DB_DRIVER', 'pgsql'); in config.php\n";
