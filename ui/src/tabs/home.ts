// @ts-nocheck
async function setDashUserIp(id, username, current) {
  const ip = prompt(t('prompt_allowed_ip', { name: username }), current || '');
  if (ip === null) return;
  const fd = new FormData();
  fd.append('action', 'dash_user_set_ip');
  fd.append('user_id', id);
  fd.append('allowed_ip', ip.trim());
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) loadDashUsers();
  else alert(data.error === 'invalid ip' ? t('invalid_ip') : (data.error || t('error')));
}

async function deleteDashUser(id, name) {
  openConfirmModal(
    t('delete_user_title'),
    t('confirm_delete_user', { name }),
    async () => {
  const fd = new FormData();
  fd.append('action', 'dash_user_delete');
  fd.append('user_id', id);
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) loadDashUsers();
  else alert(data.error || t('error'));
    },
    t('delete_confirm')
  );
}

function emptyStateHtml({ title, sub, actionLabel, actionOnclick, icon }) {
  const ico = icon || '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';
  const btn = actionLabel
    ? `<button type="button" class="empty-state-btn" onclick="${actionOnclick}">${escHtml(actionLabel)}</button>`
    : '';
  return `<div class="empty-state">
    <div class="empty-state-ico" aria-hidden="true">${ico}</div>
    <div class="empty-state-title">${escHtml(title)}</div>
    <div class="empty-state-sub">${escHtml(sub)}</div>
    ${btn}
  </div>`;
}

function focusStreamCreateForm() {
  const formCard = document.getElementById('streamCreateCard')
    || document.querySelector('#tab-streams .stream-create')?.closest('.card');
  formCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const input = document.getElementById('newStreamName');
  if (input) {
    input.focus();
    input.select?.();
  }
}

let _uploadThenCreateStream = false;

function startPathCreateStream() {
  goTab('streams');
  setTimeout(() => {
    const sel = document.getElementById('newStreamFile');
    if (sel) {
      sel.value = '__none__';
      refreshCustomSelect(sel);
    }
    focusStreamCreateForm();
  }, 140);
}

function startPathUploadAndStream() {
  _uploadThenCreateStream = true;
  goTab('files');
  setTimeout(() => {
    const zone = document.getElementById('uploadZone');
    zone?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    zone?.classList.add('is-highlight');
    setTimeout(() => zone?.classList.remove('is-highlight'), 2600);
  }, 140);
}

function suggestStreamNameFromLabel(label) {
  const base = String(label || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 24);
  if (base.length >= 3) return base;
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function afterUploadGoCreateStream(token, label) {
  if (!token) return;
  window._pendingStreamFileToken = token;
  goTab('streams');
  setTimeout(async () => {
    await loadStreams();
    const sel = document.getElementById('newStreamFile');
    if (sel) {
      sel.value = token;
      refreshCustomSelect(sel);
    }
    const nameInput = document.getElementById('newStreamName');
    if (nameInput && !nameInput.value.trim()) {
      nameInput.value = suggestStreamNameFromLabel(label);
      updateStreamPreview();
    }
    focusStreamCreateForm();
  }, 160);
}

function renderHomeStatus(streams, files) {
  const el = document.getElementById('homeStatus');
  if (!el) return;
  const streamN = Array.isArray(streams) ? streams.length : (Number(streams) || 0);
  const pending = Array.isArray(files)
    ? files.filter(f => !(f.stream_path || '').trim()).length
    : (Number(files) || 0);
  const chips = [];
  if (streamN > 0) chips.push(t('home_status_streams', { n: streamN }));
  if (pending > 0) chips.push(t('home_status_files_pending', { n: pending }));
  if (!chips.length) {
    el.innerHTML = `<span class="home-status-empty">${escHtml(t('home_status_empty'))}</span>`;
    return;
  }
  el.innerHTML = chips.map(txt => `<span class="home-status-chip">${escHtml(txt)}</span>`).join('');
}

async function loadHome() {
  try {
    const res = await fetch(`${STATS_API}?action=home`, FETCH_OPTS);
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || ('HTTP ' + res.status));
    renderHomeStatus(data.stream_count || 0, data.pending_count || 0);
  } catch (e) {
    const el = document.getElementById('homeStatus');
    if (el) el.innerHTML = `<span class="home-status-empty">${escHtml(e.message || t('error_load'))}</span>`;
  }
}

function goTab(name) {
  const btn = [...document.querySelectorAll('.tab-btn')].find(b =>
    (b.getAttribute('onclick') || '').includes(`'${name}'`)
  );
  switchTab(name, btn || null);
}
