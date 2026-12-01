(() => {
  'use strict';
  const tokenKey = 'va.auth.token.v8';
  const userKey = 'va.auth.user.v8';
  const apiKey = 'va.api.base.v8';
  const trustedToken = localStorage.getItem('va.auth.trusted.v1') || '';
  if (trustedToken) sessionStorage.setItem(tokenKey, trustedToken);
  const token = sessionStorage.getItem(tokenKey);
  const base = (localStorage.getItem(apiKey) || window.VA_CONFIG?.apiBaseURL || '').replace(/\/$/, '');
  if (!token || !base) { location.replace('signup.html'); return; }
  fetch(base + '/api/me', { headers: { Authorization: `Bearer ${token}`, 'X-VA-Device-ID': localStorage.getItem('va.device.id.v8') || '' } }).then(async response => {
    if (!response.ok) throw new Error('invalid session');
    const data = await response.json();
    sessionStorage.setItem(userKey, JSON.stringify(data.user));
    localStorage.setItem(userKey, JSON.stringify(data.user));
    document.documentElement.dataset.authenticated = 'true';
  }).catch(() => { sessionStorage.removeItem(tokenKey); sessionStorage.removeItem(userKey); location.replace('signup.html'); });
})();