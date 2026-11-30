<?php

function dash_ui_cache_dir(): string {
    $dir = (function_exists('dash_cache_dir') ? dash_cache_dir() : (__DIR__ . '/../storage/dash_cache'));
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    return $dir;
}

function dash_ui_app_js_path(): string {
    return dash_ui_cache_dir() . '/ui_app.js';
}

function dash_ui_classmap(bool $reload = false): array {
    static $map = null;
    if ($reload) {
        $map = null;
    }
    if ($map !== null) {
        return $map;
    }
    $f = dash_ui_cache_dir() . '/ui_classmap.json';
    if (!is_file($f)) {
        $map = [];
        return $map;
    }
    $j = json_decode((string)@file_get_contents($f), true);
    $map = is_array($j) ? $j : [];
    return $map;
}

function dash_ui_rewrite_html(string $html): string {
    $map = dash_ui_classmap();
    if (!$map) {
        return $html;
    }
    return (string)preg_replace_callback('/\sclass=(["\'])([^"\']*)\1/i', static function ($m) use ($map) {
        $parts = preg_split('/\s+/', trim($m[2])) ?: [];
        $out = [];
        foreach ($parts as $p) {
            if ($p === '') {
                continue;
            }
            $out[] = $map[$p] ?? $p;
        }
        return ' class=' . $m[1] . implode(' ', $out) . $m[1];
    }, $html);
}

function dash_ui_pack_stale(): bool {
    $metaFile = dash_ui_cache_dir() . '/ui_meta.json';
    $app = dash_ui_app_js_path();
    if (!is_file($app) || !is_file($metaFile)) {
        return true;
    }
    $meta = json_decode((string)@file_get_contents($metaFile), true) ?: [];
    $js = dirname(__DIR__) . '/ui/dist/dashboard.js';
    $css = dirname(__DIR__) . '/ui/styles/panel.css';
    $jsM = is_file($js) ? (int)filemtime($js) : 0;
    $cssM = is_file($css) ? (int)filemtime($css) : 0;
    return $jsM !== (int)($meta['js_mtime'] ?? -1) || $cssM !== (int)($meta['css_mtime'] ?? -1);
}

function dash_ui_node_bin(): ?string {
    // Windows: полагаемся на PATH
    if (PHP_OS_FAMILY === 'Windows') {
        return 'node';
    }
    // Linux: проверяем реально существующие бинарники
    foreach (['/usr/bin/node', '/usr/local/bin/node', '/snap/bin/node'] as $b) {
        if (is_file($b) && is_executable($b)) {
            return $b;
        }
    }
    // Последний шанс — PATH
    $which = @shell_exec('command -v node 2>/dev/null');
    $which = is_string($which) ? trim($which) : '';
    if ($which !== '' && is_file($which) && is_executable($which)) {
        return $which;
    }
    return null;
}

function dash_ui_minify_css(string $css): string {
    $css = (string)preg_replace('/\/\*[\s\S]*?\*\//', '', $css);
    $css = (string)preg_replace('/\s+/', ' ', $css);
    $css = (string)preg_replace('/\s*([{};:,])\s*/', '$1', $css);
    return trim($css);
}

function dash_ui_app_has_boot(string $path): bool {
    if (!is_file($path)) {
        return false;
    }
    $h = (string)@file_get_contents($path, false, null, 0, 4000);
    return str_contains($h, 'window.t=') || str_contains($h, 'window.t =');
}

