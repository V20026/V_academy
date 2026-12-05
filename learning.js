(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fmt = n => Number(n || 0).toLocaleString('fa-IR');
  const STORE = 'vacademy.learning.v3';
  const LEGACY_KEYS = ['vacademy.ai-course.v2', 'vacademy.ai-course.v1'];
  const TOKEN_KEY = 'va.auth.token.v8';
  const API_KEY = 'va.api.base.v8';
  const conceptNames = {
    'ai.basics':'مبانی هوش مصنوعی','ai.automation':'خودکارسازی و قانون ثابت','data.features':'ویژگی و برچسب','data.quality':'کیفیت و سوگیری داده',
    'ml.supervised':'یادگیری نظارت‌شده','ml.unsupervised':'یادگیری بدون نظارت','ml.reinforcement':'یادگیری تقویتی','ml.classification':'طبقه‌بندی',
    'ml.regression':'رگرسیون','ml.training':'آموزش مدل','ml.validation':'اعتبارسنجی و آزمون','ml.overfitting':'بیش‌برازش و تعمیم',
    'ml.metrics':'معیارهای ارزیابی','ml.confusion':'ماتریس درهم‌ریختگی','nn.fundamentals':'مبانی شبکهٔ عصبی','nn.backprop':'پس‌انتشار و گرادیان',
    'dl.applications':'یادگیری عمیق و کاربردها','ai.vision':'بینایی ماشین','ai.language':'پردازش زبان و گفتار','llm.basics':'مبانی مدل زبانی',
    'llm.transformer':'ترنسفورمر','llm.attention':'سازوکار توجه','genai.prompting':'پرامپت‌نویسی','ai.responsibility':'هوش مصنوعی مسئولانه','ai.privacy':'حریم خصوصی'
  };
  let course = window.VA_COURSE;
  let state;
  let currentLesson = 0;
  let currentStage = 0;
  let placementIndex = 0;
  let finalIndex = 0;
  let placementAnswers = {};
  let finalAnswers = {};
  let finalScore = null;
  let activeProject = null;
  let toastTimer;
  let typingRunId = 0;

  function emptyState() {
    return { schemaVersion: 3, placement: null, stages: {}, activities: {}, attempts: 0, mastery: {}, current: { lessonId: 'ai-01', stageId: 'discover' }, project: null, finalResult: null, legacySnapshot: null, sync: { placement: null, stages: {}, mastery: {}, final: null }, updatedAt: new Date().toISOString() };
  }
  function loadState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (parsed && parsed.schemaVersion === 3) return { ...emptyState(), ...parsed };
    } catch { /* recover below */ }
    const fresh = emptyState();
    for (const key of LEGACY_KEYS) {
      try {
        const old = JSON.parse(localStorage.getItem(key) || 'null');
        if (old) { fresh.legacySnapshot = { source: key, importedAt: new Date().toISOString(), priorCompletedCount: Array.isArray(old.completed) ? old.completed.length : 0, preserved: true }; break; }
      } catch { /* ignored malformed legacy data */ }
    }
    return fresh;
  }
  function saveState() {
    state.updatedAt = new Date().toISOString();
    try { localStorage.setItem(STORE, JSON.stringify(state)); }
    catch { toast('ذخیره‌سازی مرورگر در دسترس نیست؛ فضای آزاد دستگاه را بررسی کن.'); }
    updateOverviewStats(); updateCourseProgress(); updateProgressView();
  }
  function showToast(msg) {
    const el = $('#toast'); if (!el) return;
    el.textContent = msg; el.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }
  function safeText(s) { return String(s ?? ''); }
  function escapeHTML(s) { return safeText(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function lessonIndex(id) { return course.lessons.findIndex(l => l.id === id); }
  function completedStageCount() { return Object.values(state.stages).filter(Boolean).length; }
  function lessonCompleted(lesson) { return lesson.stages.every(st => state.stages[`${lesson.id}:${st.id}`]); }
  function completedLessonCount() { return course.lessons.filter(lessonCompleted).length; }
  function activityDone(lesson, activity) { return !!state.activities[`${lesson.id}:${activity.id}`]?.done; }
  function lessonActivityDone(lesson) { return lesson.activities.every(a => activityDone(lesson, a)); }
  function progressPercent() { return Math.round(completedStageCount() / 30 * 100); }
  function ensureCourse() {
    if (!course || !Array.isArray(course.lessons) || course.lessons.length !== 10 || course.lessons.some(l => !Array.isArray(l.stages) || l.stages.length !== 3)) {
      document.body.innerHTML = '<main style="max-width:760px;margin:10vh auto;padding:24px;color:#fff;font:16px sans-serif;direction:rtl"><h1>محتوای دوره بارگذاری نشد</h1><p>فایل content/course-data.js را بررسی کن و پروژه را با یک وب‌سرور محلی اجرا کن.</p></main>';
      throw new Error('Course schema invalid');
    }
  }
  async function loadRemoteCourse() {
    const base = localStorage.getItem(API_KEY) || window.VA_CONFIG?.apiBaseURL || '';
    if (!base) return;
    try {
      const response = await fetch(`${base.replace(/\/$/, '')}/api/courses/ai-foundations`, { headers: { Accept: 'application/json' } });
      if (!response.ok) return;
      const data = await response.json();
      if (data.course && Array.isArray(data.course.lessons) && data.course.lessons.length === 10 && data.course.lessons.every(l => l.stages?.length === 3)) course = data.course;
    } catch { /* Offline mode remains available */ }
  }
  function setView(id, title) {
    $$('.view').forEach(view => view.hidden = view.id !== id);
    $$('.global-nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.view === id));
    $('#topbarTitle').textContent = title || 'نمای کلی';
    $('#globalSidebar').classList.remove('mobile-open'); $('#mobileMenu').setAttribute('aria-expanded', 'false');
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function updateOverviewStats() {
    const doneStages = completedStageCount();
    const doneLessons = completedLessonCount();
    const pct = progressPercent();
    $('#overviewProgressLabel').textContent = `${fmt(pct)}٪`;
    $('#overviewProgressBar').style.width = `${pct}%`;
    $('#overviewProgressDetail').textContent = doneStages ? `${fmt(doneStages)} از ۳۰ مرحله ثبت شده است.` : 'هنوز یادگیری را شروع نکرده‌ای؛ آماده‌ای؟';
    $('#statLessons').innerHTML = `${fmt(doneLessons)} <i>/ ۱۰</i>`;
    $('#statStages').innerHTML = `${fmt(doneStages)} <i>/ ۳۰</i>`;
    const reviewCount = Object.values(state.mastery).filter(m => Number(m.score) < 55).length;
    $('#statReview').textContent = fmt(reviewCount);
    $('#statLevel').textContent = state.placement?.levelLabel || 'انجام‌نشده';
    $('#startOrContinue').innerHTML = state.finalResult ? 'مشاهدهٔ نتیجهٔ دوره <span>←</span>' : state.placement ? 'ادامهٔ یادگیری <span>←</span>' : 'شروع تعیین‌سطح <span>←</span>';
    renderOverviewLessons(); renderReviewSuggestion();
  }
  function renderOverviewLessons() {
    const host = $('#overviewLessonGrid'); host.innerHTML = '';
    course.lessons.forEach((lesson, i) => {
      const count = lesson.stages.filter(s => state.stages[`${lesson.id}:${s.id}`]).length;
      const btn = document.createElement('button'); btn.className = `overview-lesson ${count === 3 ? 'is-complete' : ''}`; btn.type = 'button';
      btn.innerHTML = `<span class="lesson-num">PART ${String(i + 1).padStart(2,'0')}</span><span class="lesson-check">${count === 3 ? '✓' : ''}</span><b>${escapeHTML(lesson.title)}</b><small>${escapeHTML(lesson.subtitle)}</small><div class="mini-progress"><i style="width:${count/3*100}%"></i></div>`;
      btn.addEventListener('click', () => openLesson(i, 0)); host.append(btn);
    });
  }
  function reviewConcepts() {
    const weak = Object.entries(state.mastery).filter(([,v]) => Number(v.score) < 55).map(([id,v]) => ({ id, score: Number(v.score), name: conceptNames[id] || id }));
    if (state.placement?.weakConcepts) state.placement.weakConcepts.forEach(id => { if (!weak.some(x => x.id === id) && (!state.mastery[id] || Number(state.mastery[id].score) < 55)) weak.push({ id, score: Number(state.mastery[id]?.score ?? 25), name: conceptNames[id] || id }); });
    return weak.sort((a,b) => a.score - b.score).slice(0,5);
  }
  function renderReviewSuggestion() {
    const weak = reviewConcepts();
    $('#reviewSuggestion').textContent = weak.length ? `برای مرور، این مفاهیم در اولویت‌اند: ${weak.slice(0,3).map(x => x.name).join('، ')}. می‌توانی بدون قفل‌شدن مسیر، به درس مرتبط برگردی.` : state.placement ? 'تا اینجا نشانهٔ پررنگی از نیاز به مرور ثبت نشده است. با ادامهٔ تمرین‌ها پیشنهادها دقیق‌تر می‌شوند.' : 'بعد از پاسخ به تمرین‌ها، مفهوم‌هایی که ارزش مرور دارند در اینجا پیشنهاد می‌شوند.';
  }
  function updateCourseProgress() {
    const pct = progressPercent();
    $('#courseViewPercent').textContent = `${fmt(pct)}٪`;
    $('#courseViewProgress').style.width = `${pct}%`;
    $('#courseViewProgressText').textContent = `${fmt(completedStageCount())} از ۳۰ مرحله ثبت شده`;
    renderCourseLessonList();
  }
  function renderCourseLessonList() {
    const host = $('#courseLessonList'); if (!host) return; host.innerHTML = '';
    course.lessons.forEach((lesson, i) => {
      const done = lessonCompleted(lesson); const count = lesson.stages.filter(st => state.stages[`${lesson.id}:${st.id}`]).length;
      const btn = document.createElement('button'); btn.className = `outline-lesson ${i === currentLesson ? 'active' : ''} ${done ? 'done' : ''}`; btn.type = 'button';
      btn.innerHTML = `<span class="outline-index">${done ? '✓' : String(i+1).padStart(2,'0')}</span><span class="outline-text"><b>${escapeHTML(lesson.title)}</b><small>${fmt(count)} از ۳ مرحله · ${fmt(lesson.minutes)} دقیقه</small></span><span class="outline-state">${done ? '✓' : ''}</span>`;
      btn.addEventListener('click', () => openLesson(i, 0)); host.append(btn);
    });
  }
  function openLesson(index, stageIndex = 0) {
    currentLesson = Math.min(Math.max(index, 0), course.lessons.length - 1);
    currentStage = Math.min(Math.max(stageIndex, 0), 2);
    const lesson = course.lessons[currentLesson];
    state.current = { lessonId: lesson.id, stageId: lesson.stages[currentStage].id }; saveState();
    setView('courseView', 'کلاس هوش مصنوعی');
    renderReader();
  }
  function renderReader() {
    const lesson = course.lessons[currentLesson]; const stage = lesson.stages[currentStage];
    $('#readerKicker').textContent = `قسمت شمارهٔ ${fmt(currentLesson+1)}`;
    $('#readerTitle').textContent = lesson.title; $('#readerSubtitle').textContent = lesson.subtitle; $('#readerMinutes').textContent = fmt(lesson.minutes);
    const tabs = $('#stageTabs'); tabs.innerHTML = '';
    lesson.stages.forEach((s,i) => {
      const b = document.createElement('button'); b.type='button'; b.className = `stage-tab ${i===currentStage?'active':''} ${state.stages[`${lesson.id}:${s.id}`]?'done':''}`;
      b.innerHTML = `<b>${i===0?'۱. کشف':i===1?'۲. فهم عمیق':'۳. تمرین'} ${state.stages[`${lesson.id}:${s.id}`]?'<span class="stage-check">✓</span>':''}</b><small>${fmt(s.minutes)} دقیقه · ${escapeHTML(s.label)}</small>`;
      b.addEventListener('click',()=>{currentStage=i;state.current={lessonId:lesson.id,stageId:s.id};saveState();renderReader();}); tabs.append(b);
    });
    $('#stageContent').innerHTML = renderStageHTML(stage);
    animateStageText();
    const showActivities = stage.type === 'apply';
    $('#activitiesSection').hidden = !showActivities;
    if (showActivities) renderActivities(lesson);
    const done = !!state.stages[`${lesson.id}:${stage.id}`];
    const allActivities = lessonActivityDone(lesson);
    $('#stageComplete').disabled = done || (showActivities && !allActivities);
    $('#stageComplete').textContent = done ? 'این مرحله ثبت شده ✓' : showActivities && !allActivities ? 'ابتدا هر دو فعالیت را کامل کن' : 'ثبت تکمیل مرحله ←';
    $('#stagePrev').disabled = currentLesson === 0 && currentStage === 0;
    $('#stageNext').hidden = !done;
    $('#stageNext').textContent = currentStage < 2 ? 'مرحلهٔ بعد ←' : currentLesson < 9 ? 'قسمت بعد ←' : 'پروژه و آزمون نهایی ←';
    $('#readerNote').textContent = done ? 'این مرحله قبلاً تکمیل شده است؛ می‌توانی دوباره مرورش کنی.' : showActivities ? 'برای ثبت این مرحله، هر دو فعالیت را انجام بده.' : 'با ریتم خودت مطالعه کن؛ پس از مطالعه، تکمیل مرحله را ثبت کن.';
    updateCourseProgress();
  }
  function renderStageHTML(stage) {
    const stageLabel = stage.id === 'discover' ? 'کشف' : stage.id === 'understand' ? 'فهم عمیق' : 'کاربرد و تمرین';
    let html = `<div class="stage-hero"><span class="stage-label">${stageLabel} · ${fmt(stage.minutes)} دقیقه</span><h2>${escapeHTML(stage.title)}</h2><p>${escapeHTML(stage.hook)}</p></div>`;
    stage.sections.forEach(section => { html += `<section class="learning-section"><h3>${escapeHTML(section.title)}</h3><p>${escapeHTML(section.text)}</p></section>`; });
    if (stage.visual && Array.isArray(stage.visual.nodes)) {
      const visual = stage.visual;
      const validKind = ['flow','cards','network'].includes(visual.type) ? visual.type : 'cards';
      const nodes = visual.nodes.map((node, index) => `<div class="diagram-node"><span class="diagram-node-index">${fmt(index+1)}</span><b>${escapeHTML(node)}</b></div>`);
      const body = validKind === 'flow'
        ? nodes.map((node,index) => `${node}${index < nodes.length-1 ? '<span class="diagram-arrow" aria-hidden="true">←</span>' : ''}`).join('')
        : nodes.join('');
      html += `<figure class="lesson-diagram diagram-${validKind}" aria-label="${escapeHTML(visual.title)}"><figcaption>${escapeHTML(visual.title)}</figcaption><div class="diagram-track">${body}</div>${visual.caption ? `<p>${escapeHTML(visual.caption)}</p>` : ''}</figure>`;
    }
    if (stage.example) html += `<aside class="learning-example"><span class="block-label">نمونه</span><p>${escapeHTML(stage.example)}</p></aside>`;
    if (stage.takeaway) html += `<aside class="learning-callout"><span class="block-label">نکتهٔ کلیدی</span><p>${escapeHTML(stage.takeaway)}</p></aside>`;
    if (stage.terms?.length) html += `<div class="term-chips">${stage.terms.map(([en,fa])=>`<span class="term-chip">${escapeHTML(en)} · ${escapeHTML(fa)}</span>`).join('')}</div>`;
    return html;
  }

  function animateStageText() {
    const host = $('#stageContent');
    if (!host) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nodes = [...host.querySelectorAll('.stage-hero h2,.stage-hero p,.learning-section h3,.learning-section p,.learning-example p,.learning-callout p,.lesson-diagram>p')];
    const targets = nodes.map(node => node.textContent);
    const run = ++typingRunId;
    if (reduce || !nodes.length) return;
    nodes.forEach((node, i) => { node.textContent = ''; node.classList.add('va-typing-text'); });
    const toolbar = document.createElement('div'); toolbar.className = 'va-typing-toolbar';
    const skip = document.createElement('button'); skip.type = 'button'; skip.className = 'va-skip-typing'; skip.textContent = 'نمایش کامل متن';
    skip.addEventListener('click', () => { typingRunId++; nodes.forEach((node,i)=>{node.textContent=targets[i];node.classList.remove('va-typing-text')}); toolbar.remove(); });
    toolbar.append(skip); host.prepend(toolbar);
    let item = 0, offset = 0;
    const tick = () => {
      if (run !== typingRunId) return;
      if (item >= nodes.length) { toolbar.remove(); nodes.forEach(n=>n.classList.remove('va-typing-text')); return; }
      const target = targets[item]; offset = Math.min(target.length, offset + 4); nodes[item].textContent = target.slice(0, offset);
      if (offset >= target.length) { nodes[item].classList.remove('va-typing-text'); item++; offset = 0; }
      window.setTimeout(tick, 14);
    };
    tick();
  }

  function renderActivities(lesson) {
    const host = $('#activityCards'); host.innerHTML = '';
    lesson.activities.forEach((activity, idx) => {
      const saved = state.activities[`${lesson.id}:${activity.id}`];
      const card = document.createElement('article'); card.className = `activity-card ${saved?.done?'complete':''}`; card.id = `activity-${activity.id}`;
      const h = document.createElement('h3'); h.textContent = `${idx+1}. ${activity.title}${saved?.done?' · تکمیل شد ✓':''}`; card.append(h);
      const p = document.createElement('p'); p.textContent = activity.prompt; card.append(p);
      const control = document.createElement('div'); control.className = 'activity-dynamic'; card.append(control);
      const feedback = document.createElement('div'); feedback.className = 'activity-feedback'; feedback.setAttribute('aria-live','polite'); if(saved?.feedback) feedback.textContent = saved.feedback; card.append(feedback);
      if (activity.type === 'threshold') renderThreshold(activity,control,feedback,lesson);
      else if (activity.type === 'metrics') renderMetrics(activity,control,feedback,lesson);
      else if (activity.type === 'neuron') renderNeuron(activity,control,feedback,lesson);
      else if (activity.type === 'prompt') renderPrompt(activity,control,feedback,lesson);
      else if (activity.type === 'project') renderProjectActivity(activity,control,feedback,lesson);
      else renderChoiceActivity(activity,control,feedback,lesson);
      host.append(card);
    });
  }
  function activityKey(lesson, activity) { return `${lesson.id}:${activity.id}`; }
  function markActivity(lesson, activity, feedbackText, correct = true, payload = {}) {
    const key = activityKey(lesson,activity); const old = state.activities[key] || { attempts:0 };
    state.activities[key] = { ...old, ...payload, done:true, attempts:(old.attempts||0)+1, feedback:feedbackText, correct, completedAt:new Date().toISOString() };
    state.attempts += 1; updateMastery(activity.concept, correct ? 10 : 3, correct);
    saveState();
    const card = $(`#activity-${activity.id}`); if(card) card.classList.add('complete');
    const h = card?.querySelector('h3'); if(h && !h.textContent.includes('تکمیل شد')) h.textContent += ' · تکمیل شد ✓';
    feedbackText && showToast('فعالیت ثبت شد؛ بازخورد را مرور کن.');
    $('#stageComplete').disabled = !lessonActivityDone(lesson);
    if(lessonActivityDone(lesson)) $('#stageComplete').textContent = 'ثبت تکمیل مرحله ←';
  }
  function updateMastery(concept, delta, correct) {
    if (!concept) return;
    const m = state.mastery[concept] || { score: state.placement?.answers?.some(a => a.concept===concept && a.correct) ? 55 : 35, attempts:0, correct:0 };
    m.score = Math.max(0, Math.min(100, Math.round(m.score + delta)));
    m.attempts += 1; if(correct) m.correct += 1; m.updatedAt = new Date().toISOString(); state.mastery[concept] = m;
  }
  function renderChoiceActivity(activity,host,feedback,lesson) {
    const saved = state.activities[activityKey(lesson,activity)];
    const options = activity.options || [];
    options.forEach(([id,label,isCorrect]) => {
      const b = document.createElement('button'); b.type='button'; b.className='activity-option'; b.textContent=label;
      if(saved?.done && saved.answer===id) b.classList.add(isCorrect?'correct':'wrong');
      b.disabled = !!saved?.done;
      b.addEventListener('click',()=>{
        const latest = state.activities[activityKey(lesson,activity)]; if(latest?.done) return;
        const correct = !!isCorrect;
        feedback.textContent = correct ? activity.explanation : `این گزینه دقیق نیست. ${activity.explanation}`;
        feedback.className = `activity-feedback ${correct?'success':'retry'}`;
        if(correct){b.classList.add('correct');$$('button',host).forEach(x=>x.disabled=true);markActivity(lesson,activity,activity.explanation,true,{answer:id});}
        else {b.classList.add('wrong');markAttempt(activity.concept,false);setTimeout(()=>b.classList.remove('wrong'),550);}
      });
      host.append(b);
    });
  }
  function markAttempt(concept, correct) { state.attempts += 1; updateMastery(concept, correct ? 3 : -4, correct); saveState(); }
  function renderThreshold(activity,host,feedback,lesson){
    const saved=state.activities[activityKey(lesson,activity)]; const wrap=document.createElement('div');
    wrap.innerHTML=`<div class="sim-readout"><span>امتیاز پیش‌بینی مدل</span><b>۰٫۶۸</b></div><label class="activity-feedback" for="threshold-${activity.id}">آستانهٔ تصمیم: <output id="threshold-out-${activity.id}">۰٫۵۰</output></label><input class="sim-range" id="threshold-${activity.id}" type="range" min="0" max="100" value="50"><button class="activity-submit" type="button">تحلیل تصمیم</button><div class="metric-output" aria-live="polite">آستانه را تغییر بده و تحلیل را اجرا کن.</div>`;
    const range=$('input',wrap),out=$('output',wrap),result=$('.metric-output',wrap),btn=$('button',wrap);range.addEventListener('input',()=>out.textContent=(Number(range.value)/100).toFixed(2).replace('.', '٫'));
    if(saved?.done){range.value=Math.round((saved.threshold??.5)*100);out.textContent=Number(saved.threshold??.5).toFixed(2).replace('.', '٫');btn.disabled=true;result.textContent=saved.feedback;feedback.textContent=saved.feedback;}
    btn.addEventListener('click',()=>{const t=Number(range.value)/100,positive=.68>=t;const msg=positive?`با آستانهٔ ${t.toFixed(2)}، امتیاز ۰٫۶۸ به عنوان مثبت اعلام می‌شود.`:`با آستانهٔ ${t.toFixed(2)}، نمونه منفی اعلام می‌شود؛ چون امتیاز ۰٫۶۸ از آستانه کمتر است.`;result.textContent=msg;feedback.textContent='نکته: آستانهٔ پایین‌تر معمولاً مثبت‌های بیشتری عبور می‌دهد؛ باید هزینهٔ مثبت کاذب و منفی کاذب را در کاربرد بررسی کرد.';feedback.className='activity-feedback success';btn.disabled=true;markActivity(lesson,activity,`${msg} ${feedback.textContent}`,true,{threshold:t});});host.append(wrap);
  }
  function renderMetrics(activity,host,feedback,lesson){
    const saved=state.activities[activityKey(lesson,activity)]; const wrap=document.createElement('div');
    wrap.innerHTML=`<div class="metric-inputs"><label>TP<input type="number" min="0" value="40"></label><label>FP<input type="number" min="0" value="10"></label><label>FN<input type="number" min="0" value="5"></label><label>TN<input type="number" min="0" value="45"></label></div><button class="activity-submit" type="button">محاسبهٔ معیارها</button><div class="metric-output">مقادیر فرضی را وارد کن.</div>`;
    const inputs=$$('input',wrap),btn=$('button',wrap),out=$('.metric-output',wrap);
    if(saved?.done){inputs.forEach((x,i)=>x.value=saved.values[i]);btn.disabled=true;out.textContent=saved.feedback;feedback.textContent='محاسبه قبلاً ثبت شده است.';}
    btn.addEventListener('click',()=>{const values=inputs.map(x=>Number(x.value));if(values.some(v=>!Number.isInteger(v)||v<0||v>1000000)){feedback.textContent='همهٔ مقادیر باید عدد صحیح نامنفی باشند.';feedback.className='activity-feedback retry';return;}const [tp,fp,fn,tn]=values,total=tp+fp+fn+tn;if(!total||(!tp&&!fp)||(!tp&&!fn)){feedback.textContent='برای محاسبهٔ همهٔ معیارها، تعداد نمونه‌ها را طوری وارد کن که مخرج فرمول‌ها صفر نباشد.';feedback.className='activity-feedback retry';return;}const precision=tp+fp?tp/(tp+fp):0,recall=tp+fn?tp/(tp+fn):0,f1=precision+recall?2*precision*recall/(precision+recall):0,accuracy=(tp+tn)/total;const msg=`Accuracy ${(accuracy*100).toFixed(1)}٪ · Precision ${(precision*100).toFixed(1)}٪ · Recall ${(recall*100).toFixed(1)}٪ · F1 ${(f1*100).toFixed(1)}٪`;out.textContent=msg;feedback.textContent='هر عدد به پرسشی متفاوت پاسخ می‌دهد؛ نتیجه را با نوع خطا و کاربرد تفسیر کن.';feedback.className='activity-feedback success';btn.disabled=true;markActivity(lesson,activity,`${msg}. ${feedback.textContent}`,true,{values,metrics:{precision,recall,f1,accuracy}});});host.append(wrap);
  }
  function renderNeuron(activity,host,feedback,lesson){
    const saved=state.activities[activityKey(lesson,activity)];const wrap=document.createElement('div');wrap.innerHTML=`<div class="sim-readout"><span>مقدار ورودی فرضی</span><b>۵۰</b></div><input class="sim-range" type="range" min="0" max="100" value="50"><div class="metric-output">خروجی نمایشی واحد: ۵۰٪</div><button class="activity-submit" type="button">ثبت مشاهده</button>`;const range=$('input',wrap),readout=$('.sim-readout b',wrap),out=$('.metric-output',wrap),btn=$('button',wrap);range.addEventListener('input',()=>{readout.textContent=fmt(range.value);out.textContent=`خروجی نمایشی واحد: ${fmt(range.value)}٪`;});if(saved?.done){range.value=saved.input;readout.textContent=fmt(saved.input);out.textContent=saved.feedback;btn.disabled=true;}btn.addEventListener('click',()=>{const val=Number(range.value);feedback.textContent='این شبیه‌سازی فقط رابطهٔ ورودی و خروجی یک واحد فرضی را نشان می‌دهد؛ آموزش واقعی شبکه نیازمند محاسبهٔ زیان و به‌روزرسانی وزن‌هاست.';feedback.className='activity-feedback success';btn.disabled=true;markActivity(lesson,activity,feedback.textContent,true,{input:val});});host.append(wrap);
  }
  function renderPrompt(activity,host,feedback,lesson){
    const saved=state.activities[activityKey(lesson,activity)];const wrap=document.createElement('div');wrap.className='prompt-box';wrap.innerHTML=`<textarea maxlength="1200" placeholder="برای یک دانش‌آموز مبتدی، مفهوم یادگیری ماشین را با یک مثال روزمره توضیح بده..."></textarea><button class="activity-submit" type="button">ارزیابی درخواست</button><div class="metric-output">درخواستت را بنویس و بررسی کن.</div>`;const area=$('textarea',wrap),btn=$('button',wrap),out=$('.metric-output',wrap);if(saved?.done){area.value=saved.prompt||'';btn.disabled=true;out.textContent=saved.feedback;feedback.textContent='تمرین قبلاً ثبت شده است.';}btn.addEventListener('click',()=>{const text=area.value.trim();if(text.length<35){feedback.textContent='درخواستت کمی کوتاه است. هدف و زمینه را روشن‌تر کن؛ حداقل یک جملهٔ کامل بنویس.';feedback.className='activity-feedback retry';return;}const checks=[['هدف',/توضیح|بساز|مقایسه|خلاصه|طراحی|ارائه|بررسی/.test(text)],['مخاطب',/دانش.?آموز|مبتدی|متخصص|کاربر|مخاطب/.test(text)],['قالب یا محدودیت',/مرحله|مثال|جدول|کوتاه|طول|قالب|سؤال/.test(text)]];const achieved=checks.filter(x=>x[1]).map(x=>x[0]);const msg=`درخواست ثبت شد. نشانه‌های روشن: ${achieved.length?achieved.join('، '):'هدف یا قالب هنوز می‌تواند دقیق‌تر شود'}. یک پرامپت خوب لازم نیست طولانی باشد؛ باید هدف، زمینه و انتظار را روشن کند.`;out.textContent=msg;feedback.textContent=msg;feedback.className='activity-feedback success';btn.disabled=true;markActivity(lesson,activity,msg,true,{prompt:text,checks});});host.append(wrap);
  }
  function renderProjectActivity(activity,host,feedback,lesson){
    const saved=state.activities[activityKey(lesson,activity)];const wrap=document.createElement('div');wrap.className='project-mini';[['classifier','طراحی یک طبقه‌بند برای پیام‌های فرضی'],['assistant','طراحی یک دستیار آموزشی مبتنی بر منابع']].forEach(([id,label])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.disabled=!!saved?.done;b.addEventListener('click',()=>{feedback.textContent=`انتخاب شد: ${label}. در صفحهٔ پروژه، ورودی، داده و معیار ارزیابی را مشخص می‌کنی.`;feedback.className='activity-feedback success';markActivity(lesson,activity,feedback.textContent,true,{project:id});});wrap.append(b);});if(saved?.done)feedback.textContent=saved.feedback;host.append(wrap);
  }
  function completeStage() {
    const lesson=course.lessons[currentLesson], stage=lesson.stages[currentStage], key=`${lesson.id}:${stage.id}`;
    if(stage.type==='apply' && !lessonActivityDone(lesson)){showToast('برای تکمیل مرحله، هر دو فعالیت را انجام بده.');return;}
    state.stages[key]=true;saveState();syncIfConnected().catch(()=>{});
    if(currentStage<2){currentStage++;state.current={lessonId:lesson.id,stageId:lesson.stages[currentStage].id};saveState();renderReader();}
    else if(currentLesson<course.lessons.length-1){currentLesson++;currentStage=0;state.current={lessonId:course.lessons[currentLesson].id,stageId:'discover'};saveState();renderReader();}
    else if(completedStageCount()===30){setView('finalView','پروژه و آزمون نهایی');startFinalView();} else { const next=course.lessons.flatMap((l,i)=>l.stages.map((st,j)=>({i,j,key:`${l.id}:${st.id}`}))).find(x=>!state.stages[x.key]); showToast('برای ورود به پروژهٔ پایانی، ابتدا همهٔ ۳۰ مرحله را کامل کن.'); if(next)openLesson(next.i,next.j); }
    showToast('مرحله با موفقیت ثبت شد.');
  }
  function previousStage() { if(currentStage>0) openLesson(currentLesson,currentStage-1); else if(currentLesson>0) openLesson(currentLesson-1,2); }
  function nextStage() { if(currentStage<2) openLesson(currentLesson,currentStage+1); else if(currentLesson<9) openLesson(currentLesson+1,0); else if(completedStageCount()===30){setView('finalView','پروژه و آزمون نهایی');startFinalView();} else { const next=course.lessons.flatMap((l,i)=>l.stages.map((st,j)=>({i,j,key:`${l.id}:${st.id}`}))).find(x=>!state.stages[x.key]); showToast('برای ورود به پروژهٔ پایانی، ابتدا همهٔ ۳۰ مرحله را کامل کن.'); if(next)openLesson(next.i,next.j); } }
  function showPlacementQuestion() {
    const list=course.placement; const q=list[placementIndex];
    $('#placementCounter').textContent=`پرسش ${fmt(placementIndex+1)} از ${fmt(list.length)}`; $('#placementPercent').textContent=`${fmt(Math.round(placementIndex/list.length*100))}٪`; $('#placementProgress').style.width=`${placementIndex/list.length*100}%`;
    $('#placementFeedback').textContent='';$('#placementFeedback').className='quiz-feedback';
    const host=$('#placementQuestion');host.innerHTML=`<div class="question-index">QUESTION ${String(placementIndex+1).padStart(2,'0')} / PLACEMENT</div><h2>${escapeHTML(q.question)}</h2><div class="question-options"></div>`;
    const options=$('.question-options',host);const current=placementAnswers[q.id];
    q.options.forEach(([id,label,correct])=>{const b=document.createElement('button');b.type='button';b.className=`question-option ${current===id?'selected':''}`;b.innerHTML=`<span class="option-marker">${String.fromCharCode(65+options.children.length)}</span><span>${escapeHTML(label)}</span>`;b.addEventListener('click',()=>{placementAnswers[q.id]=id;$$('.question-option',options).forEach(x=>x.classList.remove('selected'));b.classList.add('selected');$('#placementNext').disabled=false;const answer=q.options.find(x=>x[0]===id);$('#placementFeedback').textContent=answer[2]?`درست است. ${q.feedback}`:`اشکالی ندارد؛ این آزمون فقط برای پیدا کردن نقطهٔ شروع است. ${q.feedback}`;});options.append(b);});
    $('#placementPrev').disabled=placementIndex===0;$('#placementNext').disabled=!current;$('#placementNext').textContent=placementIndex===list.length-1?'مشاهدهٔ نتیجه ←':'ثبت پاسخ و ادامه ←';
  }
  function finishPlacement() {
    let score=0;const wrong=[];const answers=[];
    course.placement.forEach(q=>{const id=placementAnswers[q.id];const option=q.options.find(x=>x[0]===id);const correct=!!option?.[2];if(correct)score++;else wrong.push(q.concept);answers.push({questionId:q.id,concept:q.concept,answer:id||null,correct});const old=state.mastery[q.concept]||{score:35,attempts:0,correct:0};old.score=Math.max(0,Math.min(100,Math.round(correct?Math.max(old.score,62):Math.min(old.score,28))));old.attempts+=1;if(correct)old.correct+=1;old.updatedAt=new Date().toISOString();state.mastery[q.concept]=old;});
    const level=score<=3?'A':score<=6?'B':'C';const levelLabel=level==='A'?'شروع از پایه':level==='B'?'آشنایی اولیه':'آشنایی بیشتر';
    state.placement={score,total:course.placement.length,level,levelLabel,weakConcepts:[...new Set(wrong)],answers,completedAt:new Date().toISOString(),version:course.version};saveState();
    const tips=wrong.length?wrong.slice(0,3).map(id=>conceptNames[id]||id):['مرور نکات تکمیلی','آزمون‌های موقعیتی'];
    $('#placementQuestion').innerHTML=`<div class="placement-result"><div class="placement-symbol">✦</div><span class="eyebrow">YOUR STARTING POINT</span><h2>مسیر پیشنهادی تو آماده است.</h2><div class="result-level">${escapeHTML(levelLabel)}</div><p>در ${fmt(score)} پرسش از ${fmt(course.placement.length)} پرسش پاسخ درست دادی. این نتیجه فقط برای انتخاب نوع توضیح و پیشنهاد مرور است؛ همهٔ ۱۰ قسمت برایت باز هستند.</p><div class="result-tips">${tips.map(t=>`<span>${escapeHTML(t)}</span>`).join('')}</div><button class="btn btn-gold" id="placementStartCourse">ورود به قسمت اول ←</button></div>`;
    $('.placement-result').style.cssText='text-align:center;padding:25px 0';$('.result-level').style.cssText='display:inline-block;color:#e7c36d;border:1px solid rgba(231,195,109,.3);border-radius:10px;padding:9px 17px;margin:10px auto;font-size:13px';$('.placement-result p').style.cssText='font-size:10px;line-height:2.1;color:#a8bfd6;max-width:570px;margin:12px auto';$('.result-tips').style.cssText='display:flex;gap:7px;justify-content:center;flex-wrap:wrap;margin:14px 0 20px';$$('.result-tips span').forEach(x=>x.style.cssText='padding:6px 10px;border-radius:20px;background:rgba(75,185,255,.08);border:1px solid rgba(75,185,255,.18);font-size:9px;color:#bddbf3');
    $('.quiz-progress-head').hidden=true;$('.quiz-progress').hidden=true;$('.quiz-actions').hidden=true;$('#placementStartCourse').addEventListener('click',()=>openLesson(0,0));updateOverviewStats();
    syncIfConnected().catch(()=>{});
  }
  function startPlacement() {
    placementIndex=0;placementAnswers={};
    $('.quiz-progress-head').hidden=false;$('.quiz-progress').hidden=false;$('.quiz-actions').hidden=false;
    setView('placementView','تعیین‌سطح هوشمند');showPlacementQuestion();
  }
  function startOrContinue() {
    if(state.finalResult){setView('finalView','پروژه و آزمون نهایی');showCertificate(state.finalResult);return;}
    if(completedStageCount()===30){setView('finalView','پروژه و آزمون نهایی');startFinalView();return;}
    if(!state.placement){startPlacement();return;}
    const id=state.current?.lessonId||'ai-01';const i=Math.max(0,lessonIndex(id));const st=course.lessons[i].stages.findIndex(x=>x.id===state.current?.stageId);openLesson(i,st<0?0:st);
  }
  function renderGlossary() {
    const host=$('#glossaryGrid');host.innerHTML='';const query=$('#glossarySearch')?.value.trim().toLocaleLowerCase('fa')||'';let count=0;
    course.glossary.forEach(([en,fa,desc])=>{if(query&&!`${en} ${fa} ${desc}`.toLocaleLowerCase('fa').includes(query))return;count++;const card=document.createElement('article');card.className='glossary-card';card.innerHTML=`<b>${escapeHTML(en)}</b><h3>${escapeHTML(fa)}</h3><p>${escapeHTML(desc)}</p>`;host.append(card);});if(!count)host.innerHTML='<div class="empty-note">اصطلاحی با این عبارت پیدا نشد.</div>';
  }
  function updateProgressView() {
    const stages=completedStageCount(),lessons=completedLessonCount();$('#progressStageCount').textContent=`${fmt(stages)} / ۳۰`;$(`#progressStageBar`).style.width=`${stages/30*100}%`;
    $('#progressLessonCount').textContent=`${fmt(lessons)} / ۱۰`;$('#progressLessonBar').style.width=`${lessons/10*100}%`;$('#progressAttemptCount').textContent=fmt(state.attempts);
    const host=$('#masteryList');if(!host)return;host.innerHTML='';const keys=[...new Set([...Object.keys(conceptNames),...Object.keys(state.mastery)])];
    keys.forEach(key=>{const m=state.mastery[key];if(!m)return;const row=document.createElement('div');row.className='mastery-row';row.innerHTML=`<div><b>${escapeHTML(conceptNames[key]||key)}</b><br><small>${m.score<55?'پیشنهاد مرور':m.score<80?'در حال تثبیت':'نشانهٔ تسلط خوب'}</small></div><div class="mastery-bar"><i style="width:${Math.max(0,Math.min(100,m.score))}%"></i></div><div class="mastery-value">${fmt(m.score)}٪</div>`;host.append(row);});if(!host.children.length)host.innerHTML='<div class="empty-note">پس از تعیین‌سطح و انجام تمرین‌ها، وضعیت مفاهیم در اینجا نمایش داده می‌شود.</div>';
  }
  function startFinalView(){
    if(state.project){$('.project-form').hidden=false;$('#projectChoices').hidden=false;$$('.project-choice').forEach(b=>b.classList.toggle('selected',b.dataset.project===state.project.type));}
    if(state.finalResult){showCertificate(state.finalResult);return;}
    $('#finalQuiz').hidden=true;$('#certificatePanel').hidden=true;$('#projectChoices').hidden=false;$('.project-form').hidden=!state.project;
    if(state.project) {$('#projectChoices').hidden=true;fillProjectForm();}
  }
  function fillProjectForm(){if(!state.project)return;activeProject=state.project.type;const form=$('#projectForm');['problem','data','evaluation'].forEach(n=>form.elements[n].value=state.project[n]||'');form.elements.responsible.checked=!!state.project.responsible;$('#projectFormTitle').textContent=activeProject==='classifier'?'طرح طبقه‌بند ساده':'طرح دستیار آموزشی';}
  function showFinalQuestion(){
    const q=course.finalAssessment[finalIndex];$('#finalCounter').textContent=`${fmt(finalIndex+1)} / ۱۰`;$('#finalProgress').style.width=`${finalIndex/10*100}%`;$('#finalFeedback').textContent='';$('#finalFeedback').className='quiz-feedback';
    const host=$('#finalQuestion');host.innerHTML=`<div class="question-index">FINAL QUESTION ${String(finalIndex+1).padStart(2,'0')}</div><h2>${escapeHTML(q.question)}</h2><div class="question-options"></div>`;const box=$('.question-options',host);const current=finalAnswers[q.id];
    q.options.forEach(([id,label,correct])=>{const b=document.createElement('button');b.type='button';b.className=`question-option ${current===id?'selected':''}`;b.innerHTML=`<span class="option-marker">${String.fromCharCode(65+box.children.length)}</span><span>${escapeHTML(label)}</span>`;b.addEventListener('click',()=>{finalAnswers[q.id]=id;$$('.question-option',box).forEach(x=>x.classList.remove('selected'));b.classList.add('selected');$('#finalNext').disabled=false;$('#finalFeedback').textContent=correct?'این گزینه درست است. پاسخ نهایی پس از پایان آزمون جمع‌بندی می‌شود.':'این گزینه دقیق نیست؛ می‌توانی پیش از ثبت، انتخابت را تغییر بدهی.';});box.append(b);});
    $('#finalPrev').disabled=finalIndex===0;$('#finalNext').disabled=!current;$('#finalNext').textContent=finalIndex===9?'ثبت آزمون و مشاهدهٔ نتیجه ←':'پرسش بعد ←';
  }
  function finishFinal(){let score=0;const answers=[];course.finalAssessment.forEach(q=>{const picked=finalAnswers[q.id];const op=q.options.find(x=>x[0]===picked);const correct=!!op?.[2];if(correct)score++;answers.push({questionId:q.id,concept:q.concept,answer:picked||null,correct});const m=state.mastery[q.concept]||{score:35,attempts:0,correct:0};m.score=Math.max(0,Math.min(100,Math.round(m.score+(correct?9:-3))));m.attempts+=1;if(correct)m.correct+=1;m.updatedAt=new Date().toISOString();state.mastery[q.concept]=m;});
    const result={score,total:course.finalAssessment.length,percent:Math.round(score/course.finalAssessment.length*100),answers,completedAt:new Date().toISOString(),project:state.project};state.finalResult=result;saveState();showCertificate(result);syncIfConnected().catch(()=>{});
  }
  function showCertificate(result){
    $('#projectChoices').hidden=true;$('.project-form').hidden=true;$('#finalQuiz').hidden=true;const panel=$('#certificatePanel');panel.hidden=false;$('#finalResultText').textContent=`در آزمون جمع‌بندی ${fmt(result.score)} پاسخ درست از ${fmt(result.total)} داشتی (${fmt(result.percent)}٪). نتیجه، تصویری از عملکرد فعلی توست و جایگزین سنجش تخصصی یا مدرک رسمی نیست.`;
    $('#certificateStats').innerHTML=`<span>${fmt(result.percent)}٪ پاسخ درست</span><span>۱۰ قسمت آموزشی</span><span>${result.project?.type==='classifier'?'پروژهٔ طبقه‌بند':'پروژهٔ دستیار آموزشی'}</span>`;
  }
  function updateAccountUI(){const token=sessionStorage.getItem(TOKEN_KEY);const status=$('#accountStatus');if(token){status.textContent='حساب همگام‌سازی متصل است. می‌توانی داده‌های آموزشی ثبت‌شده را به سرور بفرستی.';$('#logoutBackend').hidden=false;$('#syncStatus').innerHTML='<i></i> نشست سرور فعال';}else{$('#logoutBackend').hidden=true;$('#syncStatus').innerHTML='<i></i> ذخیرهٔ محلی فعال';}}
  async function apiFetch(path,options={}){const base=(window.VA_CONFIG?.apiBaseURL||localStorage.getItem(API_KEY)||'https://v-academy-backend-5x3s.onrender.com').replace(/\/$/,'');const token=sessionStorage.getItem(TOKEN_KEY);const deviceId=localStorage.getItem('va.device.id.v8')||'';const headers={'Content-Type':'application/json','X-VA-Device-ID':deviceId,...(options.headers||{})};if(token)headers.Authorization=`Bearer ${token}`;const res=await fetch(base+path,{...options,headers});const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||`HTTP ${res.status}`);return data;}
  async function hydrateFromServer(){
    if(!sessionStorage.getItem(TOKEN_KEY))return;
    state.sync=state.sync||{placement:null,stages:{},mastery:{},final:null};
    const hadLocalStageProgress=Object.values(state.stages||{}).some(Boolean);
    const [placementReply,stageReply,masteryReply,finalReply]=await Promise.all([
      apiFetch('/api/placement/results/latest').catch(()=>null),
      apiFetch('/api/learning/stages').catch(()=>null),
      apiFetch('/api/learning/mastery').catch(()=>null),
      apiFetch('/api/assessments/final/latest').catch(()=>null)
    ]);
    const remotePlacement=placementReply?.result;
    if(remotePlacement){
      const localDate=Date.parse(state.placement?.completedAt||'')||0;
      const remoteDate=Date.parse(remotePlacement.completedAt||'')||0;
      state.sync.placement=remotePlacement.completedAt;
      if(!state.placement||remoteDate>localDate){
        const label=remotePlacement.level==='A'?'شروع از پایه':remotePlacement.level==='B'?'آشنایی اولیه':'آشنایی بیشتر';
        state.placement={...remotePlacement,levelLabel:label,weakConcepts:remotePlacement.weakConcepts||[],completedAt:remotePlacement.completedAt};
      }
    }
    for(const row of (stageReply?.stages||[])){
      if(row.completed===1||row.completed===true){const key=`${row.lesson_id}:${row.stage_id}`;state.stages[key]=true;state.sync.stages[key]=true;}
    }
    for(const row of (masteryReply?.mastery||[])){
      const local=state.mastery[row.concept_id];
      const remoteAt=row.updated_at||'';
      if(!local||(Date.parse(remoteAt)||0)>(Date.parse(local.updatedAt||'')||0)){
        state.mastery[row.concept_id]={score:Number(row.score),attempts:Number(row.attempts||0),correct:Number(row.correct||0),updatedAt:remoteAt};
      }
      if(!local||local.updatedAt===remoteAt)state.sync.mastery[row.concept_id]=remoteAt;
    }
    const remoteFinal=finalReply?.result;
    if(remoteFinal){
      const localDate=Date.parse(state.finalResult?.completedAt||'')||0;
      const remoteDate=Date.parse(remoteFinal.completedAt||'')||0;
      state.sync.final=remoteFinal.completedAt;
      if(!state.finalResult||remoteDate>localDate){
        state.finalResult=remoteFinal;
        if(!state.project&&remoteFinal.project)state.project={type:remoteFinal.project.type};
      }
    }
    const currentKey=`${state.current?.lessonId||'ai-01'}:${state.current?.stageId||'discover'}`;
    if(state.stages[currentKey]||(!hadLocalStageProgress&&Object.values(state.stages).some(Boolean))){
      const next=course.lessons.flatMap((lesson,i)=>lesson.stages.map((stage,j)=>({lessonId:lesson.id,stageId:stage.id,i,j,key:`${lesson.id}:${stage.id}`}))).find(item=>!state.stages[item.key]);
      if(next)state.current={lessonId:next.lessonId,stageId:next.stageId};
    }
    const savedLessonIndex=lessonIndex(state.current?.lessonId||'ai-01');
    if(savedLessonIndex>=0){currentLesson=savedLessonIndex;const savedStageIndex=course.lessons[currentLesson].stages.findIndex(stage=>stage.id===state.current?.stageId);currentStage=savedStageIndex<0?0:savedStageIndex;}
    saveState();
    renderOverviewLessons();renderGlossary();updateCourseProgress();updateProgressView();
  }

  async function syncIfConnected(){if(!sessionStorage.getItem(TOKEN_KEY))return;try{
      state.sync = state.sync || {placement:null,stages:{},mastery:{},final:null};
      if(state.placement && state.sync.placement!==state.placement.completedAt){await apiFetch('/api/placement/results',{method:'POST',body:JSON.stringify({version:state.placement.version,score:state.placement.score,total:state.placement.total,level:state.placement.level,answers:state.placement.answers,weakConcepts:state.placement.weakConcepts})});state.sync.placement=state.placement.completedAt;}
      for(const [key,done] of Object.entries(state.stages)){if(done&&!state.sync.stages[key]){const [lessonId,stageId]=key.split(':');await apiFetch(`/api/learning/stages/${encodeURIComponent(lessonId)}/${encodeURIComponent(stageId)}`,{method:'PUT',body:JSON.stringify({completed:true})});state.sync.stages[key]=true;}}
      for(const [id,m] of Object.entries(state.mastery)){if(state.sync.mastery[id]!==m.updatedAt){await apiFetch(`/api/learning/mastery/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify({score:m.score,attempts:m.attempts,correct:m.correct})});state.sync.mastery[id]=m.updatedAt;}}
      if(state.finalResult && state.sync.final!==state.finalResult.completedAt){await apiFetch('/api/assessments/final',{method:'POST',body:JSON.stringify({score:state.finalResult.score,total:state.finalResult.total,percent:state.finalResult.percent,project:state.project?.type||null})});state.sync.final=state.finalResult.completedAt;}
      saveState();
      try{
        const remote=await apiFetch('/api/learning/recommendation');const rec=remote.recommendation;
        if(rec?.action==='review-concept')$('#reviewSuggestion').textContent=`بر اساس پیشرفت حساب، مرور «${conceptNames[rec.concept]||rec.concept}» پیشنهاد می‌شود. ${rec.reason||''}`;
        else if(rec?.action==='continue-stage')$('#reviewSuggestion').textContent=`پیشنهاد بعدی: ${rec.lesson?.title||'ادامهٔ دوره'} · ${rec.stage?.title||'مرحلهٔ بعد'}. ${rec.reason||''}`;
        else if(rec?.action==='review-or-project')$('#reviewSuggestion').textContent='تمام مرحله‌ها در حساب ثبت شده‌اند؛ مرور مفاهیم یا تکمیل پروژهٔ پایانی را ادامه بده.';
      }catch{/* The local review suggestion remains available if the API is unavailable. */}
      $('#accountStatus').textContent='همگام‌سازی با سرور انجام شد.';showToast('داده‌های آموزشی به سرور ارسال یا به‌روزرسانی شدند.');
    }catch(e){$('#accountStatus').textContent=`همگام‌سازی کامل نشد: ${e.message}. ذخیرهٔ محلی همچنان فعال است.`;}}
  function exportProgress(){const blob=new Blob([JSON.stringify({courseId:course.id,exportedAt:new Date().toISOString(),state},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='vacademy-learning-progress.json';a.click();URL.revokeObjectURL(url);showToast('فایل پیشرفت آماده شد.');}
  function resetProgress(){if(!confirm('تمام پیشرفت، تعیین‌سطح، پاسخ‌ها و طرح پروژه روی این دستگاه پاک شود؟'))return;localStorage.removeItem(STORE);state=emptyState();saveState();updateAccountUI();setView('overviewView','نمای کلی');showToast('پیشرفت این دستگاه پاک شد.');}

  // Navigation and view actions.
  $$('.global-nav-item[data-view]').forEach(btn=>btn.addEventListener('click',()=>{const id=btn.dataset.view;const title=({overviewView:'نمای کلی',courseView:'کلاس هوش مصنوعی',glossaryView:'واژه‌نامهٔ AI',progressView:'پیشرفت من'})[id];setView(id,title);if(id==='glossaryView')renderGlossary();if(id==='progressView')updateProgressView();}));
  $('#startOrContinue').addEventListener('click',startOrContinue);
  $('#viewCourseMap').addEventListener('click',()=>{setView('courseView','کلاس هوش مصنوعی');updateCourseProgress();});
  $('#openAllLessons').addEventListener('click',()=>openLesson(0,0));
  $('#stageComplete').addEventListener('click',completeStage);$('#stagePrev').addEventListener('click',previousStage);$('#stageNext').addEventListener('click',nextStage);
  $('#readerBack').addEventListener('click',()=>setView('overviewView','نمای کلی'));
  $('#placementBack').addEventListener('click',()=>setView('overviewView','نمای کلی'));
  $('#placementPrev').addEventListener('click',()=>{if(placementIndex>0){placementIndex--;showPlacementQuestion();}});
  $('#placementNext').addEventListener('click',()=>{if(!placementAnswers[course.placement[placementIndex].id])return;if(placementIndex<course.placement.length-1){placementIndex++;showPlacementQuestion();}else finishPlacement();});
  $('#glossarySearch').addEventListener('input',renderGlossary);
  $('#reviewButton').addEventListener('click',()=>{setView('progressView','پیشرفت من');updateProgressView();});
  $('#exportProgress').addEventListener('click',exportProgress);$('#resetProgress').addEventListener('click',resetProgress);
  $('#accountButton').addEventListener('click',()=>{$('#accountModal').hidden=false;});$('#accountQuick').addEventListener('click',()=>{$('#accountModal').hidden=false;});$('#closeAccount').addEventListener('click',()=>$('#accountModal').hidden=true);
  $('#accountModal').addEventListener('click',e=>{if(e.target.id==='accountModal')$('#accountModal').hidden=true;});
  $('#loginForm').addEventListener('submit',async e=>{
    e.preventDefault();const formEl=e.currentTarget;const form=new FormData(formEl);
    const base=(window.VA_CONFIG?.apiBaseURL||String(form.get('apiBase')||'').trim()).replace(/\/$/,'');
    localStorage.setItem(API_KEY,base);$('#accountStatus').textContent='در حال اتصال به سرور…';
    try{
      let deviceId=localStorage.getItem('va.device.id.v8');
      if(!deviceId){deviceId=(crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join(''));localStorage.setItem('va.device.id.v8',deviceId);}
      const identifier=String(form.get('identifier')||form.get('username')||'').trim();
      const res=await fetch(`${base}/api/auth/login`,{method:'POST',headers:{'Content-Type':'application/json','X-VA-Device-ID':deviceId},body:JSON.stringify({identifier,password:String(form.get('password')||''),device_id:deviceId,trusted_token:localStorage.getItem('va.auth.trusted.v1')||''})});
      const data=await res.json().catch(()=>({}));if(!res.ok)throw new Error(data.error||`HTTP ${res.status}`);
      if(data.requires_email_verification){window.__vaSyncOtpChallenge=data.challenge_id;$('#syncOtpForm').hidden=false;$('#accountStatus').textContent=`کد تأیید به ${data.masked_email||'ایمیل شما'} ارسال شد.`;if(formEl.querySelector('[name="password"]')) formEl.querySelector('[name="password"]').value='';return;}
      if(data.user?.role!=='student')throw new Error('این بخش برای حساب دانش‌آموزی است؛ مدیریت محتوا از Admin Studio انجام می‌شود.');
      if(data.trusted_token)localStorage.setItem('va.auth.trusted.v1',data.trusted_token);
      sessionStorage.setItem(TOKEN_KEY,data.token);sessionStorage.setItem('va.auth.token.v8',data.token);
      sessionStorage.setItem('va.auth.user.v8',JSON.stringify(data.user));localStorage.setItem('va.auth.user.v8',JSON.stringify(data.user));
      if(formEl.querySelector('[name="password"]')) formEl.querySelector('[name="password"]').value='';await loadRemoteCourse();ensureCourse();await hydrateFromServer();updateAccountUI();await syncIfConnected();
    }catch(err){$('#accountStatus').textContent=`اتصال برقرار نشد: ${err.message}`;}
  });
  $('#syncOtpForm').addEventListener('submit',async e=>{e.preventDefault();const code=String(new FormData(e.currentTarget).get('code')).trim();const challenge=window.__vaSyncOtpChallenge;if(!challenge)return;$('#accountStatus').textContent='در حال تأیید کد ایمیل…';try{const base=(localStorage.getItem(API_KEY)||window.VA_CONFIG?.apiBaseURL||'').replace(/\/$/,'');const deviceId=localStorage.getItem('va.device.id.v8')||'';const res=await fetch(`${base}/api/auth/login/verify`,{method:'POST',headers:{'Content-Type':'application/json','X-VA-Device-ID':deviceId},body:JSON.stringify({challenge_id:challenge,code})});const data=await res.json();if(!res.ok)throw new Error(data.error||`HTTP ${res.status}`);if(data.user?.role!=='student')throw new Error('این بخش برای حساب دانش‌آموزی است.');if(data.trusted_token)localStorage.setItem('va.auth.trusted.v1',data.trusted_token);sessionStorage.setItem(TOKEN_KEY,data.token);sessionStorage.setItem('va.auth.token.v8',data.token);sessionStorage.setItem('va.auth.user.v8',JSON.stringify(data.user));localStorage.setItem('va.auth.user.v8',JSON.stringify(data.user));window.__vaSyncOtpChallenge=null;$('#syncOtpForm').hidden=true;$('#accountStatus').textContent='ورود موفق؛ در حال همگام‌سازی…';await loadRemoteCourse();ensureCourse();await hydrateFromServer();updateAccountUI();await syncIfConnected();}catch(err){$('#accountStatus').textContent=`تأیید انجام نشد: ${err.message}`;}});
  $('#logoutBackend').addEventListener('click',async()=>{try{if(sessionStorage.getItem(TOKEN_KEY))await apiFetch('/api/auth/logout',{method:'POST'});}catch{}sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem('va.auth.token.v8');localStorage.removeItem('va.auth.trusted.v1');updateAccountUI();$('#accountStatus').textContent='از حساب همگام‌سازی خارج شدی؛ ذخیرهٔ محلی فعال است.';});
  $('#mobileMenu').addEventListener('click',()=>{const open=$('#globalSidebar').classList.toggle('mobile-open');$('#mobileMenu').setAttribute('aria-expanded',String(open));});
  $('#projectChoices').addEventListener('click',e=>{const btn=e.target.closest('.project-choice');if(!btn)return;activeProject=btn.dataset.project;$$('.project-choice').forEach(x=>x.classList.toggle('selected',x===btn));$('.project-form').hidden=false;$('#projectFormTitle').textContent=activeProject==='classifier'?'طرح طبقه‌بند ساده':'طرح دستیار آموزشی';$('.project-form').scrollIntoView({behavior:'smooth',block:'center'});});
  $('#projectForm').addEventListener('submit',e=>{e.preventDefault();const f=new FormData(e.currentTarget);state.project={type:activeProject,problem:String(f.get('problem')).slice(0,4000),data:String(f.get('data')).slice(0,4000),evaluation:String(f.get('evaluation')).slice(0,4000),responsible:f.get('responsible')==='on',savedAt:new Date().toISOString()};saveState();$('#finalQuiz').hidden=false;finalIndex=0;finalAnswers={};showFinalQuestion();$('#finalQuiz').scrollIntoView({behavior:'smooth',block:'start'});});
  $('#finalPrev').addEventListener('click',()=>{if(finalIndex>0){finalIndex--;showFinalQuestion();}});$('#finalNext').addEventListener('click',()=>{if(!finalAnswers[course.finalAssessment[finalIndex].id])return;if(finalIndex<9){finalIndex++;showFinalQuestion();}else finishFinal();});
  $('#backToOverview').addEventListener('click',()=>setView('overviewView','نمای کلی'));

  async function init(){
    if(window.VA_AUTH_READY) await window.VA_AUTH_READY;
    const configuredApi = window.VA_CONFIG?.apiBaseURL || 'http://localhost:3000';
    if (!localStorage.getItem(API_KEY)) $('#loginForm').elements.apiBase.value = configuredApi;
    await loadRemoteCourse(); ensureCourse(); state=loadState();
    // Keep the old progress record untouched; do not falsely map old single-stage lessons to new three-stage lessons.
    renderOverviewLessons();renderGlossary();updateOverviewStats();updateCourseProgress();updateProgressView();updateAccountUI();
    const savedIndex=lessonIndex(state.current?.lessonId||'ai-01');currentLesson=savedIndex<0?0:savedIndex;const savedStage=course.lessons[currentLesson].stages.findIndex(s=>s.id===state.current?.stageId);currentStage=savedStage<0?0:savedStage;
    if(course.lessons.length!==10||course.lessons.some(l=>l.stages.length!==3))throw new Error('Course invariant failed');
  }
  init().catch(err=>{console.error(err);showToast('بارگذاری محیط یادگیری با خطا روبه‌رو شد.');});
})();
