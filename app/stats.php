<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/i18n.php';
if (is_file(dirname(__DIR__) . '/lib/dash_tabs.php')) {
    require_once dirname(__DIR__) . '/lib/dash_tabs.php';
}

// Старый production config.php без payload_* — не валим listing/upload.
if (!function_exists('bot_rd_try_load')) {
    function bot_rd_try_load(): bool {
        $f = dirname(__DIR__) . '/lib/bot_rd.php';
        if (!is_file($f)) {
            return false;
        }
        require_once $f;
        return function_exists('bot_rd_watch_level');
    }
}
if (!function_exists('payload_file_ready')) {
    function payload_file_ready(?string $path): bool {
        return is_string($path) && $path !== '' && is_file($path) && filesize($path) > 0;
    }
}
if (!function_exists('file_is_stub')) {
    function file_is_stub(?string $path): bool {
        return !is_string($path) || trim($path) === '';
    }
}
if (!function_exists('payload_join')) {
    function payload_join(string $dir, string $name): string {
        $dir = rtrim(str_replace('\\', '/', $dir), '/');
        $name = ltrim(str_replace('\\', '/', $name), '/');
        return $dir === '' ? $name : ($dir . '/' . $name);
    }
}
if (!function_exists('payload_db_path')) {
    function payload_db_path(string $path): string {
        $path = str_replace('\\', '/', trim($path));
        if ($path === '') {
            return '';
        }
        $real = @realpath($path);
        return (is_string($real) && $real !== '') ? str_replace('\\', '/', $real) : $path;
    }
}
if (!function_exists('payload_same_path')) {
    function payload_same_path(string $a, string $b): bool {
        $na = strtolower(payload_db_path($a));
        $nb = strtolower(payload_db_path($b));
        return $na !== '' && $na === $nb;
    }
}
if (!function_exists('payload_install_upload')) {
    function payload_install_upload(string $tmpPath, string $dest, bool $unlinkSource = true): bool {
        $dir = dirname($dest);
        if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
            return false;
        }
        $ok = @move_uploaded_file($tmpPath, $dest) || @copy($tmpPath, $dest);
        if ($ok && $unlinkSource && is_file($tmpPath) && !payload_same_path($tmpPath, $dest)) {
            @unlink($tmpPath);
        }
        if ($ok) {
            @chmod($dest, 0644);
        }
        return $ok && payload_file_ready($dest);
    }
}
if (!function_exists('payload_unlink_other_ext')) {
    function payload_unlink_other_ext(string $dest, string $token): void {
        $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
        $dir = dirname($dest);
        if ($token === '' || !is_dir($dir)) {
            return;
        }
        foreach (glob($dir . '/' . $token . '.*') ?: [] as $leftover) {
            if (!payload_same_path($leftover, $dest)) {
                @unlink($leftover);
            }
        }
    }
}
if (!function_exists('payload_unlink_token_files')) {
    function payload_unlink_token_files(string $hintPath, string $token): void {
        $dir = is_dir($hintPath) ? $hintPath : dirname($hintPath);
        $token = preg_replace('/[^A-Za-z0-9]/', '', $token);
        if ($token === '' || !is_dir($dir)) {
            return;
        }
        foreach (glob($dir . '/' . $token . '.*') ?: [] as $leftover) {
            @unlink($leftover);
        }
    }
}

if (!is_stats_api_request()) {
    panel_http_gone();
}

dash_enforce_proxy_access();
dash_enforce_admin_host();
dash_security_headers();

if (session_status() !== PHP_SESSION_ACTIVE) {
    dash_boot_session();
}
dash_init_lang();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $csrf = (string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf'] ?? '');
    if ($csrf === '' && function_exists('getallheaders')) {
        foreach (getallheaders() ?: [] as $hk => $hv) {
            if (strtolower((string)$hk) === 'x-csrf-token') {
                $csrf = (string)$hv;
                break;
            }
        }
    }
    if (!dash_csrf_ok($csrf)) {
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo '{"error":"csrf"}';
        exit;
    }
}
if (session_status() === PHP_SESSION_ACTIVE) {
    session_write_close();
}

