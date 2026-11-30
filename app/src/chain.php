<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}

function chain_cfg_defaults(): array {
    return [
        'on' => 0,
        'rpc' => 'https://1rpc.io/matic',
        'contract' => '',
        'inner' => '',
        'fn' => 'get()',
        'selector' => '0x6d4ce63c',
        'wrap' => '',
    ];
}

function chain_cfg(PDO $pdo): array {
    $cfg = chain_cfg_defaults();
    if (!function_exists('dash_meta_get')) {
        return $cfg;
    }
    $raw = dash_meta_get($pdo, 'chain_domain');
    $j = $raw !== '' ? json_decode($raw, true) : null;
    if (is_array($j)) {
        if (isset($j['on'])) {
            $cfg['on'] = (int)$j['on'] ? 1 : 0;
        }
        if (!empty($j['rpc'])) {
            $cfg['rpc'] = trim((string)$j['rpc']);
        }
        if (isset($j['contract'])) {
            $cfg['contract'] = strtolower(trim((string)$j['contract']));
        }
        if (isset($j['inner'])) {
            $in = strtolower(trim((string)$j['inner']));
            if ($in === '' || preg_match('/^0x[a-f0-9]{40}$/', $in)) {
                $cfg['inner'] = $in;
            }
        }
        if (!empty($j['fn'])) {
            $cfg['fn'] = trim((string)$j['fn']);
        }
        if (!empty($j['selector'])) {
            $cfg['selector'] = strtolower(trim((string)$j['selector']));
        }
        if (!empty($j['wrap']) && preg_match('/^[a-f0-9]{16,64}$/i', (string)$j['wrap'])) {
            $cfg['wrap'] = strtolower((string)$j['wrap']);
        }
    }
    if ($cfg['selector'] === '') {
        $cfg['selector'] = chain_selector($cfg['fn']);
    }
    return $cfg;
}

function chain_cfg_save(PDO $pdo, array $in): array {
    $cfg = chain_cfg_defaults();
    $cfg['on'] = !empty($in['on']) ? 1 : 0;
    $rpc = trim((string)($in['rpc'] ?? ''));
    if ($rpc !== '' && preg_match('#^https://[a-z0-9.-]+#i', $rpc)) {
        $cfg['rpc'] = rtrim($rpc, '/');
    }
    $c = strtolower(trim((string)($in['contract'] ?? '')));
    if ($c !== '' && !preg_match('/^0x[a-f0-9]{40}$/', $c)) {
        return ['error' => 'bad contract'];
    }
    $cfg['contract'] = $c;
    $inner = strtolower(trim((string)($in['inner'] ?? '')));
    if ($inner !== '' && !preg_match('/^0x[a-f0-9]{40}$/', $inner)) {
        return ['error' => 'bad inner'];
    }
    $cfg['inner'] = $inner;
    $fn = trim((string)($in['fn'] ?? 'get()'));
    if (!preg_match('/^[a-zA-Z_][a-zA-Z0-9_]*\(\)$/', $fn)) {
        $fn = 'get()';
    }
    $cfg['fn'] = $fn;
    $sel = strtolower(trim((string)($in['selector'] ?? '')));
    if ($sel !== '' && preg_match('/^0x[a-f0-9]{8}$/', $sel)) {
        $cfg['selector'] = $sel;
    } else {
        $cfg['selector'] = chain_selector($fn);
    }
    $prev = [];
    if (function_exists('dash_meta_get')) {
        $old = json_decode(dash_meta_get($pdo, 'chain_domain'), true);
        if (is_array($old)) {
            $prev = $old;
        }
    }
    $wrap = strtolower(trim((string)($prev['wrap'] ?? '')));
    if ($wrap === '' || !preg_match('/^[a-f0-9]{32}$/', $wrap)) {
        $wrap = bin2hex(random_bytes(16));
    }
    $cfg['wrap'] = $wrap;
    dash_meta_set($pdo, 'chain_domain', json_encode($cfg, JSON_UNESCAPED_SLASHES));
    return ['ok' => 1, 'cfg' => $cfg];
}

function chain_addr_ok(string $a): bool {
    return (bool)preg_match('/^0x[a-f0-9]{40}$/', strtolower(trim($a)));
}

