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
    let selected=false,unifiedReady=false,driveLinked=false,unifiedStarting=false;
    const tvMode=new URLSearchParams(location.search).get('tvMember')==='1';
    const didFailUnified=new URLSearchParams(location.search).get('driveAuth')==='failed';
    const unifiedDriveReady=()=>unifiedReady&&!tvMode&&!didFailUnified;
    let driveBridge=null, driveBridgeController=null, signingOut=false;
    // Exchange only the already connected owner's Drive token for a short member session.
    async function ensureDriveMember(){
      if(active())return true;
      if(signingOut||!window.lhsDriveBroker?.connected?.())return false;
      if(driveBridge)return driveBridge;
      const revision=epoch,controller=new AbortController();driveBridgeController=controller;
      const timer=setTimeout(()=>controller.abort(),20000);
      driveBridge=(async()=>{
        try{
          const {token}=await window.lhsDriveBroker.getAccessToken();
          if(!token||revision!==epoch||signingOut)return false;
          const r=await fetch(base+'/drive-login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
          if(!r.ok||!/^application\/json\b/i.test(r.headers.get('Content-Type')||''))return false;
          const data=await r.json();
          if(revision!==epoch||signingOut||data.authenticated!==true||!Number.isSafeInteger(data.expires)||data.expires<=Date.now()/1000)return false;
          sync(data.expires);return true;
        }catch{return false;}
        finally{clearTimeout(timer);if(driveBridgeController===controller)driveBridgeController=null;driveBridge=null;}
      })();
      return driveBridge;
    }
    window.addEventListener('lhs-drive-connected',()=>{if(location.hash==='#member')void ensureDriveMember();});
    function eduverseNavigate(e){
      if(active()||!window.lhsDriveBroker?.connected?.()||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const nav=e.currentTarget,url=nav.href,external=nav.target==='_blank';e.preventDefault();
      const popup=external?window.open('about:blank','_blank'):null;if(popup)popup.opener=null;
      workspaceStatus.textContent='Connecting member session…';
      ensureDriveMember().then(ok=>{
        workspaceStatus.textContent=ok?'':'Eduverse member session requires the authorized Google account.';
        if(popup&&!popup.closed)popup.location.replace(url);
        else if(!external)location.assign(url);
        else if(ok)workspaceStatus.textContent='Member connected. Open Eduverse again.';
      });
    }
    document.getElementById('openEduverse')?.addEventListener('click',eduverseNavigate);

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
    // A Google authorization code establishes both the existing member session and
    // a renewable read-only Drive grant. Never store a refresh token client side.
    async function beginDriveLogin(){
      if(!unifiedDriveReady()||unifiedStarting)return false;
      unifiedStarting=true;legacy.disabled=true;
      try{
        const data=await apiWithTimeout('/oauth/start',{remember:!!selected},10000);
        const u=new URL(data.url);
        if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth')throw Error('Invalid authorization destination');
        location.assign(u.href);return true;
      }catch{
        (active()?workspaceStatus:message).textContent='Google connection could not start. Please try again.';
        return false;
      }finally{unifiedStarting=false;legacy.disabled=false;}
    }
    function refresh(){
      if(refreshing) return refreshing;
      const revision=epoch;
      refreshing=apiWithTimeout('',{},5000).then(data=>{
        if(revision!==epoch) return;
        unifiedReady=data.unifiedDrive===true;
        driveLinked=data.driveLinked===true;
        panel.hidden=data.ready!==true || (!pilotLink&&!unifiedDriveReady());
        if(panel.hidden && selected) useLegacy();
        sync(data.authenticated===true?data.expires:0);
        if(unifiedDriveReady()&&active()&&driveLinked)void window.lhsDriveBroker?.restoreUnified?.();
        if(didFailUnified){(active()?workspaceStatus:message).textContent='Google did not complete the combined login. You may use regular sign-in.';}

      }).catch(()=>{if(revision===epoch){unifiedReady=false;driveLinked=false;sync();panel.hidden=true;useLegacy();}})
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
      ++epoch;signingOut=true;
      try{
        if(driveBridge)await driveBridge.catch(()=>false);
        await apiWithTimeout('/logout',{},8000);
        window.google?.accounts?.id?.disableAutoSelect();
        useLegacy();sync();
        document.dispatchEvent(new Event('lhs:member-signout'));
        document.dispatchEvent(new Event('lhs:d1-local-logout'));
      }catch{
        workspaceStatus.textContent='Could not end the remembered session. Check the connection and try again.';
      }finally{signOut.disabled=false;signingOut=false;}
    });
    remember.addEventListener('click',()=>{
      selected=!selected;remember.setAttribute('aria-pressed',String(selected));if(unifiedDriveReady()){legacy.hidden=false;button.replaceChildren();}else enable();
    });
    window.lhsMemberSession=Object.freeze({active,unifiedDriveReady,beginDriveLogin});
    // Only a current standard owner session can display the Eduverse entry here.
    let d1Card, d1Epoch=0, d1Request;
    const d1Channel=typeof BroadcastChannel==='function'?new BroadcastChannel('lhs-member-session'):null;
    d1Channel?.addEventListener('message',e=>{if(e.data==='logout'){++epoch;driveBridgeController?.abort();useLegacy();sync();document.dispatchEvent(new Event('lhs:member-signout'));}});
    document.addEventListener('lhs:d1-local-logout',()=>{d1Channel?.postMessage('logout');});
    function clearD1(){
      ++d1Epoch;d1Request?.abort();d1Request=null;d1Card?.remove();d1Card=null;
    }
    async function showD1(){
      clearD1();if(!active()||location.hash!=='#member')return;
      const anchor=document.getElementById('hub')?.querySelector('.hub-heading');if(!anchor)return;
      const version=d1Epoch,controller=new AbortController();d1Request=controller;
      const timeout=setTimeout(()=>controller.abort(),5000);
      try{
        const response=await fetch('/api/eduverse-d1/teacher',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'list'}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
        if(!response.ok||!/^application\/json\b/i.test(response.headers.get('Content-Type')||''))return;
        const data=await response.json();
        if(version!==d1Epoch||!active()||location.hash!=='#member'||data.storage!=='D1'||!Array.isArray(data.students))return;
        d1Card=document.createElement('section');d1Card.setAttribute('aria-label','Eduverse Students & Progress');
        d1Card.style.cssText='margin:12px 0 18px;padding:14px;border:1px solid #9d8052;border-radius:12px;background:rgba(125,99,55,.12);';
        const h=document.createElement('h3');h.textContent='Lian Eduverse';
        const note=document.createElement('p');note.textContent='Students · Current Grade · Progress · D1';
        const link=document.createElement('a');link.href='./eduverse/';link.textContent='Open Eduverse';link.style.cssText='display:inline-block;margin-top:.5rem;color:#dcc18b;font-weight:700;';
        link.addEventListener('click',()=>{const nav=document.getElementById('openEduverse');if(nav?.target==='_blank'){link.target='_blank';link.rel='noopener';}});
        d1Card.append(h,note,link);anchor.insertAdjacentElement('afterend',d1Card);
      }catch{/* The secured Eduverse page remains the primary entry. */}
      finally{clearTimeout(timeout);if(d1Request===controller)d1Request=null;}
    }
    document.addEventListener('lhs:member-session-changed',showD1);
    function onReturn(){
      if(document.hidden)return;
      if(location.hash==='#member')refresh().then(async()=>{if(!active())await ensureDriveMember();if(active()&&!d1Request)showD1();});
      else clearD1();
    }
    window.addEventListener('hashchange',onReturn);
    window.addEventListener('pageshow',onReturn);
    window.addEventListener('focus',onReturn);
    document.addEventListener('visibilitychange',onReturn);
    onReturn();
  };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',onReady,{once:true});
  else onReady();
})();