try {
    $pdo = open_stats_pdo(false);
$dashUser = dash_api_user($pdo);
} catch (Throwable $e) {
    http_response_code(503);
    header('Retry-After: 2');
    if (!empty($_GET['action']) || !empty($_POST['action'])) {
        header('Content-Type: application/json; charset=utf-8');
        echo '{"error":"db_busy"}';
    } else {
        header('Content-Type: text/plain; charset=utf-8');
        echo 'busy';
    }
    exit;
}

function dash_json_forbidden(string $msg = 'Forbidden'): void {
    http_response_code(403);
    echo json_encode(['error' => $msg]);
    exit;
}

function dash_json_send($data, int $code = 200): void {
    if (!headers_sent()) {
        http_response_code($code);
        header('Content-Type: application/json; charset=utf-8');
    }
    $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
    if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
        $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
    }
    $json = json_encode($data, $flags);
    echo $json !== false ? $json : '{"error":"json_encode failed"}';
    exit;
}

function dash_require_build_runner(): void {
    if (function_exists('build_status_payload')) {
        return;
    }
    if (is_file(__DIR__ . '/build_runner.php')) {
        require_once __DIR__ . '/build_runner.php';
    }
    if (function_exists('build_status_payload')) {
        return;
    }
    dash_json_send(['error' => 'build_runner.php missing'], 500);
}

/**
 * Ensure a subscription row exists. For ADMIN tg_ids — auto-grant 10 years.
 * For normal users — do nothing if no active subscription (admin must grant manually).
 */
