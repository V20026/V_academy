(()=>{'use strict';
 const $=s=>document.querySelector(s), TOKEN='va.auth.token.v8', USER='va.auth.user.v8', DEVICE='va.device.id.v8', TRUSTED='va.auth.trusted.v1';
 const makeId=()=>{try{return crypto.randomUUID()}catch{return Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join('')}};
 let device=localStorage.getItem(DEVICE);if(!device){device=makeId();localStorage.setItem(DEVICE,device)}
 const base=String(window.VA_CONFIG?.apiBaseURL||'').replace(/\/$/,'');
 let pending=null, previousTab='login';
 function msg(text,type=''){const el=$('#authMessage');el.textContent=text;el.className=`auth-message ${type}`}
 function switchTab(mode){const login=mode==='login';previousTab=mode;$('#loginForm').hidden=!login;$('#registerForm').hidden=login;$('#otpForm').hidden=true;$('#loginTab').classList.toggle('active',login);$('#registerTab').classList.toggle('active',!login);$('#loginTab').setAttribute('aria-selected',String(login));$('#registerTab').setAttribute('aria-selected',String(!login));pending=null;msg('')}
 $('#loginTab').addEventListener('click',()=>switchTab('login'));$('#registerTab').addEventListener('click',()=>switchTab('register'));
 async function request(path,payload){if(!base)throw new Error('سرویس ورود موقتاً در دسترس نیست.');const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','X-VA-Device-ID':device},body:JSON.stringify(payload)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'درخواست انجام نشد. لطفاً دوباره تلاش کنید.');return d}
 function enter(data){if(data.trusted_token)localStorage.setItem(TRUSTED,data.trusted_token);if(data.token)sessionStorage.setItem(TOKEN,data.token);sessionStorage.setItem(USER,JSON.stringify(data.user));localStorage.setItem(USER,JSON.stringify(data.user));location.href=(data.user.role==='owner'||data.user.role==='admin')?'admin.html':'home.html'}
 function ensureOtpForm(){let form=$('#otpForm');if(form)return form;const host=$('.auth-content')||document.querySelector('main')||document.body;form=document.createElement('form');form.id='otpForm';form.className='auth-form';form.innerHTML='<label>کد تأیید ایمیل<input name="code" inputmode="numeric" pattern="[0-9]{6}" minlength="6" maxlength="6" required autocomplete="one-time-code" dir="ltr" placeholder="000000"></label><button class="auth-primary" type="submit">تأیید و ادامه <span>←</span></button><button id="otpBack" class="auth-secondary" type="button">بازگشت</button><p class="auth-fixed-note">کد امنیتی ارسال‌شده به ایمیل را وارد کنید.</p>';const message=$('#authMessage');if(message&&message.parentNode===host)host.insertBefore(form,message);else host.appendChild(form);form.hidden=true;return form}
 function showOtp(type,data){pending={type,challenge_id:data.challenge_id};const form=ensureOtpForm();$('#loginForm').hidden=true;$('#registerForm').hidden=true;form.hidden=false;const codeInput=form.querySelector('[name="code"]');if(codeInput){codeInput.value='';codeInput.focus()}msg(`کد تأیید به ${data.masked_email||'ایمیل ثبت‌شده شما'} ارسال شد.`)}

 // 👇 FIX: فرم رو قبل از await در متغیر می‌گیریم
 $('#loginForm').addEventListener('submit', async e => {
   e.preventDefault();
   const form = e.currentTarget;
   const f = new FormData(form);
   const b = form.querySelector('button');
   b.disabled = true;
   msg('در حال بررسی اطلاعات…');
   try {
     const d = await request('/api/auth/login', {
       username: String(f.get('username')).trim(),
       email: String(f.get('email')).trim(),
       password: String(f.get('password')),
       device_id: device
     });
     if (d.requires_email_verification) showOtp('login', d);
     else enter(d);
   } catch(err) {
     msg(err.message, 'error');
   } finally {
     b.disabled = false;
     try { form.elements.password.value = ''; } catch(_) {}
   }
 });

 // 👇 FIX: همین‌جا هم فرم رو قبل از await می‌گیریم
 $('#registerForm').addEventListener('submit', async e => {
   e.preventDefault();
   const form = e.currentTarget;
   const f = new FormData(form);
   const password = String(f.get('password'));
   const confirm = String(f.get('confirm_password'));
   if (password !== confirm) { msg('رمز عبور و تکرار آن یکسان نیستند.', 'error'); return; }
   const b = form.querySelector('button');
   b.disabled = true;
   msg('در حال ارسال کد تأیید…');
   try {
     const d = await request('/api/auth/register/start', {
       email: String(f.get('email')).trim(),
       username: String(f.get('username')).trim(),
       password,
       device_id: device
     });
     showOtp('register', d);
     try {
       form.elements.password.value = '';
       form.elements.confirm_password.value = '';
     } catch(_) {}
   } catch(err) {
     msg(err.message, 'error');
   } finally {
     b.disabled = false;
   }
 });

 const otpForm = ensureOtpForm();
 otpForm.addEventListener('submit', async e => {
   e.preventDefault();
   if (!pending) return;
   const form = e.currentTarget;
   const b = form.querySelector('button[type="submit"]');
   if (b) b.disabled = true;
   try {
     const code = String(new FormData(form).get('code') || '').trim();
     if (!/^[0-9]{6}$/.test(code)) throw new Error('کد تأیید باید ۶ رقم باشد.');
     const path = pending.type === 'register' ? '/api/auth/register/verify' : '/api/auth/login/verify';
     const d = await request(path, { challenge_id: pending.challenge_id, code });
     enter(d);
   } catch(err) {
     msg(err.message, 'error');
   } finally {
     if (b) b.disabled = false;
   }
 });
 document.addEventListener('click', e => { if (e.target && e.target.id === 'otpBack') switchTab(previousTab) });
})();
