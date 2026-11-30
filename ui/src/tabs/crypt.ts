// @ts-nocheck
let _buildState = null;
let _buildBusy = false;
let _buildPollTimer = null;
let _buildLiveTimer = null;
let _autoRecryptLock = false;
let _buildJustOk = false;
let _buildOkTimer = null;
let _wasBuildRunning = false;

function stopBuildPoll() {
  if (_buildPollTimer) { clearInterval(_buildPollTimer); _buildPollTimer = null; }
}

function stopBuildLivePoll() {
  if (_buildLiveTimer) { clearInterval(_buildLiveTimer); _buildLiveTimer = null; }
}

function startBuildLivePoll() {
  if (_buildLiveTimer) return;
  _buildLiveTimer = setInterval(() => {
    if (document.getElementById('tab-build')?.classList.contains('active')) {
      loadBuildStatus(true);
    }
  }, 2000);
}

function startBuildPoll() {
  stopBuildPoll();
  _buildPollTimer = setInterval(() => {
    if (document.getElementById('tab-build')?.classList.contains('active') && !_buildBusy) {
      loadBuildStatus(true);
    }
  }, 5000);
}

function syncBuildPollers(data) {
  const cfg = data?.config || {};
  const autoOn = (parseInt(cfg.auto_recrypt_hours ?? 0, 10) || 0) > 0;
  const running = _buildBusy || !!data?.running;
  if (running) {
    startBuildLivePoll();
  } else {
    stopBuildLivePoll();
  }
  if (autoOn && !running) startBuildPoll();
  else if (!autoOn) stopBuildPoll();
}

function showBuildOk() {
  if (_buildOkTimer) clearTimeout(_buildOkTimer);
  _buildJustOk = true;
  setBuildVisual('ok');
  _buildOkTimer = setTimeout(() => {
    _buildJustOk = false;
    setBuildVisual('idle');
  }, 3500);
}

function setBuildVisual(state, msg) {
  const wrap = document.getElementById('buildStatusWrap');
  const run = document.getElementById('buildStatusRunning');
  const ok = document.getElementById('buildStatusOk');
  const err = document.getElementById('buildStatusErr');
  const errT = document.getElementById('buildStatusErrText');
  wrap?.classList.toggle('is-idle', state === 'idle');
  run?.classList.toggle('hidden', state !== 'running');
  ok?.classList.toggle('hidden', state !== 'ok');
  err?.classList.toggle('hidden', state !== 'error');
  if (errT) errT.textContent = msg || '';
}

function renderBuildVisual(data) {
  const st = data?.last?.status || '';
  const isRunning = !!data?.running || st === 'running' || st === 'queued';
  if (isRunning) {
    _wasBuildRunning = true;
    if (_buildOkTimer) { clearTimeout(_buildOkTimer); _buildOkTimer = null; }
    _buildJustOk = false;
    setBuildVisual('running');
    return;
  }
  if (_buildJustOk) {
    setBuildVisual('ok');
    return;
  }
  if (_wasBuildRunning && data?.last?.status === 'ok') {
    _wasBuildRunning = false;
    showBuildOk();
    return;
  }
  if (data?.last?.status === 'fail') {
    _wasBuildRunning = false;
    setBuildVisual('error', data.last.error_msg || t('build_err_step'));
    return;
  }
  _wasBuildRunning = false;
  setBuildVisual('idle');
}

function renderBuildPayloadSelect(payloads, activeToken) {
  const sel = document.getElementById('buildPayloadSelect');
  if (!sel) return;
  const prev = sel.value;
  const all = payloads || [];
  sel.innerHTML = '<option value="">' + escHtml(t('scan_pick_ph')) + '</option>'
    + all.map(p => {
      const label = (p.label || p.original_name || p.token) + ' · ' + fmtBytes(p.file_size);
      const suffix = p.file_exists ? '' : ' (missing)';
      const dis = p.file_exists ? '' : ' disabled';
      return '<option value="' + escAttr(p.token) + '"' + dis + '>' + escHtml(label + suffix) + '</option>';
    }).join('');
  const pick = activeToken || prev;
  if (pick && all.some(p => p.token === pick && p.file_exists)) sel.value = pick;
  else if (all.length === 1 && all[0].file_exists) sel.value = all[0].token;
  refreshCustomSelect(sel);
}

