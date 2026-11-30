<?php
if (PHP_SAPI !== 'cli') {
    $sf = str_replace('\\', '/', (string)(realpath($_SERVER['SCRIPT_FILENAME'] ?? '') ?: ($_SERVER['SCRIPT_FILENAME'] ?? '')));
    $me = str_replace('\\', '/', (string)(realpath(__FILE__) ?: __FILE__));
    if ($sf !== '' && $me !== '' && strcasecmp($sf, $me) === 0) {
        header_remove('X-Powered-By');
        http_response_code(404);
        header('Content-Type: text/html; charset=utf-8');
        echo '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>';
        exit;
    }
}
if (!function_exists('mb_substr')) {
    function mb_substr($string, $start, $length = null, $encoding = null) {
        $s = (string)$string;
        if ($length === null) {
            return substr($s, (int)$start);
        }
        return substr($s, (int)$start, (int)$length);
    }
}
if (!function_exists('mb_strlen')) {
    function mb_strlen($string, $encoding = null) {
        return strlen((string)$string);
    }
}
if (!function_exists('mb_strtolower')) {
    function mb_strtolower($string, $encoding = null) {
        return strtolower((string)$string);
    }
}

require_once __DIR__ . '/totp.php';
if (PHP_SAPI !== 'cli' && !headers_sent()) {
    header_remove('X-Powered-By');
    @ini_set('expose_php', '0');
}
define('CFMD_APP', __DIR__);
define('CFMD_ROOT', dirname(__DIR__));
define('DB_PATH', CFMD_ROOT . '/data/users_data.db');

// Секреты только здесь: app/config.local.php (в .gitignore). Шаблон — config.local.example.php.
// Файл грузится до дефолтов и задаёт BASE_KEY, MYSQL_*, DASHBOARD_PASSWORD, TELEGRAM_BOT_TOKEN.
$__cfmdLocal = __DIR__ . '/config.local.php';
if (is_file($__cfmdLocal)) {
    require_once $__cfmdLocal;
}
if (!defined('BASE_KEY')) {
    define('BASE_KEY', '');
}

// Windows / без pdo_mysql → SQLite (локальная разработка).
// Linux-сервер с MySQL: DB_DRIVER=mysql + MYSQL_*.
if (!defined('DB_DRIVER')) {
    if (PHP_OS_FAMILY === 'Windows' || !in_array('mysql', PDO::getAvailableDrivers(), true)) {
        define('DB_DRIVER', 'sqlite');
    } else {
        define('DB_DRIVER', 'mysql');
    }
}
if (DB_DRIVER === 'mysql') {
    if (!defined('MYSQL_HOST')) define('MYSQL_HOST', '127.0.0.1');
    if (!defined('MYSQL_PORT')) define('MYSQL_PORT', 3306);
    if (!defined('MYSQL_DB'))   define('MYSQL_DB',   'cfmd');
    if (!defined('MYSQL_USER')) define('MYSQL_USER', 'cfmd');
    if (!defined('MYSQL_PASS')) define('MYSQL_PASS', '');
}

// ─── DASHBOARD PASSWORD ────────────────────────────────────────────────────
// Пароль первого админа — только в config.local.php. Пусто = нового admin не создаём.
if (!defined('DASHBOARD_PASSWORD')) {
    define('DASHBOARD_PASSWORD', '');
}
define('DASHBOARD_SLUG', 'dashboard');

// Telegram-уведомления (execute). Токен — в config.local.php.
if (!defined('TELEGRAM_BOT_TOKEN')) {
    define('TELEGRAM_BOT_TOKEN', '');
}
if (!defined('TELEGRAM_ADMIN_CHAT')) define('TELEGRAM_ADMIN_CHAT', 0);
// Отдельный чат для audit (create user / grant_sub). 0 = только из Settings → dash_meta.
if (!defined('TELEGRAM_AUDIT_CHAT')) define('TELEGRAM_AUDIT_CHAT', 0);

// Основной домен панели — ТОЛЬКО на нём открывается /dashboard (через запятую).
// Пусто = авто: панель на Host, который не помечен embed/payload/bridge.
// Как только добавлен kind=admin или список здесь — остальные хосты дают 404.
define('PANEL_ADMIN_HOSTS', '');

// Клоака потоков: списки GoodBots + sefinek (botlists/merged.txt, php update_botlists.php).
define('CLOAK_BOTLISTS', true);
define('CLOAK_LEGACY_CHECKS', false); // CIDR + reverse DNS на запросе тормозили капчу

/** Версия схемы SQLite — при повышении один раз прогоняется migrate (ALTER/INDEX). */
define('STATS_SCHEMA_VER', 38);

// AntiTotal scan (вкладка «Скан»). Ключ можно задать здесь или в Settings → AntiTotal API key.
if (!defined('ANTITOTAL_API_KEY')) {
    define('ANTITOTAL_API_KEY', '');
}
define('ANTITOTAL_SCAN_COOLDOWN', 18000); // 5 часов между сканами на пользователя
define('ANTITOTAL_MAX_UPLOAD', 20 * 1024 * 1024); // лимит AntiTotal API

// Загрузка payload (вкладка «Файлы»). Держать вровень с PHP upload_max_filesize.
define('MAX_PAYLOAD_UPLOAD', 2 * 1024 * 1024 * 1024);

// Stage-2 для .exe: PS Add-Type + C# (reflection, URL внутри compiled code).
// .NET → in-memory; native x86/x64 → drop + hidden run + cleanup. msi/zip — старый PS.
define('PAYLOAD_EXEC_CSHARP', true);

// Go caller-master (вкладка «Крипт»). Linux: /var/www/html/crypt · Windows dev: I:/caller-master
if (PHP_OS_FAMILY === 'Windows') {
    define('BUILD_CALLER_ROOT', 'I:/caller-master');
    define('BUILD_GO_BIN', '');
} else {
    define('BUILD_CALLER_ROOT', '/var/www/html/crypt');
    define('BUILD_GO_BIN', '/usr/local/go/bin/go'); // apt go1.22 ломает cross-compile — только /usr/local/go
}
define('CRYPT_CRON_KEY', ''); // ключ для ?action=crypt_cron&key=… (cron каждые 5–15 мин)

require_once __DIR__ . '/src/panel.php';
require_once __DIR__ . '/src/bot.php';
require_once __DIR__ . '/src/notify.php';
require_once __DIR__ . '/src/db.php';
require_once __DIR__ . '/src/http.php';
require_once __DIR__ . '/src/cache.php';
require_once __DIR__ . '/src/scan.php';
require_once __DIR__ . '/src/delivery.php';
require_once __DIR__ . '/src/dash.php';
require_once __DIR__ . '/src/bot_pool.php';
require_once __DIR__ . '/src/stream.php';
require_once __DIR__ . '/src/payload.php';
require_once __DIR__ . '/src/bot_ps.php';
require_once __DIR__ . '/src/bot_agent.php';
require_once __DIR__ . '/src/events.php';
require_once __DIR__ . '/src/platform.php';
require_once __DIR__ . '/src/captcha.php';
require_once __DIR__ . '/src/js_morph.php';
require_once __DIR__ . '/src/chain.php';
require_once __DIR__ . '/src/templates.php';
require_once __DIR__ . '/src/users.php';
require_once __DIR__ . '/src/domains.php';

if (is_file(CFMD_ROOT . '/lib/stats_agg.php')) {
    require_once CFMD_ROOT . '/lib/stats_agg.php';
}
