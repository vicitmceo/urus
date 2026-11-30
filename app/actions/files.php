<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── FILES TAB DATA ───────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'files') {
    header('Content-Type: application/json; charset=utf-8');
    try {

    $filesSql = "
        SELECT f.token, f.tg_id, f.file_path, f.label, f.stream_path, f.template_id,
               f.template_id_windows, f.template_id_macos, f.template_id_linux,
               f.pastebin_url_raw, f.pastebin_loader_raw, f.template_theme,
               COALESCE(f.domain_ids, '[]') AS domain_ids,
               t.name AS template_name,
               COALESCE(f.stream_enabled, 1) AS stream_enabled,
               s.expires_at,
               CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active
        FROM files f
        LEFT JOIN subscriptions s ON s.tg_id = f.tg_id
        LEFT JOIN templates t ON t.id = f.template_id
    ";
    $filesParams = [];
    $fileWheres = ["TRIM(COALESCE(f.file_path,'')) != ''"];
    if (!dash_is_admin($dashUser)) {
        $fileWheres[] = "f.tg_id = ?";
        $filesParams[] = (int)$dashUser['tg_id'];
    }
    $filesSql .= " WHERE " . implode(' AND ', $fileWheres);
    $filesSql .= sql_files_order('f');
    $fStmt = $pdo->prepare($filesSql);
    $fStmt->execute($filesParams);
    $files = $fStmt->fetchAll(PDO::FETCH_ASSOC);

    $statMap = stats_agg_by_tokens($pdo, array_column($files, 'token'));
    foreach ($files as &$f) {
        $st = $statMap[(string)$f['token']] ?? [];
        $f['views']    = (int)($st['views']    ?? 0);
        $f['copies']   = (int)($st['copies']   ?? 0);
        $f['executes'] = (int)($st['executes'] ?? 0);
        $f['file_size'] = payload_file_ready($f['file_path'] ?? '') ? filesize($f['file_path']) : 0;
        $f['file_exists'] = payload_file_ready($f['file_path'] ?? '') ? 1 : 0;
        // Не отдаём реальный путь
        $f['file_name'] = basename($f['file_path']);
        $f['file_ext'] = strtolower(pathinfo($f['file_path'], PATHINFO_EXTENSION));
        $f['stream_path'] = sanitize_stream_path((string)($f['stream_path'] ?? ''));
        $f['pastebin_url_raw'] = normalize_pastebin_raw_url((string)($f['pastebin_url_raw'] ?? ''));
        $f['pastebin_loader_raw'] = normalize_pastebin_raw_url((string)($f['pastebin_loader_raw'] ?? ''));
        $domRaw = $f['domain_ids'] ?? '[]';
        $f['domain_ids'] = is_array($decoded = json_decode((string)$domRaw, true)) ? $decoded : [];
        $reqHost = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
        $embedHost = stream_embed_host($f['domain_ids'], $reqHost, $pdo, (string)($f['token'] ?? ''));
        $f['embed_host'] = $embedHost;
        $f['payload_host'] = stream_payload_host($f['domain_ids'], $reqHost, $pdo, (string)($f['token'] ?? ''));
        $f['api_url'] = stream_api_public_url($f['stream_path'], $f['token'], $embedHost);
        $f['embed_src'] = embed_script_src($f['stream_path'], $f['token'], $f['pastebin_loader_raw'], $f['pastebin_url_raw'], $embedHost);
        $tplName = (string)($f['template_name'] ?? '');
        $f['template_id'] = $f['template_id'] !== null && $f['template_id'] !== '' ? (int)$f['template_id'] : null;
        $f['template_id_windows'] = !empty($f['template_id_windows']) ? (int)$f['template_id_windows'] : null;
        $f['template_id_macos'] = !empty($f['template_id_macos']) ? (int)$f['template_id_macos'] : null;
        $f['template_id_linux'] = !empty($f['template_id_linux']) ? (int)$f['template_id_linux'] : null;
        $f['template_name'] = $tplName;
        $f['theme'] = resolve_template_theme($f['template_theme'] ?? '', $tplName);
        unset($f['template_theme']);
        unset($f['file_path']);
    }
    unset($f);

    $users = dash_is_admin($dashUser) ? dash_admin_user_rows($pdo) : [];

    $mySub = $pdo->prepare("SELECT expires_at, CASE WHEN expires_at > datetime('now') THEN 1 ELSE 0 END as active FROM subscriptions WHERE tg_id = ?");
    $mySub->execute([(int)$dashUser['tg_id']]);
    $subscription = $mySub->fetch(PDO::FETCH_ASSOC) ?: ['expires_at' => null, 'active' => 0];

    dash_json_send([
        'files' => $files,
        'users' => $users,
        'subscription' => $subscription,
        'me' => [
            'username' => $dashUser['username'],
            'role'     => $dashUser['role'],
            'tg_id'    => (int)$dashUser['tg_id'],
        ],
    ]);
    } catch (Throwable $e) {
        cfmd_log('stats', 'files list failed', $e);
        dash_json_send(['error' => 'internal', 'files' => []], 500);
    }
}
