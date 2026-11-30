<?php
/**
 * Self-hosted Telegram notify bots: long-poll getUpdates.
 * Один процесс. На Windows: php cron/notify_bots.php (не закрывай окно).
 *
 *   php cron/notify_bots.php
 *   systemd: deploy/notify-bots.service
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}

require_once dirname(__DIR__) . '/app/config.php';

$lockPath = dash_notify_lock_path();
$lock = fopen($lockPath, 'c+');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
    fwrite(STDERR, "notify_bots: already running\n");
    exit(0);
}
ftruncate($lock, 0);
fwrite($lock, (string)getmypid());
fflush($lock);

$pdo = open_stats_pdo(false);
init_dash_users_db($pdo);

$offsetFile = dirname(__DIR__) . '/storage/notify_bot_offsets.json';
$offsets = [];
if (is_file($offsetFile)) {
    $raw = json_decode((string)file_get_contents($offsetFile), true);
    if (is_array($raw)) {
        $offsets = $raw;
    }
}
$hooksCleared = [];
$deadUntil = [];
$lastLoad = 0;
$bots = [];

$saveOffsets = static function () use (&$offsets, $offsetFile): void {
    $dir = dirname($offsetFile);
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    @file_put_contents($offsetFile, json_encode($offsets, JSON_UNESCAPED_UNICODE), LOCK_EX);
};

$loadBots = static function () use ($pdo, &$bots, &$lastLoad): void {
    if ((time() - $lastLoad) < 5 && $bots) {
        return;
    }
    $lastLoad = time();
    init_dash_users_db($pdo);
    $rows = $pdo->query("SELECT id, notify_bot_token FROM dash_users WHERE notify_bot_token != ''")->fetchAll(PDO::FETCH_ASSOC) ?: [];
    $bots = [];
    $seen = [];
    foreach ($rows as $row) {
        $token = dash_sanitize_bot_token((string)($row['notify_bot_token'] ?? ''));
        if ($token === '') {
            continue;
        }
        $key = hash('sha256', $token);
        if (!empty($seen[$key])) {
            continue;
        }
        $seen[$key] = true;
        $bots[] = ['id' => (int)$row['id'], 'token' => $token, 'key' => $key];
    }
    $panelTok = dash_sanitize_bot_token((string)TELEGRAM_BOT_TOKEN);
    if ($panelTok !== '') {
        $pk = hash('sha256', $panelTok);
        if (empty($seen[$pk])) {
            $bots[] = ['id' => 0, 'token' => $panelTok, 'key' => $pk];
        }
    }
};

fwrite(STDOUT, "notify_bots: started pid=" . getmypid() . "\n");

while (true) {
    $loadBots();
    if (!$bots) {
        fwrite(STDOUT, "notify_bots: no tokens — sleep 5s\n");
        sleep(5);
        continue;
    }

    $now = time();
    foreach ($bots as $bot) {
        $key = $bot['key'];
        $token = $bot['token'];
        if (($deadUntil[$key] ?? 0) > $now) {
            continue;
        }
        if (empty($hooksCleared[$key])) {
            dash_telegram_api($token, 'deleteWebhook', ['drop_pending_updates' => false]);
            $hooksCleared[$key] = 1;
        }

        // Последовательный long-poll — стабильнее curl_multi на Windows
        $res = dash_telegram_api($token, 'getUpdates', [
            'offset' => (int)($offsets[$key] ?? 0),
            'limit' => 50,
            'timeout' => 25,
            'allowed_updates' => ['message'],
        ], 35);

        if ($res === null) {
            fwrite(STDOUT, "notify_bots: network null, sleep 2s\n");
            sleep(2);
            continue;
        }
        if (empty($res['ok'])) {
            $code = (int)($res['error_code'] ?? 0);
            $desc = (string)($res['description'] ?? '');
            fwrite(STDOUT, "notify_bots: err {$code} {$desc}\n");
            if ($code === 409 || stripos($desc, 'webhook') !== false) {
                dash_telegram_api($token, 'deleteWebhook', []);
                sleep(3);
            } elseif ($code === 401) {
                $deadUntil[$key] = time() + 300;
            } else {
                sleep(2);
            }
            continue;
        }

        $list = $res['result'] ?? [];
        if (!is_array($list) || !$list) {
            continue;
        }

        foreach ($list as $update) {
            if (!is_array($update)) {
                continue;
            }
            $uid = (int)($update['update_id'] ?? 0);
            if ($uid >= (int)($offsets[$key] ?? 0)) {
                $offsets[$key] = $uid + 1;
            }
            $text = (string)(($update['message']['text'] ?? '') ?: '');
            $chat = (string)(($update['message']['chat']['id'] ?? '') ?: '');
            fwrite(STDOUT, "notify_bots: got chat={$chat} text={$text}\n");
            dash_notify_handle_update($pdo, (int)$bot['id'], $token, $update);
        }
        $saveOffsets();
    }
}
