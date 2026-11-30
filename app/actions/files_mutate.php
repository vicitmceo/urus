<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}
// ─── DELETE FILE ──────────────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'delete') {
    header('Content-Type: application/json; charset=utf-8');
    $token = preg_replace('/[^A-Za-z0-9]/', '', $_POST['token'] ?? '');
    if (!$token) { echo json_encode(['error' => 'no token']); exit; }
    if (!dash_can_access_token($pdo, $dashUser, $token)) {
        dash_json_forbidden();
    }

    $pdo2 = open_stats_pdo();
    $pdo2->exec('PRAGMA journal_mode=WAL');

    $row = $pdo2->prepare("SELECT file_path, tg_id FROM files WHERE token=?");
    $row->execute([$token]);
    $file = $row->fetch(PDO::FETCH_ASSOC);
    if (!$file) { echo json_encode(['error' => 'not found']); exit; }

    if ($file && ($file['file_path'] ?? '') !== '') {
        payload_unlink_token_files($file['file_path'], $token);
    }

    $pdo2->prepare("DELETE FROM files WHERE token=?")->execute([$token]);
    $pdo2->prepare("DELETE FROM stats WHERE token=?")->execute([$token]);
    if (function_exists('stats_agg_purge_token')) {
        stats_agg_purge_token($pdo2, $token);
    }
    dash_cache_flush();
    dash_audit($pdo, $dashUser, 'file_delete', $token);
    echo json_encode(['ok' => 1]);
    exit;
}

// ─── STATS RESET ──────────────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'stats_reset') {
    header('Content-Type: application/json; charset=utf-8');
    $scope = (string)($_POST['scope'] ?? '');
    $token = preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['token'] ?? ''));
    $domainRaw = (string)($_POST['domain'] ?? '');
    $deleted = 0;

    if ($scope === 'token') {
        if ($token === '') {
            echo json_encode(['error' => 'no token']);
            exit;
        }
        if (!dash_can_access_token($pdo, $dashUser, $token)) {
            dash_json_forbidden();
        }
        $stmt = $pdo->prepare("DELETE FROM stats WHERE token = ?");
        $stmt->execute([$token]);
        $deleted = (int)$stmt->rowCount();
        if (function_exists('stats_agg_purge_token')) {
            stats_agg_purge_token($pdo, $token);
        }
        dash_audit($pdo, $dashUser, 'stats_reset_token', $token . ' · ' . $deleted);
    } elseif ($scope === 'mine') {
        $tokens = dash_user_tokens($pdo, $dashUser);
        if ($tokens === null) {
            // admin: all tokens owned by their tg_id (admin account files)
            $st = $pdo->prepare("SELECT token FROM files WHERE tg_id = ?");
            $st->execute([(int)$dashUser['tg_id']]);
            $tokens = $st->fetchAll(PDO::FETCH_COLUMN) ?: [];
        }
        if (!$tokens) {
            echo json_encode(['ok' => 1, 'deleted' => 0]);
            exit;
        }
        $ph = implode(',', array_fill(0, count($tokens), '?'));
        $stmt = $pdo->prepare("DELETE FROM stats WHERE token IN ({$ph})");
        $stmt->execute(array_values($tokens));
        $deleted = (int)$stmt->rowCount();
        if (function_exists('stats_agg_purge_tokens')) {
            stats_agg_purge_tokens($pdo, $tokens);
        }
        dash_audit($pdo, $dashUser, 'stats_reset_mine', (string)$deleted);
    } elseif ($scope === 'global') {
        dash_require_admin($dashUser);
        $deleted = (int)$pdo->exec("DELETE FROM stats");
        if (function_exists('stats_agg_purge_all')) {
            stats_agg_purge_all($pdo);
        }
        dash_audit($pdo, $dashUser, 'stats_reset_global', (string)$deleted);
    } elseif ($scope === 'domain') {
        $domainRaw = trim($domainRaw);
        if ($domainRaw === '') {
            echo json_encode(['error' => 'no domain']);
            exit;
        }
        // UI sends '(direct)' for empty/legacy rows; normalize() would strip parens → 'direct'
        $domainMatch = ($domainRaw === '(direct)')
            ? '(direct)'
            : normalize_stat_domain($domainRaw);
        if ($domainMatch === '') {
            echo json_encode(['error' => 'no domain']);
            exit;
        }
        $allowed = dash_user_tokens($pdo, $dashUser);
        if ($token !== '') {
            if (!dash_can_access_token($pdo, $dashUser, $token)) {
                dash_json_forbidden();
            }
            $allowed = [$token];
        }
        if ($allowed === null) {
            // admin all tokens
            if ($domainMatch === '(direct)') {
                $stmt = $pdo->prepare("DELETE FROM stats WHERE domain = '' OR domain = '(direct)'");
                $stmt->execute();
            } else {
                $stmt = $pdo->prepare("DELETE FROM stats WHERE domain = ?");
                $stmt->execute([$domainMatch]);
            }
        } else {
            if (!$allowed) {
                echo json_encode(['ok' => 1, 'deleted' => 0]);
                exit;
            }
            $ph = implode(',', array_fill(0, count($allowed), '?'));
            if ($domainMatch === '(direct)') {
                $stmt = $pdo->prepare("DELETE FROM stats WHERE token IN ({$ph}) AND (domain = '' OR domain = '(direct)')");
                $stmt->execute(array_values($allowed));
            } else {
                $stmt = $pdo->prepare("DELETE FROM stats WHERE token IN ({$ph}) AND domain = ?");
                $stmt->execute(array_merge(array_values($allowed), [$domainMatch]));
            }
        }
        $deleted = (int)$stmt->rowCount();
        // Do not stats_agg_unready() here: the ready flag going missing paints
        // the whole dashboard as zeros while stats_daily is still full.
        dash_audit($pdo, $dashUser, 'stats_reset_domain', $domainMatch . ' · ' . $deleted);
    } else {
        echo json_encode(['error' => 'bad scope']);
        exit;
    }

    dash_cache_flush();
    echo json_encode(['ok' => 1, 'deleted' => $deleted]);
    exit;
}

