(() => {
  'use strict';
  const TOKEN='va.auth.token.v8', USER='va.auth.user.v8';
  const DEVICE='va.device.id.v8', TRUSTED='va.auth.trusted.v1';
  const base=String(window.VA_CONFIG?.apiBaseURL||'').replace(/\/$/,'');
  const storeSession=data=>{
    if(!data?.token||!data?.user) throw new Error('AUTH_RESPONSE_INCOMPLETE');
    sessionStorage.setItem(TOKEN,data.token);
    sessionStorage.setItem(USER,JSON.stringify(data.user));
    localStorage.setItem(USER,JSON.stringify(data.user));
    if(data.trusted_token) localStorage.setItem(TRUSTED,data.trusted_token);
  };
  function showTemporaryWarning(message){
    document.documentElement.dataset.authenticated='pending';
    let bar=document.getElementById('va-auth-temporary-warning');
    if(!bar){bar=document.createElement('div');bar.id='va-auth-temporary-warning';bar.setAttribute('role','status');bar.textContent=message;Object.assign(bar.style,{position:'fixed',zIndex:'99999',insetInline:'12px',bottom:'12px',maxWidth:'720px',marginInline:'auto',padding:'12px 16px',borderRadius:'14px',background:'#fff7e8',border:'1px solid #f0cf91',color:'#7b4d0a',boxShadow:'0 8px 28px rgba(20,40,60,.12)',font:'600 13px/1.8 system-ui,sans-serif'});document.body.append(bar);}
  }
  async function restoreTrustedSession(){
    const trusted=localStorage.getItem(TRUSTED)||'',device=localStorage.getItem(DEVICE)||'';
    if(!trusted||!device||!base) return {ok:false,invalid:false,temporary:false};
    let response;
    try{response=await fetch(base+'/api/auth/device/restore',{method:'POST',headers:{'Content-Type':'application/json','X-VA-Device-ID':device},body:JSON.stringify({device_id:device,trusted_token:trusted})});}
    catch(_){return {ok:false,invalid:false,temporary:true};}
    if(response.status===400||response.status===401){return {ok:false,invalid:true,temporary:false};}
    if(!response.ok)return {ok:false,invalid:false,temporary:true,status:response.status};
    try{const data=await response.json();storeSession(data);return {ok:true};}
    catch(_){return {ok:false,invalid:false,temporary:true};}
  }
  async function validateSession(){
    if(!base){location.replace('signup.html');return {ok:false,reason:'config'};}
    let token=sessionStorage.getItem(TOKEN)||'';
    if(!token){
      const restored=await restoreTrustedSession();
      if(!restored.ok){
        if(restored.temporary){showTemporaryWarning('اتصال سرور موقتاً برقرار نیست؛ اطلاعات ورود این دستگاه حفظ شده است.');return {ok:false,reason:'temporary'};}
        if(restored.invalid)localStorage.removeItem(TRUSTED);
        location.replace('signup.html');return {ok:false,reason:'unauthenticated'};
      }
      token=sessionStorage.getItem(TOKEN)||'';
    }
    const device=localStorage.getItem(DEVICE)||'';
    let response;
    try{response=await fetch(base+'/api/me',{headers:{Authorization:`Bearer ${token}`,'X-VA-Device-ID':device}});}
    catch(_){showTemporaryWarning('اتصال به سرور موقتاً قطع شده؛ نشست ورود شما پاک نشده است. صفحه را پس از چند لحظه تازه‌سازی کن.');return {ok:false,reason:'temporary'};}
    if(response.status===401){
      sessionStorage.removeItem(TOKEN);sessionStorage.removeItem(USER);
      const restored=await restoreTrustedSession();
      if(restored.ok){
        try{response=await fetch(base+'/api/me',{headers:{Authorization:`Bearer ${sessionStorage.getItem(TOKEN)||''}`,'X-VA-Device-ID':device}});}
        catch(_){showTemporaryWarning('سرور هنگام تمدید نشست پاسخ نداد؛ اطلاعات دستگاه حفظ شده است.');return {ok:false,reason:'temporary'};}
      }else if(restored.temporary){showTemporaryWarning('تمدید نشست فعلاً ممکن نیست؛ اطلاعات ورود حفظ شده است.');return {ok:false,reason:'temporary'};}
    }
    if(response.status===401){sessionStorage.removeItem(TOKEN);sessionStorage.removeItem(USER);localStorage.removeItem(TRUSTED);location.replace('signup.html');return {ok:false,reason:'invalid'};}
    if(!response.ok){showTemporaryWarning(`سرور موقتاً پاسخ مناسب نداد (HTTP ${response.status})؛ نشست شما پاک نشده است.`);return {ok:false,reason:'temporary'};}
    try{const data=await response.json();if(!data?.user)throw new Error('invalid user payload');storeSession({...data,token:sessionStorage.getItem(TOKEN)});document.documentElement.dataset.authenticated='true';return {ok:true,user:data.user};}
    catch(_){showTemporaryWarning('پاسخ سرور کامل نبود؛ نشست شما حفظ شد.');return {ok:false,reason:'temporary'};}
  }
  window.VA_AUTH_READY=validateSession();
})();
