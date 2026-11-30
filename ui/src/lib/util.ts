// @ts-nocheck
function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function btnDelIcon() {
  return '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3L3 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
}

// ─── UTILS ───────────────────────────────────────────────────────────────────
function flagImg(code) {
  if (!code || String(code).length !== 2) return '';
  const cc = encodeURIComponent(String(code).toLowerCase());
  return `<span class="flag-wrap"><img class="flag" src="https://flagcdn.com/${cc}.svg" width="22" height="16" alt="" loading="lazy" decoding="async" draggable="false"></span>`;
}

function timeAgo(dt) {
  if (!dt) return '—';
  const diff = Math.floor((Date.now() - new Date(dt.replace(' ','T')+'Z')) / 1000);
  if (diff < 60)   return t('time_s', { n: diff });
  if (diff < 3600) return t('time_m', { n: Math.floor(diff/60) });
  if (diff < 86400)return t('time_h', { n: Math.floor(diff/3600) });
  return t('time_d', { n: Math.floor(diff/86400) });
}

function dashMarkBackend(down) {
  let bar = document.getElementById('dashBackendDown');
  if (!down) {
    if (bar) bar.hidden = true;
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
      if (!dashGet) return res;
      if (res.ok) {
        res.clone().text().then((text) => {
          if (!text || text.length > 400000 || text.charAt(0) !== '{') return;
          try { localStorage.setItem(dashApiCacheKey(url), text); } catch (e) {}
        }).catch(() => {});
        dashMarkBackend(false);
        return res;
      }
      if (res.status < 500) return res;
      let cached = '';
      try { cached = localStorage.getItem(dashApiCacheKey(url)) || ''; } catch (e) {}
      if (!cached) {
        dashMarkBackend(true);
        return res;
      }
      dashMarkBackend(true);
      return new Response(cached, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }).catch((err) => {
      if (!dashGet) throw err;
      let cached = '';
      try { cached = localStorage.getItem(dashApiCacheKey(url)) || ''; } catch (e) {}
      dashMarkBackend(true);
      if (!cached) throw err;
      return new Response(cached, { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  };
})();

function dashLabel(key, vars) {
  const s = t(key, vars);
  return s && s !== key ? s : (s || key);
}

function dashApplyChrome() {
  if (!document.body) return;
  document.documentElement.lang = window.LANG || 'ru';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const vars = {};
    const total = el.getAttribute('data-i18n-var-total');
    if (total !== null) vars.total = total;
    el.textContent = dashLabel(el.getAttribute('data-i18n'), Object.keys(vars).length ? vars : undefined);
  });
  document.querySelectorAll('[data-i18n-placeholder],[data-i18n-title],[data-i18n-aria-label],[data-i18n-label-on],[data-i18n-label-off]').forEach((el) => {
    ['placeholder', 'title', 'aria-label'].forEach((name) => {
      const key = el.getAttribute('data-i18n-' + name);
      if (key) el.setAttribute(name, dashLabel(key));
    });
    const on = el.getAttribute('data-i18n-label-on');
    const off = el.getAttribute('data-i18n-label-off');
    if (on) el.setAttribute('data-label-on', dashLabel(on));
    if (off) el.setAttribute('data-label-off', dashLabel(off));
  });
  document.querySelectorAll('[data-user="name"]').forEach((el) => { el.textContent = window.DASH_USER || ''; });
  document.querySelectorAll('[data-user-value="tg"]').forEach((el) => { el.value = String(window.MY_TG_ID || ''); });
  document.querySelectorAll('[data-boot="csrf"]').forEach((el) => {
    if (el.tagName === 'META') el.setAttribute('content', window.DASH_CSRF || '');
    else el.value = window.DASH_CSRF || '';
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
if (window.DASH_DB_DOWN) dashMarkBackend(true);

function evTag(ev, isVm, isBot, reason) {
  const map = {
    view:       ['tag-view',     'view'],
    copy:       ['tag-copy',     'copy'],
    execute:    ['tag-execute',  'exec'],
    download:   ['tag-download', 'dl'],
    launch_ok:  ['tag-run',      'start'],
    launch_fail:['tag-runfail',  'fail'],
    vm:         ['tag-view',     'vm'],
  };
  const [cls, lbl] = map[ev] || ['tag-view', ev];
  let label = lbl;
  if (ev === 'launch_fail' && reason) label = 'fail:' + reason;
  const extra = [];
  if (+isVm === 1) extra.push('<span class="tag tag-vm" title="VM">VM</span>');
  if (+isBot === 1) extra.push('<span class="tag tag-bot" title="bot">bot</span>');
  return `<span class="tag ${cls}">${label}</span>` + (extra.length ? ' ' + extra.join('') : '');
}
