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
  if (titleText) titleText.textContent = replacing ? t('replace_on_stream') : t('upload_file');
  if (submit) submit.textContent = replacing ? t('replace') : t('upload');
  if (hint) hint.style.display = replacing ? 'block' : 'none';
  if (tgField) tgField.style.display = replacing ? 'none' : '';
}

function resetUploadProgress() {
  const prog = document.getElementById('modalProgress');
  const bar  = document.getElementById('modalProgressBar');
  if (!prog || !bar) return;
  prog.classList.remove('is-active', 'is-complete', 'is-done');
  prog.style.display = '';
  bar.style.width = '0';
}

function completeUploadProgress() {
  const prog = document.getElementById('modalProgress');
  const bar  = document.getElementById('modalProgressBar');
  if (!prog || !bar) return;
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
    if (+u.active && exp) extra = ' (' + t('sub_until', { date: exp }) + ')';
    else if (!+u.active) extra = ' (' + t('sub_expired') + ')';
    o.textContent = (name ? name + ' · ' : '') + id + extra;
    sel.appendChild(o);
  });
}

async function ensureUploadUsers() {
  if (window._lastUsers && window._lastUsers.length) return window._lastUsers;
  try {
    const res = await fetch(`${STATS_API}?action=dash_users`, FETCH_OPTS);
    const data = await res.json();
    if (data.users && data.users.length) {
      window._lastUsers = data.users;
      return data.users;
    }
  } catch (e) {}
  try {
    const res = await fetch(`${STATS_API}?action=files`, FETCH_OPTS);
    const data = await res.json();
    if (data.users && data.users.length) {
      window._lastUsers = data.users;
      return data.users;
    }
  } catch (e) {}
  return window._lastUsers || [];
}

function openUploadModal(file, opts = {}) {
  if (!file) return;
  const replacing = !!opts.replaceToken;
  _uploadFile   = file;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const archiveField = document.getElementById('modalArchivePasswordField');
  const archiveInput = document.getElementById('modalArchivePassword');
  if (archiveField) archiveField.style.display = ['zip','rar'].includes(ext) ? '' : 'none';
  if (archiveInput) archiveInput.value = '';
  _replaceToken = replacing ? opts.replaceToken : null;
  _replaceTgId  = replacing ? (opts.tgId ? String(opts.tgId) : null) : null;
  setUploadModalMode(replacing);
  const nameEl = document.getElementById('modalFileName');
  if (nameEl) nameEl.textContent = file.name;
  const labelEl = document.getElementById('modalLabel');
  if (labelEl) labelEl.value = opts.label || file.name;
  const subtitle = document.getElementById('uploadModalSubtitle');
  if (subtitle) subtitle.textContent = replacing ? '' : t('upload_sub');
  const msgEl = document.getElementById('modalMsg');
  if (msgEl) { msgEl.textContent = ''; msgEl.className = 'modal-msg'; }
  resetUploadProgress();
  const submitBtn = document.getElementById('modalSubmit');
  if (submitBtn) submitBtn.disabled = false;

  const modal = document.getElementById('uploadModal');
  if (modal) modal.classList.remove('hidden');

  const sel = document.getElementById('modalTgId');
  try {
    if (replacing && _replaceTgId && sel) {
      if (sel.tagName === 'SELECT') fillModalUserSelect(sel, window._lastUsers || []);
      sel.value = _replaceTgId;
    } else if (IS_ADMIN && sel && sel.tagName === 'SELECT') {
      const applyUsers = (users) => {
        fillModalUserSelect(sel, users);
        refreshCustomSelect(sel);
      };
      if (window._lastUsers && window._lastUsers.length) {
        applyUsers(window._lastUsers);
      } else {
        fillModalUserSelect(sel, []);
        refreshCustomSelect(sel);
        ensureUploadUsers().then(applyUsers);
      }
    }
  } catch (e) {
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
  if (!input || input.dataset.uploadBound) return;
  input.dataset.uploadBound = '1';
  input.addEventListener('change', function() {
    if (!this.files[0]) return;
    const replaceToken = this.dataset.replaceToken || '';
    const replaceTgId  = this.dataset.replaceTgId || '';
    delete this.dataset.replaceToken;
    delete this.dataset.replaceTgId;
    try {
      openUploadModal(this.files[0], {
        replaceToken: replaceToken || null,
        tgId: replaceTgId || null,
      });
    } catch (e) {
      console.error(e);
      document.getElementById('uploadModal')?.classList.remove('hidden');
    }
  });
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindFileInputUpload);
} else {
  bindFileInputUpload();
}

function closeUploadModal() {
  document.getElementById('uploadModal').classList.add('hidden');
  document.getElementById('fileInput').value = '';
  resetUploadProgress();
  _uploadFile   = null;
  _replaceToken = null;
  _replaceTgId  = null;
  _uploadThenCreateStream = false;
  setUploadModalMode(false);
}

async function submitUpload() {
  if (!_uploadFile) return;
  const tgId = _replaceToken && _replaceTgId
    ? _replaceTgId
    : (IS_ADMIN
      ? document.getElementById('modalTgId').value
      : String(MY_TG_ID || ''));
  if (IS_ADMIN && !tgId) { setModalMsg(t('select_user'), 'err'); return; }

  const btn  = document.getElementById('modalSubmit');
  const prog = document.getElementById('modalProgress');
  const bar  = document.getElementById('modalProgressBar');
  btn.disabled = true;
  resetUploadProgress();
  prog.classList.add('is-active');

  const fd = new FormData();
  fd.append('action', 'upload');
  if (tgId) fd.append('tg_id', tgId);
  fd.append('label',  document.getElementById('modalLabel').value || _uploadFile.name);
  fd.append('file',   _uploadFile);
  const archivePw = document.getElementById('modalArchivePassword');
  if (archivePw && archivePw.value) fd.append('archive_password', archivePw.value);
  if (_replaceToken) {
    fd.append('replace_token', _replaceToken);
  }
  if (typeof DASH_CSRF === 'string' && DASH_CSRF) fd.append('csrf', DASH_CSRF);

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
      if (typeof DASH_CSRF === 'string' && DASH_CSRF) xhr.setRequestHeader('X-CSRF-Token', DASH_CSRF);
      xhr.upload.onprogress = e => {
        if (e.lengthComputable) bar.style.width = Math.round(e.loaded/e.total*100) + '%';
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch (e) {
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
            if (thenStream) afterUploadGoCreateStream(newToken, newLabel);
          }, 800);
          resolve();
        } else {
          fail((data.error === 'csrf' ? t('error') : data.error) || ('HTTP ' + xhr.status));
          reject();
        }
      };
      xhr.onerror = () => { fail(t('network_error')); reject(); };
      xhr.send(fd);
    });
  } catch (e) {
    if (btn.disabled) fail(String(e && e.message ? e.message : e));
  }
}

function setModalMsg(txt, cls) {
  const el = document.getElementById('modalMsg');
  el.textContent = txt;
  el.className   = 'modal-msg ' + (cls||'');
}

function handleDrop(e) {
  e.preventDefault();
  e.currentTarget.closest('.upload-zone').classList.remove('drag');
  const file = e.dataTransfer.files[0];
  if (file) openUploadModal(file);
}

function copyToken(btn, token) {
  navigator.clipboard.writeText(token).then(() => {
    btn.textContent = t('copied');
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = t('copy'); btn.classList.remove('copied') }, 2000);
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
  loadPanelDomains().then(() => renderNewStreamDomainPicker()).catch(() => {});
});