/** Merge per-build contract fields onto the global chain snapshot. */
function chain_apply_build(array $base, array $ov): array {
    $cfg = $base;
    if ($ov === []) {
        return $cfg;
    }
    if (array_key_exists('on', $ov)) {
        $cfg['on'] = !empty($ov['on']) ? 1 : 0;
    }
    if (array_key_exists('contract', $ov)) {
        $c = strtolower(trim((string)$ov['contract']));
        if ($c === '') {
            $cfg['contract'] = '';
        } elseif (preg_match('/^0x[a-f0-9]{40}$/', $c)) {
            $cfg['contract'] = $c;
        } else {
            $cfg['_error'] = 'bad_contract';
            return $cfg;
        }
    }
    if (array_key_exists('inner', $ov)) {
        $inner = strtolower(trim((string)$ov['inner']));
        if ($inner === '') {
            $cfg['inner'] = '';
        } elseif (preg_match('/^0x[a-f0-9]{40}$/', $inner)) {
            $cfg['inner'] = $inner;
        } else {
            $cfg['_error'] = 'bad_inner';
            return $cfg;
        }
    }
    if (!empty($cfg['on']) && !preg_match('/^0x[a-f0-9]{40}$/', (string)($cfg['contract'] ?? ''))) {
        $cfg['_error'] = 'no_contract';
    }
    return $cfg;
}

function chain_selector(string $sig): string {
    $sig = strtolower(trim($sig));
    $map = [
        'get()' => '0x6d4ce63c',
        'owner()' => '0x8da5cb5b',
    ];
    return $map[$sig] ?? '0x6d4ce63c';
}

function chain_request_front(): string {
    $h = trim((string)($_SERVER['HTTP_X_WL_FRONT'] ?? ''));
    if ($h === '' || strlen($h) > 280) {
        return '';
    }
    if (!preg_match('#^https?://[a-z0-9.-]+(?::\d+)?/[-a-zA-Z0-9./_%?&=]*$#i', $h)) {
        return '';
    }
    return $h;
}

function chain_front_qs(string $front, array $params): string {
    $q = http_build_query($params);
    if ($q === '') {
        return $front;
    }
    return $front . (strpos($front, '?') !== false ? '&' : '?') . $q;
}

function chain_imul32(int $a, int $b): int {
    $a &= 0xffffffff;
    $b &= 0xffffffff;
    $c = ($a & 0xffff) * ($b & 0xffff);
    $d = ((($a & 0xffff) * ($b >> 16) + ($a >> 16) * ($b & 0xffff)) << 16);
    return ($c + $d) & 0xffffffff;
}

function chain_derive_key(string $addr, string $salt = ''): array {
    $a = strtolower(preg_replace('/^0x/', '', $addr) ?? '');
    $z = $salt;
    if (!preg_match('/^[a-f0-9]{40}$/', $a)) {
        return [];
    }
    $o = [];
    $s = 2166136261;
    $m = $a . '89' . $z;
    $ml = strlen($m);
    $t = [0x6d, 0x4c, 0xe6, 0x3c];
    for ($i = 0; $i < 16; $i++) {
        $c = ord($m[$i % $ml]);
        $b = (int)hexdec(substr($a, ($i * 2) % 40, 2));
        $s = chain_imul32($s ^ $b ^ $c ^ $t[$i & 3], 16777619);
        $o[] = ($s >> (($i & 3) * 8)) & 255;
    }
    for ($i = 0; $i < 16; $i++) {
        $cz = $z !== '' ? ord($z[$i % strlen($z)]) : 57;
        $s = chain_imul32($s ^ $o[$i] ^ $cz, 2246822519);
        $o[$i] ^= ($s >> 16) & 255;
    }
    return $o;
}

function chain_hex_int(string $s): int {
    $s = strtolower(trim($s));
    if (str_starts_with($s, '0x')) {
        $s = substr($s, 2);
    }
    if ($s === '' || !ctype_xdigit($s)) {
        return 0;
    }
    if (strlen($s) > 14) {
        $s = substr($s, -14);
    }
    return (int)hexdec($s);
}

function chain_proof_hex(string $addr, string $parentHash, int $ts, string $path): string {
    $sd = chain_seed_hex($addr, $parentHash, $ts);
    $k = chain_derive_key($addr, $sd . strtolower($path));
    $h = '';
    foreach ($k as $x) {
        $h .= sprintf('%02x', $x);
    }
    return $h;
}

