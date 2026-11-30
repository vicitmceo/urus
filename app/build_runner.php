<?php
/**
 * Go caller-master build pipeline (Windows PE output, runs on Linux/Windows host).
 */

function init_dash_builds_db(PDO $pdo): void {
    init_dash_scans_db($pdo);
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_builds (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id      INTEGER NOT NULL,
            source_token TEXT NOT NULL DEFAULT '',
            output_token TEXT NOT NULL DEFAULT '',
            status       TEXT NOT NULL DEFAULT 'running',
            log          TEXT NOT NULL DEFAULT '',
            error_msg    TEXT NOT NULL DEFAULT '',
            trigger_type TEXT NOT NULL DEFAULT 'manual',
            created_at   TEXT NOT NULL DEFAULT (datetime('now')),
            finished_at  TEXT NOT NULL DEFAULT ''
        )
    ");
    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_dash_builds_user ON dash_builds(user_id, id DESC)");
    try { $pdo->exec("ALTER TABLE dash_builds ADD COLUMN trigger_type TEXT NOT NULL DEFAULT 'manual'"); } catch (Exception $e) {}
    init_dash_crypt_db($pdo);
}

function init_dash_crypt_db(PDO $pdo): void {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_crypt_payloads (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id       INTEGER NOT NULL,
            token         TEXT NOT NULL UNIQUE,
            file_path     TEXT NOT NULL DEFAULT '',
            label         TEXT NOT NULL DEFAULT '',
            original_name TEXT NOT NULL DEFAULT '',
            file_size     INTEGER NOT NULL DEFAULT 0,
            created_at    TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");
    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_crypt_payloads_user ON dash_crypt_payloads(user_id, id DESC)");
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_crypt_config (
            user_id            INTEGER PRIMARY KEY,
            payload_token      TEXT NOT NULL DEFAULT '',
            auto_recrypt_hours INTEGER NOT NULL DEFAULT 0,
            output_token       TEXT NOT NULL DEFAULT '',
            output_label       TEXT NOT NULL DEFAULT '',
            last_build_at      TEXT NOT NULL DEFAULT '',
            next_build_at      TEXT NOT NULL DEFAULT ''
        )
    ");
}

function crypt_storage_dir(int $tgId): string {
    return payload_join(dirname(__DIR__), 'storage/' . $tgId . '/crypt');
}

function crypt_allowed_auto_hours(int $hours): int {
    return in_array($hours, [0, 1, 2, 3], true) ? $hours : 0;
}

function crypt_interval_seconds(int $stored): int {
    $stored = crypt_allowed_auto_hours($stored);
    if ($stored <= 0) {
        return 0;
    }
    return $stored * 3600;
}

function crypt_next_build_at(int $stored): string {
    $sec = crypt_interval_seconds($stored);
    if ($sec <= 0) {
        return '';
    }
    return gmdate('Y-m-d H:i:s', time() + $sec);
}

function crypt_ensure_config(PDO $pdo, int $userId): array {
    init_dash_crypt_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_crypt_config WHERE user_id = ? LIMIT 1");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if ($row) {
        return $row;
    }
    $pdo->prepare("INSERT INTO dash_crypt_config (user_id) VALUES (?)")->execute([$userId]);
    return crypt_ensure_config($pdo, $userId);
}

function crypt_payload_row_to_array(array $row): array {
    $path = (string)($row['file_path'] ?? '');
    $exists = payload_file_ready($path);
    return [
        'token'         => (string)($row['token'] ?? ''),
        'label'         => (string)($row['label'] ?? ''),
        'original_name' => (string)($row['original_name'] ?? ''),
        'file_size'     => $exists ? (int)filesize($path) : (int)($row['file_size'] ?? 0),
        'file_exists'   => $exists ? 1 : 0,
        'created_at'    => (string)($row['created_at'] ?? ''),
    ];
}

function crypt_payloads_for_user(PDO $pdo, array $user): array {
    init_dash_crypt_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_crypt_payloads WHERE user_id = ? ORDER BY id DESC");
    $stmt->execute([(int)$user['id']]);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    return array_map('crypt_payload_row_to_array', $rows);
}

function crypt_resolve_payload(PDO $pdo, array $user, string $token): array {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
    if ($token === '') {
        return ['error' => 'no_token'];
    }
    init_dash_crypt_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_crypt_payloads WHERE token = ? AND user_id = ? LIMIT 1");
    $stmt->execute([$token, (int)$user['id']]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return ['error' => 'crypt_payload_not_found'];
    }
    $path = (string)$row['file_path'];
    if (!payload_file_ready($path)) {
        return ['error' => 'crypt_payload_missing', 'token' => $token];
    }
    return [
        'token' => $token,
        'path'  => $path,
        'label' => (string)$row['label'],
        'name'  => (string)($row['original_name'] ?: $row['label']),
        'size'  => (int)filesize($path),
    ];
}

function crypt_config_payload(PDO $pdo, array $user): array {
    $config = crypt_ensure_config($pdo, (int)$user['id']);
    $payload = null;
    $token = (string)($config['payload_token'] ?? '');
    if ($token !== '') {
        $resolved = crypt_resolve_payload($pdo, $user, $token);
        if (empty($resolved['error'])) {
            $payload = crypt_payload_row_to_array(array_merge($resolved, [
                'original_name' => $resolved['name'],
                'file_path'     => $resolved['path'],
                'created_at'    => '',
            ]));
            $stmt = $pdo->prepare("SELECT created_at FROM dash_crypt_payloads WHERE token = ? LIMIT 1");
            $stmt->execute([$token]);
            $payload['created_at'] = (string)($stmt->fetchColumn() ?: '');
        }
    }
    $output = null;
    $outputToken = (string)($config['output_token'] ?? '');
    if ($outputToken !== '') {
        $fStmt = $pdo->prepare("SELECT token, label, file_path FROM files WHERE token = ? AND tg_id = ? LIMIT 1");
        $fStmt->execute([$outputToken, (int)$user['tg_id']]);
        $fRow = $fStmt->fetch(PDO::FETCH_ASSOC);
        if ($fRow) {
            $outPath = (string)$fRow['file_path'];
            $output = [
                'token'       => $outputToken,
                'label'       => (string)$fRow['label'],
                'file_exists' => payload_file_ready($outPath) ? 1 : 0,
                'file_size'   => payload_file_ready($outPath) ? (int)filesize($outPath) : 0,
            ];
        }
    }
    return [
        'payload_token'      => $token,
        'payload'            => $payload,
        'auto_recrypt_hours' => crypt_allowed_auto_hours((int)($config['auto_recrypt_hours'] ?? 0)),
        'output_token'       => $outputToken,
        'output_label'       => (string)($config['output_label'] ?? ''),
        'output'             => $output,
        'last_build_at'      => (string)($config['last_build_at'] ?? ''),
        'next_build_at'      => (string)($config['next_build_at'] ?? ''),
    ];
}

