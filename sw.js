const SUPABASE_URL = 'https://ubfyjizxsqmfpkjerkmr.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_eCFGwXBKdg5NXaSf4h5ccA_ZH6LGOne';
const sb = window.supabase ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

let currentUser = null;
let activeGroupId = null;

const localStore = {
  get() {
    try {
      return JSON.parse(localStorage.getItem('pmc_local_v1') || '{}');
    } catch {
      return {};
    }
  },
  set(v) {
    localStorage.setItem('pmc_local_v1', JSON.stringify(v));
  }
};

function showStatus(msg, isErr = false) {
  const box = document.getElementById('statusBox');
  box.textContent = msg;
  box.className = `status ${isErr ? 'err' : 'ok'}`;
  box.classList.remove('hidden');
}

function ensureClient() {
  if (!sb) {
    showStatus('Supabase client not ready.', true);
    return false;
  }
  return true;
}

function currentMonthKey() {
  return document.getElementById('monthSelect').value || new Date().toISOString().slice(0, 7);
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function populateMonths() {
  const select = document.getElementById('monthSelect');
  const now = new Date();
  const opts = [];
  for (let i = -2; i <= 2; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    opts.push(key);
  }
  const def = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  select.innerHTML = opts.map((m) => `<option value="${m}" ${m === def ? 'selected' : ''}>${m}</option>`).join('');
}

function renderMeditate() {
  const data = localStore.get();
  const days = data.meditateDays || [];
  document.getElementById('meditateBadge').textContent = `${days.length} days (${days.length * 5}m)`;
}

async function renderPersonalAnalyzer() {
  const data = localStore.get();
  const month = currentMonthKey();
  const today = todayKey();
  const goal = Number(document.getElementById('goalInput').value || data.goalHours || 6);

  const subjects = (data.subjects && data.subjects[month]) || { physics: 0, chemistry: 0, maths: 0 };
  const todayHours = Number(((data.todayHours && data.todayHours[today]) || 0));
  let monthHours = Number((data.monthHours && data.monthHours[month]) || 0);

  if (sb && currentUser) {
    const { data: rows, error } = await sb
      .from('user_progress')
      .select('hours, month_key, subject')
      .eq('user_id', currentUser.id)
      .eq('month_key', month);

    if (!error && Array.isArray(rows) && rows.length) {
      const cloudSum = rows.reduce((sum, r) => sum + Number(r.hours || 0), 0);
      if (cloudSum > 0) monthHours = cloudSum;
    }
  }

  const pct = goal > 0 ? Math.min(100, Math.round((monthHours / goal) * 100)) : 0;
  const remaining = Math.max(0, +(goal - monthHours).toFixed(1));
  const medDays = (data.meditateDays || []).length;

  document.getElementById('paMonthHours').textContent = `${monthHours}h`;
  document.getElementById('paGoalPct').textContent = `${pct}%`;
  document.getElementById('paRemaining').textContent = `${remaining}h`;
  document.getElementById('paMeditateStat').textContent = `${medDays} days (${medDays * 5}m)`;
  document.getElementById('paGoalBar').style.width = `${pct}%`;
  document.getElementById('paPhysics').textContent = `${Number(subjects.physics || 0)}h`;
  document.getElementById('paChemistry').textContent = `${Number(subjects.chemistry || 0)}h`;
  document.getElementById('paMaths').textContent = `${Number(subjects.maths || 0)}h`;
  document.getElementById('paTodayHours').textContent = `${todayHours}h`;
}

async function loadLeaderboard() {
  const body = document.getElementById('leaderboardBody');
  if (!sb || !currentUser || !activeGroupId) {
    body.innerHTML = '<tr><td colspan="4" class="muted">Sign in and create or join a group to see member progress.</td></tr>';
    return;
  }

  const { data: members, error } = await sb
    .from('group_members')
    .select('user_id')
    .eq('group_id', activeGroupId);

  if (error || !members || !members.length) {
    body.innerHTML = '<tr><td colspan="4" class="muted">No members in this group yet.</td></tr>';
    return;
  }

  const ids = members.map((m) => m.user_id);
  const month = currentMonthKey();
  const { data: progress } = await sb
    .from('user_progress')
    .select('user_id, email, hours, subject')
    .in('user_id', ids)
    .eq('month_key', month);

  const map = new Map();
  ids.forEach((id) => map.set(id, { email: id === currentUser.id ? currentUser.email : id.slice(0, 8), month: 0, p: 0, m: 0, c: 0 }));

  (progress || []).forEach((row) => {
    const entry = map.get(row.user_id) || { email: row.email || row.user_id.slice(0, 8), month: 0, p: 0, m: 0, c: 0 };
    const h = Number(row.hours || 0);
    entry.month += h;
    if (row.subject === 'physics') entry.p += h;
    if (row.subject === 'maths') entry.m += h;
    if (row.subject === 'chemistry') entry.c += h;
    if (row.email) entry.email = row.email;
    map.set(row.user_id, entry);
  });

  const localToday = Number(((localStore.get().todayHours || {})[todayKey()]) || 0);
  body.innerHTML = Array.from(map.entries())
    .map(([uid, e]) => `
      <tr>
        <td>${e.email}</td>
        <td>${uid === currentUser.id ? localToday + 'h' : '-'}</td>
        <td>${e.month}h</td>
        <td>${e.p}/${e.m}/${e.c}</td>
      </tr>
    `)
    .join('');
}

async function refreshSessionAndGroups() {
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  currentUser = session?.user || null;

  document.getElementById('authCard').classList.toggle('hidden', !!currentUser);
  document.getElementById('groupCard').classList.toggle('hidden', !currentUser);
  if (!currentUser) {
    await renderPersonalAnalyzer();
    await loadLeaderboard();
    return;
  }

  document.getElementById('userLabel').textContent = currentUser.email;

  const { data: memberships, error } = await sb
    .from('group_members')
    .select('group_id, groups(id, name, join_code)')
    .eq('user_id', currentUser.id);

  if (error) {
    showStatus(`Groups load error: ${error.message}`, true);
    return;
  }

  const select = document.getElementById('groupSelect');
  select.innerHTML = '';
  (memberships || []).forEach((m) => {
    if (!m.groups) return;
    const opt = document.createElement('option');
    opt.value = m.groups.id;
    opt.textContent = `${m.groups.name} (${m.groups.join_code})`;
    select.appendChild(opt);
  });

  activeGroupId = select.value || null;
  document.getElementById('activeGroupLabel').textContent = activeGroupId ? 'Active group selected' : 'No group yet';
  await renderPersonalAnalyzer();
  await loadLeaderboard();
}

document.getElementById('themeBtn').addEventListener('click', () => {
  document.body.classList.toggle('light');
  document.getElementById('themeBtn').textContent = document.body.classList.contains('light') ? '🌙 Dark' : '☀️ Light';
});

document.getElementById('meditateBtn').addEventListener('click', () => {
  const today = todayKey();
  const data = localStore.get();
  data.meditateDays = Array.from(new Set([...(data.meditateDays || []), today]));
  localStore.set(data);
  renderMeditate();
  renderPersonalAnalyzer();
  showStatus(`Marked 5m meditation for ${today}`);
});

document.getElementById('signUpBtn').addEventListener('click', async () => {
  if (!ensureClient()) return;
  const email = document.getElementById('emailInput').value.trim();
  const password = document.getElementById('passwordInput').value;
  const { error } = await sb.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: 'https://itzpujith.github.io/PMC-study/' }
  });
  if (error) return showStatus(`Sign up error: ${error.message}`, true);
  showStatus('Signed up! Check email if confirmation is required, then Sign In.');
});

