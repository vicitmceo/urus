// @ts-nocheck
function originScheme() {
  const m = String(DOMAIN).match(/^(https?:)/i);
  return (m ? m[1] : location.protocol.replace(/:$/, '')) + '//';
}
function hostFromOrigin(origin) {
  return String(origin || DOMAIN).replace(/^https?:\/\//, '');
}
function originForHost(host) {
  const h = String(host || '').replace(/^https?:\/\//, '');  return originScheme() + (h || hostFromOrigin(DOMAIN));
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
    if (!x) return '';
    if (allow.size && !allow.has(x)) return '';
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
  if (!IS_ADMIN) return;
  try {
    const res  = await fetch(`${STATS_API}?action=dash_users`, FETCH_OPTS);
    const data = await res.json();
    renderDashUsers(data.users || []);
  } catch (e) {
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
  if (!el) return;
  el.textContent = txt;
  el.className = 'stream-msg ' + (cls || '');
}

async function createDashUser() {
  const fd = new FormData();
  fd.append('action', 'dash_user_create');
  fd.append('username', document.getElementById('newUserLogin').value.trim());
  fd.append('password', document.getElementById('newUserPass').value);
  fd.append('label',    document.getElementById('newUserLabel').value.trim());
  fd.append('plan',     document.getElementById('newUserPlan')?.value || '');
  fd.append('sub_days', document.getElementById('newUserSubDays')?.value.trim() || '');
  fd.append('bot_plan', document.getElementById('newUserBotPlan')?.value || '');
  fd.append('bot_sub_days', document.getElementById('newUserBotSubDays')?.value.trim() || '');
  fd.append('allowed_ip', document.getElementById('newUserIp')?.value.trim() || '');
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    setUserCreateMsg(t('user_created'), 'ok');
    document.getElementById('newUserLogin').value = '';
    document.getElementById('newUserPass').value = '';
    document.getElementById('newUserLabel').value = '';
    document.getElementById('newUserIp').value = '';
    loadDashUsers();
  } else {
    setUserCreateMsg(data.error === 'username taken or db error' ? t('username_taken') : (data.error === 'invalid ip' ? t('invalid_ip') : (data.error || t('error'))), 'err');
  }
}

async function grantSub(userId, plan) {
  if (!plan) return;
  const fd = new FormData();
  fd.append('action', 'dash_grant_sub');
  fd.append('user_id', userId);
  fd.append('plan', plan);
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) loadDashUsers();
  else alert(data.error || t('error'));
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
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    if (inputEl) inputEl.value = '';
    loadDashUsers();
  } else {
    alert(data.error || t('error'));
  }
}

async function grantBotSub(userId, plan) {
  if (!plan) return;
  const fd = new FormData();
  fd.append('action', 'dash_grant_bot_sub');
  fd.append('user_id', userId);
  fd.append('plan', plan);
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) loadDashUsers();
  else alert(data.error || t('error'));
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
  const res  = await fetch(STATS_API, { method: 'POST', body: fd, ...FETCH_OPTS });
  const data = await res.json();
  if (data.ok) {
    if (inputEl) inputEl.value = '';
    loadDashUsers();
  } else {
    alert(data.error || t('error'));
  }
}
