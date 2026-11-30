<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── TEMPLATES API ────────────────────────────────────────────────────────────
if (isset($_GET['action']) && $_GET['action'] === 'templates') {
    header('Content-Type: application/json; charset=utf-8');
    $list = [];
    try {
        $tg = (int)$dashUser['tg_id'];
        if (dash_is_admin($dashUser)) {
            $list = $pdo->query("
                SELECT id, name, created_at, owner_tg_id,
                       CASE WHEN owner_tg_id IS NULL THEN 1 ELSE 0 END AS is_preset
                FROM templates
                ORDER BY is_preset DESC, id ASC
            ")->fetchAll(PDO::FETCH_ASSOC);
        } else {
            $stmt = $pdo->prepare("
                SELECT id, name, created_at, owner_tg_id,
                       CASE WHEN owner_tg_id IS NULL THEN 1 ELSE 0 END AS is_preset
                FROM templates
                WHERE owner_tg_id IS NULL OR owner_tg_id = ?
                ORDER BY is_preset DESC, id ASC
            ");
            $stmt->execute([$tg]);
            $list = $stmt->fetchAll(PDO::FETCH_ASSOC);
        }
        foreach ($list as &$row) {
            $row['id'] = (int)$row['id'];
            $row['is_preset'] = (int)$row['is_preset'];
            $row['owner_tg_id'] = $row['owner_tg_id'] !== null ? (int)$row['owner_tg_id'] : null;
            $row['mine'] = $row['owner_tg_id'] !== null && $row['owner_tg_id'] === $tg ? 1 : 0;
        }
        unset($row);
    } catch (Throwable $e) {
        $list = [];
    }
    echo json_encode(['templates' => $list], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'template_import_presets') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    $added = init_default_templates($pdo2, true);
    dash_audit($pdo2, $dashUser, 'template_import_presets', (string)$added);
    echo json_encode(['ok' => 1, 'added' => $added]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'template_refresh_presets') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    $updated = init_default_templates($pdo2, false);
    dash_audit($pdo2, $dashUser, 'template_refresh_presets', (string)$updated);
    echo json_encode(['ok' => 1, 'updated' => $updated]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'template_save') {
    header('Content-Type: application/json; charset=utf-8');
    dash_require_admin($dashUser);
    $id      = (int)($_POST['id'] ?? 0);
    $name    = trim($_POST['name'] ?? '');
    $content = $_POST['content'] ?? '';
    if (!$name || !$content) { echo json_encode(['error'=>'empty']); exit; }
    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    if ($id) {
        $pdo2->prepare("UPDATE templates SET name=?, content=? WHERE id=?")->execute([$name, $content, $id]);
    } else {
        $pdo2->prepare("INSERT INTO templates (name, content) VALUES (?,?)")->execute([$name, $content]);
        $id = (int)$pdo2->lastInsertId();
    }
    dash_audit($pdo2, $dashUser, 'template_save', $name);
    echo json_encode(['ok'=>1, 'id'=>$id]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'template_clone') {
    header('Content-Type: application/json; charset=utf-8');
    $sourceId = (int)($_POST['source_id'] ?? 0);
    $name = trim((string)($_POST['name'] ?? ''));
    if (!$sourceId) {
        echo json_encode(['error' => 'no source']);
        exit;
    }
    if ($name === '') {
        echo json_encode(['error' => 'empty name']);
        exit;
    }
    if (strlen($name) > 80) {
        echo json_encode(['error' => 'name too long']);
        exit;
    }
    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    if (!dash_can_use_template($pdo2, $dashUser, $sourceId)) {
        dash_json_forbidden();
    }
    $srcStmt = $pdo2->prepare("SELECT id, name, content FROM templates WHERE id = ? LIMIT 1");
    $srcStmt->execute([$sourceId]);
    $src = $srcStmt->fetch(PDO::FETCH_ASSOC);
    if (!$src) {
        echo json_encode(['error' => 'template not found']);
        exit;
    }
    $content = template_disk_content((string)$src['name']) ?: (string)$src['content'];
    if ($content === '') {
        echo json_encode(['error' => 'empty']);
        exit;
    }
    $owner = (int)$dashUser['tg_id'];
    $pdo2->prepare("INSERT INTO templates (name, content, owner_tg_id) VALUES (?,?,?)")
        ->execute([$name, $content, $owner]);
    $newId = (int)$pdo2->lastInsertId();
    dash_audit($pdo2, $dashUser, 'template_clone', $src['name'] . ' → ' . $name);
    echo json_encode([
        'ok' => 1,
        'id' => $newId,
        'name' => $name,
        'is_preset' => 0,
        'mine' => 1,
        'owner_tg_id' => $owner,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'template_delete') {
    header('Content-Type: application/json; charset=utf-8');
    $id = (int)($_POST['id'] ?? 0);
    if (!$id) { echo json_encode(['error'=>'no id']); exit; }
    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }
    $ownStmt = $pdo2->prepare("SELECT owner_tg_id, name FROM templates WHERE id=? LIMIT 1");
    $ownStmt->execute([$id]);
    $tpl = $ownStmt->fetch(PDO::FETCH_ASSOC);
    if (!$tpl) {
        echo json_encode(['error' => 'not found']);
        exit;
    }
    $owner = $tpl['owner_tg_id'];
    $isAdmin = dash_is_admin($dashUser);
    if (!$isAdmin) {
        if ($owner === null || $owner === '' || (int)$owner !== (int)$dashUser['tg_id']) {
            dash_json_forbidden();
        }
    }
    $pdo2->prepare("DELETE FROM templates WHERE id=?")->execute([$id]);
    $pdo2->prepare("UPDATE files SET template_id=NULL WHERE template_id=?")->execute([$id]);
    dash_audit($pdo2, $dashUser, 'template_delete', (string)($tpl['name'] ?? $id));
    echo json_encode(['ok'=>1]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'set_stream_path') {
    header('Content-Type: application/json; charset=utf-8');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $_POST['token'] ?? '');
    $path  = sanitize_stream_path((string)($_POST['stream_path'] ?? ''));
    if (!$token) { echo json_encode(['error'=>'no token']); exit; }
    if (!dash_can_access_token($pdo, $dashUser, $token)) {
        dash_json_forbidden();
    }

    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }

    $cur = $pdo2->prepare("SELECT file_path FROM files WHERE token = ? LIMIT 1");
    $cur->execute([$token]);
    $file = $cur->fetch(PDO::FETCH_ASSOC);
    if (!$file) { echo json_encode(['error' => 'not found']); exit; }

    if ($path) {
        $avail = function_exists('stream_path_available')
            ? stream_path_available($pdo2, $path, $token)
            : true;
        if (!$avail) {
            echo json_encode(['error' => 'path already used']); exit;
        }
        $dup = $pdo2->prepare("SELECT token FROM files WHERE stream_path = ? AND token != ? LIMIT 1");
        $dup->execute([$path, $token]);
        if ($dup->fetch()) {
            echo json_encode(['error' => 'path already used']); exit;
        }
    $pdo2->prepare("UPDATE files SET stream_path = ? WHERE token = ?")->execute([$path, $token]);
    } elseif (file_is_stub($file['file_path'] ?? '')) {
        $pdo2->prepare("DELETE FROM files WHERE token = ?")->execute([$token]);
    } else {
        $pdo2->prepare("UPDATE files SET stream_path = '' WHERE token = ?")->execute([$token]);
    }
    dash_cache_flush();
    dash_audit($pdo, $dashUser, $path ? 'stream_create' : 'stream_clear', $path ?: $token);
    echo json_encode(['ok' => 1, 'stream_path' => $path, 'token' => $token]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'stream_create_bare') {
    header('Content-Type: application/json; charset=utf-8');
    $path = sanitize_stream_path((string)($_POST['stream_path'] ?? ''));
    if ($path === '') { echo json_encode(['error' => 'no path']); exit; }

    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');
    try { init_stats_db($pdo2); } catch (Throwable $e) { cfmd_log('stats', 'init_stats_db failed', $e); }

    if (function_exists('stream_path_available') && !stream_path_available($pdo2, $path, '')) {
        echo json_encode(['error' => 'path already used']); exit;
    }
    $dup = $pdo2->prepare("SELECT token FROM files WHERE stream_path = ? LIMIT 1");
    $dup->execute([$path]);
    if ($dup->fetch()) {
        echo json_encode(['error' => 'path already used']); exit;
    }

    $token = bin2hex(random_bytes(20));
    $tg = (int)$dashUser['tg_id'];
    $pdo2->prepare("INSERT INTO files (token, tg_id, file_path, label, stream_path) VALUES (?,?,?,?,?)")
        ->execute([$token, $tg, '', $path, $path]);
    if (function_exists('files_ensure_defaults')) {
        files_ensure_defaults($pdo2, $token);
    }
    dash_cache_flush();
    dash_audit($pdo, $dashUser, 'stream_create_bare', $path);
    echo json_encode(['ok' => 1, 'stream_path' => $path, 'token' => $token, 'no_file' => 1]);
    exit;
}

if (isset($_POST['action']) && $_POST['action'] === 'stream_bot_mode') {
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

    $chk = $pdo2->prepare("SELECT tg_id, stream_path FROM files WHERE token = ? LIMIT 1");
    $chk->execute([$token]);
    $file = $chk->fetch(PDO::FETCH_ASSOC);
    if (!$file) { echo json_encode(['error' => 'not found']); exit; }

    $can = dash_is_admin($dashUser)
        || (function_exists('bot_subscription_active') && bot_subscription_active($pdo2, (int)$dashUser['tg_id'], false));
    if ($enabled && !$can) {
        echo json_encode(['ok' => 0, 'error' => 'no_bot_sub', 'bot_mode' => 0, 'can_use_bots' => 0]);
        exit;
    }

    $pdo2->prepare("UPDATE files SET bot_mode = ? WHERE token = ?")->execute([$enabled, $token]);
    dash_cache_flush();
    $sp = sanitize_stream_path((string)($file['stream_path'] ?? ''));
    dash_audit($pdo, $dashUser, $enabled ? 'stream_bot_on' : 'stream_bot_off', $sp ?: $token);
    echo json_encode(['ok' => 1, 'bot_mode' => $enabled, 'can_use_bots' => $can ? 1 : 0]);
    exit;
}
