(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const host = $('#subjectGrid');
  const search = $('#subjectSearch');
  const empty = $('#emptySubjects');
  if (!host || !search || !empty) return;

  let subjects = [];
  let filter = 'all';
  const icons = {
    'brain-circuit':'<path d="M12 3a3 3 0 0 0-5.8 1.1A3.5 3.5 0 0 0 4 10.5a3 3 0 0 0 1.5 5.6A3.5 3.5 0 0 0 12 19Z"/><path d="M12 3a3 3 0 0 1 5.8 1.1A3.5 3.5 0 0 1 20 10.5a3 3 0 0 1-1.5 5.6A3.5 3.5 0 0 1 12 19M12 3v18M7 8h2m6 0h2M8 13h2m4 0h2"/>',
    'code-2':'<path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/>',
    'languages':'<path d="M4 5h12M10 3v2c0 6-3 9-7 11M6 9c1 3 3 5 6 6M14 20l4-10 4 10M15.5 17h5"/>',
    'dna':'<path d="M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9M8 6h8M7 12h10M8 18h8"/>',
    'calculator':'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h2m4 0h2m-8 4h2m4 0h2"/>',
    'atom':'<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
    'flask-conical':'<path d="M9 3h6M10 3v6l-6 10a2 2 0 0 0 2 3h12a2 2 0 0 0 2-3L14 9V3M7 15h10"/>',
    'bot':'<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M9 16h6M2 12h2m16 0h2"/>',
    'circuit-board':'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 8h3v3H8zM14 8h2M14 12h2M8 15h8M2 8h2m16 8h2M8 2v2m8 16v2"/>',
    'telescope':'<path d="m4 8 11-4 3 6-11 4zM8 14l-2 7m8-10 5 10m-9-5h7"/>',
    'mountain':'<path d="m3 20 7-13 3 5 3-7 5 15zM8 20l3-6 3 2 2-3"/>',
    'microscope':'<path d="m9 4 4 4-5 5-4-4zM13 8l3-3M8 13l4 4m-6 3h14M14 17a6 6 0 0 0 6-6"/>',
    'chart-no-axes-combined':'<path d="M3 3v18h18M7 15l4-4 3 2 6-7M17 6h3v3"/>',
    'shield-check':'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m8 12 3 3 5-6"/>',
    'pen-tool':'<path d="m12 19 7-7 2 2-7 7zM18 10l-4-4-9 9 4 4zM14 6l2-2 4 4-2 2M5 15l-2 6 6-2"/>',
    'settings-2':'<path d="M4 7h10m4 0h2M4 17h2m4 0h10M14 4v6M8 14v6"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    'landmark':'<path d="M3 9h18L12 3zM5 9v10m4-10v10m6-10v10m4-10v10M3 21h18"/>',
    'globe-2':'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    'heart-pulse':'<path d="M20.8 8.7c0 5.2-8.8 11.1-8.8 11.1S3.2 13.9 3.2 8.7A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z"/><path d="M4 12h4l2-3 3 6 2-3h5"/>',
    'layers':'<path d="m12 3 9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    'sigma':'<path d="M19 5H6l7 7-7 7h13"/>'
  };
  function icon(key) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key] || icons.atom}</svg>`; }
  function category(id) {
    if (['biology','mathematics','physics','chemistry','astronomy','earth-science','statistics','materials-science','health-science'].includes(id)) return 'science';
    if (['economics','geography','english'].includes(id)) return 'humanities';
    return 'technology';
  }
  function render() {
    const q = search.value.trim().toLocaleLowerCase('fa');
    const filtered = subjects.filter(s => (filter === 'all' || category(s.id) === filter) &&
      (`${s.title} ${s.summary || ''} ${s.id}`).toLocaleLowerCase('fa').includes(q));
    host.replaceChildren();
    filtered.forEach((s, i) => {
      const a = document.createElement('a');
      a.className = 'v8-subject-card';
      a.href = `subject.html?id=${encodeURIComponent(s.id)}`;
      const colors = ['#2499d7','#3d9fc8','#6b9bd7','#41aaa2','#628fcb'];
      a.style.setProperty('--accent', colors[i % colors.length]);
      const top = document.createElement('div'); top.className = 'v8-card-top';
      const ico = document.createElement('span'); ico.className = 'v8-subject-icon'; ico.innerHTML = icon(s.icon);
      const no = document.createElement('span'); no.className = 'v8-card-number'; no.textContent = `FIELD / ${String(i + 1).padStart(2,'0')}`;
      top.append(ico,no);
      const h = document.createElement('h2'); h.textContent = s.title;
      const p = document.createElement('p'); p.textContent = s.summary || 'مسیر یادگیری مرحله‌به‌مرحله';
      const meta = document.createElement('div'); meta.className = 'v8-card-meta';
      for (const t of ['۱۰ جلسهٔ مبتدی','۲۰ جلسهٔ پیشرفته','آزمون اختصاصی']) {
        const m = document.createElement('span'); m.textContent = t; meta.append(m);
      }
      const action = document.createElement('div'); action.className = 'v8-card-action';
      action.innerHTML = '<span>مشاهدهٔ مسیر یادگیری</span><svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';
      a.append(top,h,p,meta,action); host.append(a);
    });
    empty.hidden = filtered.length > 0;
    if (!filtered.length && subjects.length) empty.textContent = 'رشته‌ای با این عبارت پیدا نشد.';
  }
  async function loadCatalog() {
    const localUrl = new URL('content/curriculum/catalog.json?v=20261203-catalog-repair', document.baseURI);
    try {
      const r = await fetch(localUrl, { cache: 'no-store' });
      if (!r.ok) throw new Error(`static:${r.status}`);
      const data = await r.json();
      if (!Array.isArray(data.subjects) || !data.subjects.length) throw new Error('empty static catalogue');
      return data;
    } catch (staticError) {
      const base = String(window.VA_CONFIG?.apiBaseURL || '').replace(/\/+$/, '');
      if (!base) throw staticError;
      const r = await fetch(`${base}/api/curriculum`, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!r.ok) throw new Error(`API:${r.status}`);
      const data = await r.json();
      const catalogue = data.catalog || data;
      if (!Array.isArray(catalogue.subjects) || !catalogue.subjects.length) throw new Error('empty API catalogue');
      return catalogue;
    }
  }
  loadCatalog().then(data => {
    subjects = data.subjects;
    const count = $('#subjectCount');
    if (count) count.textContent = String(subjects.length).toLocaleString('fa-IR');
    render();
  }).catch(error => {
    host.innerHTML = '<div class="v8-loading">فهرست رشته‌ها بارگذاری نشد. اتصال یا فایل محتوای آموزشی را بررسی کن.</div>';
    empty.hidden = true;
    console.error('[V ACADEMY] catalogue loading failed:', error);
  });
  search.addEventListener('input', render);
  document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('[data-filter]').forEach(x => x.classList.toggle('active', x === b));
    filter = b.dataset.filter; render();
  }));
})();
