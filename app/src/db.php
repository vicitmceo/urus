<?php
// db. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}

class CfmdPDO extends PDO {
    public bool $useMysqlSql = false;
    /** @var array<string, \PDOStatement> */
    private array $stmtCache = [];

    /**
     * Prepared-statement cache — reuse already-parsed statements.
     * Hot-path calls (stats_agg_touch, should_log_launch, stats_insert_*)
     * prepare the same SQL thousands of times per second. This skips the
     * parse/plan phase after the first call.
     */
    public function prepareCached(string $query): \PDOStatement {
        $sql = sql_compat($query, $this->useMysqlSql);
        $key = $sql;
        if (isset($this->stmtCache[$key])) {
            return $this->stmtCache[$key];
        }
        $st = parent::prepare($sql);
        $this->stmtCache[$key] = $st;
        return $st;
    }

    #[\ReturnTypeWillChange]
    public function prepare($query, $options = []) {
        $sql = sql_compat((string)$query, $this->useMysqlSql);
        try {
            return parent::prepare($sql, $options);
        } catch (\PDOException $e) {
            if ($this->useMysqlSql && strpos($e->getMessage(), '1064') !== false) {
                $retry = preg_replace('/\bdatetime\s*\(\s*([a-zA-Z_][\w.]*)\s*\)/i', '$1', $sql) ?? $sql;
                if ($retry !== $sql) {
                    try {
                        return parent::prepare($retry, $options);
                    } catch (\PDOException $e2) {
                    }
                }
            }
            if (function_exists('cfmd_log')) {
                cfmd_log('sql', substr($sql, 0, 400), $e);
            }
            throw $e;
        }
    }

    #[\ReturnTypeWillChange]
    public function exec($statement) {
        $raw = (string)$statement;
        $sql = sql_compat($raw, $this->useMysqlSql);
        if ($sql === 'SELECT 1' && strncmp(strtoupper(ltrim($raw)), 'PRAGMA ', 7) === 0) {
            return 0;
        }
        if ($sql === 'SELECT 1' && preg_match('/CREATE\s+(UNIQUE\s+)?INDEX\b.*\bWHERE\b/is', $raw)) {
            return 0;
        }
        try {
            return parent::exec($sql);
        } catch (\PDOException $e) {
            $m = $e->getMessage();
            if (stripos($m, 'Duplicate key name') !== false
                || stripos($m, 'already exists') !== false
                || stripos($m, 'Duplicate column') !== false) {
                return 0;
            }
            throw $e;
        }
    }

    #[\ReturnTypeWillChange]
    public function query($query, $fetchMode = null, ...$fetchModeArgs) {
        $sql = sql_compat((string)$query, $this->useMysqlSql);
        if ($fetchMode === null) {
            return parent::query($sql);
        }
        return parent::query($sql, $fetchMode, ...$fetchModeArgs);
    }
}

function &cfmd_pdo_slot(): ?PDO {
    static $cached = null;
    return $cached;
}

function db_driver(): string {
    $d = defined('DB_DRIVER') ? strtolower(trim((string)DB_DRIVER)) : 'sqlite';
    return $d === 'mysql' ? 'mysql' : 'sqlite';
}



function db_is_mysql(): bool {
    return db_driver() === 'mysql';
}



/**
 * SQLite → MySQL so existing queries keep working.
 */
