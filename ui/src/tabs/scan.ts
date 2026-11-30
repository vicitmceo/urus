// @ts-nocheck
function revealTabPane(name) {
  if (name === 'stats') return;
  const pane = document.getElementById('tab-' + name);
  if (!pane) return;
  pane.classList.add('is-revealed', 'is-alive');
  pane.classList.remove('is-first-reveal', 'items-animate');
}

function markTabItemsEntered(pane) {
  pane?.querySelectorAll('.tab-item-in:not([data-entered])').forEach(el => {
    el.dataset.entered = '1';
  });
}

function animateNewTabItems(pane) {

  markTabItemsEntered(pane);
}

function fileExtIcon(ext) {
  const e = String(ext || '').toLowerCase();
  if (e === 'exe') return '<svg class="anim-cpu" viewBox="0 0 24 24"><rect class="cpu-body" x="4" y="4" width="16" height="16" rx="2"/><rect class="cpu-core" x="9" y="9" width="6" height="6" rx="1"/><path class="cpu-pin" d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>';
  if (e === 'dll') return '<svg class="anim-file" viewBox="0 0 24 24"><path class="file-body" d="M12 2L2 7l10 5 10-5-10-5z"/><path class="file-fold" d="M2 17l10 5 10-5"/><path class="file-fold" d="M2 12l10 5 10-5"/></svg>';
  if (e === 'msi') return '<svg class="anim-file" viewBox="0 0 24 24"><path class="file-body" d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline class="file-fold" points="3.27 6.96 12 12.01 20.73 6.96"/><line class="file-fold" x1="12" y1="22.08" x2="12" y2="12"/></svg>';
  return '<svg class="anim-file" viewBox="0 0 24 24"><path class="file-body" d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline class="file-fold" points="13 2 13 9 20 9"/></svg>';
}

function streamCardIcon() {
  return '<svg class="anim-link" viewBox="0 0 24 24"><path class="link-a" d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path class="link-b" d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
}

let _scanState = null;
let _scanBusy = false;
let _scanCooldownTimer = null;

