<?php
/**
 * lib/sql_indexes.php
 *
 * Idempotent DDL для «горячих» индексов панели.
 * Работает и на SQLite (Windows dev), и на MySQL/MariaDB (prod).
 *
 * Используется:
 *   • deploy/full_install*.sh — один раз после первого open_stats_pdo();
 *   • cron/fix_schema_once.php — @reboot на прод;
 *   • ручной запуск:  php tools/apply_indexes.php
 *
 * Задача: покрыть индексами колонки, по которым уходят
 * WHERE / ORDER BY / JOIN в горячем пути (stats, stats_ip,
 * launch_onces, bot_agents, files, templates, panel/user domains,
 * dash_users). Никаких DROP/RENAME — только CREATE INDEX IF NOT EXISTS.
 */

if (!defined('CFMD_SQL_INDEXES_LOADED')) {
    define('CFMD_SQL_INDEXES_LOADED', true);
}

/**
 * Полный список желаемых индексов (idempotent). Ключ — имя индекса,
 * значение — [table, columns[]] или [table, columns[], 'unique' => true].
 */
function cfmd_hot_indexes(): array {
    return [
        // ─── stats (горячий сырой лог) ────────────────────────────────
        'idx_stats_token_created'          => ['stats', ['token', 'created_at']],
        'idx_stats_token_event_created'    => ['stats', ['token', 'event', 'created_at']],
        'idx_stats_created'                => ['stats', ['created_at']],
        'idx_stats_domain'                 => ['stats', ['domain']],
        'idx_stats_ip'                     => ['stats', ['ip']],
        'idx_stats_token_ip_id'            => ['stats', ['token', 'ip', 'id']],
        'idx_stats_token_ip_event_created' => ['stats', ['token', 'ip', 'event', 'created_at']],
        'idx_stats_token_event_ip'         => ['stats', ['token', 'event', 'ip']],
        'idx_stats_event_created'          => ['stats', ['event', 'created_at']],

        // ─── stats_ip (drill-down + geo_backfill) ─────────────────────
        // PK = (token, ip). Отдельный индекс по ip — для запросов без token.
        'idx_stats_ip_ip'                  => ['stats_ip', ['ip']],
        'idx_stats_ip_country'             => ['stats_ip', ['country_code']],

        // ─── stats_daily (админский overview) ─────────────────────────
        'idx_stats_daily_day'              => ['stats_daily', ['day', 'token', 'event']],

        // ─── launch_onces (bot live once, cleanup) ────────────────────
        'idx_launch_onces_token'           => ['launch_onces', ['token']],
        'idx_launch_onces_created'         => ['launch_onces', ['created_at']],
        'idx_launch_onces_used'            => ['launch_onces', ['used_at']],

        // ─── files (списки/поиск владельца + embed по stream_path) ────
        'idx_files_tg_id'                  => ['files', ['tg_id']],
        'idx_files_bot_mode'               => ['files', ['bot_mode', 'tg_id']],
        'idx_files_stream_path'            => ['files', ['stream_path']],

        // ─── bots (stream_path = горячий embed lookup) ───────────────
        'idx_bots_tg'                      => ['bots', ['tg_id']],
        'idx_bots_enabled'                 => ['bots', ['enabled', 'tg_id']],
        'idx_bots_stream_path'             => ['bots', ['stream_path']],

        // ─── bot_agents (агенты в пуле, шаринг билда) ─────────────────
        'idx_bot_agents_pool'              => ['bot_agents', ['pool_token']],
        'idx_bot_agents_pool_tag'          => ['bot_agents', ['pool_token', 'build_tag', 'last_seen']],
        'idx_bot_agents_last_seen'         => ['bot_agents', ['last_seen']],
        'idx_bot_agents_machine'           => ['bot_agents', ['machine_id', 'hostname']],

        // ─── bot_jobs (очередь команд) ────────────────────────────────
        'idx_bot_jobs_agent'               => ['bot_jobs', ['agent_id', 'status', 'id']],

        // ─── templates (списки пользователя) ──────────────────────────
        'idx_templates_owner'              => ['templates', ['owner_tg_id']],

        // ─── panel_domains / user_domains ─────────────────────────────
        'idx_panel_domains_kind'           => ['panel_domains', ['kind', 'id']],
        'idx_user_domains_owner'           => ['user_domains', ['owner_tg_id']],

        // ─── dash_users (админка) ─────────────────────────────────────
        'idx_dash_users_role'              => ['dash_users', ['role']],
        'idx_dash_users_tg'                => ['dash_users', ['tg_id']],
        'idx_dash_audit_created'           => ['dash_audit', ['created_at']],
        'idx_dash_audit_user_created'      => ['dash_audit', ['user_id', 'created_at']],

        // ─── dash_builds (очередь и статусы) ──────────────────────────
        'idx_dash_builds_user'             => ['dash_builds', ['user_id', 'id']],
        'idx_dash_builds_status'           => ['dash_builds', ['status', 'id']],
        'idx_dash_builds_created'          => ['dash_builds', ['created_at']],

        // ─── dash_crypt_payloads ──────────────────────────────────────
        'idx_crypt_payloads_user'          => ['dash_crypt_payloads', ['user_id', 'id']],
        
        // ─── launch_onces (hot path для WebDAV one-shot) ─────────────
        'idx_launch_onces_token_created'   => ['launch_onces', ['token', 'created_at']],
        'idx_launch_onces_token_used'      => ['launch_onces', ['token', 'used_at']],
    ];
}

