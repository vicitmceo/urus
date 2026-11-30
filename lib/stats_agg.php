<?php
/**
 * Pre-aggregated stats so the dashboard never scans the raw `stats` log.
 * Raw `stats` stays the source of truth for recent events; totals/daily/dim/ip
 * are updated on insert and backfilled once.
 */

function stats_agg_flag(string $name): string {
    return __DIR__ . '/../storage/' . $name;
}

function stats_agg_ready(): bool {
    return is_file(stats_agg_flag('.stats_agg_ready'));
}

/**
 * Flag can vanish (domain reset, failed kick) while stats_daily is still full.
 * Dashboard then paints zeros. Heal instead of a wipe-rebuild.
 */
function stats_agg_heal_if_populated(PDO $pdo): bool {
    if (stats_agg_ready()) {
        return true;
    }
    try {
        $n = (int)$pdo->query('SELECT 1 FROM stats_daily LIMIT 1')->fetchColumn();
        if ($n === 1) {
            stats_agg_mark_ready();
            return true;
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'heal ready check failed', $e);
        }
    }
    return false;
}

function stats_agg_mark_ready(): void {
    $dir = dirname(stats_agg_flag('.x'));
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    @file_put_contents(stats_agg_flag('.stats_agg_ready'), date('c'));
    @unlink(stats_agg_flag('.stats_agg_kick'));
}

function stats_agg_unready(): void {
    @unlink(stats_agg_flag('.stats_agg_ready'));
}

function stats_agg_mysql(PDO $pdo): bool {
    return (defined('DB_DRIVER') && DB_DRIVER === 'mysql') || !empty($pdo->useMysqlSql);
}

function stats_agg_try(string $tag, callable $fn): void {
    try {
        $fn();
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', $tag . ' failed', $e);
        }
    }
}

function stats_agg_tables_missing(PDO $pdo): bool {
    foreach (['stats_daily', 'stats_totals', 'stats_ip'] as $table) {
        try {
            $pdo->query('SELECT 1 FROM ' . $table . ' LIMIT 1');
        } catch (Throwable $e) {
            return true;
        }
    }
    return false;
}

function stats_agg_ensure_schema(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    if (!stats_agg_tables_missing($pdo)) {
        $done = true;
        return;
    }
    // Tables are gone while the ready-flag still says ok. CREATE IF NOT EXISTS
    // only — no index rebuild on the hot path.
    $flag = stats_agg_flag('.stats_agg_schema_ok');
    
    // Проверяем флаг — если есть, пропускаем блокировку
    if (is_file($flag)) {
        $done = true;
        return;
    }
    
    $lockPath = stats_agg_flag('.stats_agg_schema.lock');
    $dir = dirname($lockPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $fp = @fopen($lockPath, 'c');
    if (!$fp || !flock($fp, LOCK_EX | LOCK_NB)) {
        if ($fp) {
            fclose($fp);
        }
        $done = true;
        return;
    }
    try {
        if (!stats_agg_tables_missing($pdo)) {
            $done = true;
            return;
        }
        $mysql = stats_agg_mysql($pdo);
        $tsType = $mysql ? 'DATETIME NULL' : 'TEXT';
        $ipCols = "
                last_seen " . ($mysql ? 'DATETIME NULL' : 'TEXT') . ",
                last_view {$tsType},
                last_copy {$tsType},
                last_execute {$tsType},
                last_download {$tsType},
                last_launch {$tsType}";
        if ($mysql) {
            $stmts = [
                "CREATE TABLE IF NOT EXISTS stats_totals (
                    token VARCHAR(64) NOT NULL PRIMARY KEY,
                    views INT NOT NULL DEFAULT 0,
                    copies INT NOT NULL DEFAULT 0,
                    executes INT NOT NULL DEFAULT 0,
                    bots INT NOT NULL DEFAULT 0,
                    downloads INT NOT NULL DEFAULT 0,
                    runs INT NOT NULL DEFAULT 0,
                    fails INT NOT NULL DEFAULT 0,
                    unique_ips INT NOT NULL DEFAULT 0,
                    last_hit DATETIME NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
                "CREATE TABLE IF NOT EXISTS stats_daily (
                    token VARCHAR(64) NOT NULL,
                    day CHAR(10) NOT NULL,
                    event VARCHAR(24) NOT NULL,
                    hits INT NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, day, event)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
                "CREATE TABLE IF NOT EXISTS stats_dim (
                    token VARCHAR(64) NOT NULL,
                    dim VARCHAR(16) NOT NULL,
                    dim_key VARCHAR(190) NOT NULL,
                    extra VARCHAR(32) NOT NULL DEFAULT '',
                    views INT NOT NULL DEFAULT 0,
                    copies INT NOT NULL DEFAULT 0,
                    executes INT NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, dim, dim_key)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
                "CREATE TABLE IF NOT EXISTS stats_ip (
                    token VARCHAR(64) NOT NULL,
                    ip VARCHAR(64) NOT NULL,
                    hits INT NOT NULL DEFAULT 0,
                    views INT NOT NULL DEFAULT 0,
                    copies INT NOT NULL DEFAULT 0,
                    executes INT NOT NULL DEFAULT 0,
                    country VARCHAR(80) NOT NULL DEFAULT '',
                    country_code VARCHAR(8) NOT NULL DEFAULT '',
                    city VARCHAR(80) NOT NULL DEFAULT '',
                    os VARCHAR(40) NOT NULL DEFAULT '',
                    domain VARCHAR(190) NOT NULL DEFAULT '',
                    is_vm TINYINT NOT NULL DEFAULT 0,
                    is_bot TINYINT NOT NULL DEFAULT 0,
                    {$ipCols},
                    PRIMARY KEY (token, ip)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
                "CREATE TABLE IF NOT EXISTS stats_ip_domain (
                    token       VARCHAR(64)  NOT NULL,
                    domain      VARCHAR(190) NOT NULL DEFAULT '',
                    views       INT          NOT NULL DEFAULT 0,
                    copies      INT          NOT NULL DEFAULT 0,
                    executes    INT          NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, domain),
                    INDEX idx_sid_views (token, views)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
                "CREATE TABLE IF NOT EXISTS stats_ip_country (
                    token        VARCHAR(64)  NOT NULL,
                    country_code VARCHAR(8)   NOT NULL DEFAULT '',
                    country      VARCHAR(80)  NOT NULL DEFAULT '',
                    views        INT          NOT NULL DEFAULT 0,
                    copies       INT          NOT NULL DEFAULT 0,
                    executes     INT          NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, country_code),
                    INDEX idx_sic_views (token, views)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4",
            ];
        } else {
            $stmts = [
                "CREATE TABLE IF NOT EXISTS stats_totals (
                    token TEXT PRIMARY KEY,
                    views INTEGER NOT NULL DEFAULT 0,
                    copies INTEGER NOT NULL DEFAULT 0,
                    executes INTEGER NOT NULL DEFAULT 0,
                    bots INTEGER NOT NULL DEFAULT 0,
                    downloads INTEGER NOT NULL DEFAULT 0,
                    runs INTEGER NOT NULL DEFAULT 0,
                    fails INTEGER NOT NULL DEFAULT 0,
                    unique_ips INTEGER NOT NULL DEFAULT 0,
                    last_hit TEXT
                )",
                "CREATE TABLE IF NOT EXISTS stats_daily (
                    token TEXT NOT NULL,
                    day TEXT NOT NULL,
                    event TEXT NOT NULL,
                    hits INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, day, event)
                )",
                "CREATE TABLE IF NOT EXISTS stats_dim (
                    token TEXT NOT NULL,
                    dim TEXT NOT NULL,
                    dim_key TEXT NOT NULL,
                    extra TEXT NOT NULL DEFAULT '',
                    views INTEGER NOT NULL DEFAULT 0,
                    copies INTEGER NOT NULL DEFAULT 0,
                    executes INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, dim, dim_key)
                )",
                "CREATE TABLE IF NOT EXISTS stats_ip (
                    token TEXT NOT NULL,
                    ip TEXT NOT NULL,
                    hits INTEGER NOT NULL DEFAULT 0,
                    views INTEGER NOT NULL DEFAULT 0,
                    copies INTEGER NOT NULL DEFAULT 0,
                    executes INTEGER NOT NULL DEFAULT 0,
                    country TEXT NOT NULL DEFAULT '',
                    country_code TEXT NOT NULL DEFAULT '',
                    city TEXT NOT NULL DEFAULT '',
                    os TEXT NOT NULL DEFAULT '',
                    domain TEXT NOT NULL DEFAULT '',
                    is_vm INTEGER NOT NULL DEFAULT 0,
                    is_bot INTEGER NOT NULL DEFAULT 0,
                    {$ipCols},
                    PRIMARY KEY (token, ip)
                )",
                "CREATE TABLE IF NOT EXISTS stats_ip_domain (
                    token   TEXT NOT NULL,
                    domain  TEXT NOT NULL DEFAULT '',
                    views   INTEGER NOT NULL DEFAULT 0,
                    copies  INTEGER NOT NULL DEFAULT 0,
                    executes INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, domain)
                )",
                "CREATE TABLE IF NOT EXISTS stats_ip_country (
                    token        TEXT NOT NULL,
                    country_code TEXT NOT NULL DEFAULT '',
                    country      TEXT NOT NULL DEFAULT '',
                    views        INTEGER NOT NULL DEFAULT 0,
                    copies       INTEGER NOT NULL DEFAULT 0,
                    executes     INTEGER NOT NULL DEFAULT 0,
                    PRIMARY KEY (token, country_code)
                )",
            ];
        }
        foreach ($stmts as $sql) {
            try {
                $pdo->exec($sql);
            } catch (Throwable $e) {
            }
        }
        $have = [];
        try {
            if ($mysql) {
                $st = $pdo->query('SHOW COLUMNS FROM stats_ip');
                foreach ($st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [] as $row) {
                    $have[strtolower((string)($row['Field'] ?? ''))] = true;
                }
            } else {
                $st = $pdo->query('PRAGMA table_info(stats_ip)');
                foreach ($st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [] as $row) {
                    $have[strtolower((string)($row['name'] ?? ''))] = true;
                }
            }
        } catch (Throwable $e) {
        }
        foreach (['last_view', 'last_copy', 'last_execute', 'last_download', 'last_launch'] as $col) {
            if (!empty($have[$col])) {
                continue;
            }
            try {
                $pdo->exec("ALTER TABLE stats_ip ADD COLUMN {$col} {$tsType}");
            } catch (Throwable $e) {
            }
        }
        @file_put_contents($flag, date('c'));
        $done = true;
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function stats_agg_event_col(string $event, int $isVm = 0, int $isBot = 0): string {
    if ($event === 'view') {
        return 'views';
    }
    if ($event === 'copy') {
        return 'copies';
    }
    if ($event === 'execute') {
        return ($isVm || $isBot) ? 'bots' : 'executes';
    }
    if ($event === 'download') {
        return 'downloads';
    }
    if ($event === 'launch_ok') {
        return 'runs';
    }
    if ($event === 'launch_fail') {
        return 'fails';
    }
    return '';
}