function formatScanCooldown(sec) {
  sec = Math.max(0, parseInt(sec, 10) || 0);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

function stopScanCooldownTimer() {
  if (_scanCooldownTimer) { clearInterval(_scanCooldownTimer); _scanCooldownTimer = null; }
}

function startScanCooldownTimer(sec) {
  stopScanCooldownTimer();
  let left = Math.max(0, parseInt(sec, 10) || 0);
  _scanCooldownTimer = setInterval(() => {
    left--;
    if (_scanState) _scanState.cooldown_sec = left;
    if (left <= 0) {
      stopScanCooldownTimer();
      loadScanStatus();
      return;
    }
    const pill = document.getElementById('scanStatusPill');
    if (pill) pill.textContent = t('scan_cooldown', { time: formatScanCooldown(left) });
  }, 1000);
}

function renderScanFileSelect(files) {
  const sel = document.getElementById('scanFileSelect');
  if (!sel) return;
  const prev = sel.value;
  const all = files || [];
  const scannable = all.filter(f => f.can_scan);
  sel.innerHTML = '<option value="">' + escHtml(t('scan_pick_ph')) + '</option>'
    + all.map(f => {
      const label = (f.label || f.file_name || f.token) + ' · ' + fmtBytes(f.file_size);
      let suffix = '';
      if (!f.can_scan) {
        if (f.scan_block === 'too_large') suffix = ' (max 20 MB)';
        else if (f.scan_block === 'missing') suffix = ' (missing)';
        else if (f.scan_block === 'no_sub') suffix = ' (no sub)';
        else if (f.scan_block === 'bad_ext') suffix = ' (bad type)';
      }
      const dis = f.can_scan ? '' : ' disabled';
      return '<option value="' + escAttr(f.token) + '"' + dis + '>' + escHtml(label + suffix) + '</option>';
    }).join('');
  if (prev && scannable.some(f => f.token === prev)) sel.value = prev;
  else if (scannable.length === 1) sel.value = scannable[0].token;
  refreshCustomSelect(sel);
  scanFileChanged();
  updateScanEmptyState(all, scannable);
}

function updateScanEmptyState(all, scannable) {
  const body = document.getElementById('scanEmptyBody');
  const empty = document.getElementById('scanEmpty');
  if (!body || !empty || empty.classList.contains('hidden')) return;
  const fileIco = '<svg viewBox="0 0 24 24"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>';
  const shieldIco = '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>';
  if (!all.length) {
    body.innerHTML = emptyStateHtml({
      title: t('no_files'),
      sub: t('scan_no_files'),
      actionLabel: t('empty_streams_need_file_cta'),
      actionOnclick: "goTab('files')",
      icon: fileIco,
    });
    return;
  }
  if (!scannable.length) {
    body.innerHTML = emptyStateHtml({
      title: t('scan_no_scannable'),
      sub: t('scan_upload_sub'),
      actionLabel: t('empty_streams_need_file_cta'),
      actionOnclick: "goTab('files')",
      icon: fileIco,
    });
    return;
  }
  body.innerHTML = emptyStateHtml({
    title: t('scan_no_report'),
    sub: t('scan_empty_ready_sub'),
    icon: shieldIco,
  });
}

function scanFileChanged() {
  const sel = document.getElementById('scanFileSelect');
  const meta = document.getElementById('scanFileMeta');
  const btn = document.getElementById('scanRunBtn');
  const token = sel?.value || '';
  const file = (_scanState?.files || []).find(f => f.token === token);
  if (meta) {
    if (!file) meta.textContent = t('scan_upload_sub');
    else if (!file.can_scan) {
      if (file.scan_block === 'too_large') meta.textContent = 'max 20 MB';
      else if (file.scan_block === 'no_sub') meta.textContent = t('scan_no_sub');
      else meta.textContent = file.scan_block || '';
    }
    else meta.textContent = fmtBytes(file.file_size) + ' · ' + (file.file_ext || '').toUpperCase();
  }
  if (btn) btn.disabled = _scanBusy || !_scanState?.can_scan || !token || !file?.can_scan;
}

function setScanProgress(on) {
  const el = document.getElementById('scanProgress');
  const empty = document.getElementById('scanEmpty');
  const summary = document.getElementById('scanSummary');
  const reportWrap = document.getElementById('scanReportWrap');
  if (!el) return;
  el.classList.toggle('is-on', !!on);
    el.classList.remove('hidden');
  el.setAttribute('aria-busy', on ? 'true' : 'false');
  if (on) {
    empty?.classList.add('hidden');
    summary?.classList.add('hidden');
    reportWrap?.classList.add('hidden');
    renderScanDebug('', false);
  }
}

function renderScanDebug(msg, ok) {
  const el = document.getElementById('scanDebug');
  if (!el) return;

  if (!msg || ok) {
  el.classList.add('hidden');
    el.classList.remove('ok');
  el.textContent = '';
    return;
  }
  el.classList.remove('hidden', 'ok');
  el.textContent = t('scan_debug') + ': ' + msg;
}

function renderScanTransportHint(data) {
  if (!data.curl_enabled) {
    renderScanDebug('PHP curl missing — enable extension=curl in C:\\php\\php.ini', false);
    return;
  }
  if (data.last_error) {
    renderScanDebug(data.last_error, false);
  } else {
    renderScanDebug('', false);
  }
}

function renderScanLast(last) {
  const summary = document.getElementById('scanSummary');
  const reportWrap = document.getElementById('scanReportWrap');
  const empty = document.getElementById('scanEmpty');
  const tab = document.getElementById('tab-scan');

  if (_scanBusy) {
    setScanProgress(true);
    return;
  }

  setScanProgress(false);

  if (!last || !(last.total_engines > 0 || last.filename)) {
    summary?.classList.add('hidden');
    reportWrap?.classList.add('hidden');
    empty?.classList.remove('hidden');
    tab?.classList.remove('has-report');
    const files = _scanState?.files || [];
    updateScanEmptyState(files, files.filter(f => f.can_scan));
    return;
  }

  summary?.classList.remove('hidden');
  empty?.classList.add('hidden');
  tab?.classList.add('has-report');

  const nameEl = document.getElementById('scanSummaryName');
  const metaEl = document.getElementById('scanSummaryMeta');
  if (nameEl) nameEl.textContent = last.filename || '—';
  const detections = last.detections || 0;
  const total = last.total_engines || 0;
  const elapsed = Number(last.elapsed || 0);
  if (metaEl) {
    metaEl.textContent = t('scan_detections', { d: detections, t: total })
      + ' · ' + t('scan_elapsed', { s: elapsed.toFixed(1) })
      + (last.created_at ? ' · ' + last.created_at : '');
  }
  const verdictEl = document.getElementById('scanSummaryVerdict');
  if (verdictEl) {
    verdictEl.textContent = detections > 0 ? t('scan_verdict_malicious') : t('scan_verdict_clean');
    verdictEl.className = 'scan-verdict ' + (detections > 0 ? 'malicious' : 'clean');
  }
  const link = document.getElementById('scanReportLink');
  if (link) {
    if (last.report_url) {
      link.href = last.report_url;
      link.style.display = '';
    } else {
      link.style.display = 'none';
    }
  }

  const frame = document.getElementById('scanReportFrame');
  if (last.report_url && reportWrap && frame) {
    reportWrap.classList.remove('hidden');
    if (frame.src !== last.report_url) frame.src = last.report_url;
  } else {
    reportWrap?.classList.add('hidden');
    if (frame) frame.removeAttribute('src');
  }
}

function renderScanUI(data) {
  if (!data) return;
  const pill = document.getElementById('scanStatusPill');
  if (!pill) return;

  renderScanFileSelect(data.files || []);
  renderScanTransportHint(data);

  pill.className = 'scan-status-pill';
  if (_scanBusy) {
    pill.classList.add('busy');
    pill.textContent = t('scan_running');
  } else if (!data.configured) {
    pill.classList.add('off');
    pill.textContent = t('scan_not_configured');
    stopScanCooldownTimer();
  } else if ((data.cooldown_sec || 0) > 0) {
    pill.classList.add('wait');
    pill.textContent = t('scan_cooldown', { time: formatScanCooldown(data.cooldown_sec) });
    if (!_scanCooldownTimer) startScanCooldownTimer(data.cooldown_sec);
  } else {
    pill.classList.add('ready');
    pill.textContent = t('scan_ready');
    stopScanCooldownTimer();
  }

  scanFileChanged();
  renderScanLast(data.last);
}

async function loadScanStatus() {
  try {
    const res = await fetch(STATS_API + '?action=scan_status', FETCH_OPTS);
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) {
      renderScanDebug('Bad JSON: ' + text.slice(0, 200), false);
      return null;
    }
    _scanState = data;
    renderScanUI(data);
    return data;
  } catch (e) {
    renderScanDebug(String(e.message || e), false);
    return null;
  }
}