document.getElementById('signInBtn').addEventListener('click', async () => {
  if (!ensureClient()) return;
  const email = document.getElementById('emailInput').value.trim();
  const password = document.getElementById('passwordInput').value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return showStatus(`Sign in error: ${error.message}`, true);
  showStatus('Signed in.');
  await refreshSessionAndGroups();
});

document.getElementById('signOutBtn').addEventListener('click', async () => {
  if (!ensureClient()) return;
  await sb.auth.signOut();
  await refreshSessionAndGroups();
  showStatus('Signed out.');
});

document.getElementById('createGroupBtn').addEventListener('click', async () => {
  if (!ensureClient() || !currentUser) return;
  const name = document.getElementById('groupNameInput').value.trim();
  if (!name) return showStatus('Enter a group name.', true);
  const joinCode = Math.random().toString(36).slice(2, 8).toUpperCase();

  const { data: grp, error } = await sb
    .from('groups')
    .insert({ name, join_code: joinCode, created_by: currentUser.id })
    .select()
    .single();
  if (error) return showStatus(`Create group error: ${error.message}`, true);

  await sb.from('group_members').insert({ group_id: grp.id, user_id: currentUser.id });
  document.getElementById('groupNameInput').value = '';
  showStatus(`Group "${name}" created (${joinCode}).`);
  await refreshSessionAndGroups();
});

