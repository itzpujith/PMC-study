const SUPABASE_URL = 'https://ubfyjizxsqmfpkjerkmr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_eCFGwXBKdg5NXaSf4h5ccA_ZH6LGOne';
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const STORAGE_KEY = 'pmc_study_v2';

let currentUser = null;
let activeGroupId = null;
let swSubject = 'physics';
let manSubject = 'physics';
let swSeconds = 0;
let swInterval = null;
let barChart = null;
let doughnutChart = null;

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveState(s) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

function ensureState() {
  const s = loadState();
  s.logs = Array.isArray(s.logs) ? s.logs : [];
  s.medDays = Array.isArray(s.medDays) ? s.medDays : [];
  s.profile = s.profile || {
    name: 'Pujith Nilanga',
    goalHrs: 8,
    defaultSubject: 'physics',
    light: false
  };
  return s;
}

function showStatus(msg, isErr = false) {
  const el = document.getElementById('statusBox');
  el.textContent = msg;
  el.className = `status ${isErr ? 'err' : 'ok'} no-print`;
  el.classList.remove('hidden');
}

function fmtDur(mins) {
  const m = Math.max(0, Math.round(mins));
  const h = Math.floor(m / 60);
  const r = m % 60;
  return h > 0 ? `${h}h ${r}m` : `${r}m`;
}

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function currentMonthStr() {
  return document.getElementById('monthSelect').value || todayStr().slice(0, 7);
}

