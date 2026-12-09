(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const TOKEN = 'va.auth.token.v8';
  const USER = 'va.auth.user.v8';
  const API = () => String(window.VA_CONFIG?.apiBaseURL || 'https://v-academy-backend-5x3s.onrender.com').replace(/\/+$/, '');
  const token = () => sessionStorage.getItem(TOKEN) || '';
  const readUser = () => { try { return JSON.parse(sessionStorage.getItem(USER) || localStorage.getItem(USER) || 'null'); } catch (_) { return null; } };
  const cacheKey = () => { const user=readUser(); return `va.curriculum.progress.v8.${user?.id || user?.username || 'current'}`; };
  const dateText = value => { const d=new Date(value); return Number.isNaN(d.getTime())?'':d.toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'}); };
  const fa = value => Number(value || 0).toLocaleString('fa-IR');
  const list = $('#progressStageList');
  if (!list) return;
  let courseCache = new Map();
  let visibleLimit = 60;

  function paint(rows, updatedAt, fromCache=false) {
    const valid = Array.isArray(rows) ? rows.filter(row => Number(row.completed) === 1) : [];
    const unique = new Map();
    valid.forEach(row => unique.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, row));
    const stages = [...unique.values()].sort((a,b)=>String(b.updated_at||'').localeCompare(String(a.updated_at||'')));
    $('#progressUpdated').textContent = updatedAt ? `آخرین به‌روزرسانی: ${dateText(updatedAt)}${fromCache?' · نسخهٔ ذخیره‌شده':''}` : (fromCache?'نمایش نسخهٔ ذخیره‌شده':'هنوز سابقه‌ای ثبت نشده است.');
    if (!stages.length) { list.replaceChildren(Object.assign(document.createElement('p'),{className:'va-mini-info',textContent:'هنوز مرحله‌ای در حساب تو ثبت نشده است. پس از تکمیل اولین مرحله، سابقه‌اش اینجا نمایش داده می‌شود.'})); return; }
    list.replaceChildren();
    const heading=document.createElement('p');heading.className='va-mini-info';heading.textContent=`${fa(stages.length)} مرحلهٔ ثبت‌شده · نمایش ${fa(Math.min(visibleLimit,stages.length))} مورد`;
    list.append(heading);
    const fragment=document.createDocumentFragment();
    stages.slice(0,visibleLimit).forEach(row=>{
      const card=document.createElement('article');card.className='progress-stage-item';
      const title=document.createElement('b');title.textContent=row.stage_title||row.stage_id||'مرحلهٔ آموزشی';
      const meta=document.createElement('span');const level=row.level==='advanced'?'پیشرفته':'مبتدی';meta.textContent=`${row.subject_title||row.subject_id} · جلسه ${fa(row.session_no)} · مسیر ${level}`;
      const time=document.createElement('small');time.textContent=dateText(row.updated_at)||'زمان ثبت نامشخص';
      const check=document.createElement('span');check.className='progress-stage-check';check.textContent=row.local_only?'نسخهٔ ذخیره‌شده روی دستگاه':'ثبت‌شده در سرور ✓';if(row.local_only)check.classList.add('local-only');
      card.append(title,meta,time,check);fragment.append(card);
    });
    list.append(fragment);
    if (stages.length > visibleLimit) {
      const more=document.createElement('button');
      more.type='button';
      more.className='progress-load-more';
      more.textContent=`نمایش ${fa(Math.min(60,stages.length-visibleLimit))} مرحلهٔ دیگر`;
      more.addEventListener('click',()=>{ visibleLimit += 60; paint(stages,updatedAt,fromCache); });
      list.append(more);
    }
  }

  function cachedRows() {
    try {
      const cached=JSON.parse(localStorage.getItem(cacheKey())||localStorage.getItem('va.curriculum.progress.v8')||'{}');
      return Array.isArray(cached.stages)?cached.stages:[];
    } catch (_) { return []; }
  }

  function mergeServerAndCache(serverRows) {
    const merged = new Map();
    for (const row of cachedRows()) merged.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, { ...row, local_only: true });
    for (const row of serverRows || []) merged.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, { ...row, local_only: false });
    return [...merged.values()];
  }

  function saveState(stages, fetchedAt=null) {
    const unique = new Map();
    for (const row of stages) if (Number(row.completed)===1) unique.set(`${row.subject_id}:${row.level}:${row.session_no}:${row.stage_id}`, {...row,completed:1});
    const clean=[...unique.values()];
    const groups=new Map();
    for(const row of clean){const key=`${row.subject_id}:${row.level}:${row.session_no}`;if(!groups.has(key))groups.set(key,new Set());groups.get(key).add(row.stage_id);}
    let sessions=0;for(const [key,ids] of groups){const level=key.split(':')[1];if(ids.size>=(level==='advanced'?4:3))sessions++;}
    let previousUpdatedAt=null;try{previousUpdatedAt=JSON.parse(localStorage.getItem(cacheKey())||'{}').updatedAt||null;}catch(_){}
    const totalStages=2310,totalSessions=630,percent=Math.round(clean.length/totalStages*100),state={stages:clean,completedStages:clean.length,completedSessions:sessions,totalStages,totalSessions,percent,updatedAt:fetchedAt||previousUpdatedAt};
    try{localStorage.setItem(cacheKey(),JSON.stringify(state));localStorage.setItem('va.curriculum.progress.v8',JSON.stringify(state));}catch(_){}
    return state;
  }

  async function loadCourse(id) {
    if(courseCache.has(id))return courseCache.get(id);
    const promise=fetch(`content/curriculum/courses/${encodeURIComponent(id)}.json`).then(r=>{if(!r.ok)throw new Error('course');return r.json();}).catch(()=>null);
    courseCache.set(id,promise);return promise;
  }

  async function enrich(rows) {
    const ids=[...new Set(rows.map(x=>x.subject_id).filter(Boolean))];
    const courses=await Promise.all(ids.map(async id=>[id,await loadCourse(id)]));
    const map=new Map(courses);
    return rows.map(row=>{
      const course=map.get(row.subject_id);if(!course)return row;
      const sessions=course[row.level]?.sessions||[];const session=sessions.find(x=>Number(x.number)===Number(row.session_no));
      const stage=session?.stages?.find(x=>x.id===row.stage_id);
      return {...row,subject_title:course.title||row.subject_id,session_title:session?.title||'',stage_title:stage?.title||row.stage_id};
    });
  }

  async function refresh() {
    if(!token()) { $('#progressUpdated').textContent='برای مشاهدهٔ سوابق وارد حساب شو.'; return; }
    const fetchProgress=async()=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
      try{const response=await fetch(API()+'/api/learning/curriculum/progress',{headers:{Authorization:`Bearer ${token()}`,'X-VA-Device-ID':localStorage.getItem('va.device.id.v8')||''},signal:controller.signal});if(!response.ok)throw new Error(`HTTP ${response.status}`);const data=await response.json();if(!Array.isArray(data.stages))throw new Error('invalid progress');return data.stages;}finally{clearTimeout(timer);}
    };
    let rows;
    try{try{rows=await fetchProgress();}catch(_){await new Promise(resolve=>setTimeout(resolve,900));rows=await fetchProgress();}}
    catch(_){$('#progressUpdated').textContent='اتصال موقتاً برقرار نشد؛ سوابق ذخیره‌شده نمایش داده می‌شوند.';return;}
    const state=saveState(mergeServerAndCache(rows),rows.length?new Date().toISOString():null);const enriched=await enrich(state.stages);paint(enriched,state.updatedAt,rows.length===0&&state.stages.length>0);
  }

  try{const cached=JSON.parse(localStorage.getItem(cacheKey())||localStorage.getItem('va.curriculum.progress.v8')||'{}');if(Array.isArray(cached.stages)){paint(cached.stages,cached.updatedAt,true);enrich(cached.stages).then(rows=>paint(rows,cached.updatedAt,true)).catch(()=>{});}}catch(_){}
  Promise.resolve(window.VA_AUTH_READY).then(result=>{if(result?.ok)refresh();else if(result?.reason==='temporary')$('#progressUpdated').textContent='اتصال موقتاً برقرار نیست؛ نسخهٔ ذخیره‌شده باقی می‌ماند.';}).catch(()=>{$('#progressUpdated').textContent='دریافت سوابق موقتاً ناموفق بود.';});
  const backup=$('#exportProgress');if(backup)backup.addEventListener('click',()=>{const data={exportedAt:new Date().toISOString(),profile:window.VAPortal?.getProfile()||null,progress:window.VAPortal?.getProgress()||{}};const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='v-academy-progress-backup.json';a.click();URL.revokeObjectURL(url);window.VAPortal?.toast('نسخهٔ پشتیبان پیشرفت آماده شد.');});
})();
