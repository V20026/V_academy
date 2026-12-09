(() => {
  'use strict';
  const TOKEN_KEY = 'va.auth.token.v8';
  const USER_KEY = 'va.auth.user.v8';
  const API_KEY = 'va.api.base.v8';
  const STATE_KEY = 'va.curriculum.progress.v8';
  const path = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const $ = (selector) => document.querySelectorAll(selector);
  const readUser = () => { try { return JSON.parse(sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } };
  const progressStateKey = () => { const u=readUser(); return `${STATE_KEY}.${u?.id || u?.username || 'current'}`; };
  const readState = () => { try { return JSON.parse(localStorage.getItem(progressStateKey()) || localStorage.getItem(STATE_KEY) || '{}'); } catch { return {}; } };
  const API_BASE = String(window.VA_CONFIG?.apiBaseURL || 'https://v-academy-backend-5x3s.onrender.com').replace(/\/+$/, '');
  const base = () => API_BASE;
  // Repair stale API addresses left by older versions of the site.
  try { localStorage.setItem(API_KEY, API_BASE); } catch (_) {}
  const token = () => sessionStorage.getItem(TOKEN_KEY) || '';
  const trustedToken = localStorage.getItem('va.auth.trusted.v1') || '';
  async function restoreTrustedSession(force = false) {
    if (token() && !force) return true;
    const deviceId = localStorage.getItem('va.device.id.v8') || '';
    if (!trustedToken || !deviceId || !base()) return false;
    let response;
    try {
      response = await fetch(base() + '/api/auth/device/restore', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-VA-Device-ID': deviceId },
        body: JSON.stringify({ device_id: deviceId, trusted_token: trustedToken })
      });
    } catch (_) {
      throw new Error('network');
    }
    if (response.status === 400 || response.status === 401) return false;
    if (!response.ok) throw new Error(`server:${response.status}`);
    try {
      const data = await response.json();
      if (!data.token || !data.user) return false;
      sessionStorage.setItem(TOKEN_KEY, data.token);
      sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      return true;
    } catch (_) { return false; }
  }
  const user = readUser();
  window.VAPortal = {
    getProfile: () => { const u = readUser(); return u ? { displayName: [u.first_name, u.last_name].filter(Boolean).join(' '), username: u.username, role: u.role } : null; },
    getProgress: readState,
    toast: (message) => {
      let box = document.querySelector('.va-toast');
      if (!box) { box = document.createElement('div'); box.className = 'va-toast'; box.setAttribute('role', 'status'); document.body.append(box); }
      box.textContent = message; box.classList.add('show'); clearTimeout(window.__vaToastTimer);
      window.__vaToastTimer = setTimeout(() => box.classList.remove('show'), 2600);
    }
  };

  // Only protected portal pages require an API base at this stage.
  // A trusted-device token alone is NOT proof of a valid session: it must
  // first be exchanged by restoreTrustedSession() below.
  if (path !== 'signup.html' && !base()) {
    try { sessionStorage.setItem('va.nextPage', path + location.search); } catch {}
    location.replace('signup.html');
    return;
  }
  const initials = (name) => String(name || 'V').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toLocaleUpperCase('fa');
  const fullName = user ? ([user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || user.username) : 'کاربر';
  $('[data-va-name]').forEach(el => { el.textContent = fullName; });
  $('[data-va-avatar]').forEach(el => { el.textContent = initials(fullName); });
  $('[data-va-year]').forEach(el => { el.textContent = String(new Date().getFullYear()); });
  $('[data-va-nav]').forEach(el => { const target = el.getAttribute('href')?.split('?')[0]; if (target === path) el.classList.add('active'); });
  $('[data-va-telegram]').forEach(a => { a.href = 'https://t.me/V_academy_TL'; a.target = '_blank'; a.rel = 'noopener noreferrer'; });

  // Keep the top navigation compact: V AI and the V12 progress center live under one menu.
  document.querySelectorAll('.va-nav').forEach(nav => {
    const existing = nav.querySelector('.va-nav-more');
    if (existing) return;
    // Remove legacy direct links if an older page already included them.
    nav.querySelectorAll('a[href="v-ai.html"],a[href="v12.html"]').forEach(a => a.remove());
    const details = document.createElement('details');
    details.className = 'va-nav-more';
    const summary = document.createElement('summary');
    summary.textContent = 'بیشتر';
    const menu = document.createElement('div');
    menu.className = 'va-nav-more-menu';
    for (const label of ['دستیار V AI', 'مرکز پیشرفت V12']) {
      const item = document.createElement('span');
      item.className = 'va-nav-coming-soon';
      item.setAttribute('aria-disabled', 'true');
      const name = document.createElement('b'); name.textContent = label;
      const status = document.createElement('small'); status.textContent = 'به‌زودی';
      item.append(name, status); menu.append(item);
    }
    details.append(summary, menu);
    nav.append(details);
    details.addEventListener('toggle', () => {
      if (details.open) {
        const rect = summary.getBoundingClientRect();
        menu.classList.add('is-floating');
        menu.style.top = `${Math.min(window.innerHeight - 150, rect.bottom + 7)}px`;
        menu.style.right = `${Math.max(10, window.innerWidth - rect.right)}px`;
        document.body.append(menu);
      } else if (menu.parentElement === document.body) {
        details.append(menu);
        menu.classList.remove('is-floating');
        menu.removeAttribute('style');
      }
    });
    document.addEventListener('click', event => {
      if (details.open && !details.contains(event.target) && !menu.contains(event.target)) details.open = false;
    });
    const active = menu.querySelector(`a[href="${path}"]`);
    if (active) { active.classList.add('active'); details.open = true; }
  });
  document.querySelectorAll('.va-footer-links').forEach(host => {
    const href='articles.html', label='مقالات علمی';
    if (!host.querySelector(`a[href="${href}"]`)) { const a = document.createElement('a'); a.href = href; a.className = 'va-link'; a.textContent = label; host.append(a); }
  });

  // Paint cached progress immediately; refresh it from the server without blanking
  // the report during Render cold starts or short network interruptions.
  const numberFa = n => Number(n || 0).toLocaleString('fa-IR');
  function paintProgress(state) {
    if (!state || !Array.isArray(state.stages)) return;
    const unique = new Map();
    for (const row of state.stages) if (Number(row.completed) === 1) unique.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, row);
    const groups = new Map();
    for (const row of unique.values()) { const key=`${row.subject_id}:${row.level}:${row.session_no}`; if(!groups.has(key))groups.set(key,new Set());groups.get(key).add(row.stage_id); }
    let completedSessions=0;for(const [key,ids] of groups){const level=key.split(':')[1];if(ids.size >= (level==='advanced'?4:3))completedSessions++;}
    const completedStages=unique.size,percent=Math.round(completedStages/(state.totalStages||2310)*100);
    $('[data-va-stages]').forEach(el => { el.textContent = `${numberFa(completedStages)} / ${numberFa(state.totalStages || 2310)}`; });
    $('[data-va-lessons]').forEach(el => { el.textContent = `${numberFa(completedSessions)} / ${numberFa(state.totalSessions || 630)}`; });
    $('[data-va-percent]').forEach(el => { el.textContent = `${numberFa(percent)}٪`; });
    $('[data-va-progress]').forEach(el => { el.style.width = `${Math.max(0,Math.min(100,percent))}%`; });
  }
  paintProgress(readState());
  async function refreshProgress() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      let response;
      try {
        response = await fetch(base() + '/api/learning/curriculum/progress', { headers: { Authorization: `Bearer ${token()}`, 'X-VA-Device-ID': localStorage.getItem('va.device.id.v8') || '' }, signal: controller.signal });
      } catch (_) {
        await new Promise(resolve => setTimeout(resolve, 900));
        response = await fetch(base() + '/api/learning/curriculum/progress', { headers: { Authorization: `Bearer ${token()}`, 'X-VA-Device-ID': localStorage.getItem('va.device.id.v8') || '' }, signal: controller.signal });
      }
      if (response.status === 401) return;
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.stages)) return;
      const unique = new Map();
      for (const row of data.stages) {
        if (Number(row.completed) !== 1) continue;
        unique.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, { ...row, completed: 1 });
      }
      const stages = [...unique.values()];
      const sessionStages = new Map();
      for (const stage of stages) {
        const key = `${stage.subject_id}:${stage.level}:${stage.session_no}`;
        if (!sessionStages.has(key)) sessionStages.set(key, new Set());
        sessionStages.get(key).add(stage.stage_id);
      }
      let completedSessions = 0;
      for (const [key, stageIds] of sessionStages) {
        const level = key.split(':')[1];
        const expected = level === 'advanced' ? 4 : 3;
        if (stageIds.size >= expected) completedSessions += 1;
      }
      const totalStages = 21 * (10 * 3 + 20 * 4);
      const totalSessions = 21 * (10 + 20);
      const percent = Math.round(stages.length / totalStages * 100);
      const state = { stages, completedStages: stages.length, completedSessions, totalStages, totalSessions, percent, updatedAt: new Date().toISOString() };
      try { localStorage.setItem(progressStateKey(), JSON.stringify(state)); } catch (_) {}
      try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch (_) {}
      paintProgress(state);
    } catch (error) {
      // Keep the last cached report visible; a temporary fetch failure is not zero progress.
      if (error.message === 'session') {
        sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(USER_KEY);
        try { sessionStorage.setItem('va.nextPage', path + location.search); } catch {}
        location.replace('signup.html');
      }
    } finally { clearTimeout(timer); }
  }
  window.VA_AUTH_READY = (async () => {
    // Do not run protected-page session validation on the signup screen.
    if (path === 'signup.html') return;

    try {
      const restored = await restoreTrustedSession();
      if (!restored || !token()) throw new Error('session');

      let response = await fetch(base() + '/api/me', {
        headers: {
          Authorization: `Bearer ${token()}`,
          'X-VA-Device-ID': localStorage.getItem('va.device.id.v8') || ''
        }
      });
      // An expired short-lived session can be renewed using the account-specific
      // trusted-device token without asking the learner to sign in again.
      if (response.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        if (await restoreTrustedSession(true)) {
          response = await fetch(base() + '/api/me', {
            headers: {
              Authorization: `Bearer ${token()}`,
              'X-VA-Device-ID': localStorage.getItem('va.device.id.v8') || ''
            }
          });
        }
      }
      if (response.status === 401) return; // /api/me is the authoritative session check; don't eject users from a passive progress refresh.
      if (!response.ok) throw new Error(`server:${response.status}`);

      const data = await response.json();
      if (!data || !data.user) throw new Error('session');
      sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));

      const displayName = [data.user.first_name, data.user.last_name].filter(Boolean).join(' ')
        || data.user.name || data.user.username || 'کاربر';
      $('[data-va-name]').forEach(el => { el.textContent = displayName; });
      $('[data-va-avatar]').forEach(el => { el.textContent = initials(displayName); });
      await refreshProgress();
      return { ok: true, user: data.user };
    } catch (error) {
      if (error?.message === 'session') {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        // The session and trusted-device credential were both rejected.
        localStorage.removeItem('va.auth.trusted.v1');
        try { sessionStorage.setItem('va.nextPage', path + location.search); } catch {}
        location.replace('signup.html');
        return { ok: false, reason: 'session' };
      } else {
        // Network errors and temporary 5xx responses must not log a learner out.
        console.warn('[V ACADEMY] Session check temporarily failed; credentials were preserved.', error?.message || error);
        window.VAPortal.toast('ارتباط با سرور موقتاً ناپایدار است؛ نشست شما حفظ شد. صفحه را کمی بعد تازه‌سازی کنید.');
        return { ok: false, reason: 'temporary' };
      }
    }
  })();
  window.addEventListener('focus', () => {
    Promise.resolve(window.VA_AUTH_READY).then(result => { if (result?.ok) refreshProgress(); }).catch(() => {});
  });
})();
