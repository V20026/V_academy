(() => {
  'use strict';

  const cfg = window.VA_CONFIG || {};
  const BASE = String(cfg.apiBaseURL || 'https://vacadmiv1srvrr.onrender.com').trim().replace(/\/+$/, '');
  let PATH = String(cfg.apiPath || '/action').trim();
  if (!PATH.startsWith('/')) PATH = `/${PATH}`;
  PATH = PATH.replace(/\/{2,}/g, '/');
  const URL = `${BASE}${PATH}`;

  async function call(action, fields = {}) {
    if (typeof action !== 'string' || !action.trim()) {
      throw new Error('نام عملیات API خالی است.');
    }
    if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new Error('اطلاعات درخواست معتبر نیست.');
    }

    let response;
    try {
      response = await fetch(URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ ...fields, action: action.trim() })
      });
    } catch (error) {
      const detail = error?.message ? ` (${error.message})` : '';
      throw new Error(`اتصال به سرور برقرار نشد${detail}. ممکن است سرور Render در حال بیدار شدن باشد یا مشکل شبکه/CORS وجود داشته باشد. چند لحظه بعد دوباره امتحان کن.`);
    }

    const raw = await response.text().catch(() => '');
    let data = null;
    if (raw) {
      try { data = JSON.parse(raw); } catch { data = null; }
    }

    if (!response.ok) {
      const serverMessage = data?.error || data?.message;
      if (response.status === 404) {
        throw new Error(serverMessage || `مسیر API پیدا نشد (404). درخواست به ${URL} فرستاده شد؛ مسیر /action و تنظیمات سرور را بررسی کن.`);
      }
      if (response.status === 502 || response.status === 503 || response.status === 504) {
        throw new Error(serverMessage || `سرور موقتاً در دسترس نیست (${response.status}). اگر Render خواب بوده، کمی صبر کن و دوباره امتحان کن.`);
      }
      throw new Error(serverMessage || `خطای سرور (${response.status})${raw && !data ? ': پاسخ غیر JSON دریافت شد.' : ''}`);
    }

    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('سرور پاسخ موفق داد اما JSON معتبر برنگرداند.');
    }
    if (data.status === 'error' || data.error) {
      throw new Error(data.error || data.message || 'درخواست از طرف سرور رد شد.');
    }
    return data;
  }

  window.VAApi = { base: BASE, endpoint: URL, call };
})();