function loadScan() { return loadScanStatus(); }

function runScanSelected() {
  const token = document.getElementById('scanFileSelect')?.value || '';
  if (!token || _scanBusy || !_scanState?.can_scan) return;
  runScanToken(token);
}

async function runScanToken(token) {
  if (!token || _scanBusy || !_scanState?.can_scan) return;
  _scanBusy = true;
  setScanProgress(true);
  renderScanUI(Object.assign({}, _scanState || {}, { can_scan: false, last_error: '' }));

  const fd = new FormData();
  fd.append('action', 'scan_run');
  fd.append('token', token);

  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) {
      renderScanDebug('Bad JSON: ' + text.slice(0, 300), false);
      return;
    }
    if (data.error) {
      let msg = data.detail || data.error;
      if (data.error === 'scan_cooldown') msg = t('scan_err_cooldown');
      else if (data.error === 'antitotal_not_configured') msg = t('scan_not_configured');
      else if (data.error === 'antitotal_network') msg = t('scan_err_network') + (data.detail ? ': ' + data.detail : '');
      else if (data.error === 'antitotal_http') msg = (data.detail || t('scan_err_http')) + (data.http ? ' (HTTP ' + data.http + ')' : '');
      else if (data.error === 'file_too_large') msg = 'max 20 MB (AntiTotal limit)';
      renderScanDebug(msg + (data.wall_sec ? ' · ' + data.wall_sec + 's' : ''), false);
      return;
    }
  } catch (e) {
    renderScanDebug(String(e.message || e), false);
  } finally {
    _scanBusy = false;
    await loadScanStatus();
    setScanProgress(false);

    const summary = document.getElementById('scanSummary');
    const empty = document.getElementById('scanEmpty');
    const reportWrap = document.getElementById('scanReportWrap');
    const hasSummary = summary && !summary.classList.contains('hidden');
    const hasReport = reportWrap && !reportWrap.classList.contains('hidden');
    if (!hasSummary && !hasReport) empty?.classList.remove('hidden');
    scanFileChanged();
  }
}