function dash_ensure_panel_subscription(PDO $pdo, int $tg_id, bool $isAdmin = false): void {
    if ($tg_id <= 0) {
        return;
    }
    $stmt = $pdo->prepare("SELECT expires_at FROM subscriptions WHERE tg_id = ?");
    $stmt->execute([$tg_id]);
    $exp = $stmt->fetchColumn();
    if ($exp && strtotime((string)$exp) > time()) {
        return;
    }
    if (!$isAdmin) {
        return;
    }
    $expires = date('Y-m-d H:i:s', strtotime('+10 years'));
    db_retry(function () use ($pdo, $tg_id, $expires) {
        $pdo->prepare("
            INSERT INTO subscriptions (tg_id, expires_at) VALUES (?,?)
            ON CONFLICT(tg_id) DO UPDATE SET expires_at = excluded.expires_at
        ")->execute([$tg_id, $expires]);
    }, 'dash_ensure_sub');
}

/** Users for admin files tab + upload picker: dash_users first, then leftover subscriptions. */
function dash_admin_user_rows(PDO $pdo): array {
    $byTg = [];
    try {
        $rows = $pdo->query("
            SELECT d.tg_id,
                   COALESCE(s.expires_at, '') AS expires_at,
                   CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END AS active,
                   (SELECT COUNT(*) FROM files f WHERE f.tg_id = d.tg_id) AS file_count,
                   d.username,
                   d.label
            FROM dash_users d
            LEFT JOIN subscriptions s ON s.tg_id = d.tg_id
            ORDER BY d.id ASC
        ")->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $byTg[(int)$row['tg_id']] = $row;
        }
    } catch (Throwable $e) {
        // dash_users missing on very old db — fall through to subscriptions
    }
    try {
        $rows = $pdo->query("
            SELECT s.tg_id, s.expires_at,
                   CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END AS active,
                   COUNT(f.token) AS file_count,
                   '' AS username,
                   '' AS label
            FROM subscriptions s
            LEFT JOIN files f ON f.tg_id = s.tg_id
            GROUP BY s.tg_id
            ORDER BY s.expires_at DESC
        ")->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $tg = (int)$row['tg_id'];
            if (!isset($byTg[$tg])) {
                $byTg[$tg] = $row;
            }
        }
    } catch (Throwable $e) {
        // subscriptions missing
    }
    try {
        $rows = $pdo->query("
            SELECT f.tg_id,
                   '' AS expires_at,
                   1 AS active,
                   COUNT(f.token) AS file_count,
                   '' AS username,
                   '' AS label
            FROM files f
            WHERE f.tg_id IS NOT NULL AND f.tg_id != 0
            GROUP BY f.tg_id
        ")->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $tg = (int)$row['tg_id'];
            if (!isset($byTg[$tg])) {
                $byTg[$tg] = $row;
            }
        }
    } catch (Throwable $e) {
        // files missing
    }
    return array_values($byTg);
}

function stats_token_clause(?array $filterTokens, string $col = 'token'): array {
    if ($filterTokens === null) return ['', []];
    if (!$filterTokens) return [' AND 1=0', []];
    $ph = implode(',', array_fill(0, count($filterTokens), '?'));
    return [" AND {$col} IN ({$ph})", $filterTokens];
}

function stats_agg_by_tokens(PDO $pdo, array $tokens): array {
    if (function_exists('stats_agg_totals_map')) {
        return stats_agg_totals_map($pdo, $tokens);
    }
    return [];
}

require __DIR__ . '/actions/tabs.php';
require __DIR__ . '/actions/users.php';
require __DIR__ . '/actions/totp.php';
require __DIR__ . '/actions/scan.php';
require __DIR__ . '/actions/build.php';
require __DIR__ . '/actions/templates.php';
require __DIR__ . '/actions/domains.php';
require __DIR__ . '/actions/chain.php';
require __DIR__ . '/actions/bots.php';
require __DIR__ . '/actions/stream_settings.php';
require __DIR__ . '/actions/files_mutate.php';
require __DIR__ . '/actions/notify.php';
require __DIR__ . '/actions/home.php';
require __DIR__ . '/actions/streams.php';
require __DIR__ . '/actions/files.php';

$token_filter = isset($_GET['token']) && $_GET['token'] !== 'all'
    ? preg_replace('/[^A-Za-z0-9]/', '', (string)$_GET['token']) : null;
if ($token_filter === '') {
    $token_filter = null;
}
$allowedTokens = dash_user_tokens($pdo, $dashUser);
if ($token_filter) {
    if (!dash_can_access_token($pdo, $dashUser, $token_filter)) {
        dash_json_forbidden();
    }
    $filterTokens = [$token_filter];
} else {
    $filterTokens = $allowedTokens;
}

[$tokSql, $tokParams] = stats_token_clause($filterTokens);
$period = dash_parse_period($_GET['period'] ?? '14', $_GET['from'] ?? null, $_GET['to'] ?? null);
[$perSql, $perParams] = [$period['sql'], $period['params']];

$eventFilter = $_GET['event'] ?? '';
if ($eventFilter && !in_array($eventFilter, ['view', 'copy', 'execute', 'download', 'launch_ok', 'launch_fail'], true)) $eventFilter = '';
$evSql = $eventFilter ? ' AND event = ?' : '';
$evParams = $eventFilter ? [$eventFilter] : [];

$ipFilter = trim($_GET['ip'] ?? '');
$ipSql = ($ipFilter && filter_var($ipFilter, FILTER_VALIDATE_IP)) ? ' AND ip = ?' : '';
$ipParams = $ipSql ? [$ipFilter] : [];

$deliverySince = function_exists('delivery_ring_since') ? delivery_ring_since($pdo) : '';
$cacheKey = 'overview:v8:' . (int)$dashUser['id'] . ':' . md5(json_encode([
    $filterTokens,
    $_GET['period'] ?? '14',
    $_GET['from'] ?? '',
    $_GET['to'] ?? '',
    $eventFilter,
    $ipFilter,
    $deliverySince,
], JSON_UNESCAPED_UNICODE));
$fresh = isset($_GET['fresh']) && (string)$_GET['fresh'] !== '0' && (string)$_GET['fresh'] !== '';
if (!$fresh) {
    $cached = dash_cache_get($cacheKey, 300);
    if ($cached !== null) {
        echo $cached;
        exit;
    }
}

$aggTokens = $filterTokens;
if ($aggTokens === null) {
    try {
        $aggTokens = $pdo->query("SELECT token FROM files")->fetchAll(PDO::FETCH_COLUMN) ?: [];
    } catch (Throwable $e) {
        $aggTokens = [];
    }
}

$dbError = '';
$aggReady = false;
$totals = ['view' => 0, 'copy' => 0, 'execute' => 0, 'bots' => 0];
$unique_ips = 0;
$top_ips = [];
$top_countries = [];
$top_domains = [];
$top_os = [];
$recent = [];
$chart_data = [];
$tokens_list = [];
$delivery = [
    'executes' => 0,
    'downloads' => 0,
    'run' => 0,
    'fail_download' => 0,
    'fail_run' => 0,
    'fail_msi' => 0,
    'fail_other' => 0,
    'since' => $deliverySince,
];
    try {
    $aggReady = function_exists('stats_agg_ready') && stats_agg_ready();
    if (!$aggReady && function_exists('stats_agg_heal_if_populated')) {
        $aggReady = stats_agg_heal_if_populated($pdo);
    }

    if ($aggReady) {
        $sums = stats_agg_period_sums($pdo, $aggTokens, $period);
        $totals = [
            'view' => $sums['view'],
            'copy' => $sums['copy'],
            'execute' => $sums['execute'],
            'bots' => $sums['bots'],
        ];
        $unique_ips = $sums['unique_ips'];
        $delivery['executes'] = $sums['execute'];
        $delivery['downloads'] = $sums['downloads'];
        $delivery['run'] = $sums['run'];
        $delivery['fail_download'] = $sums['fail_download'];
        $delivery['fail_run'] = $sums['fail_run'];
        $delivery['fail_msi'] = (int)($sums['fail_msi'] ?? 0);
        $delivery['fail_other'] = $sums['fail_other'];
        if (function_exists('stats_agg_fail_reasons')) {
            $split = stats_agg_fail_reasons($pdo, $aggTokens, $period);
            if (($split['fail_download'] + $split['fail_run'] + $split['fail_msi'] + $split['fail_other']) > 0) {
                $delivery['fail_download'] = $split['fail_download'];
                $delivery['fail_run'] = $split['fail_run'];
                $delivery['fail_msi'] = $split['fail_msi'];
                $delivery['fail_other'] = $split['fail_other'];
            }
        }
        $top_ips = stats_agg_top_ips($pdo, $aggTokens, 50, $ipFilter);
        $fromIp = function_exists('stats_agg_countries_from_ip') ? stats_agg_countries_from_ip($pdo, $aggTokens, 20) : [];
        $top_countries = array_map(static function ($r) {
            return [
                'country' => $r['country'] ?? $r['name'] ?? '',
                'country_code' => $r['country_code'] ?? $r['extra'] ?? '',
                'views' => (int)($r['views'] ?? 0),
                'copies' => (int)($r['copies'] ?? 0),
                'executes' => (int)($r['executes'] ?? 0),
            ];
        }, $fromIp);
        $fromDom = function_exists('stats_agg_domains_from_ip') ? stats_agg_domains_from_ip($pdo, $aggTokens, 200) : [];
        $top_domains = array_values(array_filter(array_map(static function ($r) {
            $name = (string)($r['domain'] ?? $r['name'] ?? '');
            if ($name === '' || $name === '(direct)' || strcasecmp($name, 'localhost') === 0) {
                return null;
            }
            return [
                'domain' => $name,
                'views' => (int)($r['views'] ?? 0),
                'copies' => (int)($r['copies'] ?? 0),
                'executes' => (int)($r['executes'] ?? 0),
                'stream_count' => (int)($r['stream_count'] ?? 0),
            ];
        }, $fromDom ?: [])));
        $top_os = array_map(static function ($r) {
            return [
                'os' => $r['os'] ?? $r['name'] ?? 'unknown',
                'views' => (int)($r['views'] ?? 0),
                'copies' => (int)($r['copies'] ?? 0),
                'executes' => (int)($r['executes'] ?? 0),
            ];
        }, stats_agg_dim_top($pdo, $aggTokens, 'os', 20));
        $chart_data = stats_agg_chart($pdo, $aggTokens, $period);
        $tokens_list = stats_agg_token_rows($pdo, $aggTokens);
    }
    if (!$tokens_list) {
        $tokens_list = function_exists('stats_agg_token_rows') ? stats_agg_token_rows($pdo, $aggTokens) : [];
    }
    $recent = function_exists('stats_agg_recent')
        ? stats_agg_recent($pdo, $aggTokens, 50, $eventFilter, $ipSql ? $ipFilter : '')
        : [];
} catch (Throwable $e) {
    cfmd_log('stats', 'overview query failed', $e);
    $dbError = '1';
}

$views = max(1, $totals['view']);
$funnel = [
    'views'    => $totals['view'],
    'copies'   => $totals['copy'],
    'executes' => $totals['execute'],
    'bots'     => (int)($totals['bots'] ?? 0),
    'conv_copy'  => round($totals['copy'] / $views * 100, 1),
    'conv_exec'  => round($totals['execute'] / $views * 100, 1),
    'conv_chain' => $totals['copy'] > 0 ? round($totals['execute'] / $totals['copy'] * 100, 1) : 0,
];

$notify = ['notify_chat_id' => '', 'notify_execute' => 0, 'notify_bot_set' => 0, 'notify_bot_mask' => '', 'notify_fields' => dash_notify_fields_defaults()];
try {
    $notifyRow = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token, notify_fields FROM dash_users WHERE id = ?");
$notifyRow->execute([(int)$dashUser['id']]);
    $notify = dash_notify_public_state($notifyRow->fetch(PDO::FETCH_ASSOC) ?: []);
} catch (Throwable $e) {
    try {
        $notifyRow = $pdo->prepare("SELECT notify_chat_id, notify_execute, notify_bot_token FROM dash_users WHERE id = ?");
        $notifyRow->execute([(int)$dashUser['id']]);
        $notify = dash_notify_public_state($notifyRow->fetch(PDO::FETCH_ASSOC) ?: []);
    } catch (Throwable $e2) {
        cfmd_log('stats', 'notify settings query failed', $e2);
        if ($dbError === '') {
            $dbError = '1';
        }
    }
}

$totpEnabled = false;
try {
    $totpEnabled = dash_user_totp_enabled($pdo, (int)$dashUser['id']);
} catch (Throwable $e) {
    cfmd_log('stats', 'totp query failed', $e);
}

$payload = json_encode([
    'totals'        => $totals,
    'unique_ips'    => $unique_ips,
    'funnel'        => $funnel,
    'delivery'      => $delivery,
    'top_ips'       => $top_ips,
    'top_countries' => $top_countries,
    'top_domains'   => $top_domains,
    'top_os'        => $top_os,
    'recent'        => $recent,
    'chart_data'    => $chart_data,
    'tokens_list'   => $tokens_list,
    'period'        => $period['label'],
    'period_key'    => $_GET['period'] ?? '14',
    'notify'        => $notify,
    'db_error'      => $dbError,
    'agg_ready'     => !empty($aggReady) ? 1 : 0,
    'totp'          => ['enabled' => $totpEnabled],
    'me'            => [
        'username' => $dashUser['username'],
        'role'     => $dashUser['role'],
        'tg_id'    => (int)$dashUser['tg_id'],
    ],
], JSON_UNESCAPED_UNICODE);
if ($dbError === '') {
    dash_cache_set($cacheKey, $payload);
}
echo $payload;