function stats_agg_daily_event(string $event, int $isVm = 0, int $isBot = 0, string $reason = ''): string {
    if ($event === 'execute' && ($isVm || $isBot)) {
        return 'execute_bot';
    }
    if ($event === 'launch_fail') {
        $r = function_exists('stats_launch_reason_normalize')
            ? stats_launch_reason_normalize($reason)
            : strtolower(trim($reason));
        if ($r === 'download') {
            return 'fail_download';
        }
        if ($r === 'run') {
            return 'fail_run';
        }
        if ($r === 'msi') {
            return 'fail_msi';
        }
        if ($r === 'av') {
            return 'fail_av';
        }
        return 'fail_other';
    }
    return $event;
}

function stats_agg_ip_ts_col(string $event): string {
    if ($event === 'view') {
        return 'last_view';
    }
    if ($event === 'copy') {
        return 'last_copy';
    }
    if ($event === 'execute') {
        return 'last_execute';
    }
    if ($event === 'download') {
        return 'last_download';
    }
    if ($event === 'launch_ok' || $event === 'launch_fail') {
        return 'last_launch';
    }
    return '';
}

function stats_agg_touch(PDO $pdo, string $token, string $event, array $row = []): void {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    if ($token === '' || $event === '') {
        return;
    }
    try {
        stats_agg_ensure_schema($pdo);
        $ip = substr((string)($row['ip'] ?? ''), 0, 64);
        $isVm = (int)($row['is_vm'] ?? 0);
        $isBot = (int)($row['is_bot'] ?? 0);
        $col = stats_agg_event_col($event, $isVm, $isBot);
        $day = date('Y-m-d');
        $now = date('Y-m-d H:i:s');
        $reason = (string)($row['launch_reason'] ?? $row['reason'] ?? '');
        $dailyEv = stats_agg_daily_event($event, $isVm, $isBot, $reason);
        $mysql = stats_agg_mysql($pdo);

        if ($col !== '') {
            stats_agg_try('touch totals', static function () use ($pdo, $mysql, $col, $token, $now) {
                if ($mysql) {
                    $pdo->prepareCached("
                        INSERT INTO stats_totals (token, {$col}, last_hit) VALUES (?, 1, ?)
                        ON DUPLICATE KEY UPDATE {$col} = {$col} + 1, last_hit = VALUES(last_hit)
                    ")->execute([$token, $now]);
                } else {
                    $pdo->prepareCached("
                        INSERT INTO stats_totals (token, {$col}, last_hit) VALUES (?, 1, ?)
                        ON CONFLICT(token) DO UPDATE SET {$col} = {$col} + 1, last_hit = excluded.last_hit
                    ")->execute([$token, $now]);
                }
            });
        }

        stats_agg_try('touch daily', static function () use ($pdo, $mysql, $token, $day, $dailyEv) {
            if ($mysql) {
                $pdo->prepareCached("
                    INSERT INTO stats_daily (token, day, event, hits) VALUES (?, ?, ?, 1)
                    ON DUPLICATE KEY UPDATE hits = hits + 1
                ")->execute([$token, $day, $dailyEv]);
            } else {
                $pdo->prepareCached("
                    INSERT INTO stats_daily (token, day, event, hits) VALUES (?, ?, ?, 1)
                    ON CONFLICT(token, day, event) DO UPDATE SET hits = hits + 1
                ")->execute([$token, $day, $dailyEv]);
            }
        });

        if ($ip !== '') {
            $country = substr((string)($row['country'] ?? ''), 0, 80);
            $cc = substr((string)($row['country_code'] ?? ''), 0, 8);
            $city = substr((string)($row['city'] ?? ''), 0, 80);
            $os = substr((string)($row['os'] ?? ''), 0, 40);
            $domain = substr((string)($row['domain'] ?? ''), 0, 180);
            if (function_exists('normalize_stat_domain')) {
                $domain = normalize_stat_domain($domain);
            } elseif ($domain === '(direct)' || strcasecmp($domain, 'localhost') === 0) {
                $domain = '';
            }
            $v = $event === 'view' ? 1 : 0;
            $c = $event === 'copy' ? 1 : 0;
            $e = ($event === 'execute' && !$isVm && !$isBot) ? 1 : 0;
            if ($mysql) {
                stats_agg_try('touch stats_ip', static function () use ($pdo, $token, $ip, $v, $c, $e, $country, $cc, $city, $os, $domain, $isVm, $isBot, $now, $col) {
                    $ins = $pdo->prepareCached("
                        INSERT INTO stats_ip (token, ip, hits, views, copies, executes, country, country_code, city, os, domain, is_vm, is_bot, last_seen)
                        VALUES (?,?,1,?,?,?,?,?,?,?,?,?,?,?)
                        ON DUPLICATE KEY UPDATE
                            hits = hits + 1,
                            views = views + VALUES(views),
                            copies = copies + VALUES(copies),
                            executes = executes + VALUES(executes),
                            last_seen = VALUES(last_seen),
                            is_vm = IF(VALUES(is_vm)=1, 1, is_vm),
                            is_bot = IF(VALUES(is_bot)=1, 1, is_bot),
                            country = IF(VALUES(country)='', country, VALUES(country)),
                            country_code = IF(VALUES(country_code)='', country_code, VALUES(country_code)),
                            city = IF(VALUES(city)='', city, VALUES(city)),
                            os = IF(VALUES(os)='', os, VALUES(os)),
                            domain = IF(VALUES(domain)='' OR VALUES(domain)='(direct)', IF(domain='(direct)', '', domain), VALUES(domain))
                    ");
                    $ins->execute([$token, $ip, $v, $c, $e, $country, $cc, $city, $os, $domain, $isVm, $isBot, $now]);
                    if ((int)$ins->rowCount() === 1 && $col !== '') {
                        $pdo->prepareCached("UPDATE stats_totals SET unique_ips = unique_ips + 1 WHERE token = ?")->execute([$token]);
                    }
                });
            } else {
                $chk = $pdo->prepareCached("SELECT 1 FROM stats_ip WHERE token = ? AND ip = ? LIMIT 1");
                $chk->execute([$token, $ip]);
                $exists = (bool)$chk->fetchColumn();
                if ($exists) {
                    $pdo->prepareCached("
                        UPDATE stats_ip SET
                            hits = hits + 1,
                            views = views + ?, copies = copies + ?, executes = executes + ?,
                            last_seen = ?,
                            is_vm = CASE WHEN ? = 1 THEN 1 ELSE is_vm END,
                            is_bot = CASE WHEN ? = 1 THEN 1 ELSE is_bot END,
                            country = CASE WHEN ? = '' THEN country ELSE ? END,
                            country_code = CASE WHEN ? = '' THEN country_code ELSE ? END,
                            city = CASE WHEN ? = '' THEN city ELSE ? END,
                            os = CASE WHEN ? = '' THEN os ELSE ? END,
                            domain = CASE WHEN ? = '' THEN CASE WHEN domain IN ('(direct)','localhost') THEN '' ELSE domain END ELSE ? END
                        WHERE token = ? AND ip = ?
                    ")->execute([
                        $v, $c, $e, $now, $isVm, $isBot,
                        $country, $country, $cc, $cc, $city, $city, $os, $os, $domain, $domain,
                        $token, $ip,
                    ]);
                } else {
                    $pdo->prepareCached("
                        INSERT INTO stats_ip (token, ip, hits, views, copies, executes, country, country_code, city, os, domain, is_vm, is_bot, last_seen)
                        VALUES (?,?,1,?,?,?,?,?,?,?,?,?,?,?)
                    ")->execute([$token, $ip, $v, $c, $e, $country, $cc, $city, $os, $domain, $isVm, $isBot, $now]);
                    $pdo->prepareCached("UPDATE stats_totals SET unique_ips = unique_ips + 1 WHERE token = ?")->execute([$token]);
                }
            }
        }

        $tsCol = stats_agg_ip_ts_col($event);
        if ($tsCol !== '' && $ip !== '') {
            try {
                $pdo->prepareCached("UPDATE stats_ip SET {$tsCol} = ? WHERE token = ? AND ip = ?")
                    ->execute([$now, $token, $ip]);
            } catch (Throwable $e) {
                if (function_exists('cfmd_log')) {
                    cfmd_log('stats_agg', "touch ts_col={$tsCol} failed", $e);
                }
            }
        }

        // Incremental update of domain summary table (fast dashboard queries)
        if ($ip !== '' && ($v || $c || $e) && $domain !== '' && $domain !== '(direct)') {
            $domKey = $domain;
            try {
                if ($mysql) {
                    $pdo->prepareCached("
                        INSERT INTO stats_ip_domain (token, domain, views, copies, executes)
                        VALUES (?, ?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE
                            views = views + VALUES(views),
                            copies = copies + VALUES(copies),
                            executes = executes + VALUES(executes)
                    ")->execute([$token, $domKey, $v, $c, $e]);
                } else {
                    $pdo->prepareCached("
                        INSERT INTO stats_ip_domain (token, domain, views, copies, executes)
                        VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT(token, domain) DO UPDATE SET
                            views = views + excluded.views,
                            copies = copies + excluded.copies,
                            executes = executes + excluded.executes
                    ")->execute([$token, $domKey, $v, $c, $e]);
                }
            } catch (Throwable $e2) {
                // table may not exist yet — silently skip
            }

            // Incremental update of country summary table
            $ccKey = strtolower(trim($cc));
            if ($ccKey !== '' && $ccKey !== 'lo') {
                try {
                    if ($mysql) {
                        $pdo->prepareCached("
                            INSERT INTO stats_ip_country (token, country_code, country, views, copies, executes)
                            VALUES (?, ?, ?, ?, ?, ?)
                            ON DUPLICATE KEY UPDATE
                                views = views + VALUES(views),
                                copies = copies + VALUES(copies),
                                executes = executes + VALUES(executes),
                                country = IF(CHAR_LENGTH(VALUES(country)) > CHAR_LENGTH(country), VALUES(country), country)
                        ")->execute([$token, $ccKey, $country, $v, $c, $e]);
                    } else {
                        $pdo->prepareCached("
                            INSERT INTO stats_ip_country (token, country_code, country, views, copies, executes)
                            VALUES (?, ?, ?, ?, ?, ?)
                            ON CONFLICT(token, country_code) DO UPDATE SET
                                views = views + excluded.views,
                                copies = copies + excluded.copies,
                                executes = executes + excluded.executes,
                                country = CASE WHEN LENGTH(excluded.country) > LENGTH(country) THEN excluded.country ELSE country END
                        ")->execute([$token, $ccKey, $country, $v, $c, $e]);
                    }
                } catch (Throwable $e3) {
                    // table may not exist yet
                }
            }
        }

        $dims = [
            ['country', (string)($row['country'] ?? ''), (string)($row['country_code'] ?? '')],
            ['domain', (string)($row['domain'] ?? ''), ''],
            ['os', (string)($row['os'] ?? ''), ''],
        ];
        foreach ($dims as [$dim, $key, $extra]) {
            $key = trim($key);
            if ($dim === 'country' && trim($extra) === '') {
                continue;
            }
            if ($dim === 'domain' && ($key === '' || $key === '(direct)')) {
                $key = '(direct)';
            } elseif ($key === '') {
                $key = $dim === 'os' ? 'unknown' : 'Unknown';
            }
            $incV = $event === 'view' ? 1 : 0;
            $incC = $event === 'copy' ? 1 : 0;
            $incE = ($event === 'execute' && !$isVm && !$isBot) ? 1 : 0;
            if ($mysql) {
                $pdo->prepareCached("
                    INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                        views = views + VALUES(views),
                        copies = copies + VALUES(copies),
                        executes = executes + VALUES(executes),
                        extra = IF(VALUES(extra)='', extra, VALUES(extra))
                ")->execute([$token, $dim, $key, $extra, $incV, $incC, $incE]);
            } else {
                $pdo->prepareCached("
                    INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(token, dim, dim_key) DO UPDATE SET
                        views = views + excluded.views,
                        copies = copies + excluded.copies,
                        executes = executes + excluded.executes,
                        extra = CASE WHEN excluded.extra = '' THEN extra ELSE excluded.extra END
                ")->execute([$token, $dim, $key, $extra, $incV, $incC, $incE]);
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'touch failed', $e);
        }
    }
}

function stats_agg_purge_token(PDO $pdo, string $token): void {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
    if ($token === '') {
        return;
    }
    try {
        stats_agg_ensure_schema($pdo);
        foreach (['stats_totals', 'stats_daily', 'stats_dim', 'stats_ip'] as $t) {
            $pdo->prepareCached("DELETE FROM {$t} WHERE token = ?")->execute([$token]);
        }
    } catch (Throwable $e) {
    }
}

function stats_agg_purge_tokens(PDO $pdo, array $tokens): void {
    foreach ($tokens as $t) {
        stats_agg_purge_token($pdo, (string)$t);
    }
}

function stats_agg_purge_all(PDO $pdo): void {
    try {
        stats_agg_ensure_schema($pdo);
        foreach (['stats_totals', 'stats_daily', 'stats_dim', 'stats_ip'] as $t) {
            $pdo->exec("DELETE FROM {$t}");
        }
        stats_agg_unready();
    } catch (Throwable $e) {
    }
}

function stats_agg_in_clause(array $tokens): array {
    $tokens = array_values(array_unique(array_filter($tokens, static fn($t) => $t !== '' && $t !== null)));
    if (!$tokens) {
        return ['', []];
    }
    $ph = implode(',', array_fill(0, count($tokens), '?'));
    return [$ph, $tokens];
}

function stats_agg_day_from_period(array $period): array {
    $days = (int)($period['days'] ?? 14);
    $label = (string)($period['label'] ?? '');
    $sql = (string)($period['sql'] ?? '');
    if ($sql === '' || $days < 0) {
        return ['', []];
    }
    $params = $period['params'] ?? [];
    if ($days === 1 && !$params) {
        return [' AND day >= ?', [date('Y-m-d')]];
    }
    if ($params && isset($params[0]) && is_string($params[0]) && preg_match('/^-?\d+ days$/', (string)$params[0])) {
        $n = (int)abs((int)$params[0]);
        return [' AND day >= ?', [date('Y-m-d', strtotime("-{$n} days"))]];
    }
    if ($params && isset($params[0]) && is_string($params[0]) && preg_match('/^\d{4}-\d{2}-\d{2}/', (string)$params[0])) {
        $from = substr((string)$params[0], 0, 10);
        $to = isset($params[1]) ? substr((string)$params[1], 0, 10) : '';
        if ($to !== '') {
            return [' AND day >= ? AND day <= ?', [$from, $to]];
        }
        return [' AND day >= ?', [$from]];
    }
    if ($days > 0) {
        return [' AND day >= ?', [date('Y-m-d', strtotime('-' . $days . ' days'))]];
    }
    return ['', []];
}

function stats_agg_backfill_if_needed(PDO $pdo): void {
    if (stats_agg_ready()) {
        return;
    }
    
    // Быстрая проверка без блокировки — если уже работает, выходим сразу
    $lockPath = stats_agg_flag('.stats_agg_lock');
    if (file_exists($lockPath) && (time() - @filemtime($lockPath)) < 300) {
        // Другой процесс уже делает backfill (lock свежий < 5 минут)
        return;
    }
    
    $fp = @fopen($lockPath, 'c');
    if (!$fp) {
        return;
    }
    if (!flock($fp, LOCK_EX | LOCK_NB)) {
        fclose($fp);
        return;
    }
    
    // Обновляем mtime для других процессов
    @touch($lockPath);
    try {
        if (stats_agg_ready()) {
            return;
        }
        stats_agg_ensure_schema($pdo);
        @set_time_limit(0);
        @ignore_user_abort(true);
        $sumExec = function_exists('stats_sql_sum_exec') ? stats_sql_sum_exec() : "SUM(CASE WHEN event='execute' THEN 1 ELSE 0 END)";
        $sumBots = function_exists('stats_sql_sum_exec_bots') ? stats_sql_sum_exec_bots() : '0';
        $pdo->exec('DELETE FROM stats_totals');
        $pdo->exec('DELETE FROM stats_daily');
        $pdo->exec('DELETE FROM stats_dim');
        $pdo->exec('DELETE FROM stats_ip');
        $pdo->exec("
            INSERT INTO stats_totals (token, views, copies, executes, bots, downloads, runs, fails, unique_ips, last_hit)
            SELECT token,
                SUM(CASE WHEN event='view' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='copy' THEN 1 ELSE 0 END),
                {$sumExec},
                {$sumBots},
                SUM(CASE WHEN event='download' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='launch_ok' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='launch_fail' THEN 1 ELSE 0 END),
                COUNT(DISTINCT ip),
                MAX(created_at)
            FROM stats
            GROUP BY token
        ");
        $dayExpr = stats_agg_mysql($pdo) ? 'DATE(created_at)' : "DATE(created_at)";
        $pdo->exec("
            INSERT INTO stats_daily (token, day, event, hits)
            SELECT token, {$dayExpr},
                CASE WHEN event='execute' AND (COALESCE(is_vm,0)=1 OR COALESCE(is_bot,0)=1) THEN 'execute_bot' ELSE event END,
                COUNT(*)
            FROM stats
            GROUP BY token, {$dayExpr},
                CASE WHEN event='execute' AND (COALESCE(is_vm,0)=1 OR COALESCE(is_bot,0)=1) THEN 'execute_bot' ELSE event END
        ");
        $pdo->exec("
            INSERT INTO stats_ip (token, ip, hits, views, copies, executes, country, country_code, city, os, domain, is_vm, is_bot, last_seen)
            SELECT token, ip, COUNT(*),
                SUM(CASE WHEN event='view' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='copy' THEN 1 ELSE 0 END),
                {$sumExec},
                MAX(country), MAX(country_code), MAX(city), MAX(os), MAX(domain),
                MAX(CASE WHEN COALESCE(is_vm,0)=1 THEN 1 ELSE 0 END),
                MAX(CASE WHEN COALESCE(is_bot,0)=1 THEN 1 ELSE 0 END),
                MAX(created_at)
            FROM stats
            GROUP BY token, ip
        ");
        $pdo->exec("
            INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
            SELECT token, 'country', CASE WHEN country IS NULL OR country='' THEN 'Unknown' ELSE country END,
                MAX(country_code),
                SUM(CASE WHEN event='view' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='copy' THEN 1 ELSE 0 END),
                {$sumExec}
            FROM stats
            GROUP BY token, CASE WHEN country IS NULL OR country='' THEN 'Unknown' ELSE country END
        ");
        $pdo->exec("
            INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
            SELECT token, 'domain', CASE WHEN domain IS NULL OR domain='' OR domain='(direct)' THEN '(direct)' ELSE domain END,
                '',
                SUM(CASE WHEN event='view' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='copy' THEN 1 ELSE 0 END),
                {$sumExec}
            FROM stats
            GROUP BY token, CASE WHEN domain IS NULL OR domain='' OR domain='(direct)' THEN '(direct)' ELSE domain END
        ");
        $pdo->exec("
            INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
            SELECT token, 'os', CASE WHEN os IS NULL OR os='' THEN 'unknown' ELSE os END,
                '',
                SUM(CASE WHEN event='view' THEN 1 ELSE 0 END),
                SUM(CASE WHEN event='copy' THEN 1 ELSE 0 END),
                {$sumExec}
            FROM stats
            GROUP BY token, CASE WHEN os IS NULL OR os='' THEN 'unknown' ELSE os END
        ");
        stats_agg_mark_ready();
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'backfill failed', $e);
        }
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function stats_agg_schedule_backfill(PDO $pdo): void {
    if (PHP_SAPI !== 'cli') {
        return;
    }
    static $scheduled = false;
    if ($scheduled || stats_agg_ready()) {
        return;
    }
    $scheduled = true;
    if (function_exists('spawn_background_php')) {
        spawn_background_php(dirname(__DIR__) . '/cron/stats_agg_backfill.php');
    }
}

function stats_agg_totals_map(PDO $pdo, array $tokens): array {
    $out = [];
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return $out;
    }
    try {
        stats_agg_ensure_schema($pdo);
        $st = $pdo->prepareCached("SELECT token, views, copies, executes, bots, unique_ips, last_hit FROM stats_totals WHERE token IN ({$ph})");
        $st->execute($toks);
        while ($row = $st->fetch(PDO::FETCH_ASSOC)) {
            $out[(string)$row['token']] = $row;
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'totals_map failed', $e);
        }
        return [];
    }
    return $out;
}

function stats_agg_period_sums(PDO $pdo, array $tokens, array $period): array {
    $empty = [
        'view' => 0, 'copy' => 0, 'execute' => 0, 'bots' => 0,
        'downloads' => 0, 'run' => 0, 'fail_download' => 0, 'fail_run' => 0, 'fail_msi' => 0, 'fail_other' => 0,
        'unique_ips' => 0,
    ];
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return $empty;
    }
    [$daySql, $dayParams] = stats_agg_day_from_period($period);
    try {
        $st = $pdo->prepareCached("
            SELECT
                SUM(CASE WHEN event='view' THEN hits ELSE 0 END) AS views,
                SUM(CASE WHEN event='copy' THEN hits ELSE 0 END) AS copies,
                SUM(CASE WHEN event='execute' THEN hits ELSE 0 END) AS executes,
                SUM(CASE WHEN event='execute_bot' THEN hits ELSE 0 END) AS bots,
                SUM(CASE WHEN event='download' THEN hits ELSE 0 END) AS downloads,
                SUM(CASE WHEN event='launch_ok' THEN hits ELSE 0 END) AS runs,
                SUM(CASE WHEN event='fail_download' THEN hits ELSE 0 END) AS fail_download,
                SUM(CASE WHEN event='fail_run' THEN hits ELSE 0 END) AS fail_run,
                SUM(CASE WHEN event='fail_msi' THEN hits ELSE 0 END) AS fail_msi,
                SUM(CASE WHEN event IN ('launch_fail','fail_other') THEN hits ELSE 0 END) AS fails
            FROM stats_daily
            WHERE token IN ({$ph}) {$daySql}
        ");
        $st->execute(array_merge($toks, $dayParams));
        $row = $st->fetch(PDO::FETCH_ASSOC) ?: [];
        $empty['view'] = (int)($row['views'] ?? 0);
        $empty['copy'] = (int)($row['copies'] ?? 0);
        $empty['execute'] = (int)($row['executes'] ?? 0);
        $empty['bots'] = (int)($row['bots'] ?? 0);
        $empty['downloads'] = (int)($row['downloads'] ?? 0);
        $empty['run'] = (int)($row['runs'] ?? 0);
        $empty['fail_download'] = (int)($row['fail_download'] ?? 0);
        $empty['fail_run'] = (int)($row['fail_run'] ?? 0);
        $empty['fail_msi'] = (int)($row['fail_msi'] ?? 0);
        $empty['fail_other'] = (int)($row['fails'] ?? 0);
        $u = $pdo->prepareCached("SELECT COALESCE(SUM(unique_ips),0) FROM stats_totals WHERE token IN ({$ph})");
        $u->execute($toks);
        $empty['unique_ips'] = (int)$u->fetchColumn();
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'period sums failed', $e);
        }
    }
    return $empty;
}

function stats_agg_chart(PDO $pdo, array $tokens, array $period): array {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return [];
    }
    $days = (int)($period['days'] ?? 14);
    if ($days < 1) {
        $days = 14;
    }
    [$daySql, $dayParams] = stats_agg_day_from_period($period);
    if ($daySql === '') {
        $daySql = ' AND day >= ?';
        $dayParams = [date('Y-m-d', strtotime('-' . ($days - 1) . ' days'))];
    }
    try {
        $st = $pdo->prepareCached("
            SELECT day,
                SUM(CASE WHEN event='view' THEN hits ELSE 0 END) AS views,
                SUM(CASE WHEN event='copy' THEN hits ELSE 0 END) AS copies,
                SUM(CASE WHEN event='execute' THEN hits ELSE 0 END) AS executes
            FROM stats_daily
            WHERE token IN ({$ph}) {$daySql}
            GROUP BY day ORDER BY day ASC
        ");
        $st->execute(array_merge($toks, $dayParams));
        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_dim_top(PDO $pdo, array $tokens, string $dim, int $limit = 20): array {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return [];
    }
    $limit = max(1, min(80, $limit));
    try {
        $st = $pdo->prepareCached("
            SELECT dim_key AS name, extra,
                SUM(views) AS views, SUM(copies) AS copies, SUM(executes) AS executes
            FROM stats_dim
            WHERE token IN ({$ph}) AND dim = ?
            GROUP BY dim_key, extra
            ORDER BY views DESC
            LIMIT {$limit}
        ");
        $st->execute(array_merge($toks, [$dim]));
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($rows as &$r) {
            if ($dim === 'country') {
                $r['country'] = $r['name'];
                $r['country_code'] = $r['extra'] ?? '';
            } elseif ($dim === 'domain') {
                $r['domain'] = $r['name'];
            } elseif ($dim === 'os') {
                $r['os'] = $r['name'];
            }
        }
        unset($r);
        return $rows;
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_top_ips(PDO $pdo, array $tokens, int $limit = 50, string $ip = ''): array {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return [];
    }
    $limit = max(1, min(100, $limit));
    $ip = trim($ip);
    if ($ip !== '' && !filter_var($ip, FILTER_VALIDATE_IP)) {
        $ip = '';
    }
    try {
        $ipSql = '';
        $params = $toks;
        if ($ip !== '') {
            $ipSql = ' AND ip = ?';
            $params[] = $ip;
        }
        $st = $pdo->prepareCached("
            SELECT ip, country, country_code, city,
                hits, views, copies, executes, last_seen, is_vm, is_bot
            FROM stats_ip
            WHERE token IN ({$ph}){$ipSql}
            ORDER BY hits DESC
            LIMIT {$limit}
        ");
        $st->execute($params);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        foreach ($rows as &$r) {
            if (($r['country'] ?? '') === '' && ($r['country_code'] ?? '') === '') {
                $r['country'] = 'Unknown';
            }
        }
        unset($r);
        return $rows;
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_rebuild_country_dim(PDO $pdo, ?string $token = null): void {
    // Never scan stats_ip here — that locks live captcha writes.
    // Upsert from the incremental stats_ip_country table only.
    try {
        stats_agg_ensure_schema($pdo);
        $mysql = stats_agg_mysql($pdo);
        $where = $token ? 'WHERE token = ?' : '';
        $params = $token ? [$token] : [];
        $sql = "
            INSERT INTO stats_dim (token, dim, dim_key, extra, views, copies, executes)
            SELECT token, 'country',
                CASE WHEN country IS NULL OR country = '' THEN 'Unknown' ELSE country END,
                MAX(country_code),
                SUM(views), SUM(copies), SUM(executes)
            FROM stats_ip_country
            {$where}
            GROUP BY token, CASE WHEN country IS NULL OR country = '' THEN 'Unknown' ELSE country END
        ";
        if ($mysql) {
            $sql .= "
                ON DUPLICATE KEY UPDATE
                    views = VALUES(views),
                    copies = VALUES(copies),
                    executes = VALUES(executes),
                    extra = IF(VALUES(extra)='', extra, VALUES(extra))
            ";
        } else {
            $sql .= "
                ON CONFLICT(token, dim, dim_key) DO UPDATE SET
                    views = excluded.views,
                    copies = excluded.copies,
                    executes = excluded.executes,
                    extra = CASE WHEN excluded.extra = '' THEN extra ELSE excluded.extra END
            ";
        }
        if ($params) {
            $pdo->prepareCached($sql)->execute($params);
        } else {
            $pdo->exec($sql);
        }
    } catch (Throwable $e) {
    }
}

function stats_agg_ip_views(PDO $pdo, array $tokens): int {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return 0;
    }
    try {
        $st = $pdo->prepareCached("SELECT COALESCE(SUM(views),0) FROM stats_ip WHERE token IN ({$ph})");
        $st->execute($toks);
        return (int)$st->fetchColumn();
    } catch (Throwable $e) {
        return 0;
    }
}

function stats_agg_rebuild_ip_country(PDO $pdo): void {
    stats_agg_ensure_schema($pdo);
    $mysql = stats_agg_mysql($pdo);
    try {
        if ($mysql) {
            $pdo->exec('DELETE FROM stats_ip_country');
            $pdo->exec("
                INSERT INTO stats_ip_country (token, country_code, country, views, copies, executes)
                SELECT token,
                    LOWER(country_code),
                    COALESCE(
                        SUBSTRING_INDEX(
                            GROUP_CONCAT(
                                DISTINCT CASE WHEN CHAR_LENGTH(country) > 2 AND country <> 'Unknown' THEN country END
                                ORDER BY CHAR_LENGTH(country) DESC SEPARATOR '|'
                            ),
                            '|', 1
                        ),
                        MAX(NULLIF(country, '')),
                        UPPER(LOWER(country_code))
                    ),
                    SUM(views), SUM(copies), SUM(executes)
                FROM stats_ip
                WHERE country_code IS NOT NULL
                  AND country_code <> ''
                  AND country_code <> 'lo'
                GROUP BY token, LOWER(country_code)
            ");
            $pdo->exec("DELETE FROM stats_dim WHERE dim = 'country'");
        } else {
            $pdo->exec('DELETE FROM stats_ip_country');
            $pdo->exec("
                INSERT INTO stats_ip_country (token, country_code, country, views, copies, executes)
                SELECT token, LOWER(country_code),
                    COALESCE(MAX(NULLIF(country, '')), UPPER(LOWER(country_code))),
                    SUM(views), SUM(copies), SUM(executes)
                FROM stats_ip
                WHERE country_code IS NOT NULL
                  AND country_code <> ''
                  AND country_code <> 'lo'
                GROUP BY token, LOWER(country_code)
            ");
            $pdo->exec("DELETE FROM stats_dim WHERE dim = 'country'");
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'rebuild_ip_country failed', $e);
        }
        return;
    }
    stats_agg_rebuild_country_dim($pdo, null);
}

function stats_agg_countries_from_ip(PDO $pdo, array $tokens, int $limit = 20): array {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return [];
    }
    $limit = max(1, min(80, $limit));
    $ipViews = stats_agg_ip_views($pdo, $toks);
    if ($ipViews <= 0) {
        return [];
    }

    // Fast path: pre-aggregated stats_ip_country — only if it matches live IPs.
    try {
        $st = $pdo->prepareCached("
            SELECT country_code, country,
                   SUM(views) AS views, SUM(copies) AS copies, SUM(executes) AS executes
            FROM stats_ip_country
            WHERE token IN ({$ph})
            GROUP BY country_code, country
            ORDER BY views DESC
            LIMIT {$limit}
        ");
        $st->execute($toks);
        $rows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
        if ($rows) {
            $roll = 0;
            foreach ($rows as $r) {
                $roll += (int)($r['views'] ?? 0);
            }
            if ($roll <= $ipViews * 2 + 5) {
                return $rows;
            }
        }
    } catch (Throwable $e) {
        // table may not exist — fall through
    }

    // Slow fallback
    try {
        $st = $pdo->prepareCached("
            SELECT
                LOWER(country_code) AS country_code,
                COALESCE(
                    SUBSTRING_INDEX(
                        GROUP_CONCAT(
                            DISTINCT CASE WHEN CHAR_LENGTH(country) > 2 AND country <> 'Unknown' THEN country END
                            ORDER BY CHAR_LENGTH(country) DESC SEPARATOR '|'
                        ),
                        '|', 1
                    ),
                    MAX(NULLIF(country, '')),
                    UPPER(LOWER(country_code))
                ) AS country,
                SUM(views) AS views, SUM(copies) AS copies, SUM(executes) AS executes
            FROM stats_ip
            WHERE token IN ({$ph})
              AND country_code IS NOT NULL
              AND country_code <> ''
              AND country_code <> 'lo'
            GROUP BY LOWER(country_code)
            ORDER BY views DESC
            LIMIT {$limit}
        ");
        $st->execute($toks);
        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_domains_from_ip(PDO $pdo, array $tokens, int $limit = 40): array {
    [$ph, $toks] = stats_agg_in_clause($tokens);
    if ($ph === '') {
        return [];
    }
    $limit = max(1, min(300, $limit));
    $mysql = stats_agg_mysql($pdo);
    $since = $mysql
        ? 'last_seen >= DATE_SUB(NOW(), INTERVAL 24 HOUR)'
        : "last_seen >= datetime('now', '-24 hours')";

    // Active captcha hosts in the last 24h (real hostname only — never «(direct)»).
    try {
        $st = $pdo->prepareCached("
            SELECT domain,
                   SUM(views) AS views,
                   SUM(copies) AS copies,
                   SUM(executes) AS executes,
                   COUNT(DISTINCT token) AS stream_count
            FROM stats_ip
            WHERE token IN ({$ph})
              AND {$since}
              AND domain IS NOT NULL
              AND domain <> ''
              AND domain <> '(direct)'
              AND domain <> 'localhost'
            GROUP BY domain
            ORDER BY views DESC
            LIMIT {$limit}
        ");
        $st->execute($toks);
        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_fail_reasons(PDO $pdo, array $tokens, array $period): array {
    $out = ['fail_download' => 0, 'fail_run' => 0, 'fail_msi' => 0, 'fail_other' => 0];
    [$ph, $toks] = stats_agg_in_clause(array_slice($tokens, 0, 80));
    if ($ph === '') {
        return $out;
    }
    [$daySql, $dayParams] = stats_agg_day_from_period($period);
    $since = '';
    $sinceParams = [];
    if ($dayParams) {
        $since = ' AND created_at >= ?';
        $sinceParams = $dayParams;
    } elseif (($period['days'] ?? 14) > 0 && empty($period['sql'] ?? '')) {
        $since = ' AND created_at >= ?';
        $sinceParams = [date('Y-m-d H:i:s', strtotime('-' . (int)$period['days'] . ' days'))];
    } elseif (!empty($period['sql']) && empty($dayParams)) {
        $sql = (string)$period['sql'];
        if (stripos($sql, 'DATE_SUB') !== false && preg_match('/INTERVAL\s+(\d+)\s+DAY/i', $sql, $m)) {
            $since = ' AND created_at >= ?';
            $sinceParams = [date('Y-m-d H:i:s', strtotime('-' . (int)$m[1] . ' days'))];
        } elseif (stripos($sql, 'start of day') !== false || stripos($sql, 'DATE_FORMAT(NOW()') !== false) {
            $since = ' AND created_at >= ?';
            $sinceParams = [date('Y-m-d 00:00:00')];
        }
    }
    try {
        $st = $pdo->prepareCached("
            SELECT COALESCE(launch_reason, '') AS r, COUNT(*) AS c
            FROM stats
            WHERE token IN ({$ph}) AND event = 'launch_fail' {$since}
            GROUP BY launch_reason
        ");
        $st->execute(array_merge($toks, $sinceParams));
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $r = strtolower(trim((string)($row['r'] ?? '')));
            $n = (int)($row['c'] ?? 0);
            if ($r === 'download') {
                $out['fail_download'] += $n;
            } elseif ($r === 'run') {
                $out['fail_run'] += $n;
            } elseif ($r === 'msi') {
                $out['fail_msi'] += $n;
            } else {
                $out['fail_other'] += $n;
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'fail_reasons failed', $e);
        }
    }
    return $out;
}

function stats_agg_recent(PDO $pdo, ?array $tokens, int $limit = 50, string $event = '', string $ip = ''): array {
    $limit = max(1, min(80, $limit));
    $event = strtolower(trim($event));
    if (!in_array($event, ['view', 'copy', 'execute', 'download', 'launch_ok', 'launch_fail'], true)) {
        $event = '';
    }
    $ip = trim($ip);
    if ($ip !== '' && !filter_var($ip, FILTER_VALIDATE_IP)) {
        $ip = '';
    }
    $toks = [];
    if (is_array($tokens)) {
        $toks = array_values(array_unique(array_filter(array_map('strval', $tokens), static fn($t) => $t !== '')));
        if (!$toks) {
            return [];
        }
    }
    $cols = 'token, event, ip, country, country_code, city, os, created_at, COALESCE(is_vm,0) AS is_vm, COALESCE(is_bot,0) AS is_bot';
    $colsR = $cols . ", COALESCE(launch_reason,'') AS launch_reason";
    $run = static function (PDO $pdo, string $where, array $params, int $lim, bool $withReason) use ($cols, $colsR): array {
        $c = $withReason ? $colsR : $cols;
        $st = $pdo->prepareCached("SELECT {$c} FROM stats WHERE {$where} ORDER BY id DESC LIMIT {$lim}");
        $st->execute($params);
        return $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    };
    try {
        if ($event === '' && $ip === '') {
            $fetch = ($tokens === null) ? $limit : min(400, $limit * 12);
            try {
                $rows = $run($pdo, '1=1', [], $fetch, true);
            } catch (Throwable $e) {
                $rows = $run($pdo, '1=1', [], $fetch, false);
            }
            if ($tokens !== null) {
                $want = array_flip($toks);
                $rows = array_values(array_filter($rows, static fn($r) => isset($want[(string)($r['token'] ?? '')])));
            }
            return array_slice($rows, 0, $limit);
        }
        $where = '1=1';
        $params = [];
        if ($ip !== '') {
            $where .= ' AND ip = ?';
            $params[] = $ip;
        }
        if ($event !== '') {
            $where .= ' AND event = ?';
            $params[] = $event;
        }
        if ($tokens !== null) {
            $ph = implode(',', array_fill(0, count($toks), '?'));
            $where .= " AND token IN ({$ph})";
            $params = array_merge($params, $toks);
        }
        try {
            return $run($pdo, $where, $params, $limit, true);
        } catch (Throwable $e) {
            return $run($pdo, $where, $params, $limit, false);
        }
    } catch (Throwable $e) {
        return [];
    }
}

function stats_agg_token_rows(PDO $pdo, array $tokens): array {
    $tokens = array_values(array_unique(array_filter(array_map('strval', $tokens), static fn($t) => $t !== '')));
    $files = [];
    if ($tokens === []) {
        return [];
    }
    try {
        foreach (array_chunk($tokens, 400) as $chunk) {
            [$ph, $toks] = stats_agg_in_clause($chunk);
            if ($ph === '') {
                continue;
            }
            $st = $pdo->prepareCached("SELECT token, label, stream_path, tg_id FROM `files` WHERE token IN ({$ph})");
            $st->execute($toks);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $files[] = $row;
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('stats_agg', 'token_rows files failed', $e);
        }
        return [];
    }
    if (!$files) {
        return [];
    }
    $sums = [];
    $fileToks = array_column($files, 'token');
    $map = function_exists('stats_agg_totals_map') ? stats_agg_totals_map($pdo, $fileToks) : [];
    foreach ($map as $tok => $row) {
        $sums[(string)$tok] = [
            'views' => (int)($row['views'] ?? 0),
            'copies' => (int)($row['copies'] ?? 0),
            'executes' => (int)($row['executes'] ?? 0),
        ];
    }
    try {
        if ($fileToks) {
            [$ph, $toks] = stats_agg_in_clause($fileToks);
            $st = $pdo->prepareCached("
                SELECT token, SUM(views) AS views, SUM(copies) AS copies, SUM(executes) AS executes
                FROM stats_ip
                WHERE token IN ({$ph})
                GROUP BY token
            ");
            $st->execute($toks);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $tok = (string)($row['token'] ?? '');
                if ($tok === '') {
                    continue;
                }
                $ipV = (int)($row['views'] ?? 0);
                $ipC = (int)($row['copies'] ?? 0);
                $ipE = (int)($row['executes'] ?? 0);
                $cur = $sums[$tok] ?? ['views' => 0, 'copies' => 0, 'executes' => 0];
                $sums[$tok] = [
                    'views' => max($cur['views'], $ipV),
                    'copies' => max($cur['copies'], $ipC),
                    'executes' => max($cur['executes'], $ipE),
                ];
            }
        }
    } catch (Throwable $e) {
    }
    $out = [];
    foreach ($files as $f) {
        $tok = (string)($f['token'] ?? '');
        $s = $sums[$tok] ?? ['views' => 0, 'copies' => 0, 'executes' => 0];
        $out[] = [
            'token' => $tok,
            'label' => $f['label'] ?? '',
            'stream_path' => $f['stream_path'] ?? '',
            'tg_id' => $f['tg_id'] ?? 0,
            'views' => $s['views'],
            'copies' => $s['copies'],
            'executes' => $s['executes'],
        ];
    }
    usort($out, static function ($a, $b) {
        return ($b['views'] + $b['copies'] + $b['executes']) <=> ($a['views'] + $a['copies'] + $a['executes']);
    });
    return array_slice($out, 0, 200);
}

/**
 * IP drill-down without scanning `stats` by ip (no ip index; hangs Apache).
 * stats_ip first (small), then per-token `stats` via idx_stats_token_created.
 */
function stats_agg_ip_history(PDO $pdo, array $ips, ?array $filterTokens, int $limit = 80): array {
    $ips = array_values(array_unique(array_filter($ips, static function ($ip) {
        return is_string($ip) && $ip !== '';
    })));
    if (!$ips) {
        return [];
    }
    $limit = max(1, min(80, $limit));
    $phIp = implode(',', array_fill(0, count($ips), '?'));

    $tokSql = '';
    $tokParams = [];
    if ($filterTokens !== null) {
        $filterTokens = array_values(array_unique(array_filter($filterTokens, static function ($t) {
            return is_string($t) && $t !== '';
        })));
        if (!$filterTokens) {
            return [];
        }
        $phTok = implode(',', array_fill(0, count($filterTokens), '?'));
        $tokSql = " AND token IN ({$phTok})";
        $tokParams = $filterTokens;
    }

    $ipRows = [];
    try {
        $st = $pdo->prepareCached("
            SELECT token, ip, views, copies, executes, country, city, last_seen,
                   COALESCE(is_vm, 0) AS is_vm, COALESCE(is_bot, 0) AS is_bot
            FROM stats_ip
            WHERE ip IN ({$phIp}) {$tokSql}
            LIMIT 80
        ");
        $st->execute(array_merge($ips, $tokParams));
        $ipRows = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        $ipRows = [];
    }

    $tokens = [];
    foreach ($ipRows as $r) {
        $t = (string)($r['token'] ?? '');
        if ($t !== '') {
            $tokens[$t] = true;
        }
    }
    $tokens = array_keys($tokens);
    if (!$tokens) {
        if ($filterTokens !== null) {
            $tokens = array_slice($filterTokens, 0, 40);
        } else {
            try {
                $st = $pdo->query('SELECT token FROM files LIMIT 40');
                $tokens = $st ? ($st->fetchAll(PDO::FETCH_COLUMN) ?: []) : [];
            } catch (Throwable $e) {
                cfmd_log('stats_agg_ip_history', 'files tokens lookup failed', $e);
                $tokens = [];
            }
        }
    }
    if (!$tokens) {
        // Нечего сопоставлять — сразу выходим, чтобы не строить пустой IN(...)
        return $ipRows ? [] : [];
    }

    // Один запрос вместо N (по одному на token). Индекс (token, ip, created_at DESC)
    // или (token, created_at DESC) + фильтр по IP покрывает горячий путь. Верхний
    // LIMIT сделан щедрее — потом ещё раз урежем в PHP через usort/array_slice.
    $events = [];
    $phTokIn = implode(',', array_fill(0, count($tokens), '?'));
    $bigLimit = max($limit, min(400, $limit * 4));
    try {
        $st = $pdo->prepareCached("
            SELECT created_at, event, token, country, city,
                   COALESCE(is_vm, 0) AS is_vm, COALESCE(is_bot, 0) AS is_bot
            FROM stats
            WHERE token IN ({$phTokIn}) AND ip IN ({$phIp})
            ORDER BY created_at DESC
            LIMIT {$bigLimit}
        ");
        $st->execute(array_merge(array_map('strval', $tokens), $ips));
        $events = $st->fetchAll(PDO::FETCH_ASSOC) ?: [];
    } catch (Throwable $e) {
        // Fallback для схем без is_vm/is_bot (старые SQLite перед миграцией).
        cfmd_log('stats_agg_ip_history', 'primary select failed, retry without vm/bot cols', $e);
        try {
            $st = $pdo->prepareCached("
                SELECT created_at, event, token, country, city
                FROM stats
                WHERE token IN ({$phTokIn}) AND ip IN ({$phIp})
                ORDER BY created_at DESC
                LIMIT {$bigLimit}
            ");
            $st->execute(array_merge(array_map('strval', $tokens), $ips));
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $row['is_vm'] = 0;
                $row['is_bot'] = 0;
                $events[] = $row;
            }
        } catch (Throwable $e2) {
            cfmd_log('stats_agg_ip_history', 'fallback select failed', $e2);
            $events = [];
        }
    }

    usort($events, static function ($a, $b) {
        return strcmp((string)($b['created_at'] ?? ''), (string)($a['created_at'] ?? ''));
    });
    $events = array_slice($events, 0, $limit);

    if (!$events && $ipRows) {
        foreach ($ipRows as $r) {
            $when = (string)($r['last_seen'] ?? '');
            foreach (['view' => 'views', 'copy' => 'copies', 'execute' => 'executes'] as $ev => $col) {
                if ((int)($r[$col] ?? 0) <= 0) {
                    continue;
                }
                $events[] = [
                    'created_at' => $when,
                    'event' => $ev,
                    'token' => $r['token'] ?? '',
                    'country' => $r['country'] ?? '',
                    'city' => $r['city'] ?? '',
                    'is_vm' => (int)($r['is_vm'] ?? 0),
                    'is_bot' => (int)($r['is_bot'] ?? 0),
                ];
            }
        }
    }

    $need = [];
    foreach ($events as $e) {
        $t = (string)($e['token'] ?? '');
        if ($t !== '') {
            $need[$t] = true;
        }
    }
    $labels = [];
    $lt = array_keys($need);
    if ($lt) {
        try {
            $ph = implode(',', array_fill(0, count($lt), '?'));
            $st = $pdo->prepareCached("SELECT token, label, stream_path FROM files WHERE token IN ({$ph})");
            $st->execute($lt);
            foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $f) {
                $labels[(string)$f['token']] = $f;
            }
        } catch (Throwable $e) {
            cfmd_log('stats_agg_ip_history', 'labels lookup failed', $e);
        }
    }
    foreach ($events as &$e) {
        $tok = (string)($e['token'] ?? '');
        $f = $labels[$tok] ?? null;
        $e['label'] = $f['label'] ?? '';
        $e['stream_path'] = $f['stream_path'] ?? '';
    }
    unset($e);
    return $events;
}
