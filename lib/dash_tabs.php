<?php
/**
 * Registry + per-tab status. Tabs do not share a "works" flag.
 * Flip a tab in storage/tab_status.json — only that pane shows the plashka.
 */

function dash_tab_ids(): array {
    return ['home', 'stats', 'streams', 'files', 'bots', 'scan', 'build', 'plugins', 'users', 'overview', 'audit', 'tpl'];
}

function dash_tab_status_path(): string {
    return dirname(__DIR__) . '/storage/tab_status.json';
}

function dash_tab_status_defaults(): array {
    $out = [];
    foreach (dash_tab_ids() as $id) {
        $out[$id] = [
            'status' => 'ok',
            'title' => '',
            'text' => '',
        ];
    }
    return $out;
}

function dash_tab_status_load(): array {
    $out = dash_tab_status_defaults();
    $file = dash_tab_status_path();
    if (!is_file($file)) {
        return $out;
    }
    $raw = json_decode((string)@file_get_contents($file), true);
    if (!is_array($raw)) {
        return $out;
    }
    foreach ($raw as $id => $row) {
        $id = (string)$id;
        if (!isset($out[$id]) || !is_array($row)) {
            continue;
        }
        $st = strtolower(trim((string)($row['status'] ?? 'ok')));
        if ($st === 'maintenance') {
            $st = 'works';
        }
        if (!in_array($st, ['ok', 'works'], true)) {
            $st = 'ok';
        }
        $out[$id] = [
            'status' => $st,
            'title' => trim((string)($row['title'] ?? '')),
            'text' => trim((string)($row['text'] ?? '')),
        ];
    }
    return $out;
}

function dash_tab_works_copy(): array {
    $lang = function_exists('dash_lang') ? dash_lang() : 'ru';
    $ru = [
        'kicker' => 'Техработы',
        'title' => 'Раздел временно закрыт',
        'text' => 'Идут технические работы. Остальные вкладки работают как обычно.',
        'on' => 'Вкл',
        'off' => 'Выкл',
        'gear' => 'Техработы по вкладкам',
    ];
    $en = [
        'kicker' => 'Maintenance',
        'title' => 'This section is temporarily closed',
        'text' => 'We are doing technical work. Other tabs still work as usual.',
        'on' => 'On',
        'off' => 'Off',
        'gear' => 'Per-tab maintenance',
    ];
    $base = $lang === 'en' ? $en : $ru;
    $out = [];
    foreach ($base as $k => $fallback) {
        $s = function_exists('dash_t') ? dash_t('tab_works_' . $k) : $fallback;
        $out[$k] = ($s === '' || $s === ('tab_works_' . $k)) ? $fallback : $s;
    }
    return $out;
}

/** Public payload for the dashboard boot blob. */
function dash_tab_status_public(): array {
    return dash_tab_status_load();
}

function dash_tab_status_save(string $tab, string $status, string $title = '', string $text = ''): array {
    $tab = preg_replace('/[^a-z]/', '', strtolower($tab)) ?? '';
    $all = dash_tab_status_load();
    if ($tab === '' || !isset($all[$tab])) {
        return $all;
    }
    $st = strtolower(trim($status));
    if ($st === 'maintenance') {
        $st = 'works';
    }
    if (!in_array($st, ['ok', 'works'], true)) {
        $st = 'ok';
    }
    $all[$tab]['status'] = $st;
    if ($title !== '') {
        $all[$tab]['title'] = $title;
    }
    if ($text !== '') {
        $all[$tab]['text'] = $text;
    }
    $out = ['_comment' => 'status: ok | works. Only that tab gets the plashka.'];
    foreach ($all as $id => $row) {
        $out[$id] = $row;
    }
    @file_put_contents(
        dash_tab_status_path(),
        json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT) . "\n",
        LOCK_EX
    );
    return $all;
}
