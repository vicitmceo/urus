<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────

// Auto-generate subscription expiry notifications on each stats load
try { dash_notif_auto_sub_expiry($pdo); } catch (Throwable $e) {}

if (isset($_GET['action']) && $_GET['action'] === 'notif_list') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)$dashUser['tg_id'];
    $items = dash_notif_list($pdo, $tg, 50);
    $unread = dash_notif_unread_count($pdo, $tg);
    dash_json_send(['ok' => 1, 'unread' => $unread, 'items' => $items]);
}

if (isset($_GET['action']) && $_GET['action'] === 'notif_count') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)$dashUser['tg_id'];
    dash_json_send(['ok' => 1, 'unread' => dash_notif_unread_count($pdo, $tg)]);
}

if (isset($_POST['action']) && $_POST['action'] === 'notif_dismiss') {
    header('Content-Type: application/json; charset=utf-8');
    $id = (int)($_POST['id'] ?? 0);
    $tg = (int)$dashUser['tg_id'];
    if ($id > 0) {
        dash_notif_dismiss($pdo, $id, $tg);
    }
    dash_json_send(['ok' => 1, 'unread' => dash_notif_unread_count($pdo, $tg)]);
}

if (isset($_POST['action']) && $_POST['action'] === 'notif_dismiss_all') {
    header('Content-Type: application/json; charset=utf-8');
    $tg = (int)$dashUser['tg_id'];
    dash_notif_dismiss_all($pdo, $tg);
    dash_json_send(['ok' => 1, 'unread' => 0]);
}

if (isset($_POST['action']) && $_POST['action'] === 'notif_send' && dash_is_admin($dashUser)) {
    header('Content-Type: application/json; charset=utf-8');
    $targetTg = (int)($_POST['target_tg_id'] ?? 0);
    $kind = trim((string)($_POST['kind'] ?? 'info'));
    $title = trim((string)($_POST['title'] ?? ''));
    $body = trim((string)($_POST['body'] ?? ''));
    $color = trim((string)($_POST['color'] ?? ''));
    if ($title === '' && $body === '') {
        dash_json_send(['ok' => 0, 'error' => 'empty'], 400);
    }
    if (!in_array($kind, ['info', 'warning', 'urgent', 'success'], true)) {
        $kind = 'info';
    }
    $id = dash_notif_create($pdo, $targetTg, $kind, $title, $body, $color, (int)$dashUser['id']);
    dash_json_send(['ok' => 1, 'id' => $id]);
}
