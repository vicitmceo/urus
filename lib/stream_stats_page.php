<?php
require_once __DIR__ . '/dash_ui.php';

function stream_stats_not_found_html(): string {
    return '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>';
}

function stream_stats_gate_html(string $selfPath, bool $bad = false): string {
    $action = stream_stats_esc($selfPath);
    ob_start();
    ?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Доступ к статистике</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<style><?= dash_ui_guest_skin_css() ?></style>
<style>
.ss-gate { position:relative; z-index:1; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:28px 16px }
.ss-gate-card {
  width:min(400px, 100%); padding:32px 28px 26px;
  background:linear-gradient(180deg,#101010 0%,#0b0b0b 100%);
  border:1px solid rgba(240,200,120,.2); border-radius:16px;
}
.ss-gate-kicker { font-size:10px; font-weight:700; letter-spacing:.16em; text-transform:uppercase; color:#c9a04a; margin-bottom:10px }
.ss-gate-title { font-size:1.4rem; font-weight:800; letter-spacing:-.04em; color:#f4f1ea; margin:0 0 8px }
.ss-gate-hint { color:#8e887c; font-size:13px; line-height:1.5; margin:0 0 20px }
.ss-gate-err { color:#e8a0a0; font-size:12px; margin:0 0 12px }
.ss-gate-card input {
  width:100%; box-sizing:border-box; margin-bottom:12px;
  background:#080808; border:1px solid rgba(240,200,120,.28); color:#f0c878; border-radius:10px;
  font-family:'JetBrains Mono',monospace; font-size:15px; letter-spacing:.14em;
  padding:13px 14px; outline:none; text-transform:uppercase;
}
.ss-gate-card input:focus { border-color:rgba(240,200,120,.6) }
.ss-gate-card button {
  width:100%; appearance:none; cursor:pointer; border-radius:10px;
  background:#e4c070; color:#111; border:0; font-weight:700; letter-spacing:.08em; text-transform:uppercase;
  padding:13px 14px; font-family:inherit; font-size:12px;
}
.ss-gate-card button:hover { background:#f0d08a }
</style>
</head>
<body>
<div class="app-bg" aria-hidden="true"><div class="bg-layer bg-base"></div><div class="bg-layer bg-vignette"></div></div>
<div class="ss-gate">
  <form class="ss-gate-card" method="post" action="<?= $action ?>" autocomplete="off">
    <div class="ss-gate-kicker">Статистика потока</div>
    <h1 class="ss-gate-title">Ключ доступа</h1>
    <p class="ss-gate-hint">Введи ключ, который выдали вместе со ссылкой.</p>
    <?php if ($bad): ?>
    <p class="ss-gate-err">Неверный ключ</p>
    <?php endif; ?>
    <input type="text" name="key" inputmode="text" spellcheck="false" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX" autofocus>
    <button type="submit">Открыть</button>
  </form>
</div>
</body>
</html>
    <?php
    return (string)ob_get_clean();
}

function stream_stats_wants_json(): bool {
    $fmt = strtolower((string)($_GET['format'] ?? ''));
    if ($fmt === 'json') {
        return true;
    }
    if ($fmt === 'html') {
        return false;
    }
    $accept = strtolower((string)($_SERVER['HTTP_ACCEPT'] ?? ''));
    if ($accept !== '' && str_contains($accept, 'application/json') && !str_contains($accept, 'text/html')) {
        return true;
    }
    return false;
}

function stream_stats_esc(?string $s): string {
    return htmlspecialchars((string)$s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function stream_stats_num($n): string {
    return number_format((int)$n, 0, '.', ' ');
}

function stream_stats_format_time(string $raw): string {
    $raw = trim($raw);
    if ($raw === '') {
        return '—';
    }
    $ts = strtotime($raw);
    if ($ts === false) {
        return stream_stats_esc($raw);
    }
    return date('d.m.Y H:i', $ts);
}

function stream_stats_rel_time(string $raw): string {
    $raw = trim($raw);
    if ($raw === '') {
        return '—';
    }
    $ts = strtotime($raw);
    if ($ts === false) {
        return stream_stats_esc($raw);
    }
    $d = time() - $ts;
    if ($d < 45) {
        return 'сейчас';
    }
    if ($d < 3600) {
        return floor($d / 60) . ' мин';
    }
    if ($d < 86400) {
        return floor($d / 3600) . ' ч';
    }
    if ($d < 7 * 86400) {
        return floor($d / 86400) . ' д';
    }
    return date('d.m H:i', $ts);
}

function stream_stats_flag(?string $code): string {
    $code = strtolower(preg_replace('/[^a-z]/i', '', (string)$code) ?? '');
    if (strlen($code) !== 2) {
        return '';
    }
    $code = stream_stats_esc($code);
    return '<img class="ss-flag" src="https://flagcdn.com/' . $code . '.svg" width="16" height="12" alt="" loading="lazy">';
}

function stream_stats_cc(array $row): string {
    $c = strtolower(trim((string)($row['country_code'] ?? $row['extra'] ?? '')));
    return preg_match('/^[a-z]{2}$/', $c) ? $c : '';
}

function stream_stats_ev_tag(string $ev, bool $isVm = false, bool $isBot = false): string {
    [$cls, $lbl] = match ($ev) {
        'copy' => ['tag-copy', 'copy'],
        'execute' => ['tag-execute', 'exec'],
        'download' => ['tag-copy', 'file'],
        'launch_ok' => ['tag-execute', 'start'],
        'launch_fail' => ['tag-vm', 'fail'],
        default => ['tag-view', 'view'],
    };
    $html = '<span class="tag ' . $cls . '">' . stream_stats_esc($lbl) . '</span>';
    if ($isVm) {
        $html .= ' <span class="tag tag-vm">VM</span>';
    }
    if ($isBot) {
        $html .= ' <span class="tag tag-bot">bot</span>';
    }
    return $html;
}

/** @param array<int,array<string,mixed>> $list */
function stream_stats_rank_rows(array $list, string $nameKey, string $empty = '—'): string {
    if (!$list) {
        return '<div class="ss-empty">' . stream_stats_esc($empty) . '</div>';
    }
    $max = 1;
    foreach ($list as $row) {
        if (is_array($row)) {
            $max = max($max, (int)($row['views'] ?? 0));
        }
    }
    $html = '';
    foreach ($list as $i => $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = stream_stats_esc((string)($row[$nameKey] ?? '—'));
        $views = (int)($row['views'] ?? 0);
        $copies = (int)($row['copies'] ?? 0);
        $executes = (int)($row['executes'] ?? 0);
        $pct = $max > 0 ? (int)round($views / $max * 100) : 0;
        $flag = stream_stats_flag(stream_stats_cc($row));
        $html .= '<div class="ss-rank">'
            . '<div class="ss-rank-top">'
            . '<span class="ss-rank-n">' . str_pad((string)($i + 1), 2, '0', STR_PAD_LEFT) . '</span>'
            . $flag
            . '<span class="ss-rank-name">' . $name . '</span>'
            . '<span class="ss-rank-v">' . stream_stats_num($views) . '</span>'
            . '</div>'
            . '<div class="ss-bar"><i style="width:' . $pct . '%"></i></div>'
            . '<div class="ss-rank-sub">'
            . '<span>' . stream_stats_num($copies) . ' copy</span>'
            . '<span>' . stream_stats_num($executes) . ' exec</span>'
            . '</div>'
            . '</div>';
    }
    return $html;
}

/** @param array<string,mixed> $d */
function stream_stats_page_html(array $d, array $opts = []): string {
    $pathRaw = (string)($d['stream_path'] ?? '');
    $path = stream_stats_esc($pathRaw);
    $label = stream_stats_esc((string)($d['label'] ?? ''));
    $title = $label !== '' ? $label : $path;
    $gen = stream_stats_format_time((string)($d['generated_at'] ?? ''));
    $selfPath = stream_stats_esc((string)($opts['self_path'] ?? ($pathRaw !== '' ? '/' . $pathRaw . '/stats' : '/stats')));
    $jsonHref = stream_stats_esc((string)($opts['json_url'] ?? ($selfPath . '?format=json')));
    $liveOn = !empty($opts['live']);
    $liveHref = stream_stats_esc((string)($opts['live_url'] ?? ($selfPath . ($liveOn ? '' : '?live=1'))));

    $tot = is_array($d['totals'] ?? null) ? $d['totals'] : [];
    $f = is_array($d['funnel'] ?? null) ? $d['funnel'] : [];
    $views = (int)($tot['view'] ?? $f['views'] ?? 0);
    $copies = (int)($tot['copy'] ?? $f['copies'] ?? 0);
    $execs = (int)($tot['execute'] ?? $f['executes'] ?? 0);
    $bots = (int)($tot['bots'] ?? $f['bots'] ?? 0);
    $uniq = (int)($d['unique_ips'] ?? 0);
    $convCopy = (float)($f['conv_copy'] ?? 0);
    $convExec = (float)($f['conv_exec'] ?? 0);
    $convChain = (float)($f['conv_chain'] ?? 0);

    $chart = is_array($d['chart_data'] ?? null) ? $d['chart_data'] : [];
    $topCountries = is_array($d['top_countries'] ?? null) ? $d['top_countries'] : [];
    $topOs = is_array($d['top_os'] ?? null) ? $d['top_os'] : [];
    $topIps = is_array($d['top_ips'] ?? null) ? $d['top_ips'] : [];
    $recent = is_array($d['recent'] ?? null) ? $d['recent'] : [];

    $days = [];
    for ($i = 13; $i >= 0; $i--) {
        $key = date('Y-m-d', strtotime("-{$i} days"));
        $days[$key] = ['views' => 0, 'copies' => 0, 'executes' => 0];
    }
    foreach ($chart as $row) {
        if (!is_array($row)) {
            continue;
        }
        $key = substr((string)($row['day'] ?? ''), 0, 10);
        if ($key !== '' && isset($days[$key])) {
            $days[$key] = [
                'views' => (int)($row['views'] ?? 0),
                'copies' => (int)($row['copies'] ?? 0),
                'executes' => (int)($row['executes'] ?? 0),
            ];
        }
    }
    $chartLabels = array_map(static fn(string $d): string => substr($d, 5), array_keys($days));
    $chartViews = array_column(array_values($days), 'views');
    $chartCopies = array_column(array_values($days), 'copies');
    $chartExecs = array_column(array_values($days), 'executes');
    $chartJson = json_encode([
        'labels' => $chartLabels,
        'views' => $chartViews,
        'copies' => $chartCopies,
        'executes' => $chartExecs,
    ], JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT);

    $osHtml = '';
    $osMax = 1;
    foreach ($topOs as $row) {
        if (is_array($row)) {
            $osMax = max($osMax, (int)($row['views'] ?? 0));
        }
    }
    foreach ($topOs as $row) {
        if (!is_array($row)) {
            continue;
        }
        $name = stream_stats_esc((string)($row['os'] ?? 'unknown'));
        $v = (int)($row['views'] ?? 0);
        $pct = $osMax > 0 ? (int)round($v / $osMax * 100) : 0;
        $osHtml .= '<div class="ss-os">'
            . '<div class="ss-os-h"><b>' . $name . '</b><span>' . stream_stats_num($v) . '</span></div>'
            . '<div class="ss-bar"><i style="width:' . $pct . '%"></i></div>'
            . '</div>';
    }
    if ($osHtml === '') {
        $osHtml = '<div class="ss-empty">Нет данных</div>';
    }

    ob_start();
    ?>
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title><?= $title ?> · Статистика</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
<style><?= dash_ui_guest_skin_css() ?></style>
<style>
html,body{min-height:100%;overflow:auto}
*{scrollbar-width:thin;scrollbar-color:rgba(240,200,120,.35) #0a0a0a}
::-webkit-scrollbar{width:8px;height:8px}
::-webkit-scrollbar-track{background:#0a0a0a}
::-webkit-scrollbar-thumb{background:rgba(240,200,120,.38);border-radius:8px;border:2px solid #0a0a0a}
::-webkit-scrollbar-thumb:hover{background:rgba(240,200,120,.55)}
::-webkit-scrollbar-corner{background:#0a0a0a}
a{color:inherit;text-decoration:none}
.ss{position:relative;z-index:1;max-width:1120px;margin:0 auto;padding:28px 20px 40px}
.ss-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin-bottom:22px}
.ss-k{font-size:10px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#c9a04a;margin-bottom:8px}
.ss-title{font-size:clamp(1.5rem,2.6vw,2.05rem);font-weight:800;letter-spacing:-.045em;color:#f6f2ea;margin:0;line-height:1.1}
.ss-sub{margin-top:7px;color:#7d776c;font-size:12px;font-family:'JetBrains Mono',monospace}
.ss-act{display:flex;gap:8px}
.ss-btn{
  display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:999px;
  border:1px solid rgba(255,255,255,.08);background:rgba(255,255,255,.03);
  color:#9a9488;font-size:11px;font-weight:650;letter-spacing:.04em;
}
.ss-btn:hover{border-color:rgba(240,200,120,.3);color:#e8d5a3}
.ss-btn.is-on{border-color:rgba(240,200,120,.5);color:#f0c878;background:rgba(240,200,120,.08)}
.ss-funnel{
  display:grid;grid-template-columns:1fr 18px 1fr 18px 1fr;gap:0;align-items:stretch;
  background:linear-gradient(180deg,#101010,#0c0c0c);border:1px solid rgba(240,200,120,.16);border-radius:16px;overflow:hidden;
  margin-bottom:12px;
}
.ss-step{padding:20px 22px 18px;min-width:0}
.ss-step-l{font-size:11px;color:#8e887c;text-transform:uppercase;letter-spacing:.08em;font-weight:600;margin-bottom:10px}
.ss-step-n{font-family:'JetBrains Mono',monospace;font-size:clamp(1.45rem,2.4vw,2rem);font-weight:600;letter-spacing:-.04em;color:#f0c878;line-height:1}
.ss-step-s{margin-top:10px;font-size:12px;color:#7d776c}
.ss-step-s b{color:#e8d5a3;font-weight:650}
.ss-bridge{display:flex;align-items:center;justify-content:center;color:#5c574e;font-size:16px;background:linear-gradient(#1a1a1a,#1a1a1a) center/1px 46% no-repeat}
.ss-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px}
.ss-kpi{padding:14px 16px;border-radius:14px;background:#0d0d0d;border:1px solid rgba(255,255,255,.06)}
.ss-kpi i{display:block;font-style:normal;font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#7d776c;margin-bottom:6px;font-weight:700}
.ss-kpi b{display:block;font-family:'JetBrains Mono',monospace;font-size:1.15rem;color:#f3ead4;letter-spacing:-.03em}
.ss-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(280px,.85fr);gap:12px;margin-bottom:12px}
.ss-card{background:#0d0d0d;border:1px solid rgba(255,255,255,.06);border-radius:16px;overflow:hidden;min-width:0}
.ss-card-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 0}
.ss-card-t{font-size:13px;font-weight:650;color:#ece6da}
.ss-card-c{font-family:'JetBrains Mono',monospace;font-size:11px;color:#c9a04a}
.ss-card-b{padding:12px 16px 16px}
.ss-chart{height:228px;position:relative}
.ss-chart canvas{display:block;width:100%!important;height:100%!important}
.ss-ranks{display:flex;flex-direction:column;gap:11px;max-height:248px;overflow:auto;padding-right:4px}
.ss-rank-n{font-family:'JetBrains Mono',monospace;font-size:10px;color:#6a655c;min-width:1.4em}
.ss-rank-top{display:flex;align-items:center;gap:8px}
.ss-rank-name{flex:1;min-width:0;font-size:13px;color:#ece6da;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ss-rank-v{font-family:'JetBrains Mono',monospace;font-size:12px;color:#f0c878}
.ss-rank-sub{display:flex;gap:12px;margin-top:5px;font-family:'JetBrains Mono',monospace;font-size:10px;color:#6a655c}
.ss-bar{height:3px;background:rgba(255,255,255,.05);border-radius:99px;overflow:hidden;margin-top:6px}
.ss-bar i{display:block;height:100%;background:linear-gradient(90deg,#c9a04a,#f0c878);border-radius:99px}
.ss-flag{width:16px;height:12px;border-radius:2px;object-fit:cover;flex-shrink:0}
.ss-osrow{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:12px}
.ss-os{padding:12px 14px;border-radius:14px;background:#0d0d0d;border:1px solid rgba(255,255,255,.06)}
.ss-os-h{display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#ece6da}
.ss-os-h span{font-family:'JetBrains Mono',monospace;color:#f0c878}
.ss-bottom{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,.85fr);gap:12px}
.ss-tbl{overflow:auto;max-height:360px}
table{width:100%;border-collapse:collapse}
th{position:sticky;top:0;background:#111;padding:8px 12px;text-align:left;font-size:10px;font-weight:700;color:#9a8b62;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid rgba(240,200,120,.14)}
td{padding:9px 12px;font-size:12px;border-bottom:1px solid rgba(255,255,255,.04);color:#cfc8ba}
tr:hover td{background:rgba(240,200,120,.035)}
.td-n{font-family:'JetBrains Mono',monospace;text-align:right;font-variant-numeric:tabular-nums;color:#e8d5a3}
.mono{font-family:'JetBrains Mono',monospace;font-size:11px;color:#a39b8c}
.ss-feed{display:flex;flex-direction:column;max-height:360px;overflow:auto}
.ss-feed-row{display:grid;grid-template-columns:72px minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:8px 2px;border-bottom:1px solid rgba(255,255,255,.04)}
.ss-feed-row:last-child{border-bottom:0}
.ss-feed-t{font-size:11px;color:#6a655c}
.ss-feed-ip{font-family:'JetBrains Mono',monospace;font-size:12px;color:#ece6da;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ss-feed-g{font-size:11px;color:#7d776c;white-space:nowrap}
.ss-empty{color:#6a655c;font-size:12px;padding:18px 0}
.tag{display:inline-flex;align-items:center;border-radius:6px;padding:2px 7px;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.tag-view{background:#141414;color:#c9a04a;border:1px solid rgba(240,200,120,.2)}
.tag-copy{background:#16140e;color:#f0c878;border:1px solid rgba(240,200,120,.32)}
.tag-execute{background:#e4c070;color:#1a1408}
.tag-vm{background:#1a0c0c;color:#f08080;border:1px solid rgba(240,128,128,.35)}
.tag-bot{background:#16140e;color:#d4b06a;border:1px solid rgba(212,176,106,.35)}
@media (max-width:900px){
  .ss-funnel,.ss-kpis,.ss-grid,.ss-osrow,.ss-bottom{grid-template-columns:1fr}
  .ss-bridge{display:none}
  .ss-head{align-items:flex-start;flex-direction:column}
  .ss-feed-row{grid-template-columns:64px minmax(0,1fr) auto}
  .ss-feed-g{display:none}
}
</style>
<?php if ($liveOn): ?>
<meta http-equiv="refresh" content="30">
<?php endif; ?>
</head>
<body>
<div class="app-bg" aria-hidden="true"><div class="bg-layer bg-base"></div><div class="bg-layer bg-vignette"></div></div>
<div class="ss">
  <header class="ss-head">
    <div>
      <div class="ss-k">Статистика потока</div>
      <h1 class="ss-title"><?= $title ?></h1>
      <div class="ss-sub"><?= $selfPath ?> · <?= $gen ?></div>
    </div>
    <div class="ss-act">
      <a class="ss-btn" href="<?= $jsonHref ?>">JSON</a>
      <a class="ss-btn<?= $liveOn ? ' is-on' : '' ?>" href="<?= $liveHref ?>"><?= $liveOn ? 'Live · 30с' : 'Live' ?></a>
    </div>
  </header>

  <div class="ss-funnel">
    <div class="ss-step">
      <div class="ss-step-l">Просмотры</div>
      <div class="ss-step-n"><?= stream_stats_num($views) ?></div>
      <div class="ss-step-s">вся воронка</div>
    </div>
    <div class="ss-bridge">›</div>
    <div class="ss-step">
      <div class="ss-step-l">Скопировано</div>
      <div class="ss-step-n"><?= stream_stats_num($copies) ?></div>
      <div class="ss-step-s"><b><?= stream_stats_esc((string)$convCopy) ?>%</b> от просмотров</div>
    </div>
    <div class="ss-bridge">›</div>
    <div class="ss-step">
      <div class="ss-step-l">Запущено</div>
      <div class="ss-step-n"><?= stream_stats_num($execs) ?></div>
      <div class="ss-step-s"><b><?= stream_stats_esc((string)$convExec) ?>%</b> view · <b><?= stream_stats_esc((string)$convChain) ?>%</b> copy→exec</div>
    </div>
  </div>

  <div class="ss-kpis">
    <div class="ss-kpi"><i>Уникальные IP</i><b><?= stream_stats_num($uniq) ?></b></div>
    <div class="ss-kpi"><i>Copy rate</i><b><?= stream_stats_esc((string)$convCopy) ?>%</b></div>
    <div class="ss-kpi"><i>Exec rate</i><b><?= stream_stats_esc((string)$convExec) ?>%</b></div>
    <div class="ss-kpi"><i><?= $bots > 0 ? 'Боты / VM' : 'Copy → exec' ?></i><b><?= $bots > 0 ? stream_stats_num($bots) : stream_stats_esc((string)$convChain) . '%' ?></b></div>
  </div>

  <div class="ss-grid">
    <section class="ss-card">
      <div class="ss-card-h"><div class="ss-card-t">Активность · 14 дней</div></div>
      <div class="ss-card-b"><div class="ss-chart"><canvas id="chart"></canvas></div></div>
    </section>
    <section class="ss-card">
      <div class="ss-card-h">
        <div class="ss-card-t">Страны</div>
        <span class="ss-card-c"><?= count($topCountries) ?></span>
      </div>
      <div class="ss-card-b"><div class="ss-ranks"><?= stream_stats_rank_rows($topCountries, 'country', 'Нет данных') ?></div></div>
    </section>
  </div>

  <div class="ss-osrow"><?= $osHtml ?></div>

  <div class="ss-bottom">
    <section class="ss-card">
      <div class="ss-card-h">
        <div class="ss-card-t">IP</div>
        <span class="ss-card-c"><?= count($topIps) ?></span>
      </div>
      <div class="ss-tbl">
        <table>
          <thead>
            <tr>
              <th>Адрес</th>
              <th>Гео</th>
              <th class="td-n">View</th>
              <th class="td-n">Copy</th>
              <th class="td-n">Exec</th>
              <th>Визит</th>
            </tr>
          </thead>
          <tbody>
          <?php if (!$topIps): ?>
            <tr><td colspan="6" class="ss-empty">Нет данных</td></tr>
          <?php endif; ?>
          <?php foreach ($topIps as $row):
              if (!is_array($row)) continue;
              $flags = '';
              if (!empty($row['is_vm'])) $flags .= ' <span class="tag tag-vm">VM</span>';
              if (!empty($row['is_bot'])) $flags .= ' <span class="tag tag-bot">bot</span>';
              $cc = stream_stats_cc($row);
              $geo = trim((string)($row['country'] ?? '') . (!empty($row['city']) ? ', ' . $row['city'] : ''));
          ?>
            <tr>
              <td class="mono"><?= stream_stats_esc((string)($row['ip'] ?? '')) ?><?= $flags ?></td>
              <td><?= stream_stats_flag($cc) ?> <?= $geo !== '' ? stream_stats_esc($geo) : '—' ?></td>
              <td class="td-n"><?= stream_stats_num($row['views'] ?? 0) ?></td>
              <td class="td-n"><?= stream_stats_num($row['copies'] ?? 0) ?></td>
              <td class="td-n"><?= stream_stats_num($row['executes'] ?? 0) ?></td>
              <td class="mono" title="<?= stream_stats_esc(stream_stats_format_time((string)($row['last_seen'] ?? ''))) ?>"><?= stream_stats_esc(stream_stats_rel_time((string)($row['last_seen'] ?? ''))) ?></td>
            </tr>
          <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    </section>

    <section class="ss-card">
      <div class="ss-card-h">
        <div class="ss-card-t">События</div>
        <span class="ss-card-c"><?= count($recent) ?></span>
      </div>
      <div class="ss-card-b">
        <div class="ss-feed">
        <?php if (!$recent): ?>
          <div class="ss-empty">Нет данных</div>
        <?php endif; ?>
        <?php foreach ($recent as $row):
            if (!is_array($row)) continue;
            $ev = (string)($row['event'] ?? 'view');
            $loc = trim((string)($row['city'] ?? '') ?: (string)($row['country'] ?? ''));
            $cc = stream_stats_cc($row);
        ?>
          <div class="ss-feed-row">
            <span class="ss-feed-t"><?= stream_stats_esc(stream_stats_rel_time((string)($row['created_at'] ?? ''))) ?></span>
            <span class="ss-feed-ip"><?= stream_stats_esc((string)($row['ip'] ?? '')) ?></span>
            <span class="ss-feed-g"><?= stream_stats_flag($cc) ?> <?= $loc !== '' ? stream_stats_esc($loc) : '—' ?></span>
            <?= stream_stats_ev_tag($ev, !empty($row['is_vm']), !empty($row['is_bot'])) ?>
          </div>
        <?php endforeach; ?>
        </div>
      </div>
    </section>
  </div>

</div>
<script>
(function () {
  var raw = <?= $chartJson ?: '{}' ?>;
  var el = document.getElementById('chart');
  if (!el || !window.Chart || !raw.labels) return;
  var font = { size: 10, family: 'JetBrains Mono' };
  new Chart(el.getContext('2d'), {
    type: 'line',
    data: {
      labels: raw.labels,
      datasets: [
        { label: 'Просмотры', data: raw.views, yAxisID: 'y', borderColor: '#6e6758', backgroundColor: 'rgba(240,200,120,.12)', tension: .3, fill: 'origin', pointRadius: 0, pointHoverRadius: 3, borderWidth: 1.5, spanGaps: true },
        { label: 'Копии', data: raw.copies, yAxisID: 'y1', borderColor: '#c9a04a', backgroundColor: 'rgba(201,160,74,.22)', tension: .3, fill: 'origin', pointRadius: 0, pointHoverRadius: 3, borderWidth: 2, spanGaps: true },
        { label: 'Запуски', data: raw.executes, yAxisID: 'y1', borderColor: '#8ec8a3', backgroundColor: 'rgba(142,200,163,.20)', tension: .3, fill: 'origin', pointRadius: 0, pointHoverRadius: 3, borderWidth: 2, spanGaps: true }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#8e887c', font: font, boxWidth: 8, padding: 14, usePointStyle: true, pointStyle: 'line' } },
        tooltip: {
          backgroundColor: '#121212',
          borderColor: 'rgba(240,200,120,.22)',
          borderWidth: 1,
          titleColor: '#e8d5a3',
          bodyColor: '#cfc8ba',
          titleFont: font,
          bodyFont: font,
          padding: 10,
          boxWidth: 8,
          boxHeight: 8
        }
      },
      scales: {
        x: {
          offset: false,
          ticks: { color: '#5c574e', font: font, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
          grid: { color: 'rgba(255,255,255,.03)' },
          border: { display: false }
        },
        y: {
          id: 'y',
          position: 'left',
          ticks: { color: '#5c574e', font: font, precision: 0, maxTicksLimit: 5 },
          grid: { color: 'rgba(255,255,255,.04)' },
          border: { display: false },
          beginAtZero: true
        },
        y1: {
          id: 'y1',
          position: 'right',
          ticks: { color: '#8a7a55', font: font, precision: 0, maxTicksLimit: 5 },
          grid: { drawOnChartArea: false },
          border: { display: false },
          beginAtZero: true
        }
      }
    }
  });
})();
</script>
</body>
</html>
    <?php
    return (string)ob_get_clean();
}