/**
 * @return array{ok?:int,error?:string,payload?:array}
 */
function crypt_upload_payload(PDO $pdo, array $user, array $file, string $label = ''): array {
    init_dash_crypt_db($pdo);
    $userId = (int)$user['id'];
    $tgId = (int)$user['tg_id'];

    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        return ['error' => 'upload_failed'];
    }

    $sub = $pdo->prepare("SELECT expires_at FROM subscriptions WHERE tg_id = ? AND expires_at > datetime('now')");
    $sub->execute([$tgId]);
    if (!$sub->fetchColumn()) {
        return ['error' => 'no_subscription'];
    }

    $ext = strtolower(pathinfo((string)($file['name'] ?? ''), PATHINFO_EXTENSION));
    if ($ext !== 'exe') {
        return ['error' => 'crypt_exe_only'];
    }
    if ((int)($file['size'] ?? 0) > 50 * 1024 * 1024) {
        return ['error' => 'file_too_large'];
    }

    $dir = crypt_storage_dir($tgId);
    if (!is_dir($dir) && !mkdir($dir, 0755, true)) {
        return ['error' => 'storage_mkdir'];
    }

    $token = bin2hex(random_bytes(20));
    $dest = payload_join($dir, $token . '.exe');
    if (!payload_install_upload($file['tmp_name'], $dest)) {
        return ['error' => 'move_failed'];
    }
    $dest = payload_db_path($dest);

    if ($label === '') {
        $label = (string)($file['name'] ?? 'payload.exe');
    }

    $pdo->prepare("
        INSERT INTO dash_crypt_payloads (user_id, token, file_path, label, original_name, file_size)
        VALUES (?,?,?,?,?,?)
    ")->execute([$userId, $token, $dest, $label, (string)($file['name'] ?? ''), (int)filesize($dest)]);

    $config = crypt_ensure_config($pdo, $userId);
    $pdo->prepare("
        UPDATE dash_crypt_config
        SET payload_token = ?, output_label = CASE WHEN output_label = '' THEN ? ELSE output_label END
        WHERE user_id = ?
    ")->execute([$token, $label, $userId]);

    $stmt = $pdo->prepare("SELECT * FROM dash_crypt_payloads WHERE token = ? LIMIT 1");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];

    return [
        'ok'      => 1,
        'payload' => crypt_payload_row_to_array($row),
        'config'  => crypt_config_payload($pdo, $user),
    ];
}

