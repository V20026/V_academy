(() => {
  'use strict';
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const TOKEN = 'va.auth.token.v8';
  const state = { busy: false, lastQuestion: '', apiAvailable: false };
  const base = () => String(window.VA_CONFIG?.apiBaseURL || 'https://v-academy-backend-5x3s.onrender.com').trim().replace(/\/+$/, '');
  const token = () => sessionStorage.getItem(TOKEN) || '';
  const device = () => localStorage.getItem('va.device.id.v8') || '';

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }

  function setStatus(message, stateName = 'ready') {
    const root = $('#aiStatus');
    $('#aiStatusText').textContent = message;
    root.dataset.state = stateName;
    root.classList.toggle('is-error', stateName === 'error');
    root.classList.toggle('is-warning', stateName === 'warning');
  }

  function friendlyNetworkError(error) {
    if (error?.name === 'AbortError') return 'پاسخ سرور دیر شد. دوباره تلاش کن؛ اگر تکرار شد، وضعیت سرویس Render را بررسی کن.';
    if (error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(error?.message || '')) {
      return 'مرورگر به سرور V ACADEMY وصل نشد. ممکن است سرویس Render خاموش/در حال بیدارشدن باشد یا دامنهٔ سایت در CORS سرور مجاز نشده باشد.';
    }
    return error?.message || 'یک خطای پیش‌بینی‌نشده رخ داد.';
  }

  async function api(path, options = {}, requireAuth = true) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 50000);
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (requireAuth) {
      if (!token()) throw new Error('نشست ورود پیدا نشد. دوباره وارد حساب کاربری شو.');
      headers.Authorization = `Bearer ${token()}`;
      headers['X-VA-Device-ID'] = device();
    }
    let body = options.body;
    if (body && typeof body !== 'string') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    try {
      const response = await fetch(base() + path, {
        method: options.method || 'GET',
        headers,
        body,
        signal: controller.signal,
        cache: 'no-store'
      });
      const raw = await response.text().catch(() => '');
      let data = {};
      if (raw) {
        try { data = JSON.parse(raw); }
        catch { data = { error: raw.slice(0, 300) }; }
      }
      if (!response.ok) {
        const error = new Error(data.error || `خطای سرور (${response.status})`);
        error.status = response.status;
        error.code = data.code || '';
        error.payload = data;
        throw error;
      }
      return data;
    } catch (error) {
      if (error?.status) throw error;
      const wrapped = new Error(friendlyNetworkError(error));
      wrapped.cause = error;
      wrapped.code = error?.name === 'AbortError' ? 'timeout' : 'network_error';
      throw wrapped;
    } finally {
      clearTimeout(timeout);
    }
  }

  function appendInline(parent, text) {
    const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let cursor = 0;
    let match;
    while ((match = pattern.exec(text))) {
      if (match.index > cursor) parent.append(document.createTextNode(text.slice(cursor, match.index)));
      const tokenText = match[0];
      let element;
      if (tokenText.startsWith('**')) element = node('strong', '', tokenText.slice(2, -2));
      else if (tokenText.startsWith('`')) element = node('code', '', tokenText.slice(1, -1));
      else element = node('em', '', tokenText.slice(1, -1));
      parent.append(element);
      cursor = pattern.lastIndex;
    }
    if (cursor < text.length) parent.append(document.createTextNode(text.slice(cursor)));
  }

  function renderRichText(container, text) {
    container.replaceChildren();
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let paragraph = [];
    let list = null;
    let listType = '';
    const flushParagraph = () => {
      if (!paragraph.length) return;
      const p = node('p');
      appendInline(p, paragraph.join(' '));
      container.append(p);
      paragraph = [];
    };
    const flushList = () => { list = null; listType = ''; };
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) { flushParagraph(); flushList(); continue; }
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const bullet = line.match(/^[-*•]\s+(.+)$/);
      const numbered = line.match(/^\d+[.)]\s+(.+)$/);
      if (heading) {
        flushParagraph(); flushList();
        const h = node(heading[1].length === 1 ? 'h3' : 'h4');
        appendInline(h, heading[2]); container.append(h); continue;
      }
      if (bullet || numbered) {
        flushParagraph();
        const nextType = bullet ? 'ul' : 'ol';
        if (!list || listType !== nextType) { flushList(); list = node(nextType); listType = nextType; container.append(list); }
        const li = node('li'); appendInline(li, (bullet || numbered)[1]); list.append(li); continue;
      }
      flushList();
      paragraph.push(line);
    }
    flushParagraph();
  }

  function scrollToBottom() {
    const host = $('#chatMessages');
    host.scrollTop = host.scrollHeight;
  }

  function addMessage(role, text, meta = '', options = {}) {
    const host = $('#chatMessages');
    const article = node('article', `vai-message vai-message-${role}${options.error ? ' is-error' : ''}`);
    const avatar = node('div', `vai-message-avatar ${role === 'user' ? 'user-avatar' : 'ai-avatar'}`, role === 'user' ? 'ش' : 'V');
    const content = node('div', 'vai-message-content');
    const top = node('div', 'vai-message-top');
    top.append(node('b', '', role === 'user' ? 'شما' : 'V AI'));
    if (meta) top.append(node('time', '', meta));
    const bubble = node('div', 'vai-message-bubble');
    if (options.rich) renderRichText(bubble, text);
    else bubble.textContent = String(text || '');
    content.append(top, bubble);
    article.append(avatar, content);
    host.append(article);
    scrollToBottom();
    return { article, bubble, content };
  }

  function welcomeCard() {
    const welcome = node('div', 'vai-welcome-card');
    const mark = node('div', 'vai-welcome-mark', 'V');
    mark.append(node('span', '', '✦'));
    const copy = node('div', 'vai-welcome-copy');
    copy.append(node('span', 'vai-welcome-kicker', 'WELCOME TO V AI'));
    copy.append(node('h2', '', 'سلام! آماده‌ام کمکت کنم.'));
    copy.append(node('p', '', 'می‌توانی یک سؤال درسی بپرسی، دربارهٔ امکانات سایت راهنمایی بگیری، مسئله‌ای را حل کنی یا روی یک ایده کار کنیم.'));
    const examples = node('div', 'vai-welcome-examples');
    examples.append(node('span', '', 'مثلاً بپرس:'));
    [
      'چطور در V ACADEMY یک رشته انتخاب کنم و یادگیری را شروع کنم؟',
      'تفاوت هوش مصنوعی و یادگیری ماشین چیست؟ با مثال توضیح بده.'
    ].forEach((prompt) => {
      const button = node('button', '', prompt);
      button.type = 'button'; button.dataset.prompt = prompt; examples.append(button);
    });
    welcome.append(mark, copy, examples);
    return welcome;
  }

  function renderHistory(history) {
    const host = $('#chatMessages');
    host.replaceChildren();
    if (!Array.isArray(history) || !history.length) {
      host.append(welcomeCard());
      return;
    }
    history.slice(0, 14).reverse().forEach((item) => {
      const stamp = item.createdAt ? new Date(item.createdAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }) : '';
      addMessage('user', item.question || '', stamp);
      const answer = item.response?.answer || item.response?.match?.explanation || 'پاسخی برای این پیام ذخیره نشده است.';
      const label = item.response?.mode === 'cloudflare-workers-ai' ? 'Cloudflare Workers AI' : 'پاسخ داخلی آکادمی';
      addMessage('assistant', answer, label, { rich: true });
    });
    scrollToBottom();
  }

  async function loadHistory() {
    if (!token()) {
      setStatus('برای استفاده از V AI ابتدا وارد حساب کاربری شو.', 'warning');
      return;
    }
    const button = $('#reloadHistory');
    button.disabled = true;
    try {
      const data = await api('/api/v-ai/history');
      renderHistory(data.history || []);
    } catch (error) {
      setStatus(error.message, 'error');
    } finally {
      button.disabled = false;
    }
  }

  function applyModelStatus(data) {
    const label = $('#aiProviderLabel');
    if (data.provider === 'cloudflare-workers-ai' && data.generativeModelConfigured) {
      label.textContent = data.model || 'CLOUDFLARE WORKERS AI';
      setStatus('اتصال Cloudflare روی سرور تنظیم شده؛ دسترسی واقعی هنگام ارسال اولین پیام بررسی می‌شود.', 'ready');
    } else {
      label.textContent = 'AI SETUP REQUIRED';
      setStatus('اتصال Cloudflare روی سرور تنظیم نشده است؛ مدیر باید تنظیمات Workers AI را در Render بررسی کند.', 'warning');
    }
  }

  async function init() {
    if (!token()) {
      setStatus('برای استفاده از دستیار، ابتدا وارد حساب کاربری شو.', 'warning');
      return;
    }
    try {
      await api('/health', {}, false);
      state.apiAvailable = true;
      const statusData = await api('/api/v-ai/status');
      applyModelStatus(statusData);
      await loadHistory();
    } catch (error) {
      setStatus(error.message, 'error');
      if (/نشست ورود|حساب کاربری|Authentication|Session expired/i.test(error.message)) {
        $('#aiProviderLabel').textContent = 'LOGIN REQUIRED';
      } else {
        $('#aiProviderLabel').textContent = 'SERVER CONNECTION';
      }
    }
  }

  function addRetry(target, question) {
    const retry = node('button', 'vai-retry-btn', 'تلاش دوباره');
    retry.type = 'button';
    retry.addEventListener('click', () => sendQuestion(question));
    target.append(retry);
  }

  async function sendQuestion(question) {
    if (state.busy) return;
    const clean = String(question || '').trim();
    if (clean.length < 3) return;
    if (!token()) {
      setStatus('نشست ورود پیدا نشد. دوباره وارد حساب کاربری شو.', 'error');
      return;
    }
    state.busy = true;
    state.lastQuestion = clean;
    const input = $('#chatInput');
    const send = $('#sendMessage');
    send.disabled = true;
    input.value = '';
    updateCounter();
    addMessage('user', clean, new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }));
    const pending = addMessage('assistant', 'در حال فکر کردن به سؤال تو…', 'V AI در حال پاسخ‌گویی', { rich: false });
    pending.bubble.classList.add('vai-typing');
    setStatus('در حال دریافت پاسخ از Cloudflare Workers AI…', 'ready');
    try {
      const data = await api('/api/v-ai/coach', {
        method: 'POST',
        body: { subject_id: 'general-ai', question: clean },
        timeoutMs: 55000
      });
      pending.bubble.classList.remove('vai-typing');
      renderRichText(pending.bubble, data.answer || 'پاسخی از مدل دریافت نشد.');
      pending.article.classList.toggle('is-fallback', data.mode !== 'cloudflare-workers-ai');
      if (data.match?.sessionTitle) {
        const suggestion = node('div', 'vai-related-lesson');
        suggestion.append(node('b', '', 'درس مرتبط در آکادمی'));
        suggestion.append(node('span', '', `${data.match.sessionTitle} · ${data.match.stageTitle || ''}`));
        if (data.match.courseUrl) {
          const link = node('a', '', 'رفتن به درس مرتبط ←');
          link.href = data.match.courseUrl; suggestion.append(link);
        }
        pending.content.append(suggestion);
      }
      setStatus(data.mode === 'cloudflare-workers-ai' ? 'پاسخ آماده شد؛ هر وقت خواستی سؤال بعدی را بپرس.' : 'پاسخ از محتوای داخلی آکادمی آماده شد.', data.mode === 'cloudflare-workers-ai' ? 'ready' : 'warning');
    } catch (error) {
      pending.bubble.classList.remove('vai-typing');
      pending.article.classList.add('is-error');
      pending.bubble.textContent = error.message;
      addRetry(pending.content, clean);
      setStatus(error.message, 'error');
    } finally {
      state.busy = false;
      send.disabled = false;
      input.focus();
      scrollToBottom();
    }
  }

  function updateCounter() {
    const value = $('#chatInput').value.length;
    $('#charCount').textContent = `${value.toLocaleString('fa-IR')} / ۱۶۰۰`;
  }

  $('#chatForm').addEventListener('submit', (event) => {
    event.preventDefault();
    sendQuestion($('#chatInput').value);
  });
  $('#chatInput').addEventListener('input', (event) => {
    const target = event.currentTarget;
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 180)}px`;
    updateCounter();
  });
  $('#chatInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $('#chatForm').requestSubmit();
    }
  });
  $('#reloadHistory').addEventListener('click', loadHistory);
  document.addEventListener('click', (event) => {
    const prompt = event.target.closest('[data-prompt]');
    if (!prompt) return;
    sendQuestion(prompt.dataset.prompt);
  });
  Promise.resolve(window.VA_AUTH_READY).then(init);
})();
