(() => {
  'use strict';
  const cfg=window.VA_CONFIG||{};
  const BASE=String(cfg.apiBaseURL||'https://vacadmiv1srvrr.onrender.com').replace(/\/$/,'');
  const PATH=cfg.apiPath||'/';
  async function call(action,fields={}){
    const url=BASE+(PATH.startsWith('/')?PATH:'/'+PATH);
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
    let data={};try{data=await response.json()}catch{}
    if(!response.ok||data.status==='error'||data.error)throw new Error(data.error||data.message||`خطای سرور (${response.status})`);
    return data;
  }
  window.VAApi={base:BASE,call};
})();
