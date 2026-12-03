(()=>{'use strict';const TOKEN='va.auth.token.v8',USER='va.auth.user.v8';const $=s=>document.querySelector(s);const user=(()=>{try{return JSON.parse(sessionStorage.getItem(USER)||localStorage.getItem(USER)||'null')}catch{return null}})();const base=()=>window.VA_CONFIG?.apiBaseURL||'https://v-academy-backend-5x3s.onrender.com';const msg=(t,err=false)=>{const e=$('#passwordMessage');e.textContent=t;e.style.color=err?'#b84d5a':'#3988ad'};if(user){$('#accountFullName').textContent=[user.first_name,user.last_name].filter(Boolean).join(' ')||user.name||'—';$('#accountUsername').textContent=user.username||'—';$('#accountRole').textContent=user.role==='owner'?'مدیر اصلی':user.role==='admin'?'مدیر':user.role==='instructor'?'مدرس':'دانش‌آموز'}else{$('#accountFullName').textContent='برای مشاهدهٔ حساب وارد شو';$('#accountUsername').textContent='—';$('#accountRole').textContent='—'}$('#passwordForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget),cur=String(f.get('current_password')),next=String(f.get('new_password')),again=String(f.get('confirm_password'));if(next.length<12||next!==again){msg('گذرواژهٔ جدید باید دست‌کم ۱۲ نویسه باشد و هر دو مقدار یکسان باشند.',true);return}try{const r=await fetch(base()+'/api/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${sessionStorage.getItem(TOKEN)}`,'X-VA-Device-ID':localStorage.getItem('va.device.id.v8')||''},body:JSON.stringify({current_password:cur,new_password:next})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'تغییر گذرواژه انجام نشد.');e.currentTarget.reset();msg('گذرواژه با موفقیت تغییر کرد.')}catch(err){msg(err.message,true)}});
let emailChallenge=null;
const emailMsg=(t,err=false)=>{const e=$('#emailMessage');e.textContent=t;e.style.color=err?'#b84d5a':'#3988ad'};
$('#emailForm').addEventListener('submit',async e=>{
 e.preventDefault();const email=String(new FormData(e.currentTarget).get('email')).trim();
 try{
  const r=await fetch(base()+'/api/auth/email/start',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${sessionStorage.getItem(TOKEN)}`,'X-VA-Device-ID':localStorage.getItem('va.device.id.v8')||''},body:JSON.stringify({email})});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'ارسال کد انجام نشد.');
  emailChallenge=d.challenge_id;$('#emailVerifyForm').hidden=false;emailMsg(`کد تأیید به ${d.masked_email||'ایمیل شما'} ارسال شد.`);
 }catch(err){emailMsg(err.message,true)}
});
$('#emailVerifyForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!emailChallenge)return;
 try{
  const code=String(new FormData(e.currentTarget).get('code')).trim();
  const r=await fetch(base()+'/api/auth/email/verify',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${sessionStorage.getItem(TOKEN)}`,'X-VA-Device-ID':localStorage.getItem('va.device.id.v8')||''},body:JSON.stringify({challenge_id:emailChallenge,code})});
  const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'تأیید ایمیل انجام نشد.');
  emailChallenge=null;$('#emailForm').hidden=true;$('#emailVerifyForm').hidden=true;emailMsg(`ایمیل ${d.email} با موفقیت تأیید شد.`);
 }catch(err){emailMsg(err.message,true)}
});
$('#accountLogout').addEventListener('click',async()=>{try{await fetch(base()+'/api/auth/logout',{method:'POST',headers:{Authorization:`Bearer ${sessionStorage.getItem(TOKEN)}`,'X-VA-Device-ID':localStorage.getItem('va.device.id.v8')||''}})}catch{}sessionStorage.removeItem(TOKEN);sessionStorage.removeItem(USER);localStorage.removeItem('va.auth.trusted.v1');localStorage.removeItem(USER);location.href='signup.html'});})();