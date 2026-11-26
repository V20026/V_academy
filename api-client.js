(() => {
  'use strict';
  const cfg = window.VA_CONFIG || {};
  const BASE = String(cfg.apiBaseURL || 'https://vacadmiv1srvrr.onrender.com').replace(/\/$/, '');
  const headers = () => {
    const h = { 'Accept': 'application/json', 'Content-Type': 'application/json' };
    const token = sessionStorage.getItem('va_session_token');
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  };
  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(BASE + path, {
        ...options,
        headers: { ...headers(), ...(options.headers || {}) }
      });
    } catch (_) {
      throw new Error('ارتباط با سرور برقرار نشد. آدرس API و وضعیت Render را بررسی کن.');
    }
    let data = {};
    try { data = await response.json(); } catch (_) {}
    if (!response.ok) throw new Error(data.error || data.message || `خطای سرور (${response.status})`);
    return data;
  }
  async function call(action, fields = {}) {
    return request('/action', { method: 'POST', body: JSON.stringify({ action, ...fields }) });
  }
  window.VAApi = {
    base: BASE,
    endpoint: BASE + '/api',
    call,
    register: (payload) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
    login: (payload) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) })
  };
})();