document.getElementById('joinGroupBtn').addEventListener('click', async () => {
  if (!ensureClient() || !currentUser) return;
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (!code) return showStatus('Enter a join code.', true);

  const { data: grp, error } = await sb.from('groups').select('id, name').eq('join_code', code).single();
  if (error || !grp) return showStatus('Group not found.', true);

  const { error: mErr } = await sb.from('group_members').insert({ group_id: grp.id, user_id: currentUser.id });
  if (mErr) return showStatus(`Join error: ${mErr.message}`, true);
  document.getElementById('joinCodeInput').value = '';
  showStatus(`Joined ${grp.name}.`);
  await refreshSessionAndGroups();
});

document.getElementById('groupSelect').addEventListener('change', async (e) => {
  activeGroupId = e.target.value || null;
  await loadLeaderboard();
});

document.getElementById('saveHoursBtn').addEventListener('click', async () => {
  const addHours = Number(document.getElementById('hoursInput').value || 0);
  if (addHours <= 0) return showStatus('Enter hours greater than 0.', true);

  const month = currentMonthKey();
  const today = todayKey();
  const subject = document.getElementById('subjectSelect').value;
  const data = localStore.get();

  data.goalHours = Number(document.getElementById('goalInput').value || 6);
  data.todayHours = data.todayHours || {};
  data.todayHours[today] = Number(data.todayHours[today] || 0) + addHours;

  data.monthHours = data.monthHours || {};
  data.monthHours[month] = Number(data.monthHours[month] || 0) + addHours;

  data.subjects = data.subjects || {};
  data.subjects[month] = data.subjects[month] || { physics: 0, chemistry: 0, maths: 0 };
  data.subjects[month][subject] = Number(data.subjects[month][subject] || 0) + addHours;

  localStore.set(data);
  document.getElementById('hoursInput').value = '';
  await renderPersonalAnalyzer();
  showStatus(`Saved ${addHours}h (${subject}) locally.`);
});

document.getElementById('syncBtn').addEventListener('click', async () => {
  if (!ensureClient() || !currentUser) return showStatus('Sign in first to sync.', true);
  const month = currentMonthKey();
  const data = localStore.get();
  const subjects = (data.subjects && data.subjects[month]) || { physics: 0, chemistry: 0, maths: 0 };

  const payloads = ['physics', 'chemistry', 'maths'].map((sub) => ({
    user_id: currentUser.id,
    email: currentUser.email,
    month_key: month,
    subject: sub,
    hours: Number(subjects[sub] || 0)
  }));

  const { error } = await sb.from('user_progress').upsert(payloads, { onConflict: 'user_id,month_key,subject' });
  if (error) return showStatus(`Sync error: ${error.message}`, true);

  showStatus('Synced to Supabase.');
  await renderPersonalAnalyzer();
  await loadLeaderboard();
});

document.getElementById('monthSelect').addEventListener('change', async () => {
  await renderPersonalAnalyzer();
  await loadLeaderboard();
});

document.getElementById('goalInput').addEventListener('input', renderPersonalAnalyzer);

populateMonths();
renderMeditate();
refreshSessionAndGroups();
