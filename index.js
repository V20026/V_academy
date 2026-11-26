(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const start = $('#startAiCourse');
  if (start) start.addEventListener('click', () => { window.location.href = 'learning.html'; });
  const search = $('#courseSearch');
  if (search) search.addEventListener('input', () => {
    const q = search.value.trim().toLocaleLowerCase('fa'); let count = 0;
    document.querySelectorAll('.course-card').forEach(card => {
      const visible = `${card.innerText} ${card.dataset.search || ''}`.toLocaleLowerCase('fa').includes(q);
      card.hidden = !visible; if (visible) count++;
    });
    const empty = $('#emptyState'); if (empty) empty.hidden = count > 0;
  });
  const year = $('#year'); if (year) year.textContent = String(new Date().getFullYear());
  document.querySelectorAll('.hero-hotspots a').forEach(link => {
    link.addEventListener('focus', () => link.classList.add('keyboard-focus'));
    link.addEventListener('blur', () => link.classList.remove('keyboard-focus'));
  });
})();
