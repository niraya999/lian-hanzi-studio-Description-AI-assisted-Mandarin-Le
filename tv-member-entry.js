(() => {
  'use strict';
  const pilot=new URLSearchParams(location.search).get('tvMember')==='1'||/Android TV|GoogleTV|Smart-TV| AFT[A-Z]/i.test(navigator.userAgent);
  async function fetchWithin(url, options, ms) {
    const controller=typeof AbortController==='function'?new AbortController():null;
    const timer=controller?setTimeout(()=>controller.abort(),ms):null;
    try { return await fetch(url,controller?{...options,signal:controller.signal}:options); }
    finally { if(timer!==null)clearTimeout(timer); }
  }
  function setup(){
    const login=document.getElementById('lhsTvPair');
    const download=document.getElementById('lhsTvInstall');
    const status=document.getElementById('lhsTvInstallStatus');
    let seq=0;
    async function refresh(){
      const current=++seq;
      login.hidden=true;download.hidden=true;status.hidden=true;
      if(location.hash!=='#member')return;
      if(!pilot&&!window.lhsMemberSession?.active())return;
      try{
        const res=await fetchWithin('/api/member-session/tv/status',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'},5000);
        if(!res.ok||current!==seq)return;
        const r=await res.json();if(current!==seq)return;
        login.hidden=!(pilot&&r.ready&&!r.paired);
        download.hidden=!(r.paired&&r.download);
        status.hidden=!(r.paired&&!r.download);
      }catch{/* The existing login and Settings remain usable. */}
    }
    window.addEventListener('hashchange',refresh);
    window.addEventListener('pageshow',refresh);
    document.addEventListener('lhs:member-session-changed',refresh);
    document.addEventListener('lhs:member-signout',refresh);
    refresh();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
})();
