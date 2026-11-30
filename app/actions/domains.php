<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── PANEL DOMAINS ────────────────────────────────────────────────────────────

if (isset($_POST['action']) && $_POST['action'] === 'domain_list') {
    header('Content-Type: application/json; charset=utf-8');
    $list = panel_domain_list($pdo);
    $counts = panel_domain_stream_counts($pdo);
    foreach ($list as &$row) {
        $row['stream_count'] = (int)($counts[$row['domain']] ?? 0);
    }
    unset($row);
    $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    echo json_encode([
        'ok' => 1,
        'domains' => $list,
        'payload_host' => panel_payload_host($pdo, $reqHost),
        'embed_host' => panel_embed_host($pdo, $reqHost),
        'payload_hosts' => panel_payload_hosts($pdo),
        'bridge_host' => panel_bridge_host($pdo, ''),
        'bridge_hosts' => panel_bridge_hosts($pdo),
        'admin_hosts' => panel_admin_hosts($pdo),
        'panel_host' => panel_request_host(),
        'panel_allows_dashboard' => panel_host_allows_dashboard($pdo) ? 1 : 0,
        'panel_bridge' => function_exists('dash_is_admin') && dash_is_admin($dashUser) && function_exists('panel_domain_bridge_install_cmd')
            ? panel_domain_bridge_install_cmd($pdo)
            : null,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'domain_add') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $domain = trim((string)($_POST['domain'] ?? ''));
    $kind = trim((string)($_POST['kind'] ?? 'embed'));
    echo json_encode(panel_domain_add($pdo, $domain, $kind), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'domain_delete') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $id = (int)($_POST['id'] ?? 0);
    if (!$id) { echo json_encode(['error' => 'no id']); exit; }
    echo json_encode(panel_domain_delete($pdo, $id), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'panel_bridge_ip_del') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $ip = bot_normalize_ip(trim((string)($_POST['ip'] ?? '')));
    echo json_encode(panel_bridge_ip_del($pdo, $ip), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'domain_set_kind') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $id = (int)($_POST['id'] ?? 0);
    $kind = trim((string)($_POST['kind'] ?? 'embed'));
    echo json_encode(panel_domain_set_kind($pdo, $id, $kind), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'hop_bridge_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $end = trim((string)($_POST['endpoint'] ?? ''));
    $pub = trim((string)($_POST['middle_pub'] ?? ''));
    if ($end !== '' && !preg_match('/^[0-9]{1,3}(\.[0-9]{1,3}){3}:[0-9]{2,5}$/', $end)) {
        echo json_encode(['error' => 'invalid endpoint']);
        exit;
    }
    if ($pub !== '' && !preg_match('/^[A-Za-z0-9+\/]{42,44}={0,2}$/', $pub)) {
        echo json_encode(['error' => 'invalid middle_pub']);
        exit;
    }
    panel_hop_endpoint_set($pdo, $end);
    panel_hop_pub_set($pdo, $pub);
    dash_audit($pdo, $dashUser, 'hop_bridge_config', $end !== '' ? $end : '(cleared)');
    echo json_encode(['ok' => 1, 'hop' => panel_bridge_hop_install_cmd($pdo)], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── ONION BRIDGE CONFIG (hidden origin) ─────────────────────────────────────

if (isset($_POST['action']) && $_POST['action'] === 'onion_bridge_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $onionA = preg_replace('/[^a-z0-9.]/', '', strtolower(trim((string)($_POST['onion_a'] ?? ''))));
    $onionB = preg_replace('/[^a-z0-9.]/', '', strtolower(trim((string)($_POST['onion_b'] ?? ''))));
    if ($onionA !== '' && !preg_match('/^[a-z2-7]{16,56}\.onion$/', $onionA)) {
        echo json_encode(['error' => 'invalid onion_a']);
        exit;
    }
    if ($onionB !== '' && !preg_match('/^[a-z2-7]{16,56}\.onion$/', $onionB)) {
        echo json_encode(['error' => 'invalid onion_b']);
        exit;
    }
    panel_onion_a_set($pdo, $onionA);
    panel_onion_b_set($pdo, $onionB);
    $cmd = panel_bridge_onion_install_cmd($pdo);
    dash_audit($pdo, $dashUser, 'onion_bridge_config', 'A=' . ($onionA ?: '(cleared)') . ' B=' . ($onionB ?: '(none)'));
    echo json_encode(['ok' => 1, 'onion' => $cmd], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'onion_bridge_get') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    echo json_encode([
        'ok' => 1,
        'onion' => panel_bridge_onion_install_cmd($pdo),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ─── USER DOMAINS (личные script/payload + прокладка) ─────────────────────────

if (isset($_POST['action']) && $_POST['action'] === 'user_domain_list') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    $list = user_domain_list($pdo, $tg);
    $install = user_domain_bridge_install_cmd($pdo, $tg);
    echo json_encode([
        'ok' => 1,
        'domains' => $list,
        'script_host' => user_embed_host($pdo, $tg, ''),
        'payload_host' => user_payload_host($pdo, $tg, ''),
        'panel_payload_host' => panel_payload_host($pdo, $reqHost),
        'bridge_ips' => user_bridge_proxy_ips_get($pdo, $tg),
        'install' => $install,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_domain_add') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $domain = trim((string)($_POST['domain'] ?? ''));
    $kind = trim((string)($_POST['kind'] ?? 'embed'));
    echo json_encode(user_domain_add($pdo, $tg, $domain, $kind), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_domain_delete') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $id = (int)($_POST['id'] ?? 0);
    if (!$id) { echo json_encode(['error' => 'no id']); exit; }
    echo json_encode(user_domain_delete($pdo, $tg, $id), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_domain_set_kind') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $id = (int)($_POST['id'] ?? 0);
    $kind = trim((string)($_POST['kind'] ?? 'embed'));
    echo json_encode(user_domain_set_kind($pdo, $tg, $id, $kind), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_bridge_save') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $raw = (string)($_POST['bridge_proxy_ips'] ?? '');
    $ips = bot_parse_discovery_proxy_ips($raw);
    echo json_encode(user_bridge_proxy_ips_set($pdo, $tg, $ips), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_bridge_health') {
    header('Content-Type: application/json; charset=utf-8');
    $ip = bot_normalize_ip(trim((string)($_POST['ip'] ?? '')));
    $own = [];
    foreach (user_bridge_proxy_ips_get($pdo, (int)($dashUser['tg_id'] ?? 0)) as $saved) {
        $n = bot_normalize_ip((string)$saved);
        if ($n !== '') {
            $own[$n] = true;
        }
    }
    if (function_exists('dash_is_admin') && dash_is_admin($dashUser) && function_exists('panel_bridge_ips_get')) {
        foreach (panel_bridge_ips_get($pdo) as $saved) {
            $n = bot_normalize_ip((string)$saved);
            if ($n !== '') {
                $own[$n] = true;
            }
        }
    }
    if ($ip === '' || !isset($own[$ip]) || !cfmd_ip_is_public($ip)) {
        echo json_encode(['ip' => $ip, 'online' => false]);
        exit;
    }
    $urlHost = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6) ? ('[' . $ip . ']') : $ip;
    $url = 'http://' . $urlHost . '/cfmd-bridge-health';
    $ctx = stream_context_create(['http' => [
        'timeout' => 4,
        'ignore_errors' => true,
        'follow_location' => 0,
    ]]);
    $t0 = microtime(true);
    $body = @file_get_contents($url, false, $ctx);
    $ms = round((microtime(true) - $t0) * 1000);
    $code = 0;
    foreach (($http_response_header ?? []) as $h) {
        if (preg_match('/HTTP\/\S+\s+(\d+)/', $h, $m)) $code = (int)$m[1];
    }
    echo json_encode([
        'ip' => $ip,
        'online' => $code === 200,
        'ms' => (int)$ms,
        'code' => $code,
    ]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'user_bridge_delete_ip') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)($dashUser['tg_id'] ?? 0);
    $ip = trim((string)($_POST['ip'] ?? ''));
    $current = user_bridge_proxy_ips_get($pdo, $tg);
    $current = array_values(array_filter($current, fn($v) => $v !== $ip));
    echo json_encode(user_bridge_proxy_ips_set($pdo, $tg, $current), JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'stream_set_domains') {
    header('Content-Type: application/json; charset=utf-8');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $_POST['token'] ?? '');
    if (!$token) { echo json_encode(['error' => 'no token']); exit; }
    if (!dash_can_access_token($pdo, $dashUser, $token)) { dash_json_forbidden(); }
    $raw = $_POST['domain_ids'] ?? '[]';
    $ids = is_array($raw) ? $raw : (json_decode($raw, true) ?: []);
    $ids = array_values(array_unique(array_map('strval', (array)$ids)));
    stream_set_domain_ids($pdo, $token, $ids);
    dash_cache_flush();
    $saved = stream_get_domain_ids($pdo, $token);
    $reqHost = panel_domain_normalize((string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    echo json_encode([
        'ok' => 1,
        'domain_ids' => $saved,
        'payload_host' => panel_payload_host($pdo, $reqHost, $token),
        'embed_host' => panel_embed_host($pdo, $reqHost),
    ]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'stream_toggle') {
    header('Content-Type: application/json; charset=utf-8');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $_POST['token'] ?? '');
    $enabled = !empty($_POST['enabled']) ? 1 : 0;
    if (!$token) { echo json_encode(['error' => 'no token']); exit; }
    if (!dash_can_access_token($pdo, $dashUser, $token)) {
        dash_json_forbidden();
    }

    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }

    $chk = $pdo2->prepare("SELECT stream_path, label FROM files WHERE token = ? LIMIT 1");
    $chk->execute([$token]);
    $file = $chk->fetch(PDO::FETCH_ASSOC);
    if (!$file) { echo json_encode(['error' => 'not found']); exit; }

    $pdo2->prepare("UPDATE files SET stream_enabled = ? WHERE token = ?")->execute([$enabled, $token]);
    dash_cache_flush();
    $sp = sanitize_stream_path((string)($file['stream_path'] ?? ''));
    dash_audit($pdo, $dashUser, $enabled ? 'stream_enable' : 'stream_disable', ($sp ?: $token) . ' · ' . ($file['label'] ?? ''));
    echo json_encode(['ok' => 1, 'stream_enabled' => $enabled]);
    exit;
}
