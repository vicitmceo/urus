<?php
require __DIR__ . '/../lib/dash_ui.php';
$dir = dash_ui_cache_dir();
$js = dirname(__DIR__) . '/ui/dist/dashboard.js';
$css = dirname(__DIR__) . '/ui/styles/panel.css';
$meta = [
    'js_mtime'  => (int)@filemtime($js),
    'css_mtime' => (int)@filemtime($css),
    'source'    => 'local_pack_upload',
];
file_put_contents($dir . '/ui_meta.json', json_encode($meta));
echo "Meta updated: " . json_encode($meta) . "\n";
echo "pack_stale: " . (dash_ui_pack_stale() ? 'YES' : 'NO') . "\n";
echo "ensure_pack: " . (dash_ui_ensure_pack() ? 'OK' : 'FAIL') . "\n";
