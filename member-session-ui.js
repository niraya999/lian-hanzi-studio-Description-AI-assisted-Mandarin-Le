(() => {
  'use strict';
  const base='/api/member-session';
  const onReady=()=>{
    const panel=document.getElementById('lhsRememberPanel');
    const remember=document.getElementById('lhsRememberDevice');
    const legacy=document.getElementById('lhsWelcomeGoogle');
    const button=document.getElementById('lhsRememberGoogle');
    const signOut=document.getElementById('lhsEndMemberSession');
    const message=document.getElementById('lhsWelcomeStatus');
    const workspaceStatus=document.getElementById('lhsMemberSessionStatus');
    let expires=0, expiryTimer, pending, epoch=0, refreshing;
    const pilotLink=new URLSearchParams(location.search).get('memberPilot')==='1';
    let selected=false;
    const active=()=>expires>Date.now()/1000;
    function sync(expiresAt=0){
      const previous=expires;
      expires=Number.isSafeInteger(expiresAt)?expiresAt:0;
      clearTimeout(expiryTimer);
      if(active()) expiryTimer=setTimeout(()=>refresh(),Math.max(0,Math.min(2147483000,expires*1000-Date.now())));
      signOut.hidden=!active();
      if(previous!==expires) document.dispatchEvent(new Event('lhs:member-session-changed'));
    }
    async function api(path='',data,signal){
      const r=await fetch(base+path,{...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{}),signal,credentials:'same-origin',cache:'no-store',redirect:'error'});
      if(!r.ok || !/^application\/json\b/i.test(r.headers.get('Content-Type')||'')) throw new Error('Session unavailable');
      return r.json();
    }
    // Android TV WebViews may support AbortController but not AbortSignal.timeout.
    async function apiWithTimeout(path,data,ms){
      const controller=typeof AbortController==='function'?new AbortController():null;
      const timer=controller?setTimeout(()=>controller.abort(),ms):null;
      try{return await api(path,data,controller?.signal);}
      finally{if(timer!==null) clearTimeout(timer);}
    }
    function refresh(){
      if(refreshing) return refreshing;
      const revision=epoch;
      refreshing=apiWithTimeout('',{},5000).then(data=>{
        if(revision!==epoch) return;
        panel.hidden=data.ready!==true || !pilotLink;
        if(panel.hidden && selected) useLegacy();
        sync(data.authenticated===true?data.expires:0);
      }).catch(()=>{if(revision===epoch){sync();panel.hidden=true;useLegacy();}})
        .finally(()=>{refreshing=null;});
      return refreshing;
    }
    function useLegacy(){
      pending?.abort(); pending=null;
      selected=false;remember.setAttribute('aria-pressed','false');
      button.replaceChildren();
      legacy.hidden=false;
    }
    async function enable(){
      if(!selected){useLegacy();return;}
      pending?.abort();
      const preparation=new AbortController();pending=preparation;
      legacy.hidden=true;
      message.textContent='Loading secure Google sign-in…';
      try{
        const data=await api('/challenge',{},AbortSignal.any([preparation.signal,AbortSignal.timeout(6000)]));
        if(pending!==preparation || !selected) return;
        if(!window.google?.accounts?.id) throw new Error('Google is not ready');
        google.accounts.id.initialize({client_id:data.clientId,nonce:data.nonce,auto_select:false,callback:async outcome=>{
          if(pending!==preparation || !selected || typeof outcome.credential!=='string') return;
          ++epoch;
          message.textContent='Signing in…';
          try{
            const result=await api('/login',{credential:outcome.credential,remember:true},AbortSignal.timeout(10000));
            if(result.authenticated!==true) throw new Error('Not authenticated');
            sync(result.expires);
            useLegacy();
          }catch{useLegacy();message.textContent='Remembered sign-in wasn’t completed. Use regular sign-in or try again.';}
        }});
        button.replaceChildren();
        google.accounts.id.renderButton(button,{type:'icon',shape:'circle',theme:'outline',size:'large'});
        message.textContent='';
      }catch(error){if(preparation.signal.aborted) return;useLegacy();message.textContent='Remembered sign-in is unavailable. Use regular sign-in.';}
    }
    signOut.addEventListener('click',async()=>{
      signOut.disabled=true;
      workspaceStatus.textContent='';
      ++epoch;
      try{
        await apiWithTimeout('/logout',{},8000);
        window.google?.accounts?.id?.disableAutoSelect();
        useLegacy();sync();
        document.dispatchEvent(new Event('lhs:member-signout'));
      }catch{
        workspaceStatus.textContent='Could not end the remembered session. Check the connection and try again.';
      }finally{signOut.disabled=false;}
    });
    remember.addEventListener('click',()=>{
      selected=!selected;remember.setAttribute('aria-pressed',String(selected));enable();
    });
    window.lhsMemberSession=Object.freeze({active});
    function onReturn(){if(!document.hidden && location.hash==='#member') refresh();}
    window.addEventListener('hashchange',onReturn);
    window.addEventListener('pageshow',onReturn);
    window.addEventListener('focus',onReturn);
    document.addEventListener('visibilitychange',onReturn);
    onReturn();
  };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',onReady,{once:true});
  else onReady();
})();
