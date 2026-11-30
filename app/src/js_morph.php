<?php
if (PHP_SAPI !== 'cli' && isset($_SERVER['SCRIPT_FILENAME']) && @realpath((string)$_SERVER['SCRIPT_FILENAME']) === @realpath(__FILE__)) {
    http_response_code(404);
    exit;
}

function js_morph_ident(int $n = 0): string {
    $n = $n > 0 ? $n : random_int(3, 5);
    $a = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
    $b = $a . '0123456789';
    $s = $a[random_int(0, strlen($a) - 1)];
    for ($i = 1; $i < $n; $i++) {
        $s .= $b[random_int(0, strlen($b) - 1)];
    }
    return $s;
}

function js_morph_xs32(int $s): int {
    $s = $s & 0xFFFFFFFF;
    $s = ($s ^ (($s << 13) & 0xFFFFFFFF)) & 0xFFFFFFFF;
    $s = ($s ^ (($s >> 17) & 0xFFFFFFFF)) & 0xFFFFFFFF;
    $s = ($s ^ (($s << 5) & 0xFFFFFFFF)) & 0xFFFFFFFF;
    return $s;
}

function js_morph_abc(): string {
    $abc = str_split('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/');
    for ($i = 63; $i > 0; $i--) {
        $j = random_int(0, $i);
        $t = $abc[$i];
        $abc[$i] = $abc[$j];
        $abc[$j] = $t;
    }
    return implode('', $abc);
}

function js_morph_b64enc(string $data, string $abc): string {
    $out = '';
    $n = strlen($data);
    $i = 0;
    while ($i < $n) {
        $b1 = ord($data[$i++]);
        $have2 = $i < $n;
        $b2 = $have2 ? ord($data[$i++]) : 0;
        $have3 = $i < $n;
        $b3 = $have3 ? ord($data[$i++]) : 0;
        $out .= $abc[$b1 >> 2];
        $out .= $abc[(($b1 & 3) << 4) | ($b2 >> 4)];
        $out .= $have2 ? $abc[(($b2 & 15) << 2) | ($b3 >> 6)] : '=';
        $out .= $have3 ? $abc[$b3 & 63] : '=';
    }
    return $out;
}

function js_morph_xor_ks(string $bin, int $seed): string {
    $s = $seed & 0xFFFFFFFF;
    $n = strlen($bin);
    $out = $bin;
    for ($i = 0; $i < $n; $i++) {
        $s = js_morph_xs32($s);
        $out[$i] = chr(ord($bin[$i]) ^ ($s & 255));
    }
    return $out;
}

function js_morph_ctor_bytes(string $name, int $x): array {
    $o = [];
    $n = strlen($name);
    for ($i = 0; $i < $n; $i++) {
        $o[] = ord($name[$i]) ^ $x;
    }
    return $o;
}

