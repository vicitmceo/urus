<?php
/**
 * Download & merge bot IP lists:
 *   - https://github.com/AnTheMaker/GoodBots (all.ips)
 *   - https://github.com/sefinek/trusted-ips-whitelist (crawlers, AI, monitoring)
 *
 * Run manually or via cron (e.g. daily):
 *   php update_botlists.php
 */

$isCli = PHP_SAPI === 'cli';
if (!$isCli) {
    header('Content-Type: text/plain; charset=utf-8');
}

$sources = [
    'GoodBots'              => 'https://raw.githubusercontent.com/AnTheMaker/GoodBots/main/all.ips',
    'sefinek_crawlers'      => 'https://raw.githubusercontent.com/sefinek/trusted-ips-whitelist/main/lists/all-crawlers-ips.txt',
    'sefinek_ai'            => 'https://raw.githubusercontent.com/sefinek/trusted-ips-whitelist/main/lists/all-ai-ips.txt',
    'sefinek_monitoring'    => 'https://raw.githubusercontent.com/sefinek/trusted-ips-whitelist/main/lists/all-monitoring-ips.txt',
];

$all = [];
foreach ($sources as $name => $url) {
    echo "Fetching {$name}...\n";
    $body = cloak_fetch_url($url);
    if ($body === false || $body === '') {
        echo "  FAILED: {$url}\n";
        continue;
    }
    $added = 0;
    foreach (preg_split('/\r\n|\n|\r/', $body) as $line) {
        $line = trim($line);
        if ($line === '' || $line[0] === '#') {
            continue;
        }
        if (cloak_is_private_entry($line)) {
            continue;
        }
        if (!isset($all[$line])) {
            $all[$line] = true;
            $added++;
        }
    }
    echo "  OK (+{$added}, total " . count($all) . ")\n";
}

if (!$all) {
    echo "ERROR: no entries downloaded.\n";
    exit(1);
}

$dir = __DIR__ . '/botlists';
if (!is_dir($dir)) {
    mkdir($dir, 0755, true);
}

ksort($all);
$out = implode("\n", array_keys($all)) . "\n";
file_put_contents($dir . '/merged.txt', $out);
file_put_contents($dir . '/updated_at.txt', gmdate('c') . "\n");

echo "Written " . count($all) . " unique entries to botlists/merged.txt\n";

function cloak_is_private_entry(string $line): bool {
    $skipCidrs = [
        '0.0.0.0/8', '10.0.0.0/8', '127.0.0.0/8', '169.254.0.0/16',
        '172.16.0.0/12', '192.168.0.0/16', '224.0.0.0/4', '240.0.0.0/4',
    ];
    if (in_array($line, $skipCidrs, true)) {
        return true;
    }
    if (strpos($line, '/') === false) {
        return filter_var($line, FILTER_VALIDATE_IP)
            && !filter_var($line, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    }
    return false;
}

function cloak_fetch_url(string $url) {
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT        => 120,
            CURLOPT_USERAGENT      => 'cfmd-botlist-updater/1.0',
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $body = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($body !== false && $code >= 200 && $code < 300) {
            return $body;
        }
    }

    $curlBin = PHP_OS_FAMILY === 'Windows' ? 'curl.exe' : 'curl';
    $tmp = tempnam(sys_get_temp_dir(), 'bl');
    if ($tmp) {
        $cmd = $curlBin . ' -fsSL ' . escapeshellarg($url) . ' -o ' . escapeshellarg($tmp);
        exec($cmd, $unused, $code);
        if ($code === 0 && is_file($tmp)) {
            $body = file_get_contents($tmp);
            @unlink($tmp);
            if ($body !== false && $body !== '') {
                return $body;
            }
        }
        @unlink($tmp);
    }

    $ctx = stream_context_create([
        'http' => ['timeout' => 120, 'user_agent' => 'cfmd-botlist-updater/1.0'],
        'ssl'  => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $body = @file_get_contents($url, false, $ctx);
    return ($body !== false && $body !== '') ? $body : false;
}
