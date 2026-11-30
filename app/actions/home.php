<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── HOME TAB (без скана stats) ───────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'home') {
    header('Content-Type: application/json; charset=utf-8');
    try {
        $tg = (int)$dashUser['tg_id'];
        $admin = dash_is_admin($dashUser);
        if ($admin) {
            $streams = (int)$pdo->query("SELECT COUNT(*) FROM files WHERE TRIM(COALESCE(stream_path,'')) != ''")->fetchColumn();
            $pending = (int)$pdo->query("SELECT COUNT(*) FROM files WHERE TRIM(COALESCE(file_path,'')) != '' AND TRIM(COALESCE(stream_path,'')) = ''")->fetchColumn();
        } else {
            $st = $pdo->prepare("SELECT COUNT(*) FROM files WHERE tg_id = ? AND TRIM(COALESCE(stream_path,'')) != ''");
            $st->execute([$tg]);
            $streams = (int)$st->fetchColumn();
            $st = $pdo->prepare("SELECT COUNT(*) FROM files WHERE tg_id = ? AND TRIM(COALESCE(file_path,'')) != '' AND TRIM(COALESCE(stream_path,'')) = ''");
            $st->execute([$tg]);
            $pending = (int)$st->fetchColumn();
        }
        dash_json_send(['ok' => 1, 'stream_count' => $streams, 'pending_count' => $pending]);
    } catch (Throwable $e) {
        cfmd_log('stats', 'home counts failed', $e);
        dash_json_send(['ok' => 0, 'stream_count' => 0, 'pending_count' => 0], 500);
    }
}
