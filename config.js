/* Public V ACADEMY API endpoint. No secrets belong in this file. */
(() => {
  'use strict';
  const apiBaseURL = 'https://v-academy-backend-5x3s.onrender.com';
  window.VA_CONFIG = { apiBaseURL: 'https://v-academy-backend-5x3s.onrender.com', apiPath: '/action' };
  // Keep legacy portal pages synchronized with the same backend.
  try { localStorage.setItem('va.api.base.v8', apiBaseURL); } catch (_) {}
})();
