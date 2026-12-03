(() => {
  'use strict';
  const host = document.getElementById('curriculumSidebarLinks');
  if (!host) return;
  const API = String(window.VA_CONFIG?.apiBaseURL || '').replace(/\/+$/, '');
  async function getCatalog() {
    try {
      const r = await fetch(new URL('content/curriculum/catalog.json?v=20261203-catalog-repair', document.baseURI), {cache:'no-store'});
      if (!r.ok) throw new Error(`static:${r.status}`);
      const d = await r.json();
      if (Array.isArray(d.subjects) && d.subjects.length) return d;
      throw new Error('empty catalogue');
    } catch (e) {
      if (!API) throw e;
      const r = await fetch(`${API}/api/curriculum`, {cache:'no-store'});
      if (!r.ok) throw new Error(`API:${r.status}`);
      const d = await r.json();
      return d.catalog || d;
    }
  }
  getCatalog().then(data => {
    const subjects = Array.isArray(data.subjects) ? data.subjects : [];
    if (!subjects.length) throw new Error('empty');
    const fragment = document.createDocumentFragment();
    subjects.forEach((subject, index) => {
      const a = document.createElement('a');
      a.className = 'path-link curriculum-path-link';
      a.href = `subject.html?id=${encodeURIComponent(subject.id)}`;
      const icon = document.createElement('span');
      icon.className = 'path-icon';
      icon.textContent = ['✦','⌘','⚛','⌬','∑','◎'][index % 6];
      const text = document.createElement('span');
      const title = document.createElement('b'); title.textContent = subject.title;
      const sub = document.createElement('small'); sub.textContent = `${Number(subject.beginnerSessions || 10).toLocaleString('fa-IR')} جلسهٔ مبتدی · ${Number(subject.advancedSessions || 20).toLocaleString('fa-IR')} پیشرفته`;
      text.append(title, sub); a.append(icon, text); fragment.append(a);
    });
    host.replaceChildren(fragment);
  }).catch(error => {
    host.innerHTML = '<div class="path-link"><span class="path-icon">!</span><span><b>فهرست بارگذاری نشد</b><small>از صفحهٔ رشته‌ها دوباره تلاش کن.</small></span></div>';
    console.error('[V ACADEMY] classroom curriculum menu failed:', error);
  });
})();
