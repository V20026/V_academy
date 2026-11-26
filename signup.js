(() => {
  'use strict';
  const form = document.getElementById('authForm');
  const msg = document.getElementById('authMessage');
  const reg = document.getElementById('tabRegister');
  const log = document.getElementById('tabLogin');
  const btn = document.getElementById('submitAuth');
  const nameLabel = document.getElementById('nameLabel');
  const nameInput = form.elements.namedItem('name');
  const passwordInput = form.elements.namedItem('password');
  let mode = 'register';
  const setMode = (nextMode) => {
    mode = nextMode;
    reg.classList.toggle('active', mode === 'register');
    log.classList.toggle('active', mode === 'login');
    nameLabel.classList.toggle('hidden', mode === 'login');
    nameInput.required = mode === 'register';
    passwordInput.minLength = mode === 'register' ? 10 : 1;
    passwordInput.placeholder = mode === 'register' ? 'حداقل ۱۰ کاراکتر' : 'رمز عبور';
    btn.textContent = mode === 'register' ? 'ساخت حساب و ادامه' : 'ورود به آکادمی';
    msg.textContent = '';
  };
  reg.addEventListener('click', () => setMode('register'));
  log.addEventListener('click', () => setMode('login'));
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const f = new FormData(form);
    const name = String(f.get('name') || '').trim();
    const phone = String(f.get('phone') || '').trim();
    const password = String(f.get('password') || '');
    msg.textContent = mode === 'register' ? 'در حال ساخت حساب…' : 'در حال ورود…';
    btn.disabled = true;
    try {
      if (!window.VAApi || typeof window.VAApi[mode] !== 'function') {
        throw new Error('فایل api-client.js بارگذاری نشده است؛ آدرس فایل‌ها در GitHub Pages را بررسی کن.');
      }
      const data = mode === 'register'
        ? await window.VAApi.register({ name, phone, password })
        : await window.VAApi.login({ phone, password });
      if (!data.token) throw new Error('پاسخ سرور فاقد توکن ورود است.');
      sessionStorage.setItem('va_session_token', data.token);
      const user = data.user || {};
      localStorage.setItem('vacademy.profile.v1', JSON.stringify({
        name: user.name || name || phone,
        displayName: user.name || name || phone,
        role: user.role || 'student',
        phone
      }));
      msg.textContent = mode === 'register' ? 'ثبت‌نام موفق بود؛ در حال انتقال…' : 'ورود موفق؛ در حال انتقال…';
      location.href = 'home.html';
    } catch (error) {
      msg.textContent = `انجام نشد: ${error.message}`;
    } finally {
      btn.disabled = false;
    }
  });
})();
