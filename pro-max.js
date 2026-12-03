(()=>{'use strict';
const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const bar=document.createElement('div');bar.className='pm-scrollline';bar.innerHTML='<span></span>';document.body.append(bar);
const top=document.createElement('button');top.type='button';top.className='pm-top';top.setAttribute('aria-label','رفتن به بالای صفحه');top.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 14 7-7 7 7M12 7v13"/></svg>';document.body.append(top);
top.addEventListener('click',()=>window.scrollTo({top:0,behavior:reduced?'auto':'smooth'}));
let queued=false;const update=()=>{const max=document.documentElement.scrollHeight-innerHeight;bar.firstElementChild.style.width=(max>0?Math.max(0,Math.min(100,scrollY/max*100)):0)+'%';top.classList.toggle('pm-show',scrollY>520);queued=false;};
addEventListener('scroll',()=>{if(!queued){requestAnimationFrame(update);queued=true;}},{passive:true});update();
if(!reduced&&'IntersectionObserver'in window){const observer=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('pm-visible');observer.unobserve(e.target);}}),{threshold:.06});document.querySelectorAll('main section,main article,.va-card,.va-feature,.v8-subject-card').forEach(el=>{el.classList.add('pm-reveal');observer.observe(el);});}
document.documentElement.classList.add('pm-ready');
})();