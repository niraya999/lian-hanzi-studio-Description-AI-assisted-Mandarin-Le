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
    const apkEndpoint='/api/member-session/tv/download';
    let prepared='', pending=false, releaseTimer=0, downloadRevision=0;
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    function message(text){
      status.textContent=text;status.hidden=!text;
    }
    function release(){
      ++downloadRevision; pending=false;
      if(releaseTimer)clearTimeout(releaseTimer);
      if(prepared)URL.revokeObjectURL(prepared);
      prepared='';download.href=apkEndpoint;
    }
    download.addEventListener('click',async event=>{
      if(prepared)return; // A second, real button press starts the local file download.
      if(typeof URL.createObjectURL!=='function'||!('download' in download))return;
      event.preventDefault();
      if(pending)return;
      pending=true;const current=++downloadRevision;
      message('Preparing the APK…');
      try{
        const response=await fetchWithin(apkEndpoint,{method:'GET',cache:'no-store',credentials:'same-origin'},12000);
        if(current!==downloadRevision)return;
        if(response.status===401||response.status===403){message('The download could not use this TV session. Return to Member Area and check the QR sign-in.');return;}
        if(!response.ok){message('LHS could not provide the APK right now (HTTP '+response.status+').');return;}
        if(!/^application\/vnd\.android\.package-archive(?:;|$)/i.test(response.headers.get('Content-Type')||'')){message('LHS did not return an Android APK.');return;}
        const file=await response.blob();
        if(current!==downloadRevision)return;
        if(!file.size||file.size>5*1024*1024){message('The APK file returned by LHS is invalid.');return;}
        prepared=URL.createObjectURL(file);download.href=prepared;
        const filename=(response.headers.get('Content-Disposition')||'').match(/filename="([A-Za-z0-9._-]+\.apk)"/i);
        download.download=filename?filename[1]:'LHS-TV-Member-Pilot.apk';
        message('APK ready. Press the download icon again to save it.');
        releaseTimer=setTimeout(()=>{release();message('Press the download icon to prepare the APK again.');},60000);
      }catch{if(current===downloadRevision)message('The TV browser could not load the APK. Check the connection and retry.');}
      finally{if(current===downloadRevision)pending=false;}
    });
    window.addEventListener('pagehide',release);
    let seq=0;
    async function refresh(){
      const current=++seq;
      release();
      login.hidden=true;download.hidden=true;message('');
      if(location.hash!=='#member')return;
      if(!pilot&&!window.lhsMemberSession?.active())return;
      try{
        const res=await fetchWithin('/api/member-session/tv/status',{method:'POST',cache:'no-store',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'},5000);
        if(!res.ok||current!==seq)return;
        const r=await res.json();if(current!==seq)return;
        login.hidden=!(pilot&&r.ready&&!r.paired);
        download.hidden=!(r.paired&&r.download);
        if(r.paired&&!r.download)message('Android TV APK is not available yet.');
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
