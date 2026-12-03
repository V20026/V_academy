(()=>{'use strict';
const paths={home:'home.html',catalog:'catalog.html',profile:'profile.html'};
const svg={
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
 book:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21zM4 5.5v15A2.5 2.5 0 0 1 6.5 18H20M8 7h8M8 11h8"/>',
 user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
};
const vaLinks=[['home.html','صفحه اصلی','home'],['catalog.html','رشته‌ها','book']];
const v8Links=[...vaLinks,['profile.html','پروفایل','user']];
const page=(location.pathname.split('/').pop()||'home.html').toLowerCase();
function link([href,label,icon]){const a=document.createElement('a');a.href=href;a.textContent=label;a.setAttribute('aria-label',label);if(href===page)a.classList.add('active');const mark=document.createElementNS('http://www.w3.org/2000/svg','svg');mark.setAttribute('viewBox','0 0 24 24');mark.setAttribute('aria-hidden','true');mark.innerHTML=svg[icon];a.prepend(mark);return a;}
document.querySelectorAll('.va-nav').forEach(nav=>nav.replaceChildren(...vaLinks.map(link)));
document.querySelectorAll('.v8-head nav').forEach(nav=>nav.replaceChildren(...v8Links.map(link)));
document.querySelectorAll('.va-footer-links').forEach(host=>host.querySelectorAll('a[href="v-ai.html"],a[href="articles.html"],a[href="v12.html"],a[href="learning-hub-v11.html"]').forEach(a=>a.remove()));
document.querySelectorAll('.v8-footer a[href="v12.html"],.v8-footer a[href="learning-hub-v11.html"]').forEach(a=>a.remove());
document.querySelectorAll('[data-va-year]').forEach(el=>{el.textContent=String(new Date().getFullYear());});
const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
if(!reduce&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('ui-entered');observer.unobserve(entry.target);}}),{threshold:.06});document.querySelectorAll('main section,main article,.home-minimal-links>a,.va-card,.v8-subject-card,.lesson-detail-card').forEach(el=>observer.observe(el));}
})();