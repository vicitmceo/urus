<?php
// scan. Loaded only from app/config.php.
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
function init_dash_scans_db(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    $flag = CFMD_ROOT . '/storage/.dash_scans_ok';
    if (is_file($flag)) {
        $done = true;
        return;
    }
    try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_scans (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id        INTEGER NOT NULL,
            file_token     TEXT NOT NULL DEFAULT '',
            filename       TEXT NOT NULL,
            file_size      INTEGER NOT NULL DEFAULT 0,
            detections     INTEGER NOT NULL DEFAULT 0,
            total_engines  INTEGER NOT NULL DEFAULT 0,
            elapsed        REAL NOT NULL DEFAULT 0,
            report_url     TEXT NOT NULL DEFAULT '',
            sha256         TEXT NOT NULL DEFAULT '',
            scan_json      TEXT NOT NULL DEFAULT '',
            error_msg      TEXT NOT NULL DEFAULT '',
            created_at     TEXT NOT NULL DEFAULT (datetime('now'))
        )
    ");
    } catch (Throwable $e) {
        cfmd_log('schema', 'dash_scans create failed', $e);
    }
    try {
    $pdo->exec("CREATE INDEX IF NOT EXISTS idx_dash_scans_user ON dash_scans(user_id, id DESC)");
    } catch (Throwable $e) {
    }
    foreach (['file_token TEXT NOT NULL DEFAULT \'\'', 'error_msg TEXT NOT NULL DEFAULT \'\''] as $col) {
        try { $pdo->exec("ALTER TABLE dash_scans ADD COLUMN {$col}"); } catch (Exception $e) {}
    }
    try {
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS dash_meta (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT ''
        )
    ");
    } catch (Throwable $e) {
        cfmd_log('schema', 'dash_meta create failed', $e);
    }
    if (!is_dir(CFMD_ROOT . '/storage')) {
        @mkdir(CFMD_ROOT . '/storage', 0755, true);
    }
    @file_put_contents($flag, '1');
    $done = true;
}



function dash_meta_get(PDO $pdo, string $key): string {
    init_dash_scans_db($pdo);
    $stmt = $pdo->prepare("SELECT value FROM dash_meta WHERE key = ? LIMIT 1");
    $stmt->execute([$key]);
    $v = $stmt->fetchColumn();
    return $v !== false ? (string)$v : '';
}



