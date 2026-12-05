(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const KEYS = {
    token: 'va.auth.token.v8', user: 'va.auth.user.v8',
    device: 'va.device.id.v8', trusted: 'va.auth.trusted.v1'
  };
  const apiBase = String(window.VA_CONFIG?.apiBaseURL || '').replace(/\/$/, '');
  const makeDeviceId = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
  };
  let deviceId = localStorage.getItem(KEYS.device);
  if (!deviceId) { deviceId = makeDeviceId(); localStorage.setItem(KEYS.device, deviceId); }

  const loginForm = $('#loginForm');
  const registerForm = $('#registerForm');
  const otpForm = $('#otpForm');
  const loginTab = $('#loginTab');
  const registerTab = $('#registerTab');
  const otpBack = $('#otpBack');
  const message = $('#authMessage');
  if (![loginForm, registerForm, otpForm, loginTab, registerTab, otpBack, message].every(Boolean)) {
    console.error('[V ACADEMY Auth] صفحه ورود ساختار لازم را ندارد.');
    return;
  }

  let pendingChallenge = null;
  let previousTab = 'login';
  const showMessage = (text, kind = '') => {
    message.textContent = text;
    message.className = `auth-message ${kind}`;
  };
  const switchTab = (mode) => {
    const isLogin = mode === 'login';
    previousTab = mode;
    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;
    otpForm.hidden = true;
    loginTab.classList.toggle('active', isLogin);
    registerTab.classList.toggle('active', !isLogin);
    loginTab.setAttribute('aria-selected', String(isLogin));
    registerTab.setAttribute('aria-selected', String(!isLogin));
    pendingChallenge = null;
    showMessage('');
  };
  async function request(path, payload) {
    if (!apiBase) throw new Error('سرویس ورود موقتاً در دسترس نیست.');
    let response;
    try {
      response = await fetch(`${apiBase}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-VA-Device-ID': deviceId },
        body: JSON.stringify(payload)
      });
    } catch (_) { throw new Error('اتصال به سرور برقرار نشد. دوباره تلاش کن.'); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error || 'درخواست انجام نشد. لطفاً دوباره تلاش کن.'); error.status = response.status; throw error; }
    return data;
  }
  function enter(data) {
    if (!data?.user || !data.token) throw new Error('پاسخ ورود از سرور کامل نیست.');
    if (data.trusted_token) localStorage.setItem(KEYS.trusted, data.trusted_token);
    sessionStorage.setItem(KEYS.token, data.token);
    sessionStorage.setItem(KEYS.user, JSON.stringify(data.user));
    localStorage.setItem(KEYS.user, JSON.stringify(data.user));
    location.replace(data.user.role === 'owner' || data.user.role === 'admin' ? 'admin.html' : 'home.html');
  }
  function showOtp(type, data) {
    const codeInput = otpForm.querySelector('[name="code"]');
    if (!codeInput || !data?.challenge_id) throw new Error('مرحله تأیید کد آماده نیست؛ صفحه را تازه‌سازی کن.');
    pendingChallenge = { type, id: data.challenge_id };
    loginForm.hidden = true;
    registerForm.hidden = true;
    otpForm.hidden = false;
    codeInput.value = '';
    codeInput.focus();
    showMessage(`کد تأیید به ${data.masked_email || 'ایمیل ثبت‌شده'} ارسال شد.`);
  }

  loginTab.addEventListener('click', () => switchTab('login'));
  registerTab.addEventListener('click', () => switchTab('register'));

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const submit = form.querySelector('button[type="submit"]');
    const passwordInput = form.querySelector('[name="password"]');
    if (submit) submit.disabled = true;
    showMessage('در حال بررسی اطلاعات…');
    try {
      const data = await request('/api/auth/login', {
        identifier: String(values.get('identifier') || '').trim(),
        password: String(values.get('password') || ''),
        device_id: deviceId,
        trusted_token: localStorage.getItem(KEYS.trusted) || ''
      });
      if (data.requires_email_verification) showOtp('login', data);
      else enter(data);
    } catch (error) { showMessage(error.message, 'error'); }
    finally { if (submit) submit.disabled = false; if (passwordInput) passwordInput.value = ''; }
  });

  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get('password') || '');
    const confirm = String(values.get('confirm_password') || '');
    if (password !== confirm) { showMessage('رمز عبور و تکرار آن یکسان نیستند.', 'error'); return; }
    const submit = form.querySelector('button[type="submit"]');
    const passwordInput = form.querySelector('[name="password"]');
    const confirmInput = form.querySelector('[name="confirm_password"]');
    if (submit) submit.disabled = true;
    showMessage('در حال ارسال کد تأیید…');
    try {
      const data = await request('/api/auth/register/start', {
        email: String(values.get('email') || '').trim(),
        username: String(values.get('username') || '').trim(),
        password,
        device_id: deviceId
      });
      showOtp('register', data);
    } catch (error) { showMessage(error.message, 'error'); }
    finally {
      if (submit) submit.disabled = false;
      if (passwordInput) passwordInput.value = '';
      if (confirmInput) confirmInput.value = '';
    }
  });

  otpForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!pendingChallenge) return;
    const submit = form.querySelector('button[type="submit"]');
    const codeInput = form.querySelector('[name="code"]');
    const code = String(codeInput?.value || '').trim();
    if (!/^\d{6}$/.test(code)) { showMessage('کد باید دقیقاً ۶ رقم باشد.', 'error'); return; }
    if (submit) submit.disabled = true;
    showMessage('در حال تأیید کد…');
    try {
      const endpoint = pendingChallenge.type === 'register' ? '/api/auth/register/verify' : '/api/auth/login/verify';
      const data = await request(endpoint, { challenge_id: pendingChallenge.id, code });
      enter(data);
    } catch (error) { showMessage(error.message, 'error'); }
    finally { if (submit) submit.disabled = false; }
  });

  otpBack.addEventListener('click', () => switchTab(previousTab));

  // Returning trusted browsers are restored automatically; no password or OTP is needed.
  (async () => {
    const trusted = localStorage.getItem(KEYS.trusted) || '';
    if (!trusted || !apiBase) return;
    try {
      const data = await request('/api/auth/device/restore', { device_id: deviceId, trusted_token: trusted });
      enter(data);
    } catch (error) { if (error?.status === 400 || error?.status === 401) localStorage.removeItem(KEYS.trusted); /* Network and 5xx errors preserve the trusted-device credential. */ }
  })();
})();
