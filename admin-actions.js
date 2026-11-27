(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const state = { hash: null, categories: [] };
  const set = (id, message) => { const el = $(id); if (el) el.textContent = message; };
  const call = (action, fields = {}) => VAApi.call(action, { ...fields, user_hash: state.hash });

  function safe(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[char]));
  }
  function fill(select, items, placeholder = 'انتخاب…') {
    if (!select) return;
    select.innerHTML = `<option value="">${safe(placeholder)}</option>` + (items || []).map(item => {
      const escaped = safe(item);
      return `<option value="${escaped}">${escaped}</option>`;
    }).join('');
  }
  async function loadCats() {
    const data = await call('admin_get_category');
    state.categories = Array.isArray(data.categories) ? data.categories : [];
    ['#folderCategory', '#listCategory', '#lessonCategory'].forEach(selector => fill($(selector), state.categories, 'انتخاب دسته'));
    $('#categories').innerHTML = state.categories.length
      ? state.categories.map(category => `<div class="admitem">${safe(category)}</div>`).join('')
      : '<p>هنوز دسته‌ای ساخته نشده.</p>';
  }
  async function loadFolders(category, select = '#lessonFolder') {
    if (!category) { fill($(select), []); return; }
    const data = await call('admin_lsnlst', { category_name: category });
    const folders = Array.isArray(data.folders) ? data.folders : (Array.isArray(data.lessons) ? data.lessons : []);
    fill($(select), folders, 'انتخاب پوشه درس');
    $('#folders').innerHTML = folders.length
      ? folders.map(folder => `<div class="admitem">${safe(folder)}</div>`).join('')
      : '<p>پوشه‌ای پیدا نشد.</p>';
  }

  $('#adminLogin').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const loginStatus = $('#loginStatus');
    loginStatus.textContent = 'در حال ورود…';
    try {
      const data = await VAApi.call('admin_login', {
        username: String(form.get('username')).trim(),
        password: String(form.get('password'))
      });
      if (data.status !== 'success' || data.role !== 'admin' || !data.user_hash) {
        throw new Error(data.error || 'پاسخ ورود مدیر معتبر نیست.');
      }
      state.hash = data.user_hash;
      // Do not show the admin panel until the initial category request also succeeds.
      await loadCats();
      sessionStorage.setItem('va_admin_hash', state.hash);
      $('#loginPanel').classList.add('hidden');
      $('#panel').classList.remove('hidden');
      set('#status', data.message || 'ورود موفق');
    } catch (error) {
      state.hash = null;
      sessionStorage.removeItem('va_admin_hash');
      loginStatus.textContent = `ورود ناموفق: ${error.message}`;
    }
  });

  $('#logout').onclick = () => {
    state.hash = null;
    sessionStorage.removeItem('va_admin_hash');
    $('#panel').classList.add('hidden');
    $('#loginPanel').classList.remove('hidden');
    set('#loginStatus', 'از پنل خارج شدی.');
  };

  $('#categoryForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await call('admin_create_category', { category_name: String(form.get('category_name')).trim() });
      set('#status', data.message || 'دسته ساخته شد.');
      event.currentTarget.reset();
      await loadCats();
    } catch (error) { set('#status', `ساخت دسته ناموفق: ${error.message}`); }
  });

  $('#folderForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await call('admin_create_lesson_folder', {
        category_name: String(form.get('category_name')),
        lesson_name: String(form.get('lesson_name')).trim()
      });
      set('#status', data.message || `پوشه ساخته شد: ${data.path || ''}`);
      event.currentTarget.reset();
      await loadCats();
    } catch (error) { set('#status', `ساخت پوشه ناموفق: ${error.message}`); }
  });

  $('#folderListForm').addEventListener('submit', async event => {
    event.preventDefault();
    const category = $('#listCategory').value;
    try {
      const data = await call('admin_lsnlst', { category_name: category });
      const items = Array.isArray(data.folders) ? data.folders : (Array.isArray(data.lessons) ? data.lessons : []);
      $('#folders').innerHTML = items.length
        ? items.map(item => `<div class="admitem">${safe(item)}</div>`).join('')
        : '<p>محتوایی در این دسته نیست.</p>';
      await loadFolders(category, '#lessonFolder');
      set('#status', `فهرست دسته «${category}» دریافت شد.`);
    } catch (error) { set('#status', `دریافت فهرست ناموفق: ${error.message}`); }
  });

  $('#lessonCategory').addEventListener('change', event => {
    loadFolders(event.target.value, '#lessonFolder').catch(error => set('#status', error.message));
  });
  $('#lessonForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await call('add_lesson', {
        category_name: String(form.get('ctgrfol')),
        lesson_name: String(form.get('lsnfol')),
        title: String(form.get('lsnfol')),
        text: String(form.get('lesson_text'))
      });
      set('#lessonStatus', data.message || `درس ذخیره شد: ${data.path || ''}`);
    } catch (error) { set('#lessonStatus', `ذخیره درس ناموفق: ${error.message}`); }
  });

  const existingHash = sessionStorage.getItem('va_admin_hash');
  if (existingHash) {
    state.hash = existingHash;
    call('admin_get_category').then(data => {
      state.categories = Array.isArray(data.categories) ? data.categories : [];
      ['#folderCategory', '#listCategory', '#lessonCategory'].forEach(selector => fill($(selector), state.categories, 'انتخاب دسته'));
      $('#categories').innerHTML = state.categories.length
        ? state.categories.map(category => `<div class="admitem">${safe(category)}</div>`).join('')
        : '<p>هنوز دسته‌ای ساخته نشده.</p>';
      $('#loginPanel').classList.add('hidden');
      $('#panel').classList.remove('hidden');
    }).catch(() => {
      state.hash = null;
      sessionStorage.removeItem('va_admin_hash');
    });
  }
})();