function crypt_save_settings(PDO $pdo, array $user, string $payloadToken, int $autoHours, string $outputLabel): array {
    init_dash_crypt_db($pdo);
    $userId = (int)$user['id'];
    $config = crypt_ensure_config($pdo, $userId);
    $autoHours = crypt_allowed_auto_hours($autoHours);

    $payloadToken = preg_replace('/[^A-Za-z0-9]/', '', $payloadToken);
    if ($payloadToken !== '') {
        $resolved = crypt_resolve_payload($pdo, $user, $payloadToken);
        if (!empty($resolved['error'])) {
            return ['error' => $resolved['error']];
        }
    } elseif ((string)($config['payload_token'] ?? '') === '') {
        return ['error' => 'crypt_no_payload'];
    } else {
        $payloadToken = (string)$config['payload_token'];
    }

    $nextBuildAt = '';
    if ($autoHours > 0) {
        $sec = crypt_interval_seconds($autoHours);
        $lastBuild = (string)($config['last_build_at'] ?? '');
        if ($lastBuild !== '') {
            $nextTs = strtotime($lastBuild . ' UTC') + $sec;
            $nextBuildAt = gmdate('Y-m-d H:i:s', max(time(), $nextTs));
        } else {
            $nextBuildAt = gmdate('Y-m-d H:i:s', time());
        }
    }

    $pdo->prepare("
        UPDATE dash_crypt_config
        SET payload_token = ?, auto_recrypt_hours = ?, output_label = ?, next_build_at = ?
        WHERE user_id = ?
    ")->execute([$payloadToken, $autoHours, trim($outputLabel), $nextBuildAt, $userId]);

    return ['ok' => 1, 'config' => crypt_config_payload($pdo, $user)];
}

function crypt_delete_payload(PDO $pdo, array $user, string $token): array {
    init_dash_crypt_db($pdo);
    $userId = (int)$user['id'];
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
    if ($token === '') {
        return ['error' => 'no_token'];
    }
    $stmt = $pdo->prepare("SELECT file_path FROM dash_crypt_payloads WHERE token = ? AND user_id = ? LIMIT 1");
    $stmt->execute([$token, $userId]);
    $path = (string)($stmt->fetchColumn() ?: '');
    if ($path === '') {
        return ['error' => 'crypt_payload_not_found'];
    }
    $pdo->prepare("DELETE FROM dash_crypt_payloads WHERE token = ? AND user_id = ?")->execute([$token, $userId]);
    if ($path !== '') {
        payload_unlink_token_files($path, $token);
    }
    $config = crypt_ensure_config($pdo, $userId);
    if ((string)$config['payload_token'] === $token) {
        $next = $pdo->prepare("SELECT token FROM dash_crypt_payloads WHERE user_id = ? ORDER BY id DESC LIMIT 1");
        $next->execute([$userId]);
        $nextToken = (string)($next->fetchColumn() ?: '');
        $pdo->prepare("UPDATE dash_crypt_config SET payload_token = ? WHERE user_id = ?")->execute([$nextToken, $userId]);
    }
    return ['ok' => 1, 'config' => crypt_config_payload($pdo, $user), 'payloads' => crypt_payloads_for_user($pdo, $user)];
}

function crypt_run_due_jobs(PDO $pdo, int $limit = 5): array {
    init_dash_crypt_db($pdo);
    init_dash_users_db($pdo);
    build_expire_stale_runs($pdo);
    $limit = max(1, min(10, $limit));
    $stmt = $pdo->query("
        SELECT c.user_id, c.payload_token, c.auto_recrypt_hours, c.output_token, c.output_label
        FROM dash_crypt_config c
        INNER JOIN dash_users u ON u.id = c.user_id
        WHERE c.auto_recrypt_hours > 0
          AND c.payload_token != ''
          AND c.next_build_at != ''
          AND c.next_build_at <= datetime('now')
        ORDER BY c.next_build_at ASC
        LIMIT {$limit}
    ");
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    $results = [];
    foreach ($rows as $row) {
        $user = dash_user_by_id($pdo, (int)$row['user_id']);
        if (!$user) {
            continue;
        }
        if (build_is_running($pdo, (int)$user['id'])) {
            $results[] = ['user_id' => (int)$row['user_id'], 'skipped' => 'build_running'];
            continue;
        }
        $result = build_run_for_user($pdo, $user, (string)$row['payload_token'], 'auto');
        $results[] = [
            'user_id'  => (int)$row['user_id'],
            'username' => (string)$user['username'],
            'result'   => $result,
        ];
    }
    return $results;
}

function build_caller_root(PDO $pdo): string {
    init_dash_builds_db($pdo);
    $meta = trim(dash_meta_get($pdo, 'build_caller_root'));
    if ($meta !== '') {
        $meta = rtrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $meta), DIRECTORY_SEPARATOR);
        if (is_dir($meta)) {
            return $meta;
        }
    }
    if (defined('BUILD_CALLER_ROOT') && trim(BUILD_CALLER_ROOT) !== '') {
        $p = rtrim(str_replace(['/', '\\'], DIRECTORY_SEPARATOR, BUILD_CALLER_ROOT), DIRECTORY_SEPARATOR);
        if (is_dir($p)) {
            return $p;
        }
    }
    $local = realpath(dirname(__DIR__) . '/../caller-master');
    if ($local && is_dir($local)) {
        return $local;
    }
    $ubuntu = '/var/www/html/crypt';
    if (is_dir($ubuntu)) {
        return $ubuntu;
    }
    return '';
}

function build_go_bin(): string {
    if (defined('BUILD_GO_BIN') && trim(BUILD_GO_BIN) !== '') {
        $cfg = trim(BUILD_GO_BIN);
        if (is_file($cfg) && is_executable($cfg)) {
            return $cfg;
        }
    }
    if (PHP_OS_FAMILY !== 'Windows') {
        $localGo = '/usr/local/go/bin/go';
        if (is_file($localGo) && is_executable($localGo)) {
            return $localGo;
        }
    }
    if (PHP_OS_FAMILY === 'Windows') {
        $out = shell_exec('where go 2>nul');
        if ($out) {
            $line = trim(explode("\n", str_replace("\r", '', $out))[0]);
            if ($line !== '' && is_file($line)) {
                return $line;
            }
        }
    } else {
        $out = trim((string)shell_exec('command -v go 2>/dev/null'));
        if ($out !== '' && is_executable($out)) {
            return $out;
        }
    }
    return 'go';
}

/** @return array{error:string,detail:string}|null */
function build_go_preflight(): ?array {
    if (!build_go_available()) {
        return ['error' => 'go_not_found', 'detail' => 'go not in PATH'];
    }
    if (PHP_OS_FAMILY === 'Windows') {
        return null;
    }
    $bin = build_go_bin();
    $ver = build_go_version();
    if ($ver !== '' && preg_match('/go1\.(\d+)/', $ver, $m)) {
        if ((int)$m[1] < 23) {
            return [
                'error' => 'build_not_configured',
                'detail' => 'Go 1.23+ required for Linux→Windows build (now: ' . $ver . '). Install to /usr/local/go',
            ];
        }
    }
    if ($bin === '/usr/bin/go' && is_executable('/usr/local/go/bin/go')) {
        return [
            'error' => 'build_not_configured',
            'detail' => 'Using apt go — set BUILD_GO_BIN=/usr/local/go/bin/go in config.php',
        ];
    }
    return null;
}

function build_go_available(): bool {
    $go = build_go_bin();
    if ($go !== 'go' && is_file($go)) {
        return true;
    }
    $out = [];
    $code = 0;
    @exec(escapeshellarg($go) . ' version 2>&1', $out, $code);
    return $code === 0;
}

function build_go_version(): string {
    $go = build_go_bin();
    $out = [];
    @exec(escapeshellarg($go) . ' version 2>&1', $out, $code);
    return $code === 0 ? trim(implode(' ', $out)) : '';
}

function build_env_pick(string $key): ?string {
    $v = getenv($key);
    if ($v !== false && $v !== '') {
        return $v;
    }
    if (isset($_SERVER[$key]) && is_string($_SERVER[$key]) && $_SERVER[$key] !== '') {
        return $_SERVER[$key];
    }
    return null;
}