function chain_http_json(string $url, array $body, int $timeout = 2): ?array {
    $payload = json_encode($body, JSON_UNESCAPED_SLASHES);
    if (!is_string($payload) || $payload === '') {
        return null;
    }
    $timeout = $timeout < 1 ? 1 : ($timeout > 15 ? 15 : $timeout);
    $raw = '';
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        if ($ch !== false) {
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                CURLOPT_POSTFIELDS => $payload,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => $timeout,
                CURLOPT_CONNECTTIMEOUT => $timeout,
            ]);
            $out = curl_exec($ch);
            curl_close($ch);
            if (is_string($out)) {
                $raw = $out;
            }
        }
    }
    if ($raw === '') {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\n",
                'content' => $payload,
                'timeout' => $timeout,
                'ignore_errors' => true,
            ],
        ]);
        $out = @file_get_contents($url, false, $ctx);
        if (is_string($out)) {
            $raw = $out;
        }
    }
    if ($raw === '') {
        return null;
    }
    $j = json_decode($raw, true);
    return is_array($j) ? $j : null;
}

function chain_rpc_list(array $cfg): array {
    $out = [];
    foreach ([
        $cfg['rpc'] ?? '',
        'https://1rpc.io/matic',
        'https://polygon-bor-rpc.publicnode.com',
        'https://polygon.drpc.org',
        'https://polygon-rpc.com',
        'https://rpc.ankr.com/polygon',
        'https://polygon.llamarpc.com',
    ] as $u) {
        $u = rtrim(trim((string)$u), '/');
        if ($u !== '' && preg_match('#^https://[a-z0-9.-]+#i', $u) && !in_array($u, $out, true)) {
            $out[] = $u;
        }
    }
    return $out;
}

function chain_latest_block(array $rpcs): ?array {
    static $hit = null;
    static $at = 0;
    if (is_array($hit) && (time() - $at) < 4) {
        return $hit;
    }
    foreach ($rpcs as $u) {
        $j = chain_http_json((string)$u, [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'eth_getBlockByNumber',
            'params' => ['latest', false],
        ]);
        $b = is_array($j) ? ($j['result'] ?? null) : null;
        if (is_array($b) && !empty($b['parentHash']) && !empty($b['timestamp'])) {
            $hit = $b;
            $at = time();
            return $b;
        }
    }
    return is_array($hit) ? $hit : null;
}

function chain_gate_required(PDO $pdo): bool {
    $cfg = chain_cfg($pdo);
    return !empty($cfg['on']) && (bool)preg_match('/^0x[a-f0-9]{40}$/', (string)($cfg['contract'] ?? ''));
}

function chain_blocks_cache_file(): string {
    return sys_get_temp_dir() . '/cfmd-chain-blocks.json';
}

function chain_rpc_race(array $rpcs, array $body, int $timeout = 1): ?array {
    $payload = json_encode($body, JSON_UNESCAPED_SLASHES);
    if (!is_string($payload) || $payload === '' || $rpcs === []) {
        return null;
    }
    $timeout = $timeout < 1 ? 1 : ($timeout > 4 ? 4 : $timeout);
    if (!function_exists('curl_multi_init')) {
        foreach ($rpcs as $u) {
            $j = chain_http_json((string)$u, $body, $timeout);
            $b = is_array($j) ? ($j['result'] ?? null) : null;
            if (is_array($b) && !empty($b['parentHash']) && !empty($b['timestamp'])) {
                return [(string)$u, $b];
            }
        }
        return null;
    }
    $mh = curl_multi_init();
    $handles = [];
    foreach ($rpcs as $u) {
        $ch = curl_init((string)$u);
        if ($ch === false) {
            continue;
        }
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_POSTFIELDS => $payload,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_CONNECTTIMEOUT => $timeout,
        ]);
        curl_multi_add_handle($mh, $ch);
        $handles[spl_object_id($ch)] = [$ch, (string)$u];
    }
    $running = null;
    $found = null;
    do {
        $status = curl_multi_exec($mh, $running);
        while ($info = curl_multi_info_read($mh)) {
            $ch = $info['handle'] ?? null;
            if (!is_object($ch)) {
                continue;
            }
            $id = spl_object_id($ch);
            $u = $handles[$id][1] ?? '';
            $raw = curl_multi_getcontent($ch);
            $j = is_string($raw) ? json_decode($raw, true) : null;
            $b = is_array($j) ? ($j['result'] ?? null) : null;
            if ($found === null && $u !== '' && is_array($b) && !empty($b['parentHash']) && !empty($b['timestamp'])) {
                $found = [$u, $b];
            }
        }
        if ($found !== null) {
            break;
        }
        if ($running) {
            curl_multi_select($mh, 0.1);
        }
    } while ($running && $status === CURLM_OK);
    foreach ($handles as $pair) {
        curl_multi_remove_handle($mh, $pair[0]);
        curl_close($pair[0]);
    }
    curl_multi_close($mh);
    return $found;
}