function buildFileChanged() {
  const sel = document.getElementById('buildPayloadSelect');
  const btn = document.getElementById('buildRunBtn');
  const token = sel?.value || '';
  const payload = (_buildState?.payloads || []).find(p => p.token === token);
  if (btn) btn.disabled = _buildBusy || !_buildState?.can_build || !token || !payload?.file_exists;
}

function formatBuildNextRun(iso, isRunning) {
  if (!iso) return '—';
  if (isRunning) return t('build_running_now');
  const ts = Date.parse(String(iso).replace(' ', 'T') + 'Z');
  if (!ts || Number.isNaN(ts)) return iso;
  const sec = Math.max(0, Math.round((ts - Date.now()) / 1000));
  if (sec <= 0) return t('build_due_now');
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm ' + (sec % 60) + 's';
  return sec + 's';
}

function renderBuildUI(data) {
  if (!data) return;
  const pill = document.getElementById('buildStatusPill');
  const meta = document.getElementById('buildMeta');
  const outMeta = document.getElementById('buildOutputMeta');
  if (!pill) return;

  const cfg = data.config || {};
  renderBuildPayloadSelect(data.payloads || [], cfg.payload_token || '');

  const autoSel = document.getElementById('buildAutoSelect');
  if (autoSel) {
    autoSel.value = String(cfg.auto_recrypt_hours ?? data.auto_recrypt?.hours ?? 0);
    refreshCustomSelect(autoSel);
  }
  const labelInput = document.getElementById('buildLabelInput');
  if (labelInput && document.activeElement !== labelInput) {
    labelInput.value = cfg.output_label || (cfg.output?.label || '');
  }

  if (meta) {
    const parts = [];
    if (data.caller_root) parts.push(data.caller_root);
    if (data.go_version) parts.push(data.go_version);
    if (data.host_os) parts.push(t('build_host') + ': ' + data.host_os);
    meta.textContent = parts.length ? parts.join(' · ') : '—';
  }

  if (outMeta) {
    const lines = [];
    if (cfg.output?.token) {
      lines.push(t('build_output_slot') + ': ' + (cfg.output.label || cfg.output.token.slice(0, 12) + '…')
        + (cfg.output.file_exists ? ' · ' + fmtBytes(cfg.output.file_size) : ' (missing)'));
    }
    const autoH = parseInt(cfg.auto_recrypt_hours ?? 0, 10) || 0;
    const isRunning = _buildBusy || data.running || data.last?.status === 'running';
    if (autoH > 0) {
      lines.push(t('build_next_run') + ': ' + formatBuildNextRun(cfg.next_build_at || data.auto_recrypt?.next_build_at, isRunning));
    }
    if (cfg.payload?.token) {
      lines.push(t('build_source_hint') + ' · ' + (cfg.payload.label || cfg.payload.token.slice(0, 12)));
    } else if (!(data.payloads || []).length) {
      lines.push(t('build_no_payload'));
    }
    outMeta.textContent = lines.join('\n');
  }

  pill.className = 'scan-status-pill';
  if (_buildBusy || data.running) {
    pill.classList.add('busy');
    const q = data.queue || {};
    const queuedN = parseInt(q.queued ?? 0, 10) || 0;
    pill.textContent = (data.last?.status === 'queued' && queuedN > 0)
      ? t('build_running') + (queuedN > 1 ? ' · ' + queuedN : '')
      : t('build_running');
  } else if (!data.configured) {
    pill.classList.add('off');
    pill.textContent = t('build_not_configured');
  } else if (!(data.payloads || []).some(p => p.file_exists)) {
    pill.classList.add('off');
    pill.textContent = t('build_no_payload');
  } else {
    pill.classList.add('ready');
    pill.textContent = t('build_ready');
  }

  renderBuildVisual(data);

  buildFileChanged();
  syncBuildPollers(data);
}

async function loadBuildStatus(silent) {
  try {
    const res = await fetch(STATS_API + '?action=build_status', FETCH_OPTS);
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) {
      if (!silent) setBuildVisual('error', 'Bad JSON');
      return null;
    }
    _buildState = data;
    renderBuildUI(data);
    if (document.getElementById('tab-build')?.classList.contains('active')) {
      maybeTriggerAutoRecrypt(data);
    }
    return data;
  } catch (e) {
    if (!silent) setBuildVisual('error', String(e.message || e));
    return null;
  }
}