function build_cache_dir(): string {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.gocache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

function build_mod_cache_dir(): string {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.gomodcache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    return $dir;
}

/** @return array{error:string,detail:string}|null */
function build_preflight(string $root, string $inputPath): ?array {
    if (!is_file($root . DIRECTORY_SEPARATOR . 'go.mod')) {
        return ['error' => 'build_not_configured', 'detail' => 'go.mod missing in ' . $root];
    }
    if (!is_readable($inputPath)) {
        return ['error' => 'crypt_payload_missing', 'detail' => 'input not readable: ' . $inputPath];
    }
    $payloadDir = $root . DIRECTORY_SEPARATOR . 'payload';
    if (!is_dir($payloadDir) && !@mkdir($payloadDir, 0775, true)) {
        return ['error' => 'build_not_configured', 'detail' => 'cannot create payload/: ' . $payloadDir];
    }
    if (!is_writable($payloadDir)) {
        return ['error' => 'build_not_configured', 'detail' => 'payload/ not writable — chown -R www-data:www-data ' . $root];
    }
    foreach ([build_cache_dir(), build_mod_cache_dir()] as $cacheDir) {
        if (!is_dir($cacheDir) && !@mkdir($cacheDir, 0775, true)) {
            return ['error' => 'build_not_configured', 'detail' => 'cache dir missing: ' . $cacheDir];
        }
        if (!is_writable($cacheDir)) {
            return ['error' => 'build_not_configured', 'detail' => 'cache not writable: ' . $cacheDir];
        }
    }
    return null;
}

function build_short_error(string $output): string {
    if (preg_match('/\[\!\]\s*(.+)/', $output, $m)) {
        return trim($m[1]);
    }
    $lines = array_values(array_filter(array_map('trim', explode("\n", $output))));
    if (!$lines) {
        return '';
    }
    return (string)$lines[count($lines) - 1];
}

function build_global_lock_path(): string {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir . DIRECTORY_SEPARATOR . '.build_global.lock';
}

/** @return resource|null Exclusive lock handle — keep open until build finishes */
function build_acquire_global_lock(int $userId, int $buildId = 0, bool $blocking = false) {
    $fp = @fopen(build_global_lock_path(), 'c+');
    if (!$fp) {
        return null;
    }
    $mode = $blocking ? LOCK_EX : (LOCK_EX | LOCK_NB);
    if (!flock($fp, $mode)) {
        fclose($fp);
        return null;
    }
    ftruncate($fp, 0);
    fwrite($fp, json_encode([
        'user_id'  => $userId,
        'build_id' => $buildId,
        'pid'      => getmypid(),
        'since'    => time(),
    ], JSON_UNESCAPED_UNICODE));
    fflush($fp);
    return $fp;
}

function build_release_global_lock($fp): void {
    if (is_resource($fp)) {
        @flock($fp, LOCK_UN);
        @fclose($fp);
    }
}

function build_is_global_locked(): bool {
    $fp = @fopen(build_global_lock_path(), 'c+');
    if (!$fp) {
        return false;
    }
    $locked = !flock($fp, LOCK_EX | LOCK_NB);
    if (!$locked) {
        flock($fp, LOCK_UN);
    }
    fclose($fp);
    return $locked;
}

function build_other_user_running(PDO $pdo, int $userId): bool {
    build_expire_stale_runs($pdo);
    init_dash_builds_db($pdo);
    $stmt = $pdo->prepare("SELECT 1 FROM dash_builds WHERE status = 'running' AND user_id != ? LIMIT 1");
    $stmt->execute([$userId]);
    return (bool)$stmt->fetchColumn();
}

function build_env_base(): array {
    $env = [];
    foreach ($_SERVER as $k => $v) {
        if (!is_string($k) || !is_string($v)) {
            continue;
        }
        if (str_starts_with($k, 'HTTP_')) {
            continue;
        }
        $env[$k] = $v;
    }
    foreach ([
        'PATH', 'Path', 'PATHEXT', 'SYSTEMROOT', 'SystemRoot', 'SystemDrive',
        'HOME', 'USERPROFILE', 'USERNAME', 'USERDOMAIN',
        'TMP', 'TEMP', 'TMPDIR',
        'LOCALAPPDATA', 'LocalAppData', 'APPDATA', 'AppData',
        'GOPATH', 'GOROOT', 'GOCACHE', 'GOTMPDIR',
        'COMSPEC', 'WINDIR',
    ] as $k) {
        $v = build_env_pick($k);
        if ($v !== null) {
            $env[$k] = $v;
        }
    }

    $tmp = sys_get_temp_dir();
    if (PHP_OS_FAMILY === 'Windows') {
        if (empty($env['SYSTEMROOT'])) {
            $env['SYSTEMROOT'] = $env['SystemRoot'] ?? 'C:\\Windows';
        }
        if (empty($env['SystemRoot'])) {
            $env['SystemRoot'] = $env['SYSTEMROOT'];
        }
        if (empty($env['COMSPEC'])) {
            $env['COMSPEC'] = $env['SYSTEMROOT'] . '\\System32\\cmd.exe';
        }
        $profile = $env['USERPROFILE'] ?? null;
        if ($profile) {
            if (empty($env['LOCALAPPDATA']) && empty($env['LocalAppData'])) {
                $local = rtrim($profile, '\\/') . '\\AppData\\Local';
                $env['LOCALAPPDATA'] = $local;
                $env['LocalAppData'] = $local;
            }
            if (empty($env['APPDATA'])) {
                $env['APPDATA'] = rtrim($profile, '\\/') . '\\AppData\\Roaming';
            }
        }
        if (empty($env['TEMP'])) {
            $env['TEMP'] = $tmp;
        }
        if (empty($env['TMP'])) {
            $env['TMP'] = $tmp;
        }
    } else {
        $env['HOME'] = '/tmp';
        if (empty($env['TMPDIR'])) {
            $env['TMPDIR'] = $tmp;
        }
        if (empty($env['PATH'])) {
            $env['PATH'] = '/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';
        } elseif (!str_contains($env['PATH'], '/usr/local/go/bin')) {
            $env['PATH'] = '/usr/local/go/bin:' . $env['PATH'];
        }
    }

    // proc_open replaces the whole env — Go needs writable cache dirs (www-data via php-fpm)
    $env['GOCACHE'] = build_cache_dir();
    $env['GOMODCACHE'] = build_mod_cache_dir();
    if (empty($env['GOPATH'])) {
        $env['GOPATH'] = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.gopath';
    }
    if (empty($env['GOTMPDIR'])) {
        $env['GOTMPDIR'] = $tmp;
    }

    return $env;
}

/** Tool steps run on the build host; only go build targets Windows PE. */
function build_step_env(array $baseEnv, string $stepKey): array {
    $env = $baseEnv;
    $env['GOARCH'] = 'amd64';
    $env['CGO_ENABLED'] = '0';
    if ($stepKey === 'build') {
        $env['GOOS'] = 'windows';
    } elseif (PHP_OS_FAMILY === 'Windows') {
        $env['GOOS'] = 'windows';
    } else {
        $env['GOOS'] = 'linux';
    }
    return $env;
}

function build_cleanup_artifacts(string $root, string $keepBasename = ''): void {
    foreach (glob($root . DIRECTORY_SEPARATOR . '*.exe') ?: [] as $f) {
        if ($keepBasename !== '' && basename($f) === $keepBasename) {
            continue;
        }
        @unlink($f);
    }
}

/** @return array{error:string,detail:string}|null */
function build_verify_pe(string $path): ?array {
    if (!is_file($path) || filesize($path) < 1024) {
        return ['error' => 'build_no_output', 'detail' => 'output missing or too small'];
    }
    $fh = @fopen($path, 'rb');
    if (!$fh) {
        return ['error' => 'build_no_output', 'detail' => 'cannot read output'];
    }
    $head = fread($fh, 64);
    fclose($fh);
    if ($head === false || strlen($head) < 64) {
        return ['error' => 'build_no_output', 'detail' => 'truncated output'];
    }
    if (substr($head, 0, 2) !== 'MZ') {
        return ['error' => 'build_bad_output', 'detail' => 'not a PE (missing MZ)'];
    }
    $peOff = unpack('V', substr($head, 0x3C, 4))[1] ?? 0;
    if ($peOff < 64 || $peOff > 4096) {
        return ['error' => 'build_bad_output', 'detail' => 'invalid PE header offset'];
    }
    $fh = @fopen($path, 'rb');
    if (!$fh) {
        return ['error' => 'build_no_output', 'detail' => 'cannot read output'];
    }
    fseek($fh, $peOff);
    $sig = fread($fh, 4);
    fclose($fh);
    if ($sig !== "PE\0\0") {
        return ['error' => 'build_bad_output', 'detail' => 'invalid PE signature'];
    }
    return null;
}

/** @return array{ok:bool,code:int,output:string} */
function build_run_cmd(string $cwd, array $cmd, array $env, int $timeoutSec = 300): array {
    $descriptors = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];
    $opts = ['bypass_shell' => true];
    if (defined('PROC_OPEN_ALLOW_DUP')) {
        $opts['create_process_group'] = true;
    }
    $proc = @proc_open($cmd, $descriptors, $pipes, $cwd, $env, $opts);
    if (!is_resource($proc)) {
        return ['ok' => false, 'code' => -1, 'output' => 'proc_open failed: ' . implode(' ', $cmd)];
    }
    fclose($pipes[0]);
    stream_set_blocking($pipes[1], false);
    stream_set_blocking($pipes[2], false);
    $stdout = '';
    $stderr = '';
    $start = time();
    while (true) {
        $stdout .= stream_get_contents($pipes[1]);
        $stderr .= stream_get_contents($pipes[2]);
        $st = proc_get_status($proc);
        if (!$st['running']) {
            break;
        }
        if ((time() - $start) > $timeoutSec) {
            proc_terminate($proc);
            $stdout .= stream_get_contents($pipes[1]);
            $stderr .= stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            proc_close($proc);
            return ['ok' => false, 'code' => 124, 'output' => trim($stdout . "\n" . $stderr) . "\n[timeout {$timeoutSec}s]"];
        }
        usleep(100000);
    }
    $stdout .= stream_get_contents($pipes[1]);
    $stderr .= stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);
    $out = trim($stdout . ($stderr !== '' ? "\n" . $stderr : ''));
    return ['ok' => $code === 0, 'code' => $code, 'output' => $out];
}