/**
 * Список таблиц, существующих в БД. Работает и на MySQL, и на SQLite.
 * @return array<string, true>
 */
function cfmd_list_tables(PDO $pdo): array {
    $out = [];
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $st = $pdo->query("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE()");
        } else {
            $st = $pdo->query("SELECT name FROM sqlite_master WHERE type = 'table'");
        }
        foreach (($st ? $st->fetchAll(PDO::FETCH_COLUMN) : []) as $t) {
            $out[strtolower((string)$t)] = true;
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('sql_indexes', 'list_tables failed', $e);
        }
    }
    return $out;
}

/**
 * Существующие колонки таблицы. Пусто = таблицы нет или лукап упал.
 * @return array<string, true>
 */
function cfmd_list_columns(PDO $pdo, string $table): array {
    $out = [];
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $st = $pdo->prepare("SELECT column_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?");
            $st->execute([$table]);
        } else {
            $st = $pdo->prepare("PRAGMA table_info(\"" . str_replace('"', '', $table) . "\")");
            $st->execute();
        }
        foreach (($st ? $st->fetchAll(PDO::FETCH_ASSOC) : []) as $row) {
            $name = $row['column_name'] ?? $row['name'] ?? '';
            if ($name !== '') {
                $out[strtolower((string)$name)] = true;
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('sql_indexes', "list_columns({$table}) failed", $e);
        }
    }
    return $out;
}

/**
 * Индексы конкретной таблицы (уже существующие). MySQL → SHOW INDEX; SQLite → sqlite_master.
 * @return array<string, true>
 */
function cfmd_list_indexes(PDO $pdo, string $table): array {
    $out = [];
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $st = $pdo->query("SHOW INDEX FROM `" . str_replace('`', '', $table) . "`");
            foreach (($st ? $st->fetchAll(PDO::FETCH_ASSOC) : []) as $row) {
                $n = strtolower((string)($row['Key_name'] ?? ''));
                if ($n !== '') {
                    $out[$n] = true;
                }
            }
        } else {
            $st = $pdo->prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ?");
            $st->execute([$table]);
            foreach (($st ? $st->fetchAll(PDO::FETCH_COLUMN) : []) as $n) {
                $out[strtolower((string)$n)] = true;
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('sql_indexes', "list_indexes({$table}) failed", $e);
        }
    }
    return $out;
}

/**
 * Проверить, безопасно ли создавать индекс на этой таблице (не слишком большая).
 * MySQL: > 500k строк без online DDL — таблица блокируется, лучше делать вручную
 *        через pt-online-schema-change. Дефолт: пропускать `stats` > $threshold.
 */
function cfmd_table_row_estimate(PDO $pdo, string $table): int {
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $st = $pdo->prepare("SELECT table_rows FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ? LIMIT 1");
            $st->execute([$table]);
            return (int)($st->fetchColumn() ?: 0);
        }
        $q = $pdo->query('SELECT COUNT(*) FROM `' . str_replace('`', '', $table) . '`');
        return (int)($q ? $q->fetchColumn() : 0);
    } catch (Throwable $e) {
        return 0;
    }
}

/**
 * Собственно применение индексов. Возвращает summary:
 *   ['created' => [...], 'skipped' => [...], 'failed' => ['name' => 'reason']].
 *
 * @param PDO   $pdo
 * @param bool  $onlyEmpty   Если true — создавать индексы только на пустых
 *                           или маленьких таблицах (stats/stats_ip: < 200k строк),
 *                           чтобы не залочить прод. false — сразу.
 * @param bool  $verbose     Печатать в STDOUT (CLI).
 */