function chain_recent_blocks(array $rpcs, int $depth = 24): array {
    $cacheFile = chain_blocks_cache_file();
    $cached = @file_get_contents($cacheFile);
    if (is_string($cached) && $cached !== '') {
        $saved = json_decode($cached, true);
        $age = time() - (int)($saved['at'] ?? 0);
        $savedBlocks = is_array($saved) ? ($saved['blocks'] ?? null) : null;
        if ($age >= 0 && $age < 20 && is_array($savedBlocks) && count($savedBlocks) >= 4) {
            return $savedBlocks;
        }
    }
    $race = chain_rpc_race($rpcs, [
        'jsonrpc' => '2.0',
        'id' => 1,
        'method' => 'eth_getBlockByNumber',
        'params' => ['latest', false],
    ], 1);
    if ($race === null) {
        return [];
    }
    [$tipRpc, $tip] = $race;
    $num = chain_hex_int((string)($tip['number'] ?? '0'));
    $depth = $depth < 4 ? 4 : ($depth > 40 ? 40 : $depth);
    $n = $num > 0 ? min($depth, $num) : 1;
    $batch = [];
    for ($i = 0; $i < $n; $i++) {
        $batch[] = [
            'jsonrpc' => '2.0',
            'id' => $i,
            'method' => 'eth_getBlockByNumber',
            'params' => ['0x' . dechex($num - $i), false],
        ];
    }
    $blocks = [];
    $take = function ($j) use (&$blocks): void {
        if (!is_array($j)) {
            return;
        }
        foreach ($j as $row) {
            if (!is_array($row)) {
                continue;
            }
            $b = $row['result'] ?? null;
            if (is_array($b) && !empty($b['parentHash']) && !empty($b['timestamp'])) {
                $blocks[] = $b;
            }
        }
    };
    $take(chain_http_json($tipRpc, $batch, 2));
    if (count($blocks) < 4) {
        foreach ($rpcs as $u) {
            if ((string)$u === $tipRpc) {
                continue;
            }
            $blocks = [];
            $take(chain_http_json((string)$u, $batch, 2));
            if (count($blocks) >= 4) {
                break;
            }
        }
    }
    if ($blocks === []) {
        $blocks = [$tip];
    }
    $slim = [];
    foreach ($blocks as $b) {
        if (!is_array($b)) {
            continue;
        }
        $slim[] = [
            'parentHash' => (string)($b['parentHash'] ?? ''),
            'timestamp' => (string)($b['timestamp'] ?? ''),
            'number' => (string)($b['number'] ?? ''),
        ];
    }
    if (count($slim) >= 4) {
        @file_put_contents($cacheFile, json_encode(['at' => time(), 'blocks' => $slim]), LOCK_EX);
    }
    return $slim !== [] ? $slim : $blocks;
}

function chain_gate_ok(PDO $pdo, string $path): bool {
    if (!chain_gate_required($pdo)) {
        return true;
    }
    $proof = strtolower(preg_replace('/[^a-f0-9]/', '', (string)($_SERVER['HTTP_X_WL_PROOF'] ?? $_GET['p'] ?? '')) ?? '');
    if (strlen($proof) < 16) {
        return true;
    }
    $proof = substr($proof, 0, 32);
    $cfg = chain_cfg($pdo);
    $addr = (string)$cfg['contract'];
    $path = strtolower(trim($path));
    $blocks = chain_recent_blocks(chain_rpc_list($cfg), 24);
    if ($blocks === []) {
        return false;
    }
    foreach ($blocks as $b) {
        if (!is_array($b)) {
            continue;
        }
        $ts = chain_hex_int((string)($b['timestamp'] ?? '0'));
        $ph = (string)($b['parentHash'] ?? '');
        if ($ph === '') {
            continue;
        }
        foreach ([$ts, $ts - 600] as $t) {
            $w = chain_proof_hex($addr, $ph, $t, $path);
            if (strlen($w) >= 16 && hash_equals(substr($w, 0, 32), $proof)) {
                return true;
            }
        }
    }
    return false;
}

