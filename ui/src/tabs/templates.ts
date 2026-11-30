// @ts-nocheck
// ─── TEMPLATES ───────────────────────────────────────────────────────────────
let _templates = [];

async function loadTemplates() {
  const res  = await fetch(`${STATS_API}?action=templates`, FETCH_OPTS);
  const data = await res.json();
  if (data.error) {
    if (data.error === 'ip_not_allowed' || data.error === 'Forbidden') location.reload();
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
    const res  = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
    const data = await res.json();
    window._lastFilesData = data.files || [];
  } catch (e) {
    window._lastFilesData = window._lastFilesData || [];
  }
  return window._lastFilesData;
}

async function importTemplatePresets() {
  const fd = new FormData();
  fd.append('action', 'template_import_presets');
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    await loadTemplates();
    alert(data.added ? t('presets_added', { n: data.added }) : t('presets_exist'));
  } else {
    alert(data.error || t('error'));
  }
}

async function refreshTemplatePresets() {
  openConfirmModal(
    t('refresh_presets_title'),
    t('confirm_refresh_presets'),
    async () => {
  const fd = new FormData();
  fd.append('action', 'template_refresh_presets');
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    await loadTemplates();
    alert(t('presets_updated', { n: data.updated || 0 }));
  } else {
    alert(data.error || t('error'));
  }
    },
    t('refresh')
  );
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
  if (item) item.classList.add('active');

  const res  = await fetch(`${STATS_API}?action=template_get&id=${id}`, FETCH_OPTS);
  const data = await res.json();
  if (data.error) return;
  document.getElementById('tplCurrentId').value = data.id;
  document.getElementById('tplName').value      = data.name;
  document.getElementById('tplEditor').value    = data.content;
  document.getElementById('tplMsg').textContent = '';
}

function newTemplate() {
  document.querySelectorAll('.tpl-item').forEach(el => el.classList.remove('active'));
  document.getElementById('tplCurrentId').value = '';
  document.getElementById('tplName').value      = '';
  document.getElementById('tplEditor').value    = '';
  document.getElementById('tplMsg').textContent = '';
  document.getElementById('tplName').focus();
}

