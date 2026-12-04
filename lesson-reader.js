(()=>{'use strict';
const $=s=>document.querySelector(s),TOKEN='va.auth.token.v8';
const base=()=>String(window.VA_CONFIG?.apiBaseURL||'').replace(/\/+$/,'');
const token=()=>sessionStorage.getItem(TOKEN);
const device=()=>localStorage.getItem('va.device.id.v8')||'';
const headers=()=>({Accept:'application/json',Authorization:`Bearer ${token()}`,'X-VA-Device-ID':device()});
const status=(text,error=false)=>{const n=$('#readStatus');n.textContent=text;n.style.color=error?'#b84d5a':'';};
async function get(path){const r=await fetch(base()+path,{headers:headers()});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`خطای سرور (${r.status})`);return d;}
const norm=s=>String(s||'').trim().toLocaleLowerCase('fa').replace(/\s+/g,' ');
if(!token())$('#authNote').textContent='برای دریافت درس‌ها ابتدا وارد حساب کاربری شو.';else $('#authNote').textContent='حساب کاربری فعال است؛ عنوان دسته و درس را وارد کن.';
$('#readForm').addEventListener('submit',async e=>{e.preventDefault();const category=norm($('#category').value),folder=norm($('#folder').value);status('در حال دریافت فهرست درس‌ها…');$('#lessonContent').replaceChildren();try{if(!token())throw new Error('ابتدا وارد حساب کاربری شو.');const [cats,lessons]=await Promise.all([get('/api/categories'),get('/api/lessons')]);const cat=(cats.categories||[]).find(x=>norm(x.title)===category||norm(x.slug)===category);if(!cat)throw new Error('دستهٔ موردنظر پیدا نشد. نام دسته را بررسی کن.');const lesson=(lessons.lessons||[]).find(x=>x.category_slug===cat.slug&&(norm(x.title)===folder||norm(x.slug)===folder));if(!lesson)throw new Error('درس موردنظر در این دسته پیدا نشد.');const d=await get('/api/lessons/'+encodeURIComponent(lesson.slug));const article=document.createElement('pre');article.className='lesson-plain-text';article.textContent=d.lesson?.content_md||'برای این درس هنوز محتوایی ثبت نشده است.';article.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;line-height:2;font:inherit';$('#lessonContent').append(article);status('درس با موفقیت دریافت شد.');}catch(err){status(`دریافت درس ناموفق: ${err.message}`,true);}});
})();