function switchTab(tab) {
  const titles = {
    analyzer: 'Personal Analyzer',
    groups: 'Study Groups',
    profile: 'Profile Settings'
  };
  document.getElementById('pageTitle').textContent = titles[tab] || 'PMC Study Analyzer';
  ['analyzer', 'groups', 'profile'].forEach((t) => {
    document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  if (tab === 'analyzer') renderAll();
  if (tab === 'groups') refreshGroupsView();
}

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function initControls() {
  const st = ensureState();
  if (st.profile.light) document.body.classList.add('light');
  document.getElementById('themeBtn').textContent = st.profile.light ? '🌙 Dark Theme' : '☀️ Light Theme';
  document.getElementById('displayNameInput').value = st.profile.name || '';
  document.getElementById('goalInput').value = st.profile.goalHrs || 8;
  document.getElementById('defaultSubSelect').value = st.profile.defaultSubject || 'physics';
  swSubject = manSubject = st.profile.defaultSubject || 'physics';

  const now = new Date();
  document.getElementById('todayLabel').textContent = now.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
  document.getElementById('manDateInput').value = todayStr();

  const sel = document.getElementById('monthSelect');
  const months = [];
  for (let i = -3; i <= 1; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    months.push({ key, label });
  }
  const def = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  sel.innerHTML = months
    .map((m) => `<option value="${m.key}" ${m.key === def ? 'selected' : ''}>${m.label}</option>`)
    .join('');
}

function addLog(date, subject, mins, topic) {
  const st = ensureState();
  st.logs.unshift({
    id: String(Date.now() + Math.random()),
    date,
    subject,
    mins: Number(mins),
    topic: (topic || '').trim()
  });
  saveState(st);
  renderAll();
  showStatus(`Logged ${mins}m (${subject}) on ${date}.`);
}

function renderMeditateGrid(monthKey, st) {
  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const set = new Set(st.medDays);
  let count = 0;
  let html = '';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${monthKey}-${String(d).padStart(2, '0')}`;
    const done = set.has(ds);
    if (done) count++;
    html += `<button type="button" class="day-btn ${done ? 'done' : ''}" data-med-date="${ds}"><span>🙏</span><span>${d}</span></button>`;
  }
  document.getElementById('medGrid').innerHTML = html;
  document.getElementById('medBadge').textContent = `${count}/${daysInMonth} days (${count * 5}m)`;
}

function renderAll() {
  const st = ensureState();
  const monthKey = currentMonthStr();
  const today = todayStr();
  const goalMins = Math.max(1, Number(st.profile.goalHrs || 8) * 60);

  renderMeditateGrid(monthKey, st);

  const monthLogs = st.logs.filter((l) => l.date.startsWith(monthKey));
  const todayLogs = st.logs.filter((l) => l.date === today);
  const sumBySub = (arr, sub) =>
    arr.filter((l) => l.subject === sub).reduce((a, b) => a + Number(b.mins || 0), 0);

  const tP = sumBySub(todayLogs, 'physics');
  const tM = sumBySub(todayLogs, 'maths');
  const tC = sumBySub(todayLogs, 'chemistry');
  const tTot = tP + tM + tC;

  document.getElementById('dailyTotalText').textContent = fmtDur(tTot);
  const pctGoal = Math.min(100, Math.round((tTot / goalMins) * 100));
  document.getElementById('dailyGoalBar').style.width = `${pctGoal}%`;
  document.getElementById('dailyGoalSub').textContent = `${pctGoal}% of ${st.profile.goalHrs}h goal`;
  document.getElementById('todayPhy').textContent = fmtDur(tP);
  document.getElementById('todayMath').textContent = fmtDur(tM);
  document.getElementById('todayChem').textContent = fmtDur(tC);

  const mP = sumBySub(monthLogs, 'physics');
  const mM = sumBySub(monthLogs, 'maths');
  const mC = sumBySub(monthLogs, 'chemistry');
  const mTot = mP + mM + mC;
  const activeDays = new Set(monthLogs.map((l) => l.date)).size || 1;

  document.getElementById('monthTotalText').textContent = fmtDur(mTot);
  document.getElementById('monthAvgText').textContent = `Avg: ${fmtDur(mTot / activeDays)} / active day`;
  const pairs = [
    ['Physics', mP],
    ['Maths', mM],
    ['Chemistry', mC]
  ].sort((a, b) => b[1] - a[1]);
  document.getElementById('topFocusText').textContent = mTot > 0 ? `Top focus: ${pairs[0][0]}` : 'Top focus: -';

  const pctSub = (v) => (mTot > 0 ? Math.round((v / mTot) * 100) : 0);
  document.getElementById('balPhy').textContent = `${fmtDur(mP)} (${pctSub(mP)}%)`;
  document.getElementById('balMath').textContent = `${fmtDur(mM)} (${pctSub(mM)}%)`;
  document.getElementById('balChem').textContent = `${fmtDur(mC)} (${pctSub(mC)}%)`;

  const [y, m] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const labels = Array.from({ length: daysInMonth }, (_, i) => String(i + 1));
  const series = (sub) =>
    labels.map((d) => {
      const ds = `${monthKey}-${String(d).padStart(2, '0')}`;
      return +(sumBySub(monthLogs.filter((l) => l.date === ds), sub) / 60).toFixed(2);
    });

  if (barChart) barChart.destroy();
  barChart = new Chart(document.getElementById('dailyBarChart'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Physics', data: series('physics'), backgroundColor: '#3b82f6' },
        { label: 'Maths', data: series('maths'), backgroundColor: '#10b981' },
        { label: 'Chemistry', data: series('chemistry'), backgroundColor: '#f59e0b' }
      ]
    },
    options: {
      responsive: true,
      scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } }
    }
  });

  if (doughnutChart) doughnutChart.destroy();
  doughnutChart = new Chart(document.getElementById('balanceDoughnutChart'), {
    type: 'doughnut',
    data: {
      labels: ['Physics', 'Maths', 'Chemistry'],
      datasets: [
        {
          data: [mP, mM, mC],
          backgroundColor: ['#3b82f6', '#10b981', '#f59e0b'],
          borderWidth: 0
        }
      ]
    },
    options: { cutout: '65%' }
  });

  document.getElementById('logsBody').innerHTML = monthLogs.length
    ? monthLogs
        .map(
          (l) =>
            `<tr><td>${l.date}</td><td style="text-transform:capitalize;">${l.subject}</td><td>${l.topic || '-'}</td><td>${fmtDur(l.mins)}</td></tr>`
        )
        .join('')
    : '<tr><td colspan="4" class="muted">No study logs for this month.</td></tr>';
}

function renderSw() {
  const h = String(Math.floor(swSeconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((swSeconds % 3600) / 60)).padStart(2, '0');
  const s = String(swSeconds % 60).padStart(2, '0');
  document.getElementById('swDisplay').textContent = `${h}:${m}:${s}`;
  document.getElementById('swActiveBadge').textContent = swSubject[0].toUpperCase() + swSubject.slice(1);
}

document.querySelectorAll('[data-sw-sub]').forEach((btn) =>
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-sw-sub]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    swSubject = btn.dataset.swSub;
    renderSw();
  })
);

document.querySelectorAll('[data-man-sub]').forEach((btn) =>
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-man-sub]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    manSubject = btn.dataset.manSub;
  })
);

document.getElementById('swStartBtn').addEventListener('click', () => {
  if (!swInterval) swInterval = setInterval(() => { swSeconds++; renderSw(); }, 1000);
});
document.getElementById('swPauseBtn').addEventListener('click', () => {
  clearInterval(swInterval);
  swInterval = null;
});
document.getElementById('swSaveBtn').addEventListener('click', () => {
  clearInterval(swInterval);
  swInterval = null;
  addLog(todayStr(), swSubject, Math.max(1, Math.round(swSeconds / 60)), document.getElementById('swTopicInput').value);
  swSeconds = 0;
  document.getElementById('swTopicInput').value = '';
  renderSw();
});
document.getElementById('manSaveBtn').addEventListener('click', () => {
  const mins = Number(document.getElementById('manMinsInput').value || 0);
  if (mins <= 0) return showStatus('Enter duration in minutes.', true);
  addLog(document.getElementById('manDateInput').value || todayStr(), manSubject, mins, document.getElementById('manTopicInput').value);
  document.getElementById('manTopicInput').value = '';
});
document.getElementById('medGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-med-date]');
  if (!btn) return;
  const st = ensureState();
  const idx = st.medDays.indexOf(btn.dataset.medDate);
  if (idx >= 0) st.medDays.splice(idx, 1);
  else st.medDays.push(btn.dataset.medDate);
  saveState(st);
  renderAll();
});
document.getElementById('monthSelect').addEventListener('change', () => {
  renderAll();
  if (currentUser) loadLeaderboard();
});
document.getElementById('pdfBtn').addEventListener('click', () => window.print());

// Profile Settings
document.getElementById('saveProfileBtn').addEventListener('click', async () => {
  const st = ensureState();
  st.profile.name = document.getElementById('displayNameInput').value.trim() || 'Pujith Nilanga';
  st.profile.goalHrs = Math.max(1, Number(document.getElementById('goalInput').value || 8));
  st.profile.defaultSubject = document.getElementById('defaultSubSelect').value;
  saveState(st);
  if (sb && currentUser) {
    await sb.auth.updateUser({ data: { full_name: st.profile.name } });
  }
  renderAll();
  showStatus('Profile settings saved.');
});
document.getElementById('themeBtn').addEventListener('click', () => {
  const st = ensureState();
  st.profile.light = !st.profile.light;
  saveState(st);
  document.body.classList.toggle('light', st.profile.light);
  document.getElementById('themeBtn').textContent = st.profile.light ? '🌙 Dark Theme' : '☀️ Light Theme';
});
document.getElementById('resetAllBtn').addEventListener('click', () => {
  if (!confirm('Reset all local study logs and meditation marks?')) return;
  const st = ensureState();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ profile: st.profile, logs: [], medDays: [] }));
  renderAll();
  showStatus('Local logs reset.');
});

// Auth & Groups
async function refreshSession() {
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  currentUser = session?.user || null;
  document.getElementById('signedOutBox').classList.toggle('hidden', !!currentUser);
  document.getElementById('signedInBox').classList.toggle('hidden', !currentUser);
  if (currentUser) {
    document.getElementById('profileEmailText').textContent = currentUser.email;
    const metaName = currentUser.user_metadata?.full_name;
    if (metaName) document.getElementById('displayNameInput').value = metaName;
  }
  refreshGroupsView();
}

async function refreshGroupsView() {
  document.getElementById('groupAuthNotice').classList.toggle('hidden', !!currentUser);
  document.getElementById('groupWorkspace').classList.toggle('hidden', !currentUser);
  if (!sb || !currentUser) return;

  const { data: mems } = await sb
    .from('group_members')
    .select('group_id, groups(id,name,join_code)')
    .eq('user_id', currentUser.id);
  const sel = document.getElementById('groupSelect');
  sel.innerHTML = '';
  (mems || []).forEach((m) => {
    if (!m.groups) return;
    const opt = document.createElement('option');
    opt.value = m.groups.id;
    opt.textContent = `${m.groups.name} (${m.groups.join_code})`;
    sel.appendChild(opt);
  });
  activeGroupId = sel.value || null;
  const selected = (mems || []).find((m) => m.groups && m.groups.id === activeGroupId)?.groups;
  document.getElementById('activeGroupTitle').textContent = selected ? selected.name : 'No group selected';
  document.getElementById('activeGroupCode').textContent = selected ? `Join code: ${selected.join_code}` : 'Create or join a group below';
  await loadLeaderboard();
}

async function loadLeaderboard() {
  const tb = document.getElementById('lbBody');
  if (!sb || !currentUser || !activeGroupId) {
    tb.innerHTML = '<tr><td colspan="3" class="muted">No active group.</td></tr>';
    return;
  }
  const { data: mems } = await sb.from('group_members').select('user_id').eq('group_id', activeGroupId);
  const ids = (mems || []).map((m) => m.user_id);
  if (!ids.length) return;
  const { data: prog } = await sb
    .from('user_progress')
    .select('user_id,email,hours,subject')
    .in('user_id', ids)
    .eq('month_key', currentMonthStr());
  const map = new Map();
  ids.forEach((id) =>
    map.set(id, { email: id === currentUser.id ? currentUser.email : id.slice(0, 8), m: 0, p: 0, mt: 0, c: 0 })
  );
  (prog || []).forEach((r) => {
    const e = map.get(r.user_id) || { email: r.email || r.user_id.slice(0, 8), m: 0, p: 0, mt: 0, c: 0 };
    const h = Number(r.hours || 0);
    e.m += h;
    if (r.subject === 'physics') e.p += h;
    if (r.subject === 'maths') e.mt += h;
    if (r.subject === 'chemistry') e.c += h;
    map.set(r.user_id, e);
  });
  tb.innerHTML = Array.from(map.values())
    .map((e) => `<tr><td>${e.email}</td><td>${e.m}h</td><td>${e.p}/${e.mt}/${e.c}</td></tr>`)
    .join('');
}

document.getElementById('signInBtn').addEventListener('click', async () => {
  const { error } = await sb.auth.signInWithPassword({
    email: document.getElementById('emailInput').value.trim(),
    password: document.getElementById('passwordInput').value
  });
  if (error) return showStatus(error.message, true);
  showStatus('Signed in.');
  await refreshSession();
});
document.getElementById('signUpBtn').addEventListener('click', async () => {
  const { error } = await sb.auth.signUp({
    email: document.getElementById('emailInput').value.trim(),
    password: document.getElementById('passwordInput').value,
    options: { emailRedirectTo: 'https://itzpujith.github.io/PMC-study/' }
  });
  if (error) return showStatus(error.message, true);
  showStatus('Signed up! Check email if confirmation is required.');
});
document.getElementById('signOutBtn').addEventListener('click', async () => {
  await sb.auth.signOut();
  await refreshSession();
});

document.getElementById('createGroupBtn').addEventListener('click', async () => {
  const name = document.getElementById('groupNameInput').value.trim();
  if (!name || !currentUser) return;
  const code = Math.random().toString(36).slice(2, 8).toUpperCase();
  const { data: grp, error } = await sb
    .from('groups')
    .insert({ name, join_code: code, created_by: currentUser.id })
    .select()
    .single();
  if (error) return showStatus(error.message, true);
  await sb.from('group_members').insert({ group_id: grp.id, user_id: currentUser.id });
  document.getElementById('groupNameInput').value = '';
  showStatus(`Created group "${name}" (${code}).`);
  await refreshGroupsView();
});
document.getElementById('joinGroupBtn').addEventListener('click', async () => {
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  const { data: grp } = await sb.from('groups').select('id').eq('join_code', code).single();
  if (!grp || !currentUser) return showStatus('Group not found.', true);
  await sb.from('group_members').insert({ group_id: grp.id, user_id: currentUser.id });
  document.getElementById('joinCodeInput').value = '';
  showStatus('Joined group.');
  await refreshGroupsView();
});
document.getElementById('groupSelect').addEventListener('change', (e) => {
  activeGroupId = e.target.value;
  refreshGroupsView();
});
document.getElementById('refreshLbBtn').addEventListener('click', loadLeaderboard);

document.getElementById('syncBtn').addEventListener('click', async () => {
  if (!sb || !currentUser) return showStatus('Sign in from Profile first.', true);
  const monthKey = currentMonthStr();
  const logs = ensureState().logs.filter((l) => l.date.startsWith(monthKey));
  const sumH = (sub) =>
    +(logs.filter((l) => l.subject === sub).reduce((a, b) => a + Number(b.mins || 0), 0) / 60).toFixed(2);
  const payloads = ['physics', 'maths', 'chemistry'].map((sub) => ({
    user_id: currentUser.id,
    email: currentUser.email,
    month_key: monthKey,
    subject: sub,
    hours: sumH(sub)
  }));
  const { error } = await sb
    .from('user_progress')
    .upsert(payloads, { onConflict: 'user_id,month_key,subject' });
  if (error) return showStatus(`Sync error: ${error.message}`, true);
  showStatus('Synced to Supabase.');
  await loadLeaderboard();
});

initControls();
renderSw();
renderAll();
refreshSession();
