<?php
/**
 * Copy users_data.db (SQLite) → MySQL.
 *
 * 1) bash deploy/install-mysql.sh
 * 2) Put MYSQL_* in config.php (leave DB_DRIVER=sqlite)
 * 3) php deploy/migrate-sqlite-to-mysql.php
 * 4) define('DB_DRIVER', 'mysql');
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
if (!defined('MYSQL_PASS') || MYSQL_PASS === '') {
    fwrite(STDERR, "Set MYSQL_PASS in config.php first (from install-mysql.sh).\n");
    exit(1);
}

$src = new PDO('sqlite:' . $sqlitePath);
$src->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$host = defined('MYSQL_HOST') ? MYSQL_HOST : '127.0.0.1';
$port = defined('MYSQL_PORT') ? (int)MYSQL_PORT : 3306;
$db = defined('MYSQL_DB') ? MYSQL_DB : 'cfmd';
$user = defined('MYSQL_USER') ? MYSQL_USER : 'cfmd';
$dsn = 'mysql:host=' . $host . ';port=' . $port . ';dbname=' . $db . ';charset=utf8mb4';
$dst = new CfmdPDO($dsn, $user, MYSQL_PASS, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_EMULATE_PREPARES => false,
]);
$dst->useMysqlSql = true;

echo "Creating MySQL schema…\n";
init_stats_db($dst);
if (is_file($root . '/app/build_runner.php')) {
    require_once $root . '/app/build_runner.php';
    if (function_exists('init_dash_builds_db')) {
        try { init_dash_builds_db($dst); } catch (Throwable $e) {
            fwrite(STDERR, "init_dash_builds_db: " . $e->getMessage() . "\n");
        }
    }
}

function sqlite_columns(PDO $src, string $table): array {
    $cols = [];
    try {
        $st = $src->query('PRAGMA table_info(' . $table . ')');
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $cols[] = (string)$row['name'];
        }
    } catch (Throwable $e) {
        return [];
    }
    return $cols;
}

function mysql_columns(PDO $dst, string $table): array {
    $st = $dst->prepare("
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = ?
        ORDER BY ordinal_position
    ");
    $st->execute([$table]);
    return $st->fetchAll(PDO::FETCH_COLUMN) ?: [];
}

function migrate_table(PDO $src, PDO $dst, string $table): int {
    $srcCols = sqlite_columns($src, $table);
    if ($srcCols === []) {
        echo "  skip {$table} (not in sqlite)\n";
        return 0;
    }
    $dstCols = mysql_columns($dst, $table);
    if ($dstCols === []) {
        echo "  skip {$table} (not in mysql)\n";
        return 0;
    }
    $cols = array_values(array_intersect($srcCols, $dstCols));
    if ($cols === []) {
        echo "  skip {$table} (no shared columns)\n";
        return 0;
    }
    $quoted = array_map(static fn($c) => '`' . str_replace('`', '``', $c) . '`', $cols);
    $colSql = implode(',', $quoted);
    $ph = implode(',', array_fill(0, count($cols), '?'));

    $countSrc = (int)$src->query("SELECT COUNT(*) FROM {$table}")->fetchColumn();
    echo "  {$table}: {$countSrc} rows… ";

    $sel = $src->query("SELECT {$colSql} FROM {$table}");
    $writeSql = in_array($table, ['dash_users', 'subscriptions', 'bot_subscriptions'], true)
        ? "REPLACE INTO `{$table}` ({$colSql}) VALUES ({$ph})"
        : "INSERT IGNORE INTO `{$table}` ({$colSql}) VALUES ({$ph})";
    $ins = $dst->prepare($writeSql);
    $n = 0;
    $dtCols = ['created_at', 'used_at', 'done_at', 'expires_at', 'last_seen', 'finished_at'];
    $dst->beginTransaction();
    while ($row = $sel->fetch(PDO::FETCH_ASSOC)) {
        $vals = [];
        foreach ($cols as $c) {
            $v = $row[$c] ?? null;
            if (in_array($c, $dtCols, true) && ($v === '' || $v === null)) {
                $v = null;
            }
            $vals[] = $v;
        }
        try {
            $ins->execute($vals);
            $n++;
        } catch (Throwable $e) {
            echo "\n    warn: " . $e->getMessage() . "\n";
        }
    }
    $dst->commit();

    if (in_array('id', $cols, true)) {
        try {
            $max = (int)$dst->query("SELECT COALESCE(MAX(id),0) FROM `{$table}`")->fetchColumn();
            if ($max > 0) {
                $dst->exec("ALTER TABLE `{$table}` AUTO_INCREMENT = " . ($max + 1));
            }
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

echo "SQLite: {$sqlitePath}\n";
echo "MySQL: {$host}/{$db}\n\n";

$total = 0;
foreach ($tables as $t) {
    $total += migrate_table($src, $dst, $t);
}

echo "\nDone. {$total} rows copied.\n";
echo "Next: set define('DB_DRIVER', 'mysql'); in config.php\n";
echo "SQLite file is kept as backup.\n";
