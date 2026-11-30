<?php
/**
 * Re-copy users, files, streams, bots from SQLite into MySQL (REPLACE).
 * Run on the server after BIGINT columns exist:
 *   php /var/www/html/deploy/fix-mysql-users.php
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
try { $dst->exec("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'"); } catch (Throwable $e) {}

function mysql_print_col_type(PDO $pdo, string $table, string $col): string {
    try {
        $st = $pdo->prepare("
            SELECT COLUMN_TYPE FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
            LIMIT 1
        ");
        $st->execute([$table, $col]);
        $t = (string)$st->fetchColumn();
        return $t !== '' ? $t : '(missing)';
    } catch (Throwable $e) {
        return '(error)';
    }
}

function copy_replace(PDO $src, PDO $dst, string $table): int {
    $srcCols = [];
    foreach ($src->query('PRAGMA table_info(' . $table . ')')->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $srcCols[] = (string)$row['name'];
    }
    $st = $dst->prepare("
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = DATABASE() AND table_name = ?
    ");
    $st->execute([$table]);
    $dstCols = $st->fetchAll(PDO::FETCH_COLUMN) ?: [];
    $cols = array_values(array_intersect($srcCols, $dstCols));
    if ($cols === []) {
        echo "  skip {$table}\n";
        return 0;
    }
    $quoted = array_map(static fn($c) => '`' . str_replace('`', '``', $c) . '`', $cols);
    $colSql = implode(',', $quoted);
    $ph = implode(',', array_fill(0, count($cols), '?'));
    $sel = $src->query("SELECT {$colSql} FROM {$table}");
    $ins = $dst->prepare("REPLACE INTO `{$table}` ({$colSql}) VALUES ({$ph})");
    $n = 0;
    $dtCols = ['created_at', 'expires_at', 'last_seen', 'used_at', 'done_at', 'finished_at'];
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
            echo "    skip {$table} row: " . $e->getMessage() . "\n";
        }
    }
    $dst->commit();
    echo "  {$table}: {$n} rows replaced\n";
    return $n;
}

echo "Forcing BIGINT on id columns…\n";
@unlink($root . '/storage/.mysql_bigint_ids');
mysql_ensure_bigint_ids($dst);
foreach (['dash_users', 'files', 'subscriptions', 'bots'] as $t) {
    echo "  {$t}.tg_id = " . mysql_print_col_type($dst, $t, 'tg_id') . "\n";
}

echo "Ensuring schema…\n";
try {
    init_stats_db($dst);
} catch (Throwable $e) {
    echo "init_stats_db: " . $e->getMessage() . "\n";
}
try {
    mysql_ensure_dash_user_columns($dst);
} catch (Throwable $e) {
    echo "mysql_ensure_dash_user_columns: " . $e->getMessage() . "\n";
}
@unlink($root . '/storage/.mysql_bigint_ids');
mysql_ensure_bigint_ids($dst);
echo "  dash_users.tg_id = " . mysql_print_col_type($dst, 'dash_users', 'tg_id') . "\n";
echo "  files.tg_id = " . mysql_print_col_type($dst, 'files', 'tg_id') . "\n";

echo "Overwriting MySQL panel data from SQLite…\n";
copy_replace($src, $dst, 'dash_users');
copy_replace($src, $dst, 'subscriptions');
copy_replace($src, $dst, 'bot_subscriptions');
copy_replace($src, $dst, 'files');
copy_replace($src, $dst, 'templates');
copy_replace($src, $dst, 'bots');
copy_replace($src, $dst, 'panel_domains');
if (function_exists('dash_cache_flush')) {
    dash_cache_flush();
}
$nUsers = (int)$dst->query('SELECT COUNT(*) FROM dash_users')->fetchColumn();
$nFiles = (int)$dst->query('SELECT COUNT(*) FROM files')->fetchColumn();
$nStats = (int)$dst->query('SELECT COUNT(*) FROM stats')->fetchColumn();
echo "MySQL dash_users: {$nUsers}\n";
echo "MySQL files: {$nFiles}\n";
echo "MySQL stats: {$nStats}\n";
echo "Done. Log in again — files/streams/stats should match SQLite.\n";
