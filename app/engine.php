<?php
if (PHP_SAPI !== 'cli') {
    $sf = str_replace('\\', '/', (string)(realpath($_SERVER['SCRIPT_FILENAME'] ?? '') ?: ($_SERVER['SCRIPT_FILENAME'] ?? '')));
    $me = str_replace('\\', '/', (string)(realpath(__FILE__) ?: __FILE__));
    if ($sf !== '' && $me !== '' && strcasecmp($sf, $me) === 0) {
        http_response_code(404);
        header('Content-Type: text/html; charset=utf-8');
        echo '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>';
        exit;
    }
}
require_once dirname(__DIR__) . '/lib/engine.php';