function dash_meta_set(PDO $pdo, string $key, string $value): void {
    init_dash_scans_db($pdo);
    $pdo->prepare("INSERT INTO dash_meta (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        ->execute([$key, $value]);
}



/**
 * Epoch кругляша Delivery. Бамп DELIVERY_RING_EPOCH → у всех срез «с сейчас»
 * (старые execute без download/launch больше не раздувают SCRIPT).
 * Воронка EXECUTED / view / copy не трогается.
 */
function delivery_ring_epoch_wanted(): string {
    return '1';
}



function delivery_ring_since(PDO $pdo): string {
    $want = delivery_ring_epoch_wanted();
    $have = trim(dash_meta_get($pdo, 'delivery_ring_epoch'));
    $since = trim(dash_meta_get($pdo, 'delivery_ring_since'));
    if ($have !== $want || $since === '' || !preg_match('/^\d{4}-\d{2}-\d{2}/', $since)) {
        $since = date('Y-m-d H:i:s');
        dash_meta_set($pdo, 'delivery_ring_since', $since);
        dash_meta_set($pdo, 'delivery_ring_epoch', $want);
    }
    return $since;
}



function antitotal_api_key(PDO $pdo): string {
    $meta = trim(dash_meta_get($pdo, 'antitotal_api_key'));
    if ($meta !== '') {
        return $meta;
    }
    return defined('ANTITOTAL_API_KEY') ? trim(ANTITOTAL_API_KEY) : '';
}



function antitotal_api_configured(PDO $pdo): bool {
    return antitotal_api_key($pdo) !== '';
}



function normalize_antitotal_report_url(string $url): string {
    $url = trim($url);
    if ($url === '') {
        return '';
    }
    if (preg_match('#^https?://(?:www\.)?antitotal\.cc/(report/[a-zA-Z0-9_-]+)/?$#i', $url, $m)) {
        return 'https://antitotal.cc/' . $m[1];
    }
    if (preg_match('#^(report/)?[a-f0-9]{12,64}$#i', $url, $m)) {
        $id = ltrim($url, '/');
        $id = str_starts_with(strtolower($id), 'report/') ? substr($id, 7) : $id;
        return 'https://antitotal.cc/report/' . $id;
    }
    return '';
}



function antitotal_report_url_from_api(array $apiData): string {
    $candidates = [
        (string)($apiData['report_url'] ?? ''),
        (string)($apiData['reportUrl'] ?? ''),
        (string)($apiData['scan_id'] ?? ''),
        (string)($apiData['id'] ?? ''),
    ];
    foreach ($candidates as $raw) {
        $raw = trim($raw);
        if ($raw === '') {
            continue;
        }
        $norm = normalize_antitotal_report_url($raw);
        if ($norm !== '') {
            return $norm;
        }
    }
    return '';
}



function dash_scan_cooldown_remaining(PDO $pdo, int $userId): int {
    init_dash_scans_db($pdo);
    $stmt = $pdo->prepare("SELECT created_at FROM dash_scans WHERE user_id = ? ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    $created = $stmt->fetchColumn();
    if (!$created) {
        return 0;
    }
    $cooldown = defined('ANTITOTAL_SCAN_COOLDOWN') ? (int)ANTITOTAL_SCAN_COOLDOWN : 18000;
    $nextAt = strtotime((string)$created) + $cooldown;
    return max(0, $nextAt - time());
}



function dash_scan_row_to_array(array $row): array {
    $decoded = [];
    if (!empty($row['scan_json'])) {
        $tmp = json_decode((string)$row['scan_json'], true);
        if (is_array($tmp)) {
            $decoded = $tmp;
        }
    }
    $results = [];
    if (isset($decoded['results']) && is_array($decoded['results'])) {
        $results = $decoded['results'];
    }
    $reportUrl = normalize_antitotal_report_url((string)($row['report_url'] ?? ''));
    if ($reportUrl === '') {
        $reportUrl = antitotal_report_url_from_api($decoded);
    }
    return [
        'id'            => (int)($row['id'] ?? 0),
        'file_token'    => (string)($row['file_token'] ?? ''),
        'filename'      => (string)($row['filename'] ?? ''),
        'file_size'     => (int)($row['file_size'] ?? 0),
        'detections'    => (int)($row['detections'] ?? 0),
        'total_engines' => (int)($row['total_engines'] ?? 0),
        'elapsed'       => (float)($row['elapsed'] ?? 0),
        'report_url'    => $reportUrl,
        'sha256'        => (string)($row['sha256'] ?? ''),
        'created_at'    => (string)($row['created_at'] ?? ''),
        'error_msg'     => (string)($row['error_msg'] ?? ''),
        'results'       => $results,
    ];
}



function dash_scan_last(PDO $pdo, int $userId): ?array {
    init_dash_scans_db($pdo);
    $stmt = $pdo->prepare("SELECT * FROM dash_scans WHERE user_id = ? ORDER BY id DESC LIMIT 1");
    $stmt->execute([$userId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ? dash_scan_row_to_array($row) : null;
}



function dash_scan_save(PDO $pdo, int $userId, array $apiData, string $fileToken = ''): array {
    init_dash_scans_db($pdo);
    $hashes = is_array($apiData['hashes'] ?? null) ? $apiData['hashes'] : [];
    $reportUrl = antitotal_report_url_from_api($apiData);
    $json = json_encode($apiData, JSON_UNESCAPED_UNICODE);
    if ($json === false) {
        $json = '{}';
    }
    $stmt = $pdo->prepare("
        INSERT INTO dash_scans (user_id, file_token, filename, file_size, detections, total_engines, elapsed, report_url, sha256, scan_json, error_msg)
        VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ");
    $stmt->execute([
        $userId,
        preg_replace('/[^A-Za-z0-9]/', '', $fileToken),
        (string)($apiData['filename'] ?? 'unknown'),
        (int)($apiData['size'] ?? 0),
        (int)($apiData['detections'] ?? 0),
        (int)($apiData['total_engines'] ?? 0),
        (float)($apiData['elapsed'] ?? 0),
        $reportUrl,
        (string)($hashes['sha256'] ?? ''),
        $json,
        '',
    ]);
    return dash_scan_last($pdo, $userId) ?? [];
}



function dash_scan_log_error(PDO $pdo, int $userId, string $msg): void {
    init_dash_scans_db($pdo);
    dash_meta_set($pdo, 'scan_last_error_' . $userId, $msg);
}



function dash_scan_last_error(PDO $pdo, int $userId): string {
    return trim(dash_meta_get($pdo, 'scan_last_error_' . $userId));
}



function dash_scan_clear_error(PDO $pdo, int $userId): void {
    dash_meta_set($pdo, 'scan_last_error_' . $userId, '');
}



/** Файлы пользователя, доступные для AntiTotal scan. */
function dash_scan_files_for_user(PDO $pdo, array $user): array {
    $maxSize = defined('ANTITOTAL_MAX_UPLOAD') ? (int)ANTITOTAL_MAX_UPLOAD : (20 * 1024 * 1024);
    $sql = "
        SELECT f.token, f.label, f.file_path, f.tg_id,
               s.expires_at,
               CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END AS sub_active
        FROM files f
        LEFT JOIN subscriptions s ON s.tg_id = f.tg_id
    ";
    $params = [];
    if (!dash_is_admin($user)) {
        $sql .= " WHERE f.tg_id = ?";
        $params[] = (int)$user['tg_id'];
    }
    $sql .= sql_files_order('f');
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $out = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
        $path = (string)($row['file_path'] ?? '');
        $exists = payload_file_ready($path);
        $size = $exists ? (int)filesize($path) : 0;
        $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $subActive = (int)($row['sub_active'] ?? 0) === 1;
        $typeOk = in_array($ext, ['exe', 'dll', 'msi'], true);
        $sizeOk = $size > 0 && $size <= $maxSize;
        $canScan = $exists && $typeOk && $sizeOk && $subActive;
        $block = '';
        if (!$exists) {
            $block = 'missing';
        } elseif (!$subActive) {
            $block = 'no_sub';
        } elseif ($size > $maxSize) {
            $block = 'too_large';
        } elseif (!$typeOk) {
            $block = 'bad_ext';
        }
        $out[] = [
            'token'       => (string)$row['token'],
            'label'       => (string)($row['label'] ?: basename($path)),
            'file_name'   => basename($path),
            'file_ext'    => $ext,
            'file_size'   => $size,
            'file_exists' => $exists ? 1 : 0,
            'sub_active'  => $subActive ? 1 : 0,
            'can_scan'    => $canScan ? 1 : 0,
            'scan_block'  => $block,
        ];
    }
    return $out;
}



function dash_scan_resolve_file(PDO $pdo, array $user, string $token): array {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
    if ($token === '') {
        return ['error' => 'no_token'];
    }
    if (!dash_can_access_token($pdo, $user, $token)) {
        return ['error' => 'forbidden'];
    }
    $stmt = $pdo->prepare("
        SELECT f.token, f.label, f.file_path, f.tg_id
        FROM files f
        JOIN subscriptions s ON s.tg_id = f.tg_id AND s.expires_at > datetime('now')
        WHERE f.token = ?
        LIMIT 1
    ");
    $stmt->execute([$token]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return ['error' => 'file_not_found'];
    }
    $path = (string)($row['file_path'] ?? '');
    if (!payload_file_ready($path)) {
        return ['error' => 'file_missing_on_disk'];
    }
    $size = (int)filesize($path);
    $ext = strtolower(pathinfo($path, PATHINFO_EXTENSION));
    if (!in_array($ext, ['exe', 'dll', 'msi'], true)) {
        return ['error' => 'bad_ext'];
    }
    $maxSize = defined('ANTITOTAL_MAX_UPLOAD') ? (int)ANTITOTAL_MAX_UPLOAD : (20 * 1024 * 1024);
    if ($size > $maxSize) {
        return ['error' => 'file_too_large', 'size' => $size, 'max' => $maxSize];
    }
    $name = trim((string)($row['label'] ?? ''));
    if ($name === '') {
        $name = basename($path);
    }
    if (!preg_match('/\.(exe|dll|msi)$/i', $name)) {
        $name .= '.' . $ext;
    }
    return [
        'ok'   => true,
        'path' => $path,
        'name' => $name,
        'token'=> $token,
        'size' => $size,
    ];
}



/** @return array{ok?:true,data?:array,error?:string,http?:int,detail?:string} */
function antitotal_parse_scan_response(string $body, int $http): array {
    $data = json_decode($body, true);
    if ($http >= 400) {
        $msg = is_array($data) ? (string)($data['error'] ?? 'HTTP ' . $http) : ('HTTP ' . $http);
        return ['error' => 'antitotal_http', 'http' => $http, 'detail' => $msg];
    }
    if (!is_array($data)) {
        return ['error' => 'antitotal_bad_response', 'detail' => substr($body, 0, 200)];
    }
    return ['ok' => true, 'data' => $data];
}



function antitotal_curl_cli_bin(): string {
    if (PHP_OS_FAMILY === 'Windows') {
        $root = getenv('SystemRoot') ?: 'C:\\Windows';
        $bin = $root . '\\System32\\curl.exe';
        if (is_file($bin)) {
            return $bin;
        }
        $out = shell_exec('where curl 2>nul');
        if ($out) {
            $line = trim(explode("\n", str_replace("\r", '', $out))[0]);
            if ($line !== '' && is_file($line)) {
                return $line;
            }
        }
        return '';
    }
    $out = shell_exec('command -v curl 2>/dev/null');
    $bin = trim((string)$out);
    return ($bin !== '' && is_executable($bin)) ? $bin : '';
}



function antitotal_scan_transport_available(): bool {
    return function_exists('curl_init') || antitotal_curl_cli_bin() !== '';
}



function antitotal_scan_transport_mode(): string {
    if (function_exists('curl_init')) {
        return 'ext';
    }
    return antitotal_curl_cli_bin() !== '' ? 'cli' : 'none';
}



/** @return array{ok?:true,data?:array,error?:string,http?:int,detail?:string} */
function antitotal_scan_file_curl_ext(string $apiKey, string $filePath, string $filename): array {
    if (!class_exists('CURLFile')) {
        return ['error' => 'curl_file_unsupported'];
    }
    $post = ['file' => new CURLFile($filePath, 'application/octet-stream', $filename)];
    $ch = curl_init('https://antitotal.cc/api/v1/scan');
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $post,
        CURLOPT_HTTPHEADER     => ['X-API-Key: ' . $apiKey],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 180,
        CURLOPT_CONNECTTIMEOUT => 30,
        CURLOPT_SSL_VERIFYPEER => true,
    ]);
    $body = (string)curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $http = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($errno !== 0) {
        return ['error' => 'antitotal_network', 'detail' => $err ?: ('curl ' . $errno)];
    }
    return antitotal_parse_scan_response($body, $http);
}



/** @return array{ok?:true,data?:array,error?:string,http?:int,detail?:string} */
function antitotal_scan_file_curl_cli(string $apiKey, string $filePath, string $filename): array {
    if (!function_exists('proc_open')) {
        return ['error' => 'curl_required', 'detail' => 'proc_open disabled'];
    }
    $curlBin = antitotal_curl_cli_bin();
    $cmd = [
        $curlBin,
        '-sS',
        '-X', 'POST',
        'https://antitotal.cc/api/v1/scan',
        '-H', 'X-API-Key: ' . $apiKey,
        '-F', 'file=@' . $filePath . ';filename=' . $filename,
        '-w', "\n__HTTP__%{http_code}",
        '--max-time', '180',
    ];
    $descriptors = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];
    $proc = @proc_open($cmd, $descriptors, $pipes, null, null, ['bypass_shell' => true]);
    if (!is_resource($proc)) {
        return ['error' => 'curl_required', 'detail' => 'curl CLI failed to start'];
    }
    fclose($pipes[0]);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);

    $stdout = (string)$stdout;
    $http = 0;
    if (preg_match('/\n__HTTP__(\d+)\s*$/', $stdout, $m)) {
        $http = (int)$m[1];
        $stdout = preg_replace('/\n__HTTP__\d+\s*$/', '', $stdout) ?? $stdout;
    }
    if ($code !== 0 && trim($stdout) === '') {
        return ['error' => 'antitotal_network', 'detail' => trim($stderr) ?: ('curl exit ' . $code)];
    }
    if ($http === 0) {
        return ['error' => 'antitotal_bad_response', 'detail' => trim($stderr) ?: substr($stdout, 0, 200)];
    }
    return antitotal_parse_scan_response($stdout, $http);
}



/** @return array{ok?:true,data?:array,error?:string,http?:int,detail?:string} */
function antitotal_scan_file(PDO $pdo, string $filePath, string $filename): array {
    $apiKey = antitotal_api_key($pdo);
    if ($apiKey === '') {
        return ['error' => 'antitotal_not_configured'];
    }
    if (!is_file($filePath) || !is_readable($filePath)) {
        return ['error' => 'file_not_readable'];
    }
    if (function_exists('curl_init')) {
        return antitotal_scan_file_curl_ext($apiKey, $filePath, $filename);
    }
    if (antitotal_curl_cli_bin() !== '') {
        return antitotal_scan_file_curl_cli($apiKey, $filePath, $filename);
    }
    return ['error' => 'curl_required', 'detail' => 'enable extension=curl in php.ini'];
}