/** Boot: i18n t() + inject dashboard.css. Без этого сырой dashboard.js роняет панель. */
function dash_ui_boot_js(): string {
    $cssPath = dirname(__DIR__) . '/ui/styles/panel.css';
    $css = is_file($cssPath) ? dash_ui_minify_css((string)file_get_contents($cssPath)) : '';
    $cssJson = json_encode($css, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    return <<<JS
(function(){
  var d=window.__d||{};
  window.IS_ADMIN=!!d.a;
  window.MY_TG_ID=+d.t||0;
  window.NEEDS_ONBOARDING=!!d.n;
  window.DASH_CSRF=d.c||"";
  window.FETCH_OPTS={credentials:"same-origin",headers:{"X-CSRF-Token":window.DASH_CSRF}};
  window.STATS_API=d.s||"";
  window.DASH_BASE=d.b||"";
  window.SITE_ORIGIN=d.o||"";
  window.LANG=d.l||"ru";
  window.DASH_DB_DOWN=!!d.down;
  window.DASH_USER=d.u||"";
  if(document.body){
    if(d.a) document.body.classList.add("is-admin");
    document.querySelectorAll(d.a?"div[data-user]":"[data-admin]").forEach(function(n){n.remove()});
  }
  window.DASH_TAB_STATUS=d.k&&typeof d.k==="object"?d.k:{};
  window.DASH_TAB_WORKS_I18N=d.w&&typeof d.w==="object"?d.w:{};
  window.I18N=d.i&&typeof d.i==="object"?d.i:{};
  window.t=function(key,vars){var s=window.I18N[key]||key;if(vars){Object.keys(vars).forEach(function(k){s=s.split("{"+k+"}").join(String(vars[k]))})}return s};
  var css={$cssJson};
  var st=document.createElement("style");
  st.setAttribute("data-ui","1");
  st.appendChild(document.createTextNode(css));
  (document.head||document.documentElement).appendChild(st);
  var go=function(){document.documentElement.classList.add("ui-ready")};
  if(window.requestAnimationFrame){requestAnimationFrame(function(){requestAnimationFrame(go)})}else{setTimeout(go,0)}
})();
JS;
}

/**
 * dashboard.js + boot (t + CSS), если Node.js недоступен.
 */
function dash_ui_fallback_from_source(): bool {
    $src = dirname(__DIR__) . '/ui/dist/dashboard.js';
    $dst = dash_ui_app_js_path();
    if (!is_file($src)) {
        return false;
    }
    $css = dirname(__DIR__) . '/ui/styles/panel.css';
    if (is_file($dst) && @filemtime($dst) >= @filemtime($src)
        && (!is_file($css) || @filemtime($dst) >= @filemtime($css))
        && dash_ui_app_has_boot($dst)) {
        return true;
    }
    $js = (string)@file_get_contents($src);
    if ($js === '') {
        return false;
    }
    $bundle = dash_ui_boot_js() . "\n" . $js;
    if (@file_put_contents($dst, $bundle, LOCK_EX) === false) {
        return false;
    }
    @chmod($dst, 0644);
    $mapFile = dash_ui_cache_dir() . '/ui_classmap.json';
    if (is_file($mapFile)) {
        @unlink($mapFile);
    }
    $meta = [
        'js_mtime'  => (int)@filemtime($src),
        'css_mtime' => is_file(dirname(__DIR__) . '/ui/styles/panel.css') ? (int)@filemtime(dirname(__DIR__) . '/ui/styles/panel.css') : 0,
        'source'    => 'fallback',
    ];
    @file_put_contents(dash_ui_cache_dir() . '/ui_meta.json', json_encode($meta));
    dash_ui_classmap(true);
    return dash_ui_app_has_boot($dst);
}

function dash_ui_bundle_ok(): bool {
    $app = dash_ui_app_js_path();
    if (!is_file($app) || dash_ui_pack_stale()) {
        return false;
    }
    $meta = json_decode((string)@file_get_contents(dash_ui_cache_dir() . '/ui_meta.json'), true) ?: [];
    if (($meta['source'] ?? '') === 'fallback') {
        return dash_ui_app_has_boot($app);
    }
    return true;
}

function dash_ui_ensure_pack(): bool {
    if (dash_ui_bundle_ok()) {
        return true;
    }
    $script = dirname(__DIR__) . '/tools/pack_dash_ui.mjs';
    if (!is_file($script)) {
        // pack скрипта нет — просто копируем dashboard.js
        return dash_ui_fallback_from_source();
    }
    $node = dash_ui_node_bin();
    if ($node === null) {
        if (function_exists('cfmd_log')) {
            cfmd_log('dash_ui', 'node.js not found — using fallback UI bundle');
        }
        return dash_ui_fallback_from_source();
    }
    $out = dash_ui_cache_dir();
    $cmd = escapeshellcmd($node) . ' ' . escapeshellarg($script) . ' ' . escapeshellarg($out);
    $desc = [1 => ['pipe', 'w'], 2 => ['pipe', 'w']];
    $proc = @proc_open($cmd, $desc, $pipes, dirname($script), null, ['bypass_shell' => false]);
    if (!is_resource($proc)) {
        if (function_exists('cfmd_log')) {
            cfmd_log('dash_ui', 'proc_open(node) failed');
        }
        return dash_ui_fallback_from_source();
    }
    stream_set_timeout($pipes[1], 90);
    stream_set_timeout($pipes[2], 90);
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);
    $code = proc_close($proc);
    if ($code !== 0) {
        @file_put_contents($out . '/ui_pack.err', trim($stderr . "\n" . $stdout));
        if (function_exists('cfmd_log')) {
            cfmd_log('dash_ui', "pack_dash_ui.mjs exited with code {$code}: " . substr(trim((string)$stderr), 0, 200));
        }
        // Если pack упал, но dashboard.js на диске — отдадим его
        return dash_ui_fallback_from_source();
    }
    dash_ui_classmap(true);
    return is_file(dash_ui_app_js_path());
}