function cfmd_apply_indexes(PDO $pdo, bool $onlyEmpty = false, bool $verbose = false): array {
    $mysql = function_exists('db_is_mysql') && db_is_mysql();
    $tables = cfmd_list_tables($pdo);
    $summary = ['created' => [], 'skipped' => [], 'failed' => [], 'missing_table' => [], 'missing_column' => []];

    foreach (cfmd_hot_indexes() as $name => $def) {
        $table = (string)$def[0];
        $cols = (array)$def[1];
        $unique = !empty($def['unique']);

        if (!isset($tables[strtolower($table)])) {
            $summary['missing_table'][] = "{$name} ({$table})";
            if ($verbose) {
                echo "  - {$name}: table {$table} missing → skip\n";
            }
            continue;
        }
        $existing = cfmd_list_columns($pdo, $table);
        $missing = [];
        foreach ($cols as $c) {
            if (!isset($existing[strtolower((string)$c)])) {
                $missing[] = (string)$c;
            }
        }
        if ($missing) {
            $summary['missing_column'][] = "{$name}: {$table}." . implode('/', $missing);
            if ($verbose) {
                echo "  - {$name}: {$table} missing col " . implode(',', $missing) . " → skip\n";
            }
            continue;
        }
        $have = cfmd_list_indexes($pdo, $table);
        if (isset($have[strtolower($name)])) {
            $summary['skipped'][] = $name;
            if ($verbose) {
                echo "  = {$name}: exists\n";
            }
            continue;
        }
        // Anti-lockup guard: heavy tables in production
        if ($onlyEmpty && in_array(strtolower($table), ['stats', 'stats_ip'], true)) {
            $n = cfmd_table_row_estimate($pdo, $table);
            if ($n > 200000) {
                $summary['skipped'][] = "{$name} (>200k rows, run manually)";
                if ($verbose) {
                    echo "  ! {$name}: {$table} has ~{$n} rows, skip (use pt-online-schema-change)\n";
                }
                continue;
            }
        }
        $ddl = ($unique ? 'CREATE UNIQUE INDEX ' : 'CREATE INDEX ')
            . '`' . str_replace('`', '', $name) . '` ON `' . str_replace('`', '', $table) . '` (`'
            . implode('`, `', array_map(static fn($c) => str_replace('`', '', (string)$c), $cols))
            . '`)';
        try {
            $pdo->exec($ddl);
            $summary['created'][] = $name;
            if ($verbose) {
                echo "  + {$name} on {$table}(" . implode(',', $cols) . ")\n";
            }
        } catch (Throwable $e) {
            $msg = $e->getMessage();
            // Уже существует под другим именем / duplicate key name — не считаем ошибкой
            if (stripos($msg, 'Duplicate key name') !== false
                || stripos($msg, 'already exists') !== false
                || stripos($msg, 'duplicate column') !== false
            ) {
                $summary['skipped'][] = $name . ' (dup)';
                if ($verbose) {
                    echo "  = {$name}: duplicate → skip\n";
                }
                continue;
            }
            $summary['failed'][$name] = substr($msg, 0, 200);
            if ($verbose) {
                echo "  ! {$name}: FAIL {$msg}\n";
            }
            if (function_exists('cfmd_log')) {
                cfmd_log('sql_indexes', "CREATE INDEX {$name} on {$table} failed", $e);
            }
        }
    }
    return $summary;
}

/**
 * MySQL/MariaDB-специфичные подсказки: движок и charset.
 * Ничего не меняет — просто печатает WARN для CLI-администратора.
 */
function cfmd_mysql_table_hints(PDO $pdo, bool $verbose = true): array {
    if (!(function_exists('db_is_mysql') && db_is_mysql())) {
        return [];
    }
    $warns = [];
    try {
        $st = $pdo->query("
            SELECT table_name, engine, table_collation
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
        ");
        foreach (($st ? $st->fetchAll(PDO::FETCH_ASSOC) : []) as $row) {
            $t = (string)$row['table_name'];
            $eng = strtoupper((string)$row['engine']);
            $col = (string)$row['table_collation'];
            if ($eng !== '' && $eng !== 'INNODB') {
                $w = "table {$t}: engine={$eng} (recommended: InnoDB)";
                $warns[] = $w;
                if ($verbose) {
                    echo "  warn {$w}\n";
                }
            }
            if ($col !== '' && stripos($col, 'utf8mb4') === false) {
                $w = "table {$t}: collation={$col} (recommended: utf8mb4_*)";
                $warns[] = $w;
                if ($verbose) {
                    echo "  warn {$w}\n";
                }
            }
        }
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('sql_indexes', 'mysql_table_hints failed', $e);
        }
    }
    return $warns;
}