async function saveTemplate() {
  const id      = document.getElementById('tplCurrentId').value;
  const name    = document.getElementById('tplName').value.trim();
  const content = document.getElementById('tplEditor').value.trim();
  const msg     = document.getElementById('tplMsg');

  if (!name)    { showMsg(msg, t('enter_tpl_name'), 'err'); return; }
  if (!content) { showMsg(msg, t('tpl_empty'), 'err'); return; }

  const fd = new FormData();
  fd.append('action',  'template_save');
  fd.append('id',      id);
  fd.append('name',    name);
  fd.append('content', content);

  const res  = await fetch(STATS_API, { method:'POST', body:fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    document.getElementById('tplCurrentId').value = data.id;
    showMsg(msg, t('saved'), 'ok');
    await loadTemplates();
    // Переактивируем сохранённый
    document.querySelectorAll('.tpl-item').forEach(el => el.classList.remove('active'));
    const item = document.getElementById('tpl-item-' + data.id);
    if (item) item.classList.add('active');
  } else {
    showMsg(msg, data.error || t('error'), 'err');
  }
}

async function deleteTemplate(id) {
  openConfirmModal(
    t('delete_tpl_title'),
    t('confirm_delete_tpl'),
    async () => {
  const fd = new FormData();
  fd.append('action', 'template_delete');
  fd.append('id',     id);
  await fetch(STATS_API, { method:'POST', body:fd, ...FETCH_OPTS });
  if (document.getElementById('tplCurrentId').value == id) newTemplate();
  await loadTemplates();
    },
    t('delete_confirm')
  );
}

function fillAssignSelects(templates) {
  return ensureAssignFiles().then(function(files) {
  // Заполняем селект шаблонов в assign
  const tplSel = document.getElementById('assignTemplate');
  const curVal = tplSel.value;
  tplSel.innerHTML = '<option value="">' + escHtml(t('default_tpl')) + '</option>';
  templates.forEach(t => {
    const o = document.createElement('option');
    o.value = t.id; o.textContent = t.name;
    tplSel.appendChild(o);
  });
  if (curVal) tplSel.value = curVal;

  // Токены — из кэша файлов
  const tokSel = document.getElementById('assignToken');
  const tokVal = tokSel.value;
  tokSel.innerHTML = '';
  if (!files.length) {
    tokSel.innerHTML = '<option value="">' + escHtml(t('load_files_first')) + '</option>';
  } else {
    files.forEach(f => {
      const o = document.createElement('option');
      o.value = f.token;
      o.textContent = (f.label || f.file_name || f.token.slice(0, 16));
      tokSel.appendChild(o);
    });
    if (tokVal && [...tokSel.options].some(o => o.value === tokVal)) {
      tokSel.value = tokVal;
    } else if (files.length === 1) {
      tokSel.value = files[0].token;
    }
  }
  tokSel.onchange = function() {
    const f = files.find(x => x.token === tokSel.value);
    if (f && f.template_id) tplSel.value = String(f.template_id);
    refreshCustomSelect(tplSel);
  };
  refreshCustomSelect(tplSel);
  refreshCustomSelect(tokSel);
  });
}

async function assignTemplate() {
  const tokSel = document.getElementById('assignToken');
  const tplSel = document.getElementById('assignTemplate');
  const token  = tokSel.value;
  const tpl_id = tplSel.value;
  const msg    = document.getElementById('assignMsg');
  if (!token) { showMsg(msg, t('select_file_tab'), 'err'); return; }

  const fd = new FormData();
  fd.append('action',      'template_assign');
  fd.append('token',       token);
  fd.append('template_id', tpl_id);
  let res;
  try {
    res = await fetch(STATS_API, { method:'POST', body:fd, ...FETCH_OPTS });
  } catch (e) {
    showMsg(msg, t('network_unavailable'), 'err');
    return;
  }
  let data = {};
  try {
    const text = await res.text();
    data = text ? JSON.parse(text) : {};
  } catch (e) {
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
      if (f) f.template_id = tpl_id ? +tpl_id : null;
    }
  } else {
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
  el.className   = 'tpl-msg ' + cls;
  setTimeout(() => { el.textContent = ''; el.className = 'tpl-msg'; }, 2500);
}

// Когда файлы загружены — сохраняем их для assign-селекта
const _origLoadFiles = loadFiles;
loadFiles = async function() {
  await _origLoadFiles();
};

// Патчим renderFiles чтобы сохранить данные для assign
const _origRenderFiles = renderFiles;
renderFiles = function(files) {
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
  if (!wrap) return;
  const menu = cselMenu(wrap);
  if (menu) menu.classList.remove('is-open');
  wrap.classList.remove('open');
  const finish = () => {
    if (menu) {
      menu.style.top = '';
      menu.style.left = '';
      menu.style.width = '';
      menu.style.minWidth = '';
      menu.style.maxWidth = '';
      if (menu.parentElement === document.body) wrap.appendChild(menu);
    }
  };
  if (menu && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    setTimeout(finish, 260);
  } else {
    finish();
  }
}

function closeAllCsel(except) {
  document.querySelectorAll('.csel.open').forEach(w => { if (w !== except) closeCsel(w); });
  if (!document.querySelector('.csel.open')) {
    window.removeEventListener('scroll', repositionOpenCsel, true);
    window.removeEventListener('resize', repositionOpenCsel);
  }
}

function positionCselMenu(wrap) {
  const btn = wrap.querySelector('.csel-btn');
  const menu = cselMenu(wrap);
  if (!btn || !menu) return;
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
  if (!menu) return;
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
  if (label) label.textContent = opt ? opt.textContent : '—';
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
    if (opt.disabled) item.disabled = true;
    item.addEventListener('click', e => {
      e.stopPropagation();
      if (opt.disabled) return;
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
  if (!sel || sel.tagName !== 'SELECT' || sel.dataset.cselDone || sel.multiple) return;

  const wrap = document.createElement('div');
  wrap.className = 'csel';
  if (sel.classList.contains('dash-select') || parseInt(sel.style.minHeight, 10) <= 30) wrap.classList.add('csel-sm');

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
    if (wrap.classList.contains('open')) closeCsel(wrap);
    else openCsel(wrap);
  });
}

function refreshCustomSelect(sel) {
  if (!sel || sel.tagName !== 'SELECT') return;
  if (!sel.dataset.cselDone) { initCustomSelect(sel); return; }
  const wrap = sel.closest('.csel');
  if (!wrap) return;
  rebuildCselMenu(sel, cselMenu(wrap), wrap.querySelector('.csel-btn'), wrap);
}

function initCustomSelects(root = document) {
  root.querySelectorAll('select:not([data-csel-done]):not([data-csel-skip])').forEach(initCustomSelect);
}

document.addEventListener('click', () => closeAllCsel());
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeAllCsel();
    if (!document.getElementById('promptModal')?.classList.contains('hidden')) closePromptModal(null);
    else if (!document.getElementById('confirmModal')?.classList.contains('hidden')) closeConfirmModal();
    else if (!document.getElementById('streamSettingsModal')?.classList.contains('hidden')) closeStreamSettings();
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
  if (!document.hidden) loadData();
});
document.documentElement.classList.toggle('is-anim-paused', document.hidden);

(function(){
  const tab = document.getElementById('tab-stats');
  if (!tab) return;
  const chapters = tab.querySelectorAll('.story-chapter[data-chapter]');
  const fill = document.getElementById('storyLineFill');
  const markers = document.querySelectorAll('.story-marker');
  const track = document.querySelector('.story-track');
  if (!chapters.length) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getScrollAnchor() {
    return window.scrollY + 130;
  }

  function getActiveChapterIndex() {
    const anchor = getScrollAnchor();
    let idx = 0;
    chapters.forEach((ch, i) => {
      const top = ch.offsetTop;
      if (top <= anchor) idx = i;
    });
    return idx;
  }

  window.layoutStoryMarkers = function() {
    if (!track || !markers.length) return;
    const firstTop = chapters[0].offsetTop;
    const lastCh = chapters[chapters.length - 1];
    const lastBottom = lastCh.offsetTop + lastCh.offsetHeight;
    const span = Math.max(1, lastBottom - firstTop);
    chapters.forEach((ch, i) => {
      const m = markers[i];
      if (!m) return;
      const head = ch.querySelector('.story-chapter-head') || ch;
      const mid = head.offsetTop + head.offsetHeight / 2;
      const pct = ((mid - firstTop) / span) * 100;
      m.style.top = Math.min(90, Math.max(10, pct)) + '%';
    });
  };

  if (!reduced) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) queueChapterReveal(e.target); });
    }, { threshold: 0.05, rootMargin: '0px 0px -5% 0px' });
    chapters.forEach(ch => io.observe(ch));
    chapters.forEach(ch => {
      if (ch.getBoundingClientRect().top < window.innerHeight * 0.95) queueChapterReveal(ch);
    });
  } else {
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
      if (ch) ch.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
  });

  let scrollRaf = 0;
  function onScroll() {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
    if (!fill) return;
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