function sql_compat(string $sql, bool $asMysql = false): string {
    if ($sql === '' || (!$asMysql && !db_is_mysql())) {
        return $sql;
    }
    $trim = ltrim($sql);
    if (strncmp(strtoupper($trim), 'PRAGMA ', 7) === 0) {
        return 'SELECT 1';
    }
    if (preg_match('/CREATE\s+(UNIQUE\s+)?INDEX\b.*\bWHERE\b/is', $sql)) {
        return 'SELECT 1';
    }

    $sql = preg_replace(
        '/SELECT\s+1\s+FROM\s+sqlite_master\s+WHERE\s+type\s*=\s*[\'"]table[\'"]\s+AND\s+name\s*=\s*\?/i',
        'SELECT 1 FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
        $sql
    ) ?? $sql;

    $sql = str_ireplace("datetime('now','start of day')", "DATE_FORMAT(NOW(),'%Y-%m-%d 00:00:00')", $sql);
    $sql = str_ireplace('datetime("now","start of day")', "DATE_FORMAT(NOW(),'%Y-%m-%d 00:00:00')", $sql);

    $sql = preg_replace_callback(
        "/datetime\(\s*'now'\s*,\s*'([+-]?\d+)\s+(days?|hours?|minutes?|seconds?|months?)'\s*\)/i",
        static function ($m) {
            $n = (int)$m[1];
            $u = strtolower($m[2]);
            $map = [
                'day' => 'DAY', 'days' => 'DAY', 'hour' => 'HOUR', 'hours' => 'HOUR',
                'minute' => 'MINUTE', 'minutes' => 'MINUTE', 'second' => 'SECOND',
                'seconds' => 'SECOND', 'month' => 'MONTH', 'months' => 'MONTH',
            ];
            $unit = $map[$u] ?? 'DAY';
            return $n < 0
                ? ('DATE_SUB(NOW(), INTERVAL ' . abs($n) . ' ' . $unit . ')')
                : ('DATE_ADD(NOW(), INTERVAL ' . $n . ' ' . $unit . ')');
        },
        $sql
    ) ?? $sql;

    $sql = preg_replace("/datetime\(\s*'now'\s*,\s*\?\s*\)/i", 'DATE_SUB(NOW(), INTERVAL ? MINUTE)', $sql) ?? $sql;
    $sql = str_ireplace("datetime('now')", 'NOW()', $sql);
    $sql = str_ireplace('datetime("now")', 'NOW()', $sql);

    $sql = preg_replace_callback(
        "/date\(\s*'now'\s*,\s*'([+-]?\d+)\s+days?'\s*\)/i",
        static function ($m) {
            $n = (int)$m[1];
            return $n < 0
                ? ('DATE_SUB(CURDATE(), INTERVAL ' . abs($n) . ' DAY)')
                : ('DATE_ADD(CURDATE(), INTERVAL ' . $n . ' DAY)');
        },
        $sql
    ) ?? $sql;

    $sql = preg_replace('/INSERT\s+OR\s+IGNORE\s+INTO/i', 'INSERT IGNORE INTO', $sql) ?? $sql;
    $sql = preg_replace('/INSERT\s+OR\s+REPLACE\s+INTO/i', 'REPLACE INTO', $sql) ?? $sql;

    $sql = preg_replace('/ON CONFLICT\s*\(([^)]+)\)\s*DO UPDATE SET\s+/i', 'ON DUPLICATE KEY UPDATE ', $sql) ?? $sql;
    $sql = preg_replace('/\bexcluded\.(\w+)/i', 'VALUES($1)', $sql) ?? $sql;

    $sql = preg_replace('/\s+COLLATE\s+NOCASE/i', '', $sql) ?? $sql;
    $sql = preg_replace('/INTEGER PRIMARY KEY AUTOINCREMENT/i', 'BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY', $sql) ?? $sql;
    $sql = preg_replace('/\bINTEGER\b/i', 'BIGINT', $sql) ?? $sql;
    $sql = preg_replace('/\bREAL\b/i', 'DOUBLE', $sql) ?? $sql;
    $sql = str_ireplace('DEFAULT (NOW())', 'DEFAULT CURRENT_TIMESTAMP', $sql);

    // Hot columns: TEXT → VARCHAR for indexability.  token/event/ip/session_id etc.
    // Must run BEFORE generic TEXT replacements below.
    $sql = preg_replace('/\btoken\s+TEXT\s+NOT\s+NULL/i',        'token VARCHAR(64) NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bevent\s+TEXT\s+NOT\s+NULL/i',        'event VARCHAR(32) NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bip\s+TEXT\s+NOT\s+NULL/i',           'ip VARCHAR(45) NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bnonce\s+TEXT\s+NOT\s+NULL/i',        'nonce VARCHAR(64) NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bname\s+TEXT\s+NOT\s+NULL/i',         'name VARCHAR(255) NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bsession_id\s+TEXT\b/i',              'session_id VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\bcountry_code\s+TEXT\b/i',            'country_code VARCHAR(8)', $sql) ?? $sql;
    $sql = preg_replace('/\bcountry\s+TEXT\b/i',                 'country VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\bcity\s+TEXT\b/i',                    'city VARCHAR(128)', $sql) ?? $sql;
    $sql = preg_replace('/\bdomain\s+TEXT\b/i',                  'domain VARCHAR(128)', $sql) ?? $sql;
    $sql = preg_replace('/\bos\s+TEXT\b/i',                      'os VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\blaunch_reason\s+TEXT\b/i',           'launch_reason VARCHAR(32)', $sql) ?? $sql;
    $sql = preg_replace('/\blaunch_detail\s+TEXT\b/i',           'launch_detail VARCHAR(255)', $sql) ?? $sql;
    $sql = preg_replace('/\bused_ip\s+TEXT\b/i',                 'used_ip VARCHAR(45)', $sql) ?? $sql;
    $sql = preg_replace('/\bstatus\s+TEXT\b/i',                  'status VARCHAR(32)', $sql) ?? $sql;
    $sql = preg_replace('/\bbuild_type\s+TEXT\b/i',              'build_type VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\bfirst_event\s+TEXT\b/i',             'first_event VARCHAR(32)', $sql) ?? $sql;
    $sql = preg_replace('/\blast_event\s+TEXT\b/i',              'last_event VARCHAR(32)', $sql) ?? $sql;
    $sql = preg_replace('/\bday\s+TEXT\b/i',                     'day VARCHAR(10)', $sql) ?? $sql;
    $sql = preg_replace('/\blabel\s+TEXT\b/i',                   'label VARCHAR(255)', $sql) ?? $sql;

    // ─── bot_agents / bot_jobs / panel_domains / files / bots ────
    $sql = preg_replace('/\bpool_token\s+TEXT\b/i',              'pool_token VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\bbuild_tag\s+TEXT\b/i',               'build_tag VARCHAR(128)', $sql) ?? $sql;
    $sql = preg_replace('/\bagent_build_tag\s+TEXT\b/i',         'agent_build_tag VARCHAR(128)', $sql) ?? $sql;
    $sql = preg_replace('/\bagent_id\s+TEXT\b/i',                'agent_id VARCHAR(64)', $sql) ?? $sql;
    $sql = preg_replace('/\bstream_path\s+TEXT\b/i',             'stream_path VARCHAR(128)', $sql) ?? $sql;
    $sql = preg_replace('/\bkind\s+TEXT\b/i',                    'kind VARCHAR(32)', $sql) ?? $sql;

    $sql = preg_replace('/\bkey\s+TEXT PRIMARY KEY/i', '`key` VARCHAR(191) PRIMARY KEY', $sql) ?? $sql;
    $sql = preg_replace('/\b(\w+)\s+TEXT PRIMARY KEY/i', '$1 VARCHAR(64) PRIMARY KEY', $sql) ?? $sql;
    $sql = preg_replace('/\bTEXT NOT NULL UNIQUE/i', 'VARCHAR(191) NOT NULL UNIQUE', $sql) ?? $sql;
    $sql = preg_replace('/created_at\s+TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP/i', 'created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP', $sql) ?? $sql;
    $sql = preg_replace('/last_seen\s+TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP/i', 'last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP', $sql) ?? $sql;
    $sql = preg_replace('/built_at\s+TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP/i', 'built_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP', $sql) ?? $sql;
    $sql = preg_replace('/expires_at\s+TEXT NOT NULL/i', 'expires_at DATETIME NOT NULL', $sql) ?? $sql;
    $sql = preg_replace('/\bused_at\s+TEXT\b/i', 'used_at DATETIME', $sql) ?? $sql;
    $sql = preg_replace('/\bdone_at\s+TEXT\b/i', 'done_at DATETIME', $sql) ?? $sql;

    $sql = preg_replace('/\b(content|scan_json|platform_commands|raw_command|launch_command|log|output|look_presets)\s+TEXT\b/i', '$1 MEDIUMTEXT', $sql) ?? $sql;
    // Keep IF NOT EXISTS: stripping it makes every request take an InnoDB MDL
    // (Duplicate key name still locks). MariaDB supports the clause; MySQL 8 errors are caught.

    // \bTEXT\b — иначе MEDIUMTEXT превращается в MEDIUMVARCHAR
    $sql = preg_replace("/\bTEXT NOT NULL DEFAULT ''/", "VARCHAR(512) NOT NULL DEFAULT ''", $sql) ?? $sql;
    $sql = preg_replace("/\bTEXT NOT NULL DEFAULT '\\[\\]'/", 'TEXT NULL', $sql) ?? $sql;
    $sql = preg_replace('/INSERT INTO dash_meta\s*\(\s*key\s*,/i', 'INSERT INTO dash_meta (`key`,', $sql) ?? $sql;
    $sql = preg_replace('/FROM dash_meta WHERE\s+key\s*=/i', 'FROM dash_meta WHERE `key` =', $sql) ?? $sql;

    // SQLite implicit rowid — у files в MySQL PK это token, колонки id нет.
    $sql = preg_replace('/\b(\w+)\.rowid\b/i', '$1.token', $sql) ?? $sql;
    $sql = preg_replace('/\bsubstr\s*\(/i', 'SUBSTRING(', $sql) ?? $sql;
    $sql = preg_replace('/\bdatetime\s*\(\s*([a-zA-Z_][\w.]*)\s*\)/i', '$1', $sql) ?? $sql;

    return $sql;
}



