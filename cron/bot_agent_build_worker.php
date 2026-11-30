<?php
/**
 * Background bot-agent compiler. HTTP only enqueues a job file.
 */
if (PHP_SAPI !== 'cli' && empty($GLOBALS['BOT_AGENT_WORKER_ALLOW_WEB'])) {
    exit(1);
}
@set_time_limit(0);
@ignore_user_abort(true);

require_once __DIR__ . '/../app/config.php';
require_once __DIR__ . '/../lib/bot_agent_build.php';
require_once __DIR__ . '/../lib/bot_agent_morph.php';

bot_agent_build_worker_run();
