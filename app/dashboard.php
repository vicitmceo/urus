<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/i18n.php';
require_once dirname(__DIR__) . '/lib/dash_ui.php';
require_once dirname(__DIR__) . '/lib/dash_tabs.php';

if (!is_dashboard_request()) {
    panel_http_gone();
}

dash_enforce_proxy_access();
dash_enforce_admin_host();
dash_security_headers();

dash_boot_session();
dash_init_lang();
$dashDbDown = false;
$pdoDash = null;
try {
    $pdoDash = open_stats_pdo();
} catch (Throwable $e) {
    cfmd_log('dashboard', 'open_stats_pdo failed', $e);
    $dashDbDown = true;
}

$loginError = false;
$loginIpError = false;
$loginTotpError = false;
$loginClientIp = '';
$show2fa = dash_get_2fa_pending() > 0;

if (isset($_POST['totp_code']) && $show2fa) {
    if ($dashDbDown || !$pdoDash) {
        $loginTotpError = true;
    } elseif (!dash_csrf_ok((string)($_POST['csrf'] ?? ''))) {
        dash_login_fail();
        $loginTotpError = true;
        $show2fa = true;
    } else {
    $pdoLogin = $pdoDash;
    $pendingId = dash_get_2fa_pending();
    $auth2 = dash_verify_totp_login($pdoLogin, $pendingId, trim((string)$_POST['totp_code']));
    if ($auth2['ok']) {
        dash_clear_2fa_pending();
        dash_set_session($auth2['user']);
        header('Location: ' . dashboard_path());
        exit;
    }
    if (($auth2['reason'] ?? '') === 'ip') {
        dash_clear_2fa_pending();
        $loginIpError = true;
        $loginClientIp = $auth2['client_ip'] ?? get_client_ip();
        $show2fa = false;
    } else {
        $loginTotpError = true;
    }
    }
} elseif (isset($_POST['username'], $_POST['password'])) {
    if ($dashDbDown || !$pdoDash) {
        $loginError = true;
    } elseif (!dash_csrf_ok((string)($_POST['csrf'] ?? ''))) {
        dash_login_fail();
        $loginError = true;
    } else {
    $pdoLogin = $pdoDash;
    $auth = dash_authenticate($pdoLogin, trim($_POST['username']), $_POST['password']);
    if ($auth['ok']) {
        if (!empty($auth['totp_required'])) {
            dash_set_2fa_pending((int)$auth['user']['id']);
            $show2fa = true;
        } else {
        dash_set_session($auth['user']);
        header('Location: ' . dashboard_path());
        exit;
    }
    } elseif (($auth['reason'] ?? '') === 'ip') {
        $loginIpError = true;
        $loginClientIp = $auth['client_ip'] ?? get_client_ip();
    } else {
        $loginError = true;
    }
    }
}
if (isset($_GET['logout'])) {
    dash_clear_session();
    session_destroy();
    header('Location: ' . dashboard_path());
    exit;
}

$sessionUser = null;
if (!empty($_SESSION['dash_user_id'])) {
    if ($pdoDash) {
    try {
            $sessionUser = dash_user_by_id($pdoDash, (int)$_SESSION['dash_user_id']);
    } catch (Throwable $e) {
        cfmd_log('dashboard', 'session user load failed', $e);
            $dashDbDown = true;
            $pdoDash = null;
        }
    }
    if (!$sessionUser && $dashDbDown && (string)($_SESSION['dash_username'] ?? '') !== '') {
        $sessionUser = [
            'id' => (int)$_SESSION['dash_user_id'],
            'username' => (string)$_SESSION['dash_username'],
            'role' => (string)($_SESSION['dash_role'] ?? 'user'),
            'tg_id' => (int)($_SESSION['dash_tg_id'] ?? 0),
            'allowed_ip' => '',
        ];
    }
    if (!$sessionUser || ($pdoDash && !dash_user_ip_allowed($sessionUser))) {
        $blockedIp = $sessionUser && $pdoDash && !dash_user_ip_allowed($sessionUser);
        dash_clear_session();
        header('Location: ' . dashboard_path() . ($blockedIp ? '?ip_blocked=1' : ''));
        exit;
    }
    // Block non-admin users whose subscription expired
    if ($pdoDash && $sessionUser && !dash_is_admin($sessionUser)) {
        $tgId = (int)($sessionUser['tg_id'] ?? 0);
        $subActive = false;
        if ($tgId > 0) {
            try {
                $stSub = $pdoDash->prepare("SELECT 1 FROM subscriptions WHERE tg_id = ? AND expires_at > datetime('now') LIMIT 1");
                $stSub->execute([$tgId]);
                $subActive = (bool)$stSub->fetchColumn();
            } catch (Throwable $e) {}
        }
        if (!$subActive) {
            $subExpired = true;
        }
    }
}