// ─── UPLOAD FILE ──────────────────────────────────────────────────────────────
if (isset($_POST['action']) && $_POST['action'] === 'upload') {
    header('Content-Type: application/json; charset=utf-8');
    @ini_set('max_execution_time', '600');
    @ini_set('max_input_time', '600');
    @set_time_limit(600);
    try {
        $isAdmin = dash_is_admin($dashUser);
        $tg_id = $isAdmin ? (int)($_POST['tg_id'] ?? 0) : (int)$dashUser['tg_id'];
        if ($tg_id <= 0) {
            $tg_id = 900000000 + max(1, (int)$dashUser['id']);
        }
    $label = trim($_POST['label'] ?? '');

    if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        $errCodes = [0=>'OK',1=>'too large (ini)',2=>'too large (form)',3=>'partial',4=>'no file',6=>'no tmp dir',7=>'write fail',8=>'extension'];
        $code = $_FILES['file']['error'] ?? -1;
            echo json_encode(['ok' => 0, 'error' => 'file error: ' . ($errCodes[$code] ?? $code)]);
            exit;
    }

    $replaceToken = preg_replace('/[^A-Za-z0-9]/', '', $_POST['replace_token'] ?? '');
    $existing = null;
    if ($replaceToken) {
        if (!dash_can_access_token($pdo, $dashUser, $replaceToken)) {
                echo json_encode(['ok' => 0, 'error' => 'forbidden']);
                exit;
        }
            $oldStmt = $pdo->prepare("SELECT token, tg_id, file_path, label, stream_path FROM files WHERE token = ? LIMIT 1");
        $oldStmt->execute([$replaceToken]);
        $existing = $oldStmt->fetch(PDO::FETCH_ASSOC);
        if (!$existing) {
                echo json_encode(['ok' => 0, 'error' => 'file not found']);
                exit;
        }
        $tg_id = (int)$existing['tg_id'];
    }

    $file = $_FILES['file'];
    $ext  = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, ['exe', 'dll', 'msi', 'ps1', 'zip', 'rar'], true)) {
            echo json_encode(['ok' => 0, 'error' => 'only exe/dll/msi/ps1/zip/rar allowed, got: ' . $ext]);
            exit;
        }
        $maxUpload = defined('MAX_PAYLOAD_UPLOAD') ? (int)MAX_PAYLOAD_UPLOAD : (50 * 1024 * 1024);
        if ($file['size'] > $maxUpload) {
            $maxMb = (int)round($maxUpload / 1024 / 1024);
            echo json_encode(['ok' => 0, 'error' => 'file too large (max ' . $maxMb . 'MB)']);
            exit;
        }

        $uploadDir = payload_join(CFMD_ROOT, 'storage/' . $tg_id);
        if (!is_dir($uploadDir) && !@mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
            echo json_encode(['ok' => 0, 'error' => 'cannot create dir: ' . $uploadDir]);
            exit;
    }

    $token = $replaceToken ?: bin2hex(random_bytes(20));
        $dest  = payload_join($uploadDir, $token . '.' . $ext);
    if (!$label) {
        $label = $replaceToken ? ($existing['label'] ?? $file['name']) : $file['name'];
    }

        if (!payload_install_upload($file['tmp_name'], $dest)) {
            echo json_encode(['ok' => 0, 'error' => 'failed to write payload: ' . $dest]);
            exit;
        }
        $dest = payload_db_path($dest);
        $archPw = in_array($ext, ['zip', 'rar'], true)
            ? substr(trim($_POST['archive_password'] ?? ''), 0, 128)
            : '';

    if ($replaceToken) {
            if (function_exists('payload_unlink_other_ext')) {
                payload_unlink_other_ext($dest, $token);
            }
            $oldPath = (string)($existing['file_path'] ?? '');
            if ($oldPath !== '' && !payload_same_path($oldPath, $dest) && is_file($oldPath)) {
            @unlink($oldPath);
        }
            try {
                $pdo->prepare("UPDATE files SET file_path = ?, label = ?, archive_password = ? WHERE token = ?")
                    ->execute([$dest, $label, $archPw, $token]);
            } catch (Throwable $e) {
                $pdo->prepare("UPDATE files SET file_path = ?, label = ? WHERE token = ?")
             ->execute([$dest, $label, $token]);
            }
            if (function_exists('dash_cache_flush')) {
                dash_cache_flush();
            }
        echo json_encode([
            'ok' => 1,
            'token' => $token,
            'label' => $label,
            'file_ext' => $ext,
                'file_size' => is_file($dest) ? (int)filesize($dest) : 0,
                'stream_path' => function_exists('sanitize_stream_path')
                    ? sanitize_stream_path((string)($existing['stream_path'] ?? ''))
                    : '',
            'replaced' => 1,
        ]);
        exit;
    }

        try {
            $pdo->prepare("INSERT INTO files (token, tg_id, file_path, label, archive_password) VALUES (?,?,?,?,?)")
                ->execute([$token, $tg_id, $dest, $label, $archPw]);
        } catch (Throwable $e) {
            $pdo->prepare("INSERT INTO files (token, tg_id, file_path, label) VALUES (?,?,?,?)")
         ->execute([$token, $tg_id, $dest, $label]);
        }
        if (function_exists('files_ensure_defaults')) {
            files_ensure_defaults($pdo, $token);
        }
        if (function_exists('dash_cache_flush')) {
            dash_cache_flush();
        }
        echo json_encode([
            'ok' => 1,
            'token' => $token,
            'label' => $label,
            'file_ext' => $ext,
            'has_password' => $archPw !== '',
            'tg_id' => $tg_id,
        ]);
        exit;
    } catch (Throwable $e) {
        cfmd_log('upload', 'failed', $e);
        echo json_encode(['ok' => 0, 'error' => 'upload']);
    exit;
    }
}