function build_pipeline_steps(string $goBin, string $inputAbs, string $outputExe = 'main.exe'): array {
    $inputAbs = str_replace('\\', '/', $inputAbs);
    $outputExe = basename($outputExe);
    $ldflags = '-H windowsgui -s -w';
    return [
        ['key' => 'encode', 'label' => 'encode_payload', 'cmd' => [$goBin, 'run', './tools/encode_payload', '--input', $inputAbs]],
        ['key' => 'genpoly', 'label' => 'genpoly', 'cmd' => [$goBin, 'run', './tools/genpoly']],
        ['key' => 'strenc', 'label' => 'strenc', 'cmd' => [$goBin, 'run', './tools/strenc']],
        ['key' => 'genballast', 'label' => 'genballast', 'cmd' => [$goBin, 'run', './tools/genballast']],
        ['key' => 'build', 'label' => 'go build', 'cmd' => [$goBin, 'build', '-ldflags=' . $ldflags, '-o', $outputExe, 'main.go']],
        ['key' => 'pepatch', 'label' => 'pepatch', 'cmd' => [$goBin, 'run', './tools/pepatch', '--file', $outputExe]],
    ];
}

function build_last(PDO $pdo, int $userId): ?array {
    init_dash_builds_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_builds WHERE user_id = ? ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function build_expire_stale_runs(PDO $pdo, int $maxMinutes = 20): int {
    init_dash_builds_db($pdo);
    $maxMinutes = max(5, min(60, $maxMinutes));
    $msg = '[build stale timeout after ' . $maxMinutes . 'm]';
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $stmt = $pdo->prepare("
                UPDATE dash_builds
                SET status = 'fail',
                    error_msg = 'stale timeout',
                    finished_at = NOW(),
                    log = CASE
                        WHEN log IS NULL OR log = '' THEN ?
                        ELSE CONCAT(log, CHAR(10), ?)
                    END
                WHERE status = 'running'
                  AND created_at <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
            ");
            $stmt->execute([$msg, $msg, $maxMinutes]);
        } else {
            $stmt = $pdo->prepare("
                UPDATE dash_builds
                SET status = 'fail',
                    error_msg = 'stale timeout',
                    finished_at = datetime('now'),
                    log = CASE
                        WHEN log = '' THEN ?
                        ELSE log || char(10) || ?
                    END
                WHERE status = 'running'
                  AND created_at <= datetime('now', ?)
            ");
            $stmt->execute([$msg, $msg, '-' . $maxMinutes . ' minutes']);
        }
        return $stmt->rowCount();
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('build_expire', 'stale expire failed', $e);
        }
        return 0;
    }
}

