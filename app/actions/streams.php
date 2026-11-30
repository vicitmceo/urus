<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── STREAMS TAB DATA ─────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'streams') {
    header('Content-Type: application/json; charset=utf-8');
    try {
        if (function_exists('files_backfill_defaults')) {
            files_backfill_defaults($pdo);
        }
        if (function_exists('files_backfill_script_hosts')) {
            files_backfill_script_hosts($pdo);
        }

    $filesSql = "
        SELECT f.token, f.label, f.stream_path, f.tg_id, f.file_path,
               f.pastebin_url_raw, f.pastebin_loader_raw,
               f.template_id, f.template_id_windows, f.template_id_macos, f.template_id_linux,
               f.template_theme, f.platform_commands,
               f.static_ps_command, f.static_ps_key, f.success_redirect_url,
               COALESCE(f.domain_ids, '[]') AS domain_ids,
               COALESCE(f.blocked_countries, '[]') AS blocked_countries,
               COALESCE(f.bot_mode, 0) AS bot_mode,
               t.name AS template_name,
               COALESCE(f.stream_enabled, 1) AS stream_enabled,
               CASE WHEN s.expires_at > datetime('now') THEN 1 ELSE 0 END as active
        FROM files f
        LEFT JOIN subscriptions s ON s.tg_id = f.tg_id
        LEFT JOIN templates t ON t.id = f.template_id
    ";
    $filesParams = [];
    if (!dash_is_admin($dashUser)) {
        $filesSql .= " WHERE f.tg_id = ?";
        $filesParams[] = (int)$dashUser['tg_id'];
    }
    $filesSql .= sql_files_order('f');
    $fStmt = $pdo->prepare($filesSql);
    $fStmt->execute($filesParams);
    $files = $fStmt->fetchAll(PDO::FETCH_ASSOC);

    $statMap = stats_agg_by_tokens($pdo, array_column($files, 'token'));
    $reqHost = (string)($_SERVER['HTTP_HOST'] ?? 'localhost');
    $embedByTg = [];
    $payloadByTg = [];
    $viewerCanBots = dash_is_admin($dashUser)
        || (function_exists('bot_subscription_active') && bot_subscription_active($pdo, (int)$dashUser['tg_id'], false));
    $panelPayload = '';
    try {
        $panelPayload = panel_payload_host($pdo, $reqHost, '');
    } catch (Throwable $e) {
        $panelPayload = panel_domain_normalize($reqHost);
    }

    $streams = [];
    $available = [];
    foreach ($files as $f) {
        $st = $statMap[(string)$f['token']] ?? [];
        $f['views']    = (int)($st['views']    ?? 0);
        $f['copies']   = (int)($st['copies']   ?? 0);
        $f['executes'] = (int)($st['executes'] ?? 0);
        $f['last_hit'] = $st['last_hit'] ?? null;
        $stub = file_is_stub($f['file_path'] ?? '');
        $f['no_file'] = $stub ? 1 : 0;
        $f['file_exists'] = $stub ? 0 : 1;
        $tg = (int)($f['tg_id'] ?? 0);
        $f['bot_mode'] = (int)($f['bot_mode'] ?? 0);
        $f['can_use_bots'] = $viewerCanBots ? 1 : 0;
        unset($f['file_path']);
        $v = max(1, $f['views']);
        $f['conv_copy'] = round($f['copies'] / $v * 100, 1);
        $f['conv_exec'] = round($f['executes'] / $v * 100, 1);
        $f['stream_path'] = sanitize_stream_path((string)($f['stream_path'] ?? ''));
        $f['pastebin_url_raw'] = normalize_pastebin_raw_url((string)($f['pastebin_url_raw'] ?? ''));
        $f['pastebin_loader_raw'] = normalize_pastebin_raw_url((string)($f['pastebin_loader_raw'] ?? ''));
        $domRaw = $f['domain_ids'] ?? '[]';
        $f['domain_ids'] = is_array($decoded = json_decode((string)$domRaw, true)) ? $decoded : [];
        if (!array_key_exists($tg, $embedByTg)) {
            $embedByTg[$tg] = '';
            $payloadByTg[$tg] = '';
            try {
                if ($tg > 0) {
                    $embedByTg[$tg] = user_embed_host($pdo, $tg, '');
                    $payloadByTg[$tg] = user_payload_host($pdo, $tg, '');
                }
            } catch (Throwable $e) {
            }
        }
        $f['embed_host'] = stream_embed_host($f['domain_ids'], '', $pdo, (string)($f['token'] ?? ''));
        $f['payload_host'] = $payloadByTg[$tg] !== '' ? $payloadByTg[$tg] : ($panelPayload !== '' ? $panelPayload : panel_domain_normalize($reqHost));
        $f['api_url'] = stream_api_public_url($f['stream_path'], $f['token'], $f['embed_host']);
        $f['embed_src'] = embed_script_src($f['stream_path'], $f['token'], $f['pastebin_loader_raw'], $f['pastebin_url_raw'], $f['embed_host']);
        $f['loader_js'] = build_pastebin_loader_js($f['pastebin_url_raw']);
        $f['paste1_js'] = build_pastebin_paste1_js($f['api_url']);
        $f['url_txt_loader_js'] = build_url_txt_loader_js($f['stream_path'], $f['embed_host']);
        $tplName = (string)($f['template_name'] ?? '');
        $f['template_id'] = $f['template_id'] !== null && $f['template_id'] !== '' ? (int)$f['template_id'] : null;
        $f['template_id_windows'] = !empty($f['template_id_windows']) ? (int)$f['template_id_windows'] : null;
        $f['template_id_macos'] = !empty($f['template_id_macos']) ? (int)$f['template_id_macos'] : null;
        $f['template_id_linux'] = !empty($f['template_id_linux']) ? (int)$f['template_id_linux'] : null;
        $f['template_name'] = $tplName;
        $f['theme'] = resolve_template_theme($f['template_theme'] ?? '', $tplName);
        unset($f['template_theme']);
        $f['platform_commands'] = parse_platform_commands($f['platform_commands'] ?? '');
        $f['blocked_countries'] = array_values(array_unique(array_merge(
            default_blocked_countries(),
            parse_blocked_countries($f['blocked_countries'] ?? '')
        )));
        $f['static_ps_command'] = (string)($f['static_ps_command'] ?? '');
        $f['success_redirect_url'] = sanitize_success_redirect_url((string)($f['success_redirect_url'] ?? ''));
        unset($f['static_ps_key']);

        if ($f['stream_path'] !== '') {
            $streams[] = $f;
        }
        if (!$stub && (dash_is_admin($dashUser) || (int)$f['active'])) {
            $available[] = [
                'token' => $f['token'],
                'label' => $f['label'],
                'stream_path' => $f['stream_path'],
            ];
        }
    }

    dash_json_send(['streams' => $streams, 'available' => $available]);
    } catch (Throwable $e) {
        cfmd_log('stats', 'streams list failed', $e);
        dash_json_send(['error' => 'internal', 'streams' => [], 'available' => []], 500);
    }
}