$subExpired = $subExpired ?? false;

if (empty($_SESSION['dash_user_id'])) {
    $err = '';
    if ($show2fa && $loginTotpError) {
        $err = 'totp';
    } elseif ($loginIpError) {
        $err = 'ip';
    } elseif ($dashDbDown) {
        $err = 'db';
    } elseif ($loginError) {
        $err = 'auth';
    } elseif (!empty($_GET['ip_blocked'])) {
        $err = 'ip_blocked';
    }
    dash_serve_ui('login.html', [
        'page' => 'login',
        'l' => dash_lang(),
        'b' => dashboard_path(),
        'c' => dash_csrf_token(),
        'i' => dash_i18n_js(),
        'show2fa' => (bool)$show2fa,
        'err' => $err,
        'ip' => (string)$loginClientIp,
    ]);
    exit;
}

$currentUser = $sessionUser;
if (!$currentUser) {
    dash_clear_session();
    header('Location: ' . dashboard_path());
    exit;
}
$dashCsrf = dash_csrf_token();
session_write_close();
$isAdmin = dash_is_admin($currentUser);
$needsOnboarding = false;
if (!$isAdmin && $pdoDash) {
    try {
        $obSt = $pdoDash->prepare("SELECT COUNT(*) FROM files WHERE tg_id = ? AND TRIM(COALESCE(stream_path, '')) != ''");
        $obSt->execute([(int)$currentUser['tg_id']]);
        $needsOnboarding = ((int)$obSt->fetchColumn()) === 0;
    } catch (Throwable $e) {
        cfmd_log('dashboard', 'onboarding check failed', $e);
    }
}
dash_ensure_notify_poller();
header('Cache-Control: no-store, no-cache, must-revalidate');
header('Pragma: no-cache');
header('X-Robots-Tag: noindex, nofollow');

$boot = [
    'a' => (bool)$isAdmin,
    'down' => (bool)$dashDbDown,
    'u' => (string)($currentUser['username'] ?? ''),
    't' => (int)$currentUser['tg_id'],
    'n' => (bool)$needsOnboarding,
    'c' => $dashCsrf,
    's' => dashboard_path('stats'),
    'b' => dashboard_path(),
    'o' => request_origin(),
    'l' => dash_lang(),
    'i' => dash_i18n_js(),
    'k' => function_exists('dash_tab_status_public') ? dash_tab_status_public() : [],
    'w' => function_exists('dash_tab_works_copy') ? dash_tab_works_copy() : [
        'kicker' => 'Техработы',
        'title' => 'Раздел временно закрыт',
        'text' => 'Идут технические работы. Остальные вкладки работают как обычно.',
        'on' => 'Вкл',
        'off' => 'Выкл',
        'gear' => 'Техработы по вкладкам',
    ],
];

if ($subExpired) {
    dash_serve_ui('expired.html', $boot);
    exit;
}
if (!dash_ui_ensure_pack()) {
    http_response_code(503);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Unavailable';
    exit;
}
dash_serve_ui('panel.html', $boot, true);
