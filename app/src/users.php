<?php
// users. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function init_dash_users_db(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $done = true;
    $mysql = db_is_mysql() || !empty($pdo->useMysqlSql);
    $readyFlag = CFMD_ROOT . '/storage/.mysql_panel_ready';
    if ($mysql && is_file($readyFlag)) {
        dash_ensure_user_extra_columns($pdo);
        return;
    }
    try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS subscriptions (
            tg_id      INTEGER PRIMARY KEY,
            expires_at TEXT NOT NULL
        )
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS files (
            token     TEXT PRIMARY KEY,
            tg_id     INTEGER NOT NULL,
            file_path TEXT NOT NULL,
            label     TEXT NOT NULL
        )
    ");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            role          TEXT NOT NULL DEFAULT 'user',
            tg_id         INTEGER NOT NULL UNIQUE,
            label         TEXT NOT NULL DEFAULT '',
            created_at    TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");

    $count = (int)$pdo->query("SELECT COUNT(*) FROM dash_users")->fetchColumn();
    if ($count === 0 && trim((string)DASHBOARD_PASSWORD) !== '') {
        $tgId = dash_next_tg_id($pdo);
        $stmt = $pdo->prepare("INSERT INTO dash_users (username, password_hash, role, tg_id, label) VALUES (?,?,?,?,?)");
        $stmt->execute([
            'admin',
            password_hash(DASHBOARD_PASSWORD, PASSWORD_DEFAULT),
            'admin',
            $tgId,
            'Administrator',
        ]);
        }
    } catch (Throwable $e) {
        cfmd_log('schema', 'init_dash_users_db failed', $e);
    }

    try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_audit (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id    INTEGER NOT NULL DEFAULT 0,
            username   TEXT NOT NULL DEFAULT '',
            action     TEXT NOT NULL,
            details    TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");
    } catch (Throwable $e) {
        cfmd_log('schema', 'dash_audit create failed', $e);
    }

    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS dash_notifications (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                target_tg_id INTEGER NOT NULL DEFAULT 0,
                kind       TEXT NOT NULL DEFAULT 'info',
                title      TEXT NOT NULL DEFAULT '',
                body       TEXT NOT NULL DEFAULT '',
                color      TEXT NOT NULL DEFAULT '',
                sender_id  INTEGER NOT NULL DEFAULT 0,
                auto_tag   TEXT NOT NULL DEFAULT '',
                read_at    TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
        try { $pdo->exec("CREATE INDEX IF NOT EXISTS idx_notif_target ON dash_notifications(target_tg_id)"); } catch (Throwable $e) {}
    } catch (Throwable $e) {
        cfmd_log('schema', 'dash_notifications create failed', $e);
    }

    if ($mysql) {
        mysql_ensure_dash_user_columns($pdo);
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN `notify_fields` TEXT NULL"); } catch (Throwable $e) {}
        if (!is_dir(CFMD_ROOT . '/storage')) {
            @mkdir(CFMD_ROOT . '/storage', 0755, true);
        }
        @file_put_contents($readyFlag, date('c'));
        return;
    }
    foreach (['notify_chat_id INTEGER NOT NULL DEFAULT 0', 'notify_execute INTEGER NOT NULL DEFAULT 0'] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN allowed_ip TEXT NOT NULL DEFAULT ''"); } catch (Exception $e) {}
    foreach (['totp_secret TEXT NOT NULL DEFAULT \'\'', 'totp_enabled INTEGER NOT NULL DEFAULT 0'] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN look_presets TEXT NOT NULL DEFAULT '[]'"); } catch (Exception $e) {}
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN bridge_proxy_ips TEXT NOT NULL DEFAULT '[]'"); } catch (Exception $e) {}
    try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN bridge_install_token VARCHAR(64) NOT NULL DEFAULT ''"); } catch (Exception $e) {}
    foreach ([
        "notify_bot_token TEXT NOT NULL DEFAULT ''",
        "notify_hook_secret TEXT NOT NULL DEFAULT ''",
        "notify_fields TEXT NOT NULL DEFAULT ''",
    ] as $col) {
        try { $pdo->exec("ALTER TABLE dash_users ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
}



function used_ids_file(): string {
    $root = CFMD_ROOT;
    $cur = $root . '/storage/used_ids.json';
    $legacy = $root . '/data/used_ids.json';
    if (!is_file($cur) && is_file($legacy)) {
        return $legacy;
    }
    return $cur;
}



/**
 * @template T
 * @param callable(array):T $fn
 * @return T
 */
function used_ids_with_lock(callable $fn) {
    $path = used_ids_file();
    $dir = dirname($path);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $fp = @fopen($path, 'c+');
    if ($fp === false) {
        return $fn([]);
    }
    flock($fp, LOCK_EX);
    $raw = stream_get_contents($fp);
    $used = json_decode((string)$raw, true);
    if (!is_array($used)) {
        $used = [];
    }
    $result = $fn($used);
    if (is_array($result)) {
        if (count($result) > 8000) {
            $result = array_slice($result, -6000);
        }
        rewind($fp);
        ftruncate($fp, 0);
        fwrite($fp, json_encode(array_values($result)));
        fflush($fp);
    }
    flock($fp, LOCK_UN);
    fclose($fp);
    return $result;
}



function used_ids_contains(string $key): bool {
    return (bool)used_ids_with_lock(static function (array $used) use ($key) {
        return in_array($key, $used, true);
    });
}



function used_ids_add(string $key): void {
    used_ids_with_lock(static function (array $used) use ($key) {
        if (!in_array($key, $used, true)) {
            $used[] = $key;
        }
        return $used;
    });
}




function getTimeBasedUserAgent() {
    $templates = [
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/12%d.0.%d.%d Safari/537.36",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/12%d.0.%d.%d Safari/537.36 Edg/12%d.0.%d.%d",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:%d.0) Gecko/20100101 Firefox/%d.0"
    ];

    $timeWindow = floor(time() / 600);
    
    $secretSalt = "TimeSalt_9921_!";
    $hash = md5($timeWindow . $secretSalt);
    
    $indexChoice = hexdec(substr($hash, 0, 2)) % count($templates);
    $ver1        = (hexdec(substr($hash, 2, 2)) % 5) + 2;     
    $ver2        = (hexdec(substr($hash, 4, 4)) % 400) + 6000; 
    $ver3        = (hexdec(substr($hash, 8, 2)) % 140) + 10;   

    $template = $templates[$indexChoice];

    if ($indexChoice === 0) {
        return sprintf($template, $ver1, $ver2, $ver3);
    } elseif ($indexChoice === 1) {
        return sprintf($template, $ver1, $ver2, $ver3, $ver1, $ver2, $ver3);
    } else {
        $ffVer = (hexdec(substr($hash, 2, 2)) % 6) + 120;
        return sprintf($template, $ffVer, $ffVer);
    }
}