function sql_files_order(string $alias = 'f'): string {
    return db_is_mysql()
        ? " ORDER BY {$alias}.token DESC"
        : " ORDER BY {$alias}.rowid DESC";
}

function db_last_locked(): bool {
    return !empty($GLOBALS['cfmd_db_locked']);
}



function cfmd_db_gone_away(Throwable $e): bool {
    $code = 0;
    if ($e instanceof \PDOException) {
        $code = (int)($e->errorInfo[1] ?? 0);
    }
    if ($code === 2006 || $code === 2013 || $code === 2002 || $code === 2003) {
        return true;
    }
    $m = $e->getMessage();
    return stripos($m, 'server has gone away') !== false
        || stripos($m, 'Lost connection') !== false
        || stripos($m, 'broken pipe') !== false
        || (stripos($m, 'HY000') !== false && stripos($m, '2006') !== false);
}



function cfmd_pdo_alive(PDO $pdo): bool {
    try {
        $pdo->query('SELECT 1');
        return true;
    } catch (Throwable $e) {
        return false;
    }
}



function db_is_locked(Throwable $e): bool {
    if (!$e instanceof \PDOException) {
        return false;
    }
    $code = (int)($e->errorInfo[1] ?? 0);
    if ($code === 5 || $code === 6 || $code === 1205 || $code === 1213) {
        return true;
    }
    $m = $e->getMessage();
    return stripos($m, 'database is locked') !== false
        || stripos($m, 'database is busy') !== false
        || stripos($m, 'database table is locked') !== false
        || stripos($m, 'SQLITE_BUSY') !== false
        || stripos($m, 'SQLITE_LOCKED') !== false
        || stripos($m, 'Lock wait timeout') !== false
        || stripos($m, 'Deadlock found') !== false;
}



function db_is_duplicate(Throwable $e): bool {
    if (!$e instanceof \PDOException) {
        return false;
    }
    $code = (int)($e->errorInfo[1] ?? 0);
    if ($code === 1062 || $code === 19) {
        return true;
    }
    $m = $e->getMessage();
    return stripos($m, 'Duplicate entry') !== false
        || stripos($m, 'UNIQUE constraint') !== false;
}



/**
 * Retry a PDO write that may hit "database is locked".
 * On lock: backoff 25–80ms * attempt. After all retries sets db_last_locked().
 */
function db_retry(callable $fn, string $tag = 'db', int $maxRetries = 10, $default = null) {
    $GLOBALS['cfmd_db_locked'] = false;
    $last = null;
    if (PHP_SAPI !== 'cli') {
        $maxRetries = min($maxRetries, 4);
    }
    for ($attempt = 1; $attempt <= $maxRetries; $attempt++) {
        try {
            return $fn();
        } catch (\PDOException $e) {
            $last = $e;
            if (db_is_locked($e) && $attempt < $maxRetries) {
                if (PHP_SAPI === 'cli') {
                    usleep(min(200000, (10000 + random_int(0, 20000)) * $attempt));
                } else {
                    usleep(min(50000, 5000 * $attempt));
                }
                continue;
            }
            if (db_is_locked($e)) {
                $GLOBALS['cfmd_db_locked'] = true;
            }
            cfmd_log($tag, "db_retry failed after {$attempt}/{$maxRetries}", $e);
            return $default;
        }
    }
    if ($last && db_is_locked($last)) {
        $GLOBALS['cfmd_db_locked'] = true;
    }
    return $default;
}

