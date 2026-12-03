(()=>{'use strict';
const $=s=>document.querySelector(s);
const TOKEN='va.auth.token.v8';
const token=()=>sessionStorage.getItem(TOKEN)||'';
const apiBase=()=>String(localStorage.getItem('va.api.base.v8')||window.VA_CONFIG?.apiBaseURL||'').replace(/\/$/,'');
const device=()=>localStorage.getItem('va.device.id.v8')||'';
const state={sending:false,catalog:[]};
const normalize=value=>String(value||'').toLocaleLowerCase('fa').replace(/[يى]/g,'ی').replace(/ك/g,'ک').replace(/[\u064B-\u065F]/g,' ').replace(/\s+/g,' ').trim();
function quickAnswer(question){const q=normalize(question),names=state.catalog.map(x=>x.title).filter(Boolean);if(/(v\s*academy|وی\s*آکادمی|وی\s*اکادمی)/u.test(q)&&/(چیست|چیه|معرفی|درباره|هدف)/u.test(q))return 'V ACADEMY یک محیط یادگیری فارسی برای کشف و یادگیری علوم، فناوری و مهارت‌های مختلف است. هر رشته مسیر مبتدی و پیشرفته، جلسه‌های مرحله‌بندی‌شده و ارزیابی مخصوص خودش را دارد.';if(/(چند رشته|چه رشته|رشته.?ها|فهرست رشته|لیست رشته)/u.test(q))return names.length?`در حال حاضر ${names.length.toLocaleString('fa-IR')} رشته در V ACADEMY وجود دارد:\n${names.map((name,i)=>`${(i+1).toLocaleString('fa-IR')}. ${name}`).join('\n')}`:'فهرست رشته‌ها را از صفحهٔ رشته‌های آموزشی ببین.';if(/(چطور|چگونه|از کجا).*(شروع|آغاز|یادگیری|درس)/u.test(q)||/(شروع کنم|شروع یادگیری)/u.test(q))return 'از صفحهٔ «رشته‌های آموزشی» یک موضوع انتخاب کن. می‌توانی از مسیر مبتدی شروع کنی یا آزمون تعیین سطح بدهی؛ سپس جلسهٔ اول را باز کن و مرحله‌ها را به‌ترتیب جلو ببر.';if(/(مبتدی|پیشرفته|سطح|تعیین سطح)/u.test(q)&&/(مسیر|آزمون|تفاوت|فرق|شروع|چیست|چیه)/u.test(q))return 'هر رشته دو مسیر دارد: مبتدی برای ساختن پایه‌ها و پیشرفته برای ادامهٔ عمیق‌تر. آزمون تعیین سطح فقط پیشنهاد می‌دهد و مانع انتخاب مسیر نمی‌شود.';if(/(جلسه|مرحله).*(چند|ساختار|چطور|فرق|تعداد)/u.test(q))return 'مسیر مبتدی هر رشته ۱۰ جلسه و هر جلسه ۳ مرحله دارد. مسیر پیشرفته ۲۰ جلسه و هر جلسه ۴ مرحله دارد.';if(/(گواهی|گواهینامه|مدرک)/u.test(q))return 'برای گواهی داخلی پایان رشته، باید ۸۰ مرحلهٔ مسیر پیشرفته را تکمیل کنی و در آزمون پایانی دست‌کم ۸۰ درصد بگیری. این گواهی داخلی V ACADEMY است و مدرک رسمی یا دانشگاهی نیست.';if(/(دستیار|v\s*ai|وی\s*ای\s*آی)/u.test(q))return 'V AI دستیار گفت‌وگویی V ACADEMY است. می‌توانی دربارهٔ آکادمی و رشته‌ها سؤال کنی یا برای یادگیری یک موضوع کمک بخواهی.';return null;}
async function loadCatalog(){try{const r=await fetch(new URL('content/curriculum/catalog.json',document.baseURI));if(r.ok){const d=await r.json();state.catalog=Array.isArray(d.subjects)?d.subjects:[];}}catch{}}
function api(path,options={}){
  const headers={'Content-Type':'application/json','X-VA-Device-ID':device(),Authorization:`Bearer ${token()}`,...(options.headers||{})};
  return fetch(apiBase()+path,{...options,headers}).then(async response=>{
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||`خطای سرور (${response.status})`);
    return data;
  });
}
function node(tag,className,text){const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;}
function scrollBottom(){const host=$('#chatMessages');host.scrollTop=host.scrollHeight;}
function addMessage(role,text){
  const row=node('article',`vai-message ${role}`);
  const avatar=node('span','vai-message-avatar',role==='assistant'?'V':'شما');
  const content=node('div','vai-message-content');
  const name=node('b','vai-message-name',role==='assistant'?'V AI':'شما');
  const body=node('p','vai-message-text',String(text||''));
  content.append(name,body);row.append(avatar,content);$('#chatMessages').append(row);scrollBottom();return row;
}
function setStatus(text,error=false){const status=$('#chatStatus');status.textContent=text;status.classList.toggle('error',error);}
function setBusy(busy){state.sending=busy;$('#sendMessage').disabled=busy;$('#chatInput').disabled=busy;$('#sendMessage').classList.toggle('is-busy',busy);}
function showWelcome(){const w=$('#chatWelcome');if(w)w.hidden=false;}
function hideWelcome(){const w=$('#chatWelcome');if(w)w.hidden=true;}
function loadingBubble(){
  const row=node('article','vai-message assistant vai-pending');
  row.append(node('span','vai-message-avatar','V'));
  const content=node('div','vai-message-content');content.append(node('b','vai-message-name','V AI'));
  const dots=node('span','vai-typing','');for(let i=0;i<3;i++)dots.append(node('i',''));
  content.append(dots);row.append(content);$('#chatMessages').append(row);scrollBottom();return row;
}
async function send(text){
  const question=String(text||'').trim();if(question.length<3||state.sending)return;
  if(!token()){setStatus('برای ادامه ابتدا وارد حساب شو.',true);return;}
  hideWelcome();addMessage('user',question);$('#chatInput').value='';$('#chatInput').style.height='auto';
  const localAnswer=quickAnswer(question);
  if(localAnswer){addMessage('assistant',localAnswer);setStatus('');$('#chatInput').focus();api('/api/v-ai/coach',{method:'POST',body:JSON.stringify({subject_id:'general-ai',question})}).catch(()=>{});return;}
  setBusy(true);setStatus('در حال پاسخ‌گویی…');const pending=loadingBubble();
  try{
    const result=await api('/api/v-ai/coach',{method:'POST',body:JSON.stringify({subject_id:'general-ai',question})});
    pending.remove();addMessage('assistant',result.answer||'پاسخی دریافت نشد. دوباره تلاش کن.');setStatus('');
  }catch(error){pending.remove();addMessage('assistant','فعلاً نتونستم پاسخ بدم. دوباره تلاش کن.');setStatus('ارسال پیام ناموفق بود.',true);}
  finally{setBusy(false);$('#chatInput').focus();}
}
async function loadHistory(){
  if(!token())return;
  try{
    const result=await api('/api/v-ai/history');
    const items=(result.history||[]).filter(item=>item.subjectId==='general-ai').reverse();
    if(!items.length)return;
    hideWelcome();
    for(const item of items){addMessage('user',item.question);addMessage('assistant',item.response?.answer||'');}
    setStatus('');
  }catch{setStatus('');}
}
const form=$('#chatForm'),input=$('#chatInput');
form.addEventListener('submit',event=>{event.preventDefault();send(input.value);});
input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();form.requestSubmit();}});
input.addEventListener('input',()=>{input.style.height='auto';input.style.height=Math.min(input.scrollHeight,160)+'px';});
document.querySelectorAll('[data-prompt]').forEach(button=>button.addEventListener('click',()=>send(button.dataset.prompt)));
loadCatalog();loadHistory();
})();