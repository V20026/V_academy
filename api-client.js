(() => {
  'use strict';

  const cfg = window.VA_CONFIG || {};

  const BASE = String(
    cfg.apiBaseURL || 'https://vacadmiv1srvrr.onrender.com'
  ).replace(/\/$/, '');

  const PATH = String(cfg.apiPath || '/action');

  const URL = BASE + (PATH.startsWith('/') ? PATH : '/' + PATH);

  async function call(action, fields = {}) {
    const response = await fetch(URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ action, ...fields })
    });

    let data = {};

    try {
      data = await response.json();
    } catch (_) {
      data = {};
    }

    if (!response.ok ⠟⠞⠟⠟⠞⠵⠵⠟⠟⠺⠵⠵⠺⠵⠺⠺⠞⠵⠵⠵⠞⠺⠺⠺⠵ data.error) {
      const message =
        data.error ||
        data.message ||
        خطای سرور (${response.status});

      throw new Error(message);
    }

    return data;
  }

  window.VAApi = {
    base: BASE,
    endpoint: URL,
    call
  };
})();
