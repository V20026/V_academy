(() => {
  'use strict';
  const form = document.getElementById('authForm');
  const msg = document.getElementById('authMessage');
  const reg = document.getElementById('tabRegister');
  const log = document.getElementById('tabLogin');
  const btn = document.getElementById('submitAuth');
  let mode = 'register';

  const setMode = (nextMode) => {
    mode = nextMode;
    reg.classList.toggle('active', mode === 'register');
    log.classList.toggle('active', mode === 'login');
    btn.textContent = mode === 'register' ? 'ساخت حساب و ادامه' : 'ورود به آکادمی';
    msg.textContent = '';
  };

  reg.addEventListener('click', () => setMode('register'));
  log.addEventListener('click', () => setMode('login'));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const username = String(formData.get('username')).trim();
    const password = String(formData.get('password'));
    msg.textContent = mode === 'register' ? 'در حال ساخت حساب…' : 'در حال ورود…';
    btn.disabled = true;

    try {
      if (!window.VAApi || typeof window.VAApi.call !== 'function') {
        throw new Error('فایل ارتباط با سرور بارگذاری نشده است. صفحه را تازه‌سازی کن.');
      }
      const data = await window.VAApi.call(
        mode === 'register' ? 'new_user' : 'login',
        { username, password }
      );
      const hash = data.user_hash || data.hash;
      if (!hash) throw new Error('سرور پاسخ موفق داد اما user_hash ارسال نکرد.');
      const profile = {
        username,
        displayName: data.name || username,
        role: data.role || 'student',
        createdAt: new Date().toISOString()
      };
      localStorage.setItem('vacademy.profile.v1', JSON.stringify(profile));
      sessionStorage.setItem('va_user_hash', hash);
      msg.textContent = mode === 'register'
        ? 'ثبت‌نام موفق بود؛ در حال ورود…'
        : 'ورود موفق؛ در حال انتقال…';
      location.href = 'home.html';
    } catch (error) {
      msg.textContent = `انجام نشد: ${error.message}`;
    } finally {
      btn.disabled = false;
    }
  });
})();