/** Капча и payload: не стоять в очереди на блокировку. */
function cfmd_pdo_fast(PDO $pdo): void {
    try {
        $pdo->exec('SET SESSION innodb_lock_wait_timeout = 1');
    } catch (Throwable $e) {
    }
}



function cfmd_utf8(string $s): string {
    if ($s === '') {
        return $s;
    }
    if (function_exists('iconv')) {
        $x = @iconv('UTF-8', 'UTF-8//IGNORE', $s);
        if (is_string($x)) {
            $s = $x;
        }
    }
    return preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', $s) ?? $s;
}



/** Send the HTTP body now so SQLite writes cannot stall irm/iex. */
function cfmd_flush_response(): void {
    ignore_user_abort(true);
    while (ob_get_level() > 0) {
        @ob_end_flush();
    }
    @flush();
    if (function_exists('fastcgi_finish_request')) {
        @fastcgi_finish_request();
    }
}



function traffic_db_path(): string {
    $dir = CFMD_ROOT . '/storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return str_replace('\\', '/', $dir . '/traffic.db');
}



function sqlite_apply_pragmas(PDO $pdo, string $schema = 'main'): void {
    if (db_is_mysql()) {
        return;
    }
    $prefix = ($schema === 'main' || $schema === '') ? '' : ($schema . '.');
    $timeoutMs = 15000;
    if ($schema === 'main' && defined('PDO::SQLITE_ATTR_TIMEOUT')) {
        try { $pdo->setAttribute(PDO::SQLITE_ATTR_TIMEOUT, 15); } catch (Exception $e) {}
    }
    $cmds = [
        "PRAGMA {$prefix}journal_mode=WAL",
        "PRAGMA {$prefix}synchronous=NORMAL",
    ];
    if ($schema === 'main') {
        array_unshift($cmds, "PRAGMA busy_timeout={$timeoutMs}");
        $cmds[] = 'PRAGMA wal_autocheckpoint=1000';
        $cmds[] = 'PRAGMA temp_store=MEMORY';
        $cmds[] = 'PRAGMA cache_size=-32000';
        $cmds[] = 'PRAGMA mmap_size=536870912';
        $cmds[] = 'PRAGMA foreign_keys=ON';
        $cmds[] = 'PRAGMA locking_mode=NORMAL';
        $cmds[] = 'PRAGMA page_size=4096';
    }
    foreach ($cmds as $sql) {
        try { $pdo->exec($sql); } catch (Exception $e) {}
    }
}



