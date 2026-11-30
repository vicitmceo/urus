<?php
/**
 * Copy define() values from the live config into app/config.local.php.
 * Prints only names, never values.
 *   php deploy/pull-secrets.php /path/old/config.php /path/app/config.local.php
 */
if (PHP_SAPI !== 'cli') {
    exit(1);
}

$src = $argv[1] ?? '';
$dst = $argv[2] ?? '';
if ($src === '' || $dst === '' || !is_file($src)) {
    fwrite(STDERR, "usage: php pull-secrets.php OLD_CONFIG.php DEST_LOCAL.php\n");
    exit(1);
}

$want = [
    'BASE_KEY',
    'DB_DRIVER',
    'MYSQL_HOST',
    'MYSQL_PORT',
    'MYSQL_DB',
    'MYSQL_USER',
    'MYSQL_PASS',
    'DASHBOARD_PASSWORD',
    'TELEGRAM_BOT_TOKEN',
    'ANTITOTAL_API_KEY',
];

$code = (string)file_get_contents($src);
$lines = ["<?php\n"];
$got = [];
foreach ($want as $name) {
    $q = preg_quote($name, '/');
    $re = "/define\\s*\\(\\s*['\"]{$q}['\"]\\s*,\\s*('(?:\\\\'|[^'])*'|\"(?:\\\\\"|[^\"])*\"|-?\\d+)\\s*\\)/";
    if (!preg_match($re, $code, $m)) {
        continue;
    }
    $lines[] = "define('" . $name . "', " . $m[1] . ");\n";
    $got[] = $name;
}

if (!in_array('BASE_KEY', $got, true)) {
    fwrite(STDERR, "BASE_KEY not found in old config\n");
    exit(2);
}

$dir = dirname($dst);
if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
    fwrite(STDERR, "cannot create " . $dir . "\n");
    exit(1);
}
file_put_contents($dst, implode('', $lines));

$check = $dst . '.check.php';
file_put_contents($check, implode('', $lines));
$ok = true;
try {
    require $check;
    $key = defined('BASE_KEY') ? (string)BASE_KEY : '';
    $pass = defined('MYSQL_PASS') ? (string)MYSQL_PASS : '';
    if ($key === '' || $pass === '') {
        $ok = false;
    }
} catch (Throwable $e) {
    $ok = false;
}
@unlink($check);
if (!$ok) {
    @unlink($dst);
    fwrite(STDERR, "secrets empty after copy\n");
    exit(2);
}

echo 'secrets ok: ' . implode(',', $got) . "\n";