function maybeTriggerAutoRecrypt(data) {
  if (_buildBusy || _autoRecryptLock || data?.running) return;
  const cfg = data?.config || {};
  const autoH = parseInt(cfg.auto_recrypt_hours ?? 0, 10) || 0;
  if (autoH <= 0) return;
  const token = cfg.payload_token || document.getElementById('buildPayloadSelect')?.value || '';
  if (!token) return;
  const next = cfg.next_build_at || data?.auto_recrypt?.next_build_at;
  if (!next) return;
  const ts = Date.parse(String(next).replace(' ', 'T') + 'Z');
  if (Number.isNaN(ts) || Date.now() < ts - 1500) return;
  _autoRecryptLock = true;
  runBuildToken(token).finally(() => { _autoRecryptLock = false; });
}

function loadBuild() {
  return loadBuildStatus(false);
}

async function saveCryptSettings() {
  const btn = document.getElementById('buildSaveBtn');
  if (btn) btn.disabled = true;
  const fd = new FormData();
  fd.append('action', 'crypt_settings');
  fd.append('payload_token', document.getElementById('buildPayloadSelect')?.value || '');
  fd.append('auto_recrypt_hours', document.getElementById('buildAutoSelect')?.value || '0');
  fd.append('output_label', document.getElementById('buildLabelInput')?.value?.trim() || '');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.error) {
      alert(data.error);
      return;
    }
    _buildState = Object.assign({}, _buildState || {}, { config: data.config });
    await loadBuildStatus(false);
  } catch (e) {
    alert(String(e.message || e));
  } finally {
    if (btn) btn.disabled = false;
  }
}

function handleCryptDrop(e) {
  e.preventDefault();
  e.currentTarget.closest('.upload-zone')?.classList.remove('drag');
  const file = e.dataTransfer?.files?.[0];
  if (file) uploadCryptPayload(file);
}

async function uploadCryptPayload(file) {
  if (!file) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext !== 'exe') { alert('exe only'); return; }
  const fd = new FormData();
  fd.append('action', 'crypt_upload');
  fd.append('file', file);
  fd.append('label', file.name);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.error) {
      alert(data.error);
      return;
    }
    await loadBuildStatus(false);
  } catch (e) {
    alert(String(e.message || e));
  }
}

function runBuildSelected() {
  const token = document.getElementById('buildPayloadSelect')?.value || '';
  if (!token || _buildBusy || !_buildState?.can_build) return;
  runBuildToken(token);
}

async function runBuildToken(token) {
  if (!token || _buildBusy || !_buildState?.can_build) return;
  _buildBusy = true;
  renderBuildUI(Object.assign({}, _buildState, { can_build: false, running: true }));
  setBuildVisual('running');
  startBuildLivePoll();

  const fd = new FormData();
  fd.append('action', 'build_run');
  fd.append('payload_token', token);
  fd.append('output_label', document.getElementById('buildLabelInput')?.value?.trim() || '');

  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) {
      setBuildVisual('error', t('build_err_step'));
      await loadBuildStatus(false);
      return;
    }
    if (data.error) {
      let msg = data.detail || data.error;
      if (data.error === 'build_not_configured') msg = t('build_not_configured');
      else if (data.error === 'go_not_found') msg = t('build_err_go');
      else if (data.error === 'build_running') msg = t('build_err_running');
      else if (data.error === 'build_server_busy') msg = t('build_err_busy');
      else if (data.error === 'build_step_failed') msg = t('build_err_step') + (data.detail ? ': ' + data.detail : '');
      else if (data.error === 'no_subscription') msg = t('scan_no_sub');
      else if (data.error === 'crypt_no_payload') msg = t('build_no_payload');
      setBuildVisual('error', msg);
      await loadBuildStatus(false);
      return;
    }
    await loadBuildStatus(false);
  } catch (e) {
    setBuildVisual('error', String(e.message || e));
    _buildBusy = false;
    stopBuildLivePoll();
    await loadBuildStatus(false);
  } finally {
    _buildBusy = false;
    stopBuildLivePoll();
    buildFileChanged();
    if (_buildState) syncBuildPollers(_buildState);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const cryptInput = document.getElementById('cryptFileInput');
  if (cryptInput) {
    cryptInput.addEventListener('change', function() {
      if (this.files[0]) uploadCryptPayload(this.files[0]);
      this.value = '';
    });
  }
});

let _tabLoadGen = 0;
let _tabLoadTimer = null;
