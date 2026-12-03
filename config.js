/* Public V ACADEMY API endpoint. No secrets belong in this file. */
(() => {
  'use strict';
  const apiBaseURL = 'https://v-academy-backend-5x3s.onrender.com';
  window.VA_CONFIG = { apiBaseURL, apiPath: '/action' };
  // Older releases stored a configurable API address. Keep it synchronized
  // so every legacy page talks to the same backend as the sign-in page.
  try { localStorage.setItem('va.api.base.v8', apiBaseURL); } catch (_) {}
})();