function dash_stat_zoom_btn(string $id): string {
    $on = htmlspecialchars(dash_t('stat_zoom'), ENT_QUOTES, 'UTF-8');
    $off = htmlspecialchars(dash_t('stat_zoom_off'), ENT_QUOTES, 'UTF-8');
    $id = htmlspecialchars($id, ENT_QUOTES, 'UTF-8');
    return '<button type="button" class="stat-zoom" data-zoom="' . $id . '" aria-expanded="false" title="' . $on . '" data-label-on="' . $on . '" data-label-off="' . $off . '">'
        . '<svg class="stat-zoom-in" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>'
        . '<svg class="stat-zoom-out" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="10" y1="14" x2="3" y2="21"/><line x1="14" y1="10" x2="21" y2="3"/></svg>'
        . '</button>';
}

function dash_serve_ui(string $name, array $boot, bool $rewrite = false): void {
    $path = dirname(__DIR__) . '/ui/pages/' . basename($name);
    $html = is_file($path) ? (string)file_get_contents($path) : '';
    if ($html === '') {
        http_response_code(500);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Unavailable';
        return;
    }
    $json = json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS);
    $html = str_replace('/*__CFMD_BOOT__*/null', $json === false ? 'null' : $json, $html);
    $js = function_exists('dash_ui_app_js_path') ? dash_ui_app_js_path() : '';
    $ver = ($js !== '' && is_file($js)) ? (string)((int)filemtime($js)) : '0';
    $html = str_replace('/dashboard/app.js?v=0', '/dashboard/app.js?v=' . $ver, $html);
    if ($rewrite) {
        $html = dash_ui_rewrite_html($html);
    }
    if (!headers_sent()) {
        header('Content-Type: text/html; charset=utf-8');
    }
    echo $html;
}

function dash_ui_guest_skin_css(): string {
    return 'html,body{margin:0;background:#0a0a0a;color:#ececec;font-family:Inter,system-ui,sans-serif}'
        . '.app-bg{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;background:#070809}'
        . '.bg-layer{position:absolute;inset:0}'
        . '.bg-base{background-color:#080808;background-image:linear-gradient(rgba(240,200,120,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(240,200,120,.04) 1px,transparent 1px);background-size:48px 48px}'
        . '.bg-vignette{background:radial-gradient(ellipse 90% 75% at 50% 40%,transparent 40%,rgba(0,0,0,.62) 100%),linear-gradient(180deg,rgba(0,0,0,.22) 0%,transparent 14%,transparent 82%,rgba(0,0,0,.4) 100%)}';
}