function js_morph_layer(string $js, bool $chunked): string {
    $js = str_replace(["\r\n", "\r"], "\n", $js);
    if ($js === '') {
        return $js;
    }
    $seed = random_int(0x12345, 0x7fffff00);
    $abc = js_morph_abc();
    $xored = js_morph_xor_ks($js, $seed);
    $enc = js_morph_b64enc($xored, $abc);
    $w = js_morph_ident(1);
    $S = js_morph_ident();
    $A = js_morph_ident();
    $Q = js_morph_ident();
    $O = js_morph_ident();
    $I = js_morph_ident();
    $T = js_morph_ident();
    $M = js_morph_ident();
    $B = js_morph_ident();
    $C = js_morph_ident();
    $U = js_morph_ident();
    $P = js_morph_ident();
    $F = js_morph_ident();
    $K = js_morph_ident();
    $R = js_morph_ident();
    $TD = js_morph_ident();
    $TE = js_morph_ident();
    $xs = random_int(31, 90);
    $useEval = (random_int(0, 1) === 1);
    $ctor = $useEval ? 'eval' : 'Function';
    $cb = js_morph_ctor_bytes($ctor, $xs);
    $cbJs = '[' . implode(',', $cb) . ']';

    $parts = [];
    $order = [];
    if ($chunked) {
        $nParts = random_int(7, 11);
        $len = strlen($enc);
        $step = (int)ceil($len / $nParts);
        if ($step < 24) {
            $step = 24;
        }
        $raw = [];
        for ($p = 0; $p < $len; $p += $step) {
            $raw[] = substr($enc, $p, $step);
        }
        $n = count($raw);
        $order = range(0, $n - 1);
        for ($i = $n - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            $tmp = $order[$i];
            $order[$i] = $order[$j];
            $order[$j] = $tmp;
        }
        $placed = array_fill(0, $n, '');
        for ($orig = 0; $orig < $n; $orig++) {
            $placed[$order[$orig]] = $raw[$orig];
        }
        $decoy = js_morph_b64enc(random_bytes(18), $abc);
        $parts[] = json_encode($decoy);
        foreach ($placed as $ch) {
            $parts[] = json_encode($ch);
        }
        $idx = [];
        foreach ($order as $pos) {
            $idx[] = $pos + 1;
        }
        $idxJs = '[' . implode(',', $idx) . ']';
        $qInit = '[' . implode(',', $parts) . ']';
    } else {
        $chunk = 140;
        $bits = [];
        $len = strlen($enc);
        for ($p = 0; $p < $len; $p += $chunk) {
            $bits[] = json_encode(substr($enc, $p, $chunk));
        }
        $qInit = count($bits) === 1 ? '[' . $bits[0] . ']' : '[' . implode(',', $bits) . ']';
        $idxJs = 'null';
    }

    $fc = $w . '[\'String\'][\'fromCharCode\']';
    $X = js_morph_ident();
    $body = 'var ' . $S . '=' . (int)$seed . ','
        . $A . '=' . json_encode($abc) . ','
        . $Q . '=' . $qInit . ','
        . $O . '=' . $idxJs . ','
        . $K . '=' . $cbJs . ','
        . $X . '=' . (int)$xs . ','
        . $T . '="",' . $I . '=0,' . $M . '={},' . $B . '="",' . $C . '=0,' . $U . '="",' . $P . '=0,' . $R . '=0,' . $F . '="";'
        . 'if(' . $O . '){for(' . $I . '=0;' . $I . '<' . $O . '.length;' . $I . '++)' . $T . '+=' . $Q . '[' . $O . '[' . $I . ']];}'
        . 'else{for(' . $I . '=0;' . $I . '<' . $Q . '.length;' . $I . '++)' . $T . '+=' . $Q . '[' . $I . '];}'
        . 'for(' . $I . '=0;' . $I . '<64;' . $I . '++)' . $M . '[' . $A . '.charAt(' . $I . ')]=' . $I . ';'
        . $T . '=' . $T . '.replace(/=+$/,"");'
        . 'for(' . $I . '=0;' . $I . '<' . $T . '.length;' . $I . '+=4){'
        . $C . '=' . $M . '[' . $T . '.charAt(' . $I . ')];' . $U . '=' . $M . '[' . $T . '.charAt(' . $I . '+1)];'
        . $P . '=' . $I . '+2<' . $T . '.length?' . $M . '[' . $T . '.charAt(' . $I . '+2)]:0;'
        . $R . '=' . $I . '+3<' . $T . '.length?' . $M . '[' . $T . '.charAt(' . $I . '+3)]:0;'
        . $B . '+=' . $fc . '((' . $C . '<<2)|(' . $U . '>>4));'
        . 'if(' . $I . '+2<' . $T . '.length)' . $B . '+=' . $fc . '(((' . $U . '&15)<<4)|(' . $P . '>>2));'
        . 'if(' . $I . '+3<' . $T . '.length)' . $B . '+=' . $fc . '(((' . $P . '&3)<<6)|' . $R . ');}'
        . $U . '="";' . $S . '=' . $S . '>>>0;'
        . 'for(' . $I . '=0;' . $I . '<' . $B . '.length;' . $I . '++){'
        . $S . '=(' . $S . '^((' . $S . '<<13)>>>0))>>>0;'
        . $S . '=(' . $S . '^(' . $S . '>>>17))>>>0;'
        . $S . '=(' . $S . '^((' . $S . '<<5)>>>0))>>>0;'
        . $U . '+=' . $fc . '(' . $B . '.charCodeAt(' . $I . ')^(' . $S . '&255));}'
        . 'try{if(typeof TextDecoder!=="undefined"){var ' . $TD . '=new Uint8Array(' . $U . '.length);for(' . $I . '=0;' . $I . '<' . $U . '.length;' . $I . '++)' . $TD . '[' . $I . ']=' . $U . '.charCodeAt(' . $I . ')&255;' . $U . '=new TextDecoder("utf-8").decode(' . $TD . ');}else{' . $U . '=decodeURIComponent(escape(' . $U . '));}}catch(' . $TE . '){}'
        . 'for(' . $I . '=0;' . $I . '<' . $K . '.length;' . $I . '++)' . $F . '+=' . $fc . '(' . $K . '[' . $I . ']^' . $X . ');';

    if ($useEval) {
        $body .= $w . '[' . $F . '](' . $U . ');';
    } else {
        $body .= $w . '[' . $F . '](' . $U . ')();';
    }

    $junk = js_morph_ident() . '=' . random_int(10, 99) . ',' . js_morph_ident() . '=' . json_encode(bin2hex(random_bytes(6)));
    return '(function(' . $w . '){var ' . $junk . ';' . $body . '})(typeof globalThis!=="undefined"?globalThis:typeof window!=="undefined"?window:this);';
}

function js_morph_cache_dir(): string {
    $dir = (defined('CFMD_ROOT') ? CFMD_ROOT : dirname(__DIR__, 2)) . '/storage/js_cache';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function js_morph_cache_get(string $key): string {
    $f = js_morph_cache_dir() . '/' . $key . '.js';
    if (!is_file($f) || (time() - (int)filemtime($f)) >= 600 || filesize($f) <= 32) {
        return '';
    }
    $hit = @file_get_contents($f);
    return is_string($hit) ? $hit : '';
}

function js_morph_cache_set(string $key, string $js): void {
    $dir = js_morph_cache_dir();
    @file_put_contents($dir . '/' . $key . '.js', $js, LOCK_EX);
    if (random_int(1, 25) !== 1) {
        return;
    }
    $now = time();
    foreach (glob($dir . '/*.js') ?: [] as $old) {
        if ($now - (int)@filemtime($old) > 1800) {
            @unlink($old);
        }
    }
}

function js_morph_bundle(string $js): string {
    $js = str_replace(["\r\n", "\r"], "\n", $js);
    $js = trim($js);
    if ($js === '') {
        return $js;
    }
    $inner = js_morph_layer($js, true);
    return js_morph_layer($inner, false);
}
