<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── BUILD: SETTINGS (admin) ──────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'build_settings') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    dash_require_admin($dashUser);
    $root = trim((string)($_POST['build_caller_root'] ?? ''));
    if ($root !== '') {
        dash_meta_set($pdo, 'build_caller_root', $root);
        dash_audit($pdo, $dashUser, 'build_root_set', $root);
    }
    echo json_encode([
        'ok'          => 1,
        'caller_root' => build_caller_root($pdo),
        'configured'  => build_caller_root($pdo) !== '' && build_go_available(),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── CRYPT: UPLOAD PAYLOAD ────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'crypt_upload') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        echo json_encode(['error' => 'no_file']);
        exit;
    }
    $label = trim((string)($_POST['label'] ?? ''));
    $result = crypt_upload_payload($pdo, $dashUser, $_FILES['file'], $label);
    if (!empty($result['error'])) {
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
        exit;
    }
    dash_audit($pdo, $dashUser, 'crypt_upload', ($result['payload']['label'] ?? '') . ' (' . ($result['payload']['token'] ?? '') . ')');
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── CRYPT: SETTINGS ──────────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'crypt_settings') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    $payloadToken = (string)($_POST['payload_token'] ?? '');
    $autoHours = (int)($_POST['auto_recrypt_hours'] ?? 0);
    $outputLabel = trim((string)($_POST['output_label'] ?? ''));
    $result = crypt_save_settings($pdo, $dashUser, $payloadToken, $autoHours, $outputLabel);
    if (!empty($result['error'])) {
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
        exit;
    }
    dash_audit($pdo, $dashUser, 'crypt_settings', 'auto=' . $autoHours . 'h payload=' . ($result['config']['payload_token'] ?? ''));
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── CRYPT: DELETE PAYLOAD ────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'crypt_delete') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['token'] ?? ''));
    if ($token === '') {
        echo json_encode(['error' => 'no_token']);
        exit;
    }
    $result = crypt_delete_payload($pdo, $dashUser, $token);
    if (!empty($result['error'])) {
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
        exit;
    }
    dash_audit($pdo, $dashUser, 'crypt_delete', $token);
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── CRYPT: CRON (auto-recrypt) ───────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'crypt_cron') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    @ini_set('max_execution_time', '3600');
    set_time_limit(3600);
    $key = defined('CRYPT_CRON_KEY') ? (string)CRYPT_CRON_KEY : '';
    if ($key === '' || !hash_equals($key, (string)($_GET['key'] ?? ''))) {
        http_response_code(403);
        echo json_encode(['error' => 'forbidden']);
        exit;
    }
    $results = crypt_run_due_jobs($pdo, (int)($_GET['limit'] ?? 3));
    echo json_encode(['ok' => 1, 'ran' => count($results), 'results' => $results], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── BUILD: STATUS ────────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'build_status') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();
    try {
    echo json_encode(build_status_payload($pdo, $dashUser), JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('build_status', 'payload failed', $e);
        }
        echo json_encode([
            'error' => 'build_unavailable',
            'configured' => false,
            'running' => false,
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}

// ─── BUILD: RUN ─────────────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'build_run') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_build_runner();

    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['token'] ?? ''));
    $payloadToken = preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['payload_token'] ?? ''));
    if ($payloadToken === '' && $token !== '') {
        $payloadToken = $token;
    }
    $outputLabel = trim((string)($_POST['output_label'] ?? ''));

    if ($payloadToken === '') {
        echo json_encode(['error' => 'no_token']);
        exit;
    }

    $result = build_run_for_user($pdo, $dashUser, $payloadToken, 'manual', $outputLabel);
    if (!empty($result['error'])) {
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
        exit;
    }

    dash_audit($pdo, $dashUser, 'build_run', $token . ' → ' . ($result['output_token'] ?? ''));
    echo json_encode($result, JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'audit_log') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $rows = $pdo->query("SELECT * FROM dash_audit ORDER BY id DESC LIMIT 200")->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode(['log' => $rows], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'admin_overview') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $period = dash_parse_period($_GET['period'] ?? '30', $_GET['from'] ?? null, $_GET['to'] ?? null);
    $ps = $period['sql'];
    $pp = $period['params'];

    $users = $pdo->query("
        SELECT d.id, d.username, d.label, d.tg_id,
               s.expires_at,
               CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active,
               (SELECT COUNT(*) FROM files f WHERE f.tg_id = d.tg_id) as file_count,
               (SELECT COUNT(*) FROM files f WHERE f.tg_id = d.tg_id AND f.stream_path != '') as stream_count
        FROM dash_users d
        LEFT JOIN subscriptions s ON s.tg_id = d.tg_id
        WHERE d.role != 'admin'
        ORDER BY d.id ASC
    ")->fetchAll(PDO::FETCH_ASSOC);

    $byTg = [];
    $ids = [];
    foreach ($users as $u) {
        $ids[] = (int)$u['tg_id'];
    }
    if ($ids) {
        $ph = implode(',', array_fill(0, count($ids), '?'));
        if (function_exists('stats_agg_schedule_backfill')) {
            stats_agg_schedule_backfill($pdo);
        }
        if (function_exists('stats_agg_heal_if_populated')) {
            stats_agg_heal_if_populated($pdo);
        }
        if (function_exists('stats_agg_ready') && stats_agg_ready()) {
            [$daySql, $dayParams] = function_exists('stats_agg_day_from_period')
                ? stats_agg_day_from_period($period)
                : ['', []];
            $daySql = str_replace('day', 'd.day', $daySql);
            try {
                $agg = $pdo->prepare("
                    SELECT f.tg_id,
                        SUM(CASE WHEN d.event='view' THEN d.hits ELSE 0 END) as views,
                        SUM(CASE WHEN d.event='copy' THEN d.hits ELSE 0 END) as copies,
                        SUM(CASE WHEN d.event='execute' THEN d.hits ELSE 0 END) as executes
                    FROM files f
                    INNER JOIN stats_daily d ON d.token = f.token
                    WHERE f.tg_id IN ({$ph}) {$daySql}
                    GROUP BY f.tg_id
                ");
                $agg->execute(array_merge($ids, $dayParams));
                while ($row = $agg->fetch(PDO::FETCH_ASSOC)) {
                    $byTg[(int)$row['tg_id']] = $row;
                }
            } catch (PDOException $e) {
                $byTg = [];
            }
        }
    }
    foreach ($users as &$u) {
        $st = $byTg[(int)$u['tg_id']] ?? [];
        $u['views'] = (int)($st['views'] ?? 0);
        $u['copies'] = (int)($st['copies'] ?? 0);
        $u['executes'] = (int)($st['executes'] ?? 0);
    }
    unset($u);

    echo json_encode(['users' => $users, 'period' => $period['label']], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'ip_history') {
    header('Content-Type: application/json; charset=utf-8');
    @ini_set('max_execution_time', '8');
    @set_time_limit(8);
    $ip = trim($_GET['ip'] ?? '');
    if (!filter_var($ip, FILTER_VALIDATE_IP)) {
        echo json_encode(['error' => 'bad ip', 'events' => []]);
        exit;
    }
    $ips = function_exists('stats_ip_variants') ? stats_ip_variants($ip) : [$ip];
    $allowedTokens = dash_user_tokens($pdo, $dashUser);
    $token_filter = isset($_GET['token']) && $_GET['token'] !== 'all'
        ? preg_replace('/[^A-Za-z0-9]/', '', $_GET['token']) : null;
    if ($token_filter) {
        if (!dash_can_access_token($pdo, $dashUser, $token_filter)) {
            dash_json_forbidden();
        }
        $filterTokens = [$token_filter];
    } else {
        $filterTokens = $allowedTokens;
    }
    $events = [];
    try {
        $events = stats_agg_ip_history($pdo, $ips, $filterTokens, 80);
    } catch (Throwable $e) {
        cfmd_log('stats', 'ip_history failed', $e);
        $events = [];
    }
    echo json_encode(['ok' => 1, 'events' => $events], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'stream_check') {
    header('Content-Type: application/json; charset=utf-8');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $_GET['token'] ?? '');
    if (!$token || !dash_can_access_token($pdo, $dashUser, $token)) {
        dash_json_forbidden();
    }
    $row = $pdo->prepare("SELECT f.stream_path, f.file_path, f.label,
        COALESCE(f.stream_enabled, 1) AS stream_enabled,
        CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active
        FROM files f LEFT JOIN subscriptions s ON s.tg_id = f.tg_id WHERE f.token = ?");
    $row->execute([$token]);
    $file = $row->fetch(PDO::FETCH_ASSOC);
    if (!$file) { echo json_encode(['error' => 'not found']); exit; }

    $path = sanitize_stream_path((string)($file['stream_path'] ?? ''));
    $host = $_SERVER['HTTP_HOST'] ?? '127.0.0.1:8000';
    $proto = request_is_secure() ? 'https://' : 'http://';
    $url = build_api_url($proto, $host, $token, $path);

    $stub = file_is_stub($file['file_path'] ?? '');
    $fileOk = $stub || payload_file_ready($file['file_path'] ?? '');
    $active = (int)$file['active'];
    $enabled = (int)($file['stream_enabled'] ?? 1);
    $pathOk = $path !== '';

    echo json_encode([
        'url'          => $url,
        'file_exists'  => $fileOk,
        'no_file'      => $stub ? 1 : 0,
        'active'       => $active,
        'stream_enabled' => $enabled,
        'stream_path'  => $pathOk,
        'ok'           => $fileOk && $active && $pathOk && $enabled,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_GET['action']) && $_GET['action'] === 'export') {
    $type = $_GET['type'] ?? 'events';
    $token_filter = isset($_GET['token']) && $_GET['token'] !== 'all'
        ? preg_replace('/[^A-Za-z0-9]/', '', $_GET['token']) : null;
    if ($token_filter && !dash_can_access_token($pdo, $dashUser, $token_filter)) {
        dash_json_forbidden();
    }
    $filterTokens = $token_filter ? [$token_filter] : dash_user_tokens($pdo, $dashUser);
    [$tokSql, $tokParams] = stats_token_clause($filterTokens);
    $period = dash_parse_period($_GET['period'] ?? '30', $_GET['from'] ?? null, $_GET['to'] ?? null);

    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="export_' . date('Y-m-d') . '.csv"');
    $out = fopen('php://output', 'w');
    fprintf($out, "\xEF\xBB\xBF");

    if ($type === 'ips') {
        fputcsv($out, ['ip', 'country', 'city', 'views', 'copies', 'executes', 'hits', 'last_seen']);
        $aggTokens = $filterTokens;
        if ($aggTokens === null) {
            $aggTokens = $pdo->query("SELECT token FROM files")->fetchAll(PDO::FETCH_COLUMN) ?: [];
        }
        if (function_exists('stats_agg_heal_if_populated')) {
            stats_agg_heal_if_populated($pdo);
        }
        if (function_exists('stats_agg_ready') && stats_agg_ready() && function_exists('stats_agg_top_ips')) {
            foreach (stats_agg_top_ips($pdo, $aggTokens, 100) as $r) {
                fputcsv($out, [
                    $r['ip'] ?? '',
                    $r['country'] ?? '',
                    $r['city'] ?? '',
                    (int)($r['views'] ?? 0),
                    (int)($r['copies'] ?? 0),
                    (int)($r['executes'] ?? 0),
                    (int)($r['hits'] ?? 0),
                    $r['last_seen'] ?? '',
                ]);
            }
        }
    } elseif ($type === 'tokens') {
        fputcsv($out, ['token', 'label', 'views', 'copies', 'executes']);
        $aggTokens = $filterTokens;
        if ($aggTokens === null) {
            $aggTokens = $pdo->query("SELECT token FROM files")->fetchAll(PDO::FETCH_COLUMN) ?: [];
        }
        if (function_exists('stats_agg_heal_if_populated')) {
            stats_agg_heal_if_populated($pdo);
        }
        if (function_exists('stats_agg_ready') && stats_agg_ready() && function_exists('stats_agg_token_rows')) {
            foreach (stats_agg_token_rows($pdo, $aggTokens) as $r) {
                fputcsv($out, [
                    $r['token'] ?? '',
                    $r['label'] ?? '',
                    (int)($r['views'] ?? 0),
                    (int)($r['copies'] ?? 0),
                    (int)($r['executes'] ?? 0),
                ]);
            }
        }
    } else {
        fputcsv($out, ['time', 'event', 'token', 'label', 'ip', 'country', 'city']);
        $stmt = $pdo->prepare("
            SELECT s.created_at, s.event, s.token, f.label, s.ip, s.country, s.city
            FROM stats s LEFT JOIN files f ON f.token = s.token
            WHERE 1=1 " . str_replace('token', 's.token', $tokSql) . "
            ORDER BY s.id DESC LIMIT 5000
        ");
        $stmt->execute($tokParams);
        while ($r = $stmt->fetch(PDO::FETCH_ASSOC)) fputcsv($out, $r);
    }
    fclose($out);
    exit;
}