/** Cheap indexes only. Never CREATE INDEX on a fat stats table from a web request. */
function stats_schema_ensure_indexes(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $ok = CFMD_ROOT . '/storage/.stats_idx_ok';
    if (is_file($ok) || PHP_SAPI !== 'cli') {
        return;
    }
    $want = [
        'idx_stats_token_created' => 'CREATE INDEX IF NOT EXISTS idx_stats_token_created ON stats(token, created_at)',
        'idx_t_stats_token_event_created' => 'CREATE INDEX IF NOT EXISTS idx_t_stats_token_event_created ON stats(token, event, created_at)',
        'idx_t_stats_created' => 'CREATE INDEX IF NOT EXISTS idx_t_stats_created ON stats(created_at)',
    ];
    $have = [];
    try {
        if (db_is_mysql() || !empty($pdo->useMysqlSql)) {
            $st = $pdo->query("SHOW INDEX FROM stats");
            foreach ($st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [] as $row) {
                $have[strtolower((string)($row['Key_name'] ?? ''))] = true;
            }
        } else {
            $st = $pdo->query("SELECT name FROM sqlite_master WHERE type='index'");
            foreach ($st ? ($st->fetchAll(PDO::FETCH_COLUMN) ?: []) : [] as $name) {
                $have[strtolower((string)$name)] = true;
            }
        }
    } catch (Throwable $e) {
        return;
    }
    $missing = [];
    foreach ($want as $name => $sql) {
        if (empty($have[strtolower($name)])) {
            $missing[$name] = $sql;
        }
    }
    if (!$missing) {
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        @file_put_contents($ok, date('c'));
        return;
    }
    $n = 0;
    try {
        $n = (int)$pdo->query('SELECT COALESCE(MAX(id),0) FROM stats')->fetchColumn();
    } catch (Throwable $e) {
        $n = 0;
    }
    if ($n > 80000) {
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        @file_put_contents($ok, 'skip-large ' . date('c'));
        return;
    }
    foreach ($missing as $sql) {
        try {
            $pdo->exec($sql);
        } catch (Throwable $e) {
        }
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($ok, date('c'));
}

function init_traffic_schema(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS stats (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            token      TEXT NOT NULL,
            event      TEXT NOT NULL,
            ip         TEXT NOT NULL,
            country    TEXT NOT NULL DEFAULT '',
            country_code TEXT NOT NULL DEFAULT '',
            city       TEXT NOT NULL DEFAULT '',
            session_id TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            domain     TEXT NOT NULL DEFAULT '',
            os         TEXT NOT NULL DEFAULT '',
            is_vm      INTEGER NOT NULL DEFAULT 0,
            is_bot     INTEGER NOT NULL DEFAULT 0
        )
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS launch_onces (
            nonce      TEXT PRIMARY KEY,
            token      TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            used_at    TEXT,
            used_ip    TEXT NOT NULL DEFAULT ''
        )
    ");
    foreach ([
        'CREATE INDEX IF NOT EXISTS idx_t_launch_onces_token ON launch_onces(token)',
    ] as $sql) {
        try { $pdo->exec($sql); } catch (Exception $e) {}
    }
    stats_schema_ensure_indexes($pdo);
    if (function_exists('stats_agg_ensure_schema')) {
        stats_agg_ensure_schema($pdo);
    }
}



function sqlite_table_exists(PDO $pdo, string $name): bool {
    try {
        $st = $pdo->prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? LIMIT 1");
        $st->execute([$name]);
        return (bool)$st->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}



/** If a previous split renamed stats → stats_legacy, put them back. Never throws. */
function mysql_column_data_type(PDO $pdo, string $table, string $col): string {
    try {
        $st = $pdo->prepare("
            SELECT DATA_TYPE FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
            LIMIT 1
        ");
        $st->execute([$table, $col]);
        return strtolower((string)$st->fetchColumn());
    } catch (Throwable $e) {
        return '';
    }
}



function mysql_ensure_bigint_ids(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $mysql = db_is_mysql() || (!empty($pdo->useMysqlSql));
    if (!$mysql) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.mysql_bigint_ids';
    if (is_file($flag) || PHP_SAPI !== 'cli') {
        $done = true;
        return;
    }
    $alters = [
        ['dash_users', 'tg_id', 'BIGINT NOT NULL'],
        ['dash_users', 'notify_chat_id', 'BIGINT NOT NULL DEFAULT 0'],
        ['files', 'tg_id', 'BIGINT NOT NULL'],
        ['subscriptions', 'tg_id', 'BIGINT NOT NULL'],
        ['bot_subscriptions', 'tg_id', 'BIGINT NOT NULL'],
        ['bots', 'tg_id', 'BIGINT NOT NULL'],
        ['templates', 'owner_tg_id', 'BIGINT NULL'],
        ['dash_scans', 'user_id', 'BIGINT NOT NULL'],
        ['dash_audit', 'user_id', 'BIGINT NOT NULL DEFAULT 0'],
        ['dash_builds', 'user_id', 'BIGINT NOT NULL'],
        ['dash_crypt_payloads', 'user_id', 'BIGINT NOT NULL'],
        ['dash_crypt_config', 'user_id', 'BIGINT NOT NULL'],
    ];
    $pending = false;
    foreach ($alters as [$table, $col, $def]) {
        $t = mysql_column_data_type($pdo, $table, $col);
        if ($t === '' || $t === 'bigint') {
            continue;
        }
        $pending = true;
        try {
            $pdo->exec("ALTER TABLE `{$table}` MODIFY `{$col}` {$def}");
        } catch (Throwable $e) {
            cfmd_log('schema', "bigint {$table}.{$col} failed", $e);
        }
    }
    $flag = CFMD_ROOT . '/storage/.mysql_bigint_ids';
    if (!$pending) {
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        @file_put_contents($flag, date('c'));
        $done = true;
    } else {
        @unlink($flag);
    }
}



function mysql_ensure_hot_indexes(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $mysql = db_is_mysql() || !empty($pdo->useMysqlSql);
    if (!$mysql) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.mysql_hot_idx';
    if (is_file($flag) || PHP_SAPI !== 'cli') {
        $done = true;
        return;
    }
    $n = 0;
    try {
        $n = (int)$pdo->query('SELECT COALESCE(MAX(id),0) FROM stats')->fetchColumn();
    } catch (Throwable $e) {
        $n = 0;
    }
    $sqls = [
        'CREATE INDEX idx_files_tg_id ON files (tg_id)',
    ];
    if ($n <= 80000) {
        $sqls[] = 'CREATE INDEX idx_stats_token_created ON stats (token, created_at)';
        $sqls[] = 'CREATE INDEX idx_stats_created ON stats (created_at)';
        $sqls[] = 'CREATE INDEX idx_stats_token_event ON stats (token, event)';
    }
    foreach ($sqls as $sql) {
        try {
            $pdo->exec($sql);
        } catch (Throwable $e) {
        }
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, ($n > 80000 ? 'skip-large ' : '') . date('c'));
    $done = true;
}



/**
 * Convert TEXT columns to VARCHAR in stats (and related) for proper indexing.
 * TEXT columns cannot have full B-tree indexes in MySQL — only prefix indexes
 * which are ~40x slower for exact lookups. One-time migration, idempotent.
 */
function mysql_ensure_varchar_stats(PDO $pdo): void {
    static $done = false;
    if ($done) return;
    $mysql = db_is_mysql() || !empty($pdo->useMysqlSql);
    if (!$mysql) { $done = true; return; }
    $flag = CFMD_ROOT . '/storage/.mysql_varchar_stats';
    if (is_file($flag) || PHP_SAPI !== 'cli') { $done = true; return; }

    $alters = [
        ['stats', 'token',        'VARCHAR(64) NOT NULL'],
        ['stats', 'event',        'VARCHAR(32) NOT NULL'],
        ['stats', 'ip',           'VARCHAR(45) NOT NULL'],
        ['stats', 'session_id',   "VARCHAR(64) NOT NULL DEFAULT ''"],
        ['stats', 'domain',       "VARCHAR(128) NOT NULL DEFAULT ''"],
        ['stats', 'os',           "VARCHAR(64) NOT NULL DEFAULT ''"],
        ['stats', 'country',      "VARCHAR(64) NOT NULL DEFAULT ''"],
        ['stats', 'country_code', "VARCHAR(8) NOT NULL DEFAULT ''"],
        ['stats', 'city',         "VARCHAR(128) NOT NULL DEFAULT ''"],
        ['stats', 'launch_reason',"VARCHAR(32) NOT NULL DEFAULT ''"],
        ['stats', 'launch_detail',"VARCHAR(255) NOT NULL DEFAULT ''"],
        ['launch_onces', 'token', 'VARCHAR(64) NOT NULL'],
        ['launch_onces', 'used_ip',"VARCHAR(45) NOT NULL DEFAULT ''"],
        ['templates',    'name',  'VARCHAR(255) NOT NULL'],
    ];
    $changed = false;
    foreach ($alters as [$table, $col, $def]) {
        $t = mysql_column_data_type($pdo, $table, $col);
        if ($t === '' || $t !== 'text') continue;
        try {
            $pdo->exec("ALTER TABLE `{$table}` MODIFY `{$col}` {$def}");
            $changed = true;
        } catch (Throwable $e) {
            cfmd_log('schema', "varchar {$table}.{$col} failed", $e);
        }
    }

    // Add critical composite indexes if missing
    $indexes = [
        'CREATE INDEX idx_stats_token_created ON stats (token, created_at)',
        'CREATE INDEX idx_stats_token_event ON stats (token, event)',
        'CREATE INDEX idx_stats_token_ip_event_created ON stats (token, ip, event, created_at)',
        'CREATE INDEX idx_stats_token_event_ip ON stats (token, event, ip)',
    ];
    foreach ($indexes as $sql) {
        try { $pdo->exec($sql); } catch (Throwable $e) {}
    }

    if (!is_dir(CFMD_ROOT . '/storage')) @mkdir(CFMD_ROOT . '/storage', 0755, true);
    @file_put_contents($flag, date('c'));
    $done = true;
}



/** If a previous split renamed stats → stats_legacy, put them back. Never throws. */
function restore_stats_tables(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.stats_restore_ok';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    if (db_is_mysql()) {
        try {
            init_traffic_schema($pdo);
        } catch (Throwable $e) {
            // Не ставим flag OK — при следующем запуске попробуем снова.
            cfmd_log('schema', 'restore_stats_tables (mysql) init_traffic_schema failed', $e);
            return;
        }
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        @file_put_contents($flag, '1');
        $done = true;
        return;
    }
    try {
        if (!sqlite_table_exists($pdo, 'stats') && sqlite_table_exists($pdo, 'stats_legacy')) {
            $pdo->exec('ALTER TABLE stats_legacy RENAME TO stats');
        }
        if (!sqlite_table_exists($pdo, 'launch_onces') && sqlite_table_exists($pdo, 'launch_onces_legacy')) {
            $pdo->exec('ALTER TABLE launch_onces_legacy RENAME TO launch_onces');
        }
        if (!sqlite_table_exists($pdo, 'stats')) {
            init_traffic_schema($pdo);
        }
    } catch (Throwable $e) {
        cfmd_log('db', 'restore_stats_tables failed', $e);
        try {
            init_traffic_schema($pdo);
        } catch (Throwable $e2) {
            cfmd_log('db', 'init_traffic_schema after restore failed', $e2);
        }
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, '1');
    $done = true;
}



// ─── STATS DB INIT ─────────────────────────────────────────────────────────
function init_stats_db(PDO $pdo, bool $force = false) {
    static $done = false;
    if ($done && !$force) {
        return;
    }
    // Never DDL from Apache. CREATE INDEX without IF NOT EXISTS (sql_compat)
    // takes a metadata lock and fills MaxRequestWorkers.
    if (!$force && PHP_SAPI !== 'cli') {
        $done = true;
        return;
    }
    if (!$force) {
        $verFile = CFMD_ROOT . '/storage/.schema_ver';
        $cur = is_file($verFile) ? (int)trim((string)@file_get_contents($verFile)) : 0;
        $need = $cur < (defined('STATS_SCHEMA_VER') ? (int)STATS_SCHEMA_VER : 1);
        if (!$need) {
            $done = true;
            return;
        }
    }
    try { init_traffic_schema($pdo); } catch (Exception $e) { cfmd_log('schema', 'init_traffic_schema failed', $e); }
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS templates (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT NOT NULL,
            content     TEXT NOT NULL,
            owner_tg_id INTEGER DEFAULT NULL,
            created_at  TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");
    // Добавляем template_id в files если ещё нет
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN template_id INTEGER DEFAULT NULL");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN stream_path TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN pastebin_url_raw TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN pastebin_loader_raw TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN stream_enabled INTEGER NOT NULL DEFAULT 1");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN template_theme TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN platform_commands TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN static_ps_key TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN static_ps_command TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN success_redirect_url TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN archive_password TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN domain_ids TEXT NOT NULL DEFAULT '[]'");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN blocked_countries TEXT NOT NULL DEFAULT '[]'");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN bot_mode INTEGER NOT NULL DEFAULT 0");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN template_id_windows INTEGER DEFAULT NULL");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN template_id_macos INTEGER DEFAULT NULL");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE files ADD COLUMN template_id_linux INTEGER DEFAULT NULL");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS geo_ip_cache (
                ip           TEXT PRIMARY KEY,
                country      TEXT NOT NULL DEFAULT '',
                country_code TEXT NOT NULL DEFAULT '',
                city         TEXT NOT NULL DEFAULT '',
                updated_at   INTEGER NOT NULL DEFAULT 0
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS panel_domains (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                domain     TEXT NOT NULL UNIQUE,
                kind       TEXT NOT NULL DEFAULT 'embed',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE panel_domains ADD COLUMN kind TEXT NOT NULL DEFAULT 'embed'");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS user_domains (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                owner_tg_id INTEGER NOT NULL,
                domain      TEXT NOT NULL UNIQUE,
                kind        TEXT NOT NULL DEFAULT 'embed',
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_user_domains_owner ON user_domains(owner_tg_id)");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE templates ADD COLUMN owner_tg_id INTEGER DEFAULT NULL");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE stats ADD COLUMN domain TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE stats ADD COLUMN os TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE stats ADD COLUMN is_vm INTEGER NOT NULL DEFAULT 0");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE stats ADD COLUMN is_bot INTEGER NOT NULL DEFAULT 0");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE stats ADD COLUMN launch_reason TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS launch_onces (
                nonce      TEXT PRIMARY KEY,
                token      TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                used_at    TEXT,
                used_ip    TEXT NOT NULL DEFAULT ''
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_t_launch_onces_token ON launch_onces(token)");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bot_subscriptions (
                tg_id      INTEGER PRIMARY KEY,
                expires_at TEXT NOT NULL
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bots (
                token           TEXT PRIMARY KEY,
                tg_id           INTEGER NOT NULL,
                stream_path     TEXT NOT NULL DEFAULT '',
                label           TEXT NOT NULL DEFAULT '',
                raw_command     TEXT NOT NULL DEFAULT '',
                launch_command  TEXT NOT NULL DEFAULT '',
                enabled         INTEGER NOT NULL DEFAULT 1,
                created_at      TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_bots_stream_path ON bots(stream_path) WHERE stream_path != ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_bots_tg ON bots(tg_id)");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN discovery_paste_url TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN discovery_proxy_ips TEXT NOT NULL DEFAULT '[]'");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN agent_built_at TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN agent_file TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN bridge_claim TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN bridge_host TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN bridge_scheme TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN agent_sync_url TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN agent_build_tag TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bots ADD COLUMN agent_morph_opts TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS stream_stats_shares (
                share_id    TEXT PRIMARY KEY,
                file_token  TEXT NOT NULL,
                access_key  TEXT NOT NULL,
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ss_shares_file ON stream_stats_shares(file_token)");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bot_agent_shares (
                share_id    TEXT PRIMARY KEY,
                pool_token  TEXT NOT NULL,
                access_key  TEXT NOT NULL,
                build_tag   TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("DROP INDEX IF EXISTS idx_ba_shares_pool");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ba_shares_pool_tag ON bot_agent_shares(pool_token, build_tag)");
    } catch (Exception $e) {}
    try {
        $pdo->exec(db_is_mysql()
            ? "
            CREATE TABLE IF NOT EXISTS bot_agent_builds (
                pool_token VARCHAR(64) NOT NULL,
                build_tag  VARCHAR(64) NOT NULL,
                size       BIGINT NOT NULL DEFAULT 0,
                built_at   DATETIME NOT NULL,
                sync_host  VARCHAR(255) NOT NULL DEFAULT '',
                PRIMARY KEY (pool_token, build_tag)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            "
            : "
            CREATE TABLE IF NOT EXISTS bot_agent_builds (
                pool_token  TEXT NOT NULL,
                build_tag   TEXT NOT NULL,
                size        INTEGER NOT NULL DEFAULT 0,
                built_at    TEXT NOT NULL DEFAULT (datetime('now')),
                PRIMARY KEY (pool_token, build_tag)
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bot_agents (
                id          TEXT PRIMARY KEY,
                pool_token  TEXT NOT NULL,
                hostname    TEXT NOT NULL DEFAULT '',
                username    TEXT NOT NULL DEFAULT '',
                os          TEXT NOT NULL DEFAULT '',
                ip          TEXT NOT NULL DEFAULT '',
                autostart   INTEGER NOT NULL DEFAULT 0,
                last_seen   TEXT NOT NULL DEFAULT (datetime('now')),
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_bot_agents_pool ON bot_agents(pool_token)");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN autostart INTEGER NOT NULL DEFAULT 0");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN build_tag TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN machine_id TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN note TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN flag TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("ALTER TABLE bot_agents ADD COLUMN dex_at TEXT NOT NULL DEFAULT ''");
    } catch (Exception $e) {}
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bot_jobs (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                agent_id    TEXT NOT NULL,
                command     TEXT NOT NULL DEFAULT '',
                output      TEXT NOT NULL DEFAULT '',
                status      TEXT NOT NULL DEFAULT 'pending',
                created_at  TEXT NOT NULL DEFAULT (datetime('now')),
                done_at     TEXT
            )
        ");
    } catch (Exception $e) {}
    try {
        $pdo->exec("CREATE INDEX IF NOT EXISTS idx_bot_jobs_agent ON bot_jobs(agent_id, status, id)");
    } catch (Exception $e) {}
    stats_schema_ensure_indexes($pdo);
    if (function_exists('stats_agg_ensure_schema')) {
        stats_agg_ensure_schema($pdo);
    }
    init_dash_users_db($pdo);
    init_dash_scans_db($pdo);
    try {
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_files_stream_path ON files(stream_path) WHERE stream_path != ''");
    } catch (Exception $e) {}
    try { init_default_templates($pdo); } catch (Throwable $e) { cfmd_log('schema', 'init_default_templates failed', $e); }
    try { template_rename_live_to_v2($pdo); } catch (Throwable $e) { cfmd_log('schema', 'template_rename_live_to_v2 failed', $e); }
    try { template_sync_v2_presets($pdo); } catch (Throwable $e) { cfmd_log('schema', 'template_sync_v2_presets failed', $e); }
    $done = true;
}



/**
 * PDO: MySQL если DB_DRIVER=mysql, иначе SQLite.
 * Миграции — только если storage/.schema_ver < STATS_SCHEMA_VER.
 */
function cfmd_db_too_many(Throwable $e): bool {
    $m = $e->getMessage();
    return strpos($m, '1040') !== false || stripos($m, 'Too many connections') !== false;
}



function close_stats_pdo(): void {
    $slot =& cfmd_pdo_slot();
    $slot = null;
}

function open_stats_pdo(bool $forceMigrate = false): PDO {
    $cached =& cfmd_pdo_slot();
    if ($cached instanceof PDO && !$forceMigrate) {
        return $cached;
    }

    $connect = static function (bool $persistent = true) use ($forceMigrate): PDO {
        if (db_is_mysql()) {
            $host = defined('MYSQL_HOST') ? MYSQL_HOST : '127.0.0.1';
            $port = defined('MYSQL_PORT') ? (int)MYSQL_PORT : 3306;
            $db = defined('MYSQL_DB') ? MYSQL_DB : 'cfmd';
            $user = defined('MYSQL_USER') ? MYSQL_USER : 'cfmd';
            $pass = defined('MYSQL_PASS') ? (string)MYSQL_PASS : '';
            $dsn = 'mysql:host=' . $host . ';port=' . $port . ';dbname=' . $db . ';charset=utf8mb4';
            $pdo = new CfmdPDO($dsn, $user, $pass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_TIMEOUT => 8,
                PDO::ATTR_PERSISTENT => $persistent,
            ]);
            $pdo->useMysqlSql = true;
            $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
            try { $pdo->exec("SET SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'"); } catch (Exception $e) {}
            try { $pdo->exec('SET SESSION innodb_lock_wait_timeout = 3'); } catch (Exception $e) {}
            try { $pdo->exec('SET SESSION wait_timeout = 600'); } catch (Exception $e) {}
            try { $pdo->exec('SET SESSION interactive_timeout = 600'); } catch (Exception $e) {}
            try { $pdo->exec('SET SESSION query_cache_type = ON'); } catch (Exception $e) {}
            try { $pdo->exec('SET SESSION autocommit = 1'); } catch (Exception $e) {}
            if (PHP_SAPI === 'cli') {
                mysql_ensure_bigint_ids($pdo);
                mysql_ensure_varchar_stats($pdo);
                mysql_ensure_hot_indexes($pdo);
            }
            return $pdo;
        }
        $pdo = new CfmdPDO('sqlite:' . (defined('DB_PATH') ? DB_PATH : (CFMD_ROOT . '/data/users_data.db')));
        $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        sqlite_apply_pragmas($pdo, 'main');
        return $pdo;
    };

    $pdo = null;
    $last = null;
    $tries = PHP_SAPI === 'cli' ? 6 : 3;
    for ($i = 0; $i < $tries; $i++) {
        try {
            $pdo = $connect($i === 0);
            if (db_is_mysql() && !cfmd_pdo_alive($pdo)) {
                throw new PDOException('MySQL server has gone away');
            }
            break;
        } catch (Throwable $e) {
            $last = $e;
            $retry = cfmd_db_too_many($e) || (function_exists('cfmd_db_gone_away') && cfmd_db_gone_away($e));
            if (!$retry) {
                http_response_code(503);
                header('Retry-After: 2');
                header('Content-Type: text/plain; charset=UTF-8');
            }
            echo 'busy';
            exit;
        }
        throw $last instanceof Throwable ? $last : new RuntimeException('db connect failed');
    }

    $verFile = CFMD_ROOT . '/storage/.schema_ver';
    $cur = 0;
    if (is_file($verFile)) {
        $cur = (int)trim((string)@file_get_contents($verFile));
    }
    $need = $forceMigrate || $cur < (defined('STATS_SCHEMA_VER') ? (int)STATS_SCHEMA_VER : 1);
    if ($need && PHP_SAPI === 'cli') {
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        try {
            init_stats_db($pdo);
        } catch (Throwable $e) {
            cfmd_log('db', 'init_stats_db failed', $e);
        }
        @file_put_contents($verFile, (string)(defined('STATS_SCHEMA_VER') ? STATS_SCHEMA_VER : 1));
    }
    if (!db_is_mysql() && $need) {
        restore_stats_tables($pdo);
    }
    if (function_exists('stats_agg_ensure_schema')) {
        stats_agg_ensure_schema($pdo);
    }
    $cached = $pdo;
    return $pdo;
}



function mysql_ensure_dash_user_columns(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.mysql_dash_cols';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    $cols = [
        'allowed_ip'         => "VARCHAR(64) NOT NULL DEFAULT ''",
        'notify_chat_id'     => 'BIGINT NOT NULL DEFAULT 0',
        'notify_execute'     => 'TINYINT NOT NULL DEFAULT 0',
        'totp_secret'        => "VARCHAR(64) NOT NULL DEFAULT ''",
        'totp_enabled'       => 'TINYINT NOT NULL DEFAULT 0',
        'look_presets'       => 'TEXT NULL',
        'bridge_proxy_ips'   => "TEXT NOT NULL DEFAULT '[]'",
        'bridge_install_token' => "VARCHAR(64) NOT NULL DEFAULT ''",
        'notify_bot_token'   => "VARCHAR(191) NOT NULL DEFAULT ''",
        'notify_hook_secret' => "VARCHAR(191) NOT NULL DEFAULT ''",
        'notify_fields'      => 'TEXT NULL',
    ];
    foreach ($cols as $name => $def) {
        try {
            $pdo->exec("ALTER TABLE dash_users ADD COLUMN `{$name}` {$def}");
        } catch (Throwable $e) {
        }
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, date('c'));
    $done = true;
}



function db_get_stream_path_by_token(PDO $pdo, string $token): string {
    $stmt = $pdo->prepare("SELECT stream_path FROM files WHERE token = ? LIMIT 1");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? sanitize_stream_path((string)$row['stream_path']) : '';
}



function db_get_file_by_token($token) {
    return db_retry(function () use ($token) {
        $pdo = open_stats_pdo(false);
    $stmt = $pdo->prepare("
        SELECT f.file_path
        FROM files f
        JOIN subscriptions s ON s.tg_id = f.tg_id
        WHERE f.token = ?
          AND s.expires_at > datetime('now')
              AND COALESCE(f.stream_enabled, 1) = 1
        LIMIT 1
    ");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? $row['file_path'] : null;
    }, 'db_get_file_by_token', 10, null);
}