function crypt_reschedule_next(PDO $pdo, int $userId): void {
    $config = crypt_ensure_config($pdo, $userId);
    $autoHours = crypt_allowed_auto_hours((int)($config['auto_recrypt_hours'] ?? 0));
    if ($autoHours <= 0) {
        return;
    }
    $pdo->prepare("UPDATE dash_crypt_config SET next_build_at = ? WHERE user_id = ?")
        ->execute([crypt_next_build_at($autoHours), $userId]);
}

function build_is_running(PDO $pdo, int $userId): bool {
    build_expire_stale_runs($pdo);
    init_dash_builds_db($pdo);
    $stmt = $pdo->prepare("SELECT 1 FROM dash_builds WHERE user_id = ? AND status IN ('queued','running') ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    return (bool)$stmt->fetchColumn();
}

function build_queue_counts(PDO $pdo): array {
    init_dash_builds_db($pdo);
    $running = 0;
    $queued = 0;
    try {
        $st = $pdo->query("SELECT status, COUNT(*) AS n FROM dash_builds WHERE status IN ('queued','running') GROUP BY status");
        foreach ($st ? ($st->fetchAll(PDO::FETCH_ASSOC) ?: []) : [] as $row) {
            if (($row['status'] ?? '') === 'running') {
                $running = (int)$row['n'];
            } elseif (($row['status'] ?? '') === 'queued') {
                $queued = (int)$row['n'];
            }
        }
    } catch (Throwable $e) {
    }
    return ['running' => $running, 'queued' => $queued];
}

function build_worker_lock_path(): string {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir . DIRECTORY_SEPARATOR . '.build_worker.lock';
}

function build_spawn_worker(): void {
    $fp = @fopen(build_worker_lock_path(), 'c');
    if ($fp) {
        if (!flock($fp, LOCK_EX | LOCK_NB)) {
            fclose($fp);
            return;
        }
        flock($fp, LOCK_UN);
        fclose($fp);
    }
    if (function_exists('spawn_background_php')) {
        spawn_background_php(dirname(__DIR__) . '/cron/build_worker.php');
    }
}

function build_status_payload(PDO $pdo, array $user): array {
    build_expire_stale_runs($pdo);
    $root = build_caller_root($pdo);
    $config = crypt_config_payload($pdo, $user);
    $last = build_last($pdo, (int)$user['id']);
    $autoHours = (int)($config['auto_recrypt_hours'] ?? 0);
    $hasPayload = !empty($config['payload']) && !empty($config['payload']['file_exists']);
    return [
        'ok'            => 1,
        'configured'    => $root !== '' && build_go_available(),
        'caller_root'   => $root,
        'go_version'    => build_go_version(),
        'go_bin'        => build_go_bin(),
        'host_os'       => PHP_OS_FAMILY,
        'can_build'     => $root !== '' && build_go_available() && !build_is_running($pdo, (int)$user['id']) && $hasPayload,
        'running'       => build_is_running($pdo, (int)$user['id']),
        'server_busy'   => build_other_user_running($pdo, (int)$user['id']) || build_is_global_locked(),
        'queue'         => build_queue_counts($pdo),
        'payloads'      => crypt_payloads_for_user($pdo, $user),
        'config'        => $config,
        'last'          => $last ? [
            'id'           => (int)$last['id'],
            'status'       => (string)$last['status'],
            'source_token' => (string)$last['source_token'],
            'output_token' => (string)$last['output_token'],
            'log'          => (string)$last['log'],
            'error_msg'    => (string)$last['error_msg'],
            'trigger_type' => (string)($last['trigger_type'] ?? 'manual'),
            'created_at'   => (string)$last['created_at'],
            'finished_at'  => (string)$last['finished_at'],
        ] : null,
        'auto_recrypt'  => [
            'hours'         => $autoHours,
            'next_build_at' => (string)($config['next_build_at'] ?? ''),
            'last_build_at' => (string)($config['last_build_at'] ?? ''),
        ],
    ];
}

/**
 * Queue a build and return immediately. A CLI worker compiles one job at a time.
 * @return array{ok?:int,queued?:int,running?:int,error?:string,detail?:string,build?:array}
 */
function build_run_for_user(PDO $pdo, array $user, string $payloadToken, string $trigger = 'manual', string $outputLabelOverride = ''): array {
    return build_enqueue_for_user($pdo, $user, $payloadToken, $trigger, $outputLabelOverride);
}

function build_enqueue_for_user(PDO $pdo, array $user, string $payloadToken, string $trigger = 'manual', string $outputLabelOverride = ''): array {
    init_dash_builds_db($pdo);
    $userId = (int)$user['id'];
    $trigger = $trigger === 'auto' ? 'auto' : 'manual';

    if (build_is_running($pdo, $userId)) {
        return ['error' => 'build_running'];
    }

    $root = build_caller_root($pdo);
    if ($root === '') {
        return ['error' => 'build_not_configured', 'detail' => 'build_caller_root'];
    }
    if (!build_go_available()) {
        return ['error' => 'go_not_found'];
    }
    $goCheck = build_go_preflight();
    if ($goCheck !== null) {
        return $goCheck;
    }

    $config = crypt_ensure_config($pdo, $userId);
    $payloadToken = preg_replace('/[^A-Za-z0-9]/', '', $payloadToken);
    if ($payloadToken === '') {
        $payloadToken = (string)($config['payload_token'] ?? '');
    }
    if ($payloadToken === '') {
        return ['error' => 'crypt_no_payload'];
    }

    $resolved = crypt_resolve_payload($pdo, $user, $payloadToken);
    if (!empty($resolved['error'])) {
        return ['error' => $resolved['error']];
    }

    $sub = $pdo->prepare("SELECT expires_at FROM subscriptions WHERE tg_id = ? AND expires_at > datetime('now')");
    $sub->execute([(int)$user['tg_id']]);
    if (!$sub->fetchColumn()) {
        return ['error' => 'no_subscription'];
    }

    $inputAbs = realpath($resolved['path']) ?: $resolved['path'];
    $preflight = build_preflight($root, $inputAbs);
    if ($preflight !== null) {
        return $preflight;
    }

    $outputLabel = trim($outputLabelOverride);
    if ($outputLabel !== '') {
        $pdo->prepare("UPDATE dash_crypt_config SET output_label = ?, payload_token = ? WHERE user_id = ?")
            ->execute([$outputLabel, $resolved['token'], $userId]);
    } else {
        $pdo->prepare("UPDATE dash_crypt_config SET payload_token = ? WHERE user_id = ?")
            ->execute([$resolved['token'], $userId]);
    }

    $pdo->prepare("INSERT INTO dash_builds (user_id, source_token, output_token, status, log, trigger_type) VALUES (?,?,?,?,?,?)")
        ->execute([$userId, $resolved['token'], '', 'queued', 'queued', $trigger]);
    $buildId = (int)$pdo->lastInsertId();
    build_spawn_worker();
    return [
        'ok'      => 1,
        'queued'  => 1,
        'running' => 1,
        'build'   => [
            'id'           => $buildId,
            'status'       => 'queued',
            'source_token' => $resolved['token'],
            'output_token' => '',
            'trigger_type' => $trigger,
        ],
        'config'  => crypt_config_payload($pdo, $user),
        'queue'   => build_queue_counts($pdo),
    ];
}

function build_execute_job(PDO $pdo, int $buildId): array {
    init_dash_builds_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_builds WHERE id = ? LIMIT 1");
    $stmt->execute([$buildId]);
    $job = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$job) {
        return ['error' => 'not_found'];
    }
    $status = (string)($job['status'] ?? '');
    if ($status !== 'queued' && $status !== 'running') {
        return ['ok' => 1, 'skipped' => $status];
    }

    $user = function_exists('dash_user_by_id') ? dash_user_by_id($pdo, (int)$job['user_id']) : null;
    if (!$user) {
        $pdo->prepare("UPDATE dash_builds SET status = 'fail', error_msg = ?, finished_at = datetime('now') WHERE id = ?")
            ->execute(['user missing', $buildId]);
        return ['error' => 'user_missing'];
    }

    $userId = (int)$user['id'];
    $pdo->prepare("UPDATE dash_builds SET status = 'running', log = ? WHERE id = ?")
        ->execute(['starting', $buildId]);

    $root = build_caller_root($pdo);
    $resolved = crypt_resolve_payload($pdo, $user, (string)$job['source_token']);
    if (!empty($resolved['error'])) {
        $pdo->prepare("UPDATE dash_builds SET status = 'fail', error_msg = ?, finished_at = datetime('now') WHERE id = ?")
            ->execute([(string)$resolved['error'], $buildId]);
        crypt_reschedule_next($pdo, $userId);
        return ['error' => $resolved['error']];
    }

    $config = crypt_ensure_config($pdo, $userId);
    $goBin = build_go_bin();
    $env = build_env_base();
    $inputAbs = realpath($resolved['path']) ?: $resolved['path'];
    $lockFp = build_acquire_global_lock($userId, $buildId, true);
    if ($lockFp === null) {
        $pdo->prepare("UPDATE dash_builds SET status = 'fail', error_msg = ?, finished_at = datetime('now') WHERE id = ?")
            ->execute(['build_server_busy', $buildId]);
        return ['error' => 'build_server_busy'];
    }

    $outputName = '';
    $builtPath = '';
    $trigger = (string)($job['trigger_type'] ?? 'manual');

    try {

        $outputName = 'build_' . $buildId . '.exe';
        $builtPath = $root . DIRECTORY_SEPARATOR . $outputName;
        build_cleanup_artifacts($root, $outputName);

        $log = [];
        $log[] = 'caller_root: ' . $root;
        $log[] = 'go: ' . build_go_version() . ' (' . $goBin . ')';
        $log[] = 'source (crypt payload): ' . $inputAbs;
        $log[] = 'host GOOS=' . (PHP_OS_FAMILY === 'Windows' ? 'windows' : 'linux') . ', build GOOS=windows GOARCH=amd64';
        $log[] = 'trigger: ' . $trigger;
        $log[] = '';

        $steps = build_pipeline_steps($goBin, $inputAbs, $outputName);
        foreach ($steps as $step) {
            $stepEnv = build_step_env($env, (string)$step['key']);
            $log[] = '>>> ' . $step['label'] . ' (GOOS=' . ($stepEnv['GOOS'] ?? '?') . ')';
            $res = build_run_cmd($root, $step['cmd'], $stepEnv, 300);
            if ($res['output'] !== '') {
                $log[] = $res['output'];
            }
            if (!$res['ok']) {
                $hint = build_short_error($res['output']);
                $msg = $step['label'] . ' failed (exit ' . $res['code'] . ')' . ($hint !== '' ? ': ' . $hint : '');
                $logText = implode("\n", $log);
                $pdo->prepare("UPDATE dash_builds SET status = 'fail', log = ?, error_msg = ?, finished_at = datetime('now') WHERE id = ?")
                    ->execute([$logText, $msg, $buildId]);
                crypt_reschedule_next($pdo, $userId);
                return ['error' => 'build_step_failed', 'detail' => $msg, 'log' => $logText, 'step' => $step['key']];
            }
            $log[] = 'OK';
            $log[] = '';
            $pdo->prepare("UPDATE dash_builds SET log = ? WHERE id = ?")->execute([implode("\n", $log), $buildId]);
        }

        if (!is_file($builtPath) || filesize($builtPath) < 1024) {
            $msg = 'build output not found after pipeline';
            $logText = implode("\n", $log);
            $pdo->prepare("UPDATE dash_builds SET status = 'fail', log = ?, error_msg = ?, finished_at = datetime('now') WHERE id = ?")
                ->execute([$logText, $msg, $buildId]);
            crypt_reschedule_next($pdo, $userId);
            return ['error' => 'build_no_output', 'detail' => $msg, 'log' => $logText];
        }

        $peErr = build_verify_pe($builtPath);
        if ($peErr !== null) {
            $msg = $peErr['detail'];
            $logText = implode("\n", $log);
            $pdo->prepare("UPDATE dash_builds SET status = 'fail', log = ?, error_msg = ?, finished_at = datetime('now') WHERE id = ?")
                ->execute([$logText, $msg, $buildId]);
            crypt_reschedule_next($pdo, $userId);
            return ['error' => $peErr['error'], 'detail' => $msg, 'log' => $logText];
        }

        $tgId = (int)$user['tg_id'];
        $uploadDir = payload_join(dirname(__DIR__), 'storage/' . $tgId);
        if (!is_dir($uploadDir) && !mkdir($uploadDir, 0755, true)) {
            return ['error' => 'storage_mkdir'];
        }

        $outputToken = (string)($config['output_token'] ?? '');
        $outputLabel = trim($outputLabelOverride);
        if ($outputLabel === '') {
            $outputLabel = trim((string)($config['output_label'] ?? ''));
        }
        if ($outputLabel === '') {
            $base = pathinfo($resolved['name'], PATHINFO_FILENAME);
            $outputLabel = $base . '-crypt.exe';
        }

        $dest = '';
        if ($outputToken !== '') {
            $fStmt = $pdo->prepare("SELECT token, file_path, label, stream_path FROM files WHERE token = ? AND tg_id = ? LIMIT 1");
            $fStmt->execute([$outputToken, $tgId]);
            $existing = $fStmt->fetch(PDO::FETCH_ASSOC);
            if (!$existing) {
                $outputToken = '';
            } else {
                $dest = payload_join($uploadDir, $outputToken . '.exe');
                if (!payload_install_upload($builtPath, $dest, false)) {
                    return ['error' => 'copy_failed', 'detail' => $dest];
                }
                $dest = payload_db_path($dest);
                payload_unlink_other_ext($dest, $outputToken);
                $oldPath = (string)($existing['file_path'] ?? '');
                if ($oldPath !== '' && !payload_same_path($oldPath, $dest) && is_file($oldPath)) {
                    @unlink($oldPath);
                }
                $pdo->prepare("UPDATE files SET file_path = ?, label = ? WHERE token = ?")
                    ->execute([$dest, $outputLabel, $outputToken]);
                dash_cache_flush();
            }
        }

        if ($outputToken === '') {
            $outputToken = bin2hex(random_bytes(20));
            $dest = payload_join($uploadDir, $outputToken . '.exe');
            if (!payload_install_upload($builtPath, $dest, false)) {
                return ['error' => 'copy_failed', 'detail' => $dest];
            }
            $dest = payload_db_path($dest);
            $pdo->prepare("INSERT INTO files (token, tg_id, file_path, label) VALUES (?,?,?,?)")
                ->execute([$outputToken, $tgId, $dest, $outputLabel]);
            if (function_exists('files_ensure_defaults')) {
                files_ensure_defaults($pdo, $outputToken);
            }
            dash_cache_flush();
        }

        $autoHours = crypt_allowed_auto_hours((int)($config['auto_recrypt_hours'] ?? 0));
        $nextBuildAt = crypt_next_build_at($autoHours);
        $pdo->prepare("
            UPDATE dash_crypt_config
            SET payload_token = ?, output_token = ?, output_label = ?,
                last_build_at = datetime('now'), next_build_at = ?
            WHERE user_id = ?
        ")->execute([$resolved['token'], $outputToken, $outputLabel, $nextBuildAt, $userId]);

        $log[] = 'output (files tab): ' . $dest . ' (' . filesize($dest) . ' bytes)';
        $log[] = 'source unchanged: ' . $inputAbs;
        if ($autoHours > 0) {
            $log[] = 'next auto-recrypt: ' . ($nextBuildAt ?: '—') . ' (' . $autoHours . 'h)';
        }
        $logText = implode("\n", $log);
        $pdo->prepare("UPDATE dash_builds SET status = 'ok', output_token = ?, log = ?, error_msg = '', finished_at = datetime('now') WHERE id = ?")
            ->execute([$outputToken, $logText, $buildId]);

        return [
            'ok'           => 1,
            'output_token' => $outputToken,
            'log'          => $logText,
            'build'        => [
                'id'           => $buildId,
                'status'       => 'ok',
                'source_token' => $resolved['token'],
                'output_token' => $outputToken,
                'file_size'    => filesize($dest),
                'trigger_type' => $trigger,
            ],
            'config'       => crypt_config_payload($pdo, $user),
        ];
    } finally {
        build_release_global_lock($lockFp);
        if ($builtPath !== '' && is_file($builtPath)) {
            @unlink($builtPath);
        }
    }
}
