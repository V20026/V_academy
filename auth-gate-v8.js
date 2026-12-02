(() => {
  'use strict';

  const TOKEN = 'va.auth.token.v8';
  const USER = 'va.auth.user.v8';
  const DEVICE = 'va.device.id.v8';
  const TRUSTED = 'va.auth.trusted.v1';
  const base = String(window.VA_CONFIG?.apiBaseURL || '').replace(/\/$/, '');

  async function restoreTrustedDevice() {
    const trusted = localStorage.getItem(TRUSTED) || '';
    const device = localStorage.getItem(DEVICE) || '';
    if (!trusted || !device || !base) return false;

    try {
      const response = await fetch(base + '/api/auth/device/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-VA-Device-ID': device
        },
        body: JSON.stringify({ device_id: device, trusted_token: trusted })
      });
      if (!response.ok) return false;
      const data = await response.json();
      if (!data.token || !data.user) return false;
      sessionStorage.setItem(TOKEN, data.token);
      sessionStorage.setItem(USER, JSON.stringify(data.user));
      localStorage.setItem(USER, JSON.stringify(data.user));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function validateSession() {
    if (!base) {
      location.replace('signup.html');
      return;
    }

    let token = sessionStorage.getItem(TOKEN) || '';
    if (!token && !(await restoreTrustedDevice())) {
      location.replace('signup.html');
      return;
    }

    const device = localStorage.getItem(DEVICE) || '';
    try {
      let response = await fetch(base + '/api/me', {
        headers: {
          Authorization: `Bearer ${sessionStorage.getItem(TOKEN) || token}`,
          'X-VA-Device-ID': device
        }
      });

      // A trusted-device token is NOT an access token. Exchange it only
      // through /device/restore, then retry /api/me with the returned token.
      if (!response.ok && await restoreTrustedDevice()) {
        response = await fetch(base + '/api/me', {
          headers: {
            Authorization: `Bearer ${sessionStorage.getItem(TOKEN) || ''}`,
            'X-VA-Device-ID': device
          }
        });
      }

      if (!response.ok) throw new Error('invalid session');
      const data = await response.json();
      if (!data.user) throw new Error('missing user');
      sessionStorage.setItem(USER, JSON.stringify(data.user));
      localStorage.setItem(USER, JSON.stringify(data.user));
      document.documentElement.dataset.authenticated = 'true';
    } catch (_) {
      sessionStorage.removeItem(TOKEN);
      sessionStorage.removeItem(USER);
      location.replace('signup.html');
    }
  }

  validateSession();
})();
