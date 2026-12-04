/* Public V ACADEMY API endpoint. Never place secrets in frontend configuration. */
(() => {
  'use strict';
  window.VA_CONFIG = {
    apiBaseURL: 'https://v-academy-backend-5x3s.onrender.com',
    apiPath: '/action'
  };
  try { localStorage.setItem('va.api.base.v8', window.VA_CONFIG.apiBaseURL); } catch (_) {}
})();