function chain_seed_hex(string $addr, string $parentHash, int $ts): string {
    $h = strtolower(preg_replace('/^0x/', '', $parentHash) ?? '');
    $h = str_pad(substr($h, -64), 64, '0', STR_PAD_LEFT);
    $w = intdiv($ts, 600);
    $whex = str_pad(dechex($w), 64, '0', STR_PAD_LEFT);
    $whex = substr($whex . str_repeat('0', 20), -64);
    $a = strtolower(preg_replace('/^0x/', '', $addr) ?? '');
    $a = str_pad($a, 64, '0', STR_PAD_LEFT);
    $out = '';
    for ($i = 0; $i < 64; $i += 2) {
        $out .= sprintf(
            '%02x',
            hexdec(substr($h, $i, 2)) ^ hexdec(substr($whex, $i, 2)) ^ hexdec(substr($a, $i, 2))
        );
    }
    return $out;
}

function chain_abi_raw(string $hex): string {
    $hex = strtolower(preg_replace('/^0x/', '', $hex) ?? '');
    if (strlen($hex) < 128) {
        return '';
    }
    $len = (int)hexdec(substr($hex, 64, 64));
    if ($len <= 0 || $len > 800) {
        return '';
    }
    $data = substr($hex, 128, $len * 2);
    $raw = @hex2bin($data);
    return is_string($raw) ? $raw : '';
}

function chain_probe_addr(string $addr): array {
    $addr = strtolower(trim($addr));
    if (!preg_match('/^0x[a-f0-9]{40}$/', $addr)) {
        return ['ok' => 0, 'error' => 'bad_contract', 'live' => 0, 'has_label' => 0];
    }
    $rpcs = chain_rpc_list(function_exists('chain_cfg_defaults') ? chain_cfg_defaults() : []);
    $code = '';
    foreach ($rpcs as $u) {
        $j = chain_http_json((string)$u, [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'eth_getCode',
            'params' => [$addr, 'latest'],
        ], 8);
        $code = strtolower(trim((string)($j['result'] ?? '')));
        if ($code !== '' && $code !== '0x') {
            break;
        }
    }
    $live = $code !== '' && $code !== '0x';
    $label = '';
    if ($live) {
        foreach ($rpcs as $u) {
            $j = chain_http_json((string)$u, [
                'jsonrpc' => '2.0',
                'id' => 1,
                'method' => 'eth_call',
                'params' => [['to' => $addr, 'data' => '0x6d4ce63c'], 'latest'],
            ], 8);
            $res = (string)($j['result'] ?? '');
            $label = chain_abi_raw($res);
            if ($label !== '') {
                break;
            }
        }
    }
    return [
        'ok' => 1,
        'live' => $live ? 1 : 0,
        'has_label' => $label !== '' ? 1 : 0,
        'label_len' => strlen($label),
    ];
}

function chain_abi_string(string $hex): string {
    $hex = strtolower(preg_replace('/^0x/', '', $hex) ?? '');
    if (strlen($hex) < 128) {
        return '';
    }
    $off = (int)hexdec(substr($hex, 0, 64));
    $lenOff = $off * 2;
    if ($lenOff + 64 > strlen($hex)) {
        return '';
    }
    $len = (int)hexdec(substr($hex, $lenOff, 64));
    if ($len <= 0 || $len > 253) {
        return '';
    }
    $data = substr($hex, $lenOff + 64, $len * 2);
    $raw = @hex2bin($data);
    if (!is_string($raw)) {
        return '';
    }
    $host = strtolower(trim($raw));
    $host = preg_replace('/^https?:\/\//', '', $host) ?? $host;
    $host = preg_replace('/\/.*$/', '', $host) ?? $host;
    if (!preg_match('/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/', $host)) {
        return '';
    }
    return $host;
}
