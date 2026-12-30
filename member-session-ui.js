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
    let driveBridge=null, driveBridgeController=null, signingOut=false, bridgeIssue='';
    // Exchange only the already connected owner's Drive token for a short member session.
    async function ensureDriveMember(){
      if(active())return true;
      if(signingOut||!window.lhsDriveBroker?.connected?.()){bridgeIssue='';return false;}
      if(driveBridge)return driveBridge;
      bridgeIssue='';
      const revision=epoch,controller=new AbortController();driveBridgeController=controller;
      const timer=setTimeout(()=>controller.abort(),20000);
      driveBridge=(async()=>{
        try{
          const {token}=await window.lhsDriveBroker.getAccessToken();
          if(!token||revision!==epoch||signingOut)return false;
          const r=await fetch(base+'/drive-login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
          if(!/^application\/json\b/i.test(r.headers.get('Content-Type')||'')){bridgeIssue='unavailable';return false;}
          const data=await r.json();
          if(!r.ok){
            // Only fixed, non-sensitive categories may reach the UI.
            if(r.status===403&&data.error==='NOT_ALLOWED'&&['CLIENT','SCOPE'].includes(data.reason)){
              bridgeIssue=data.reason==='CLIENT'?'client':'scope';return false;
            }
            bridgeIssue=({'401:SIGN_IN':'sign-in','403:MEMBER_NOT_ENROLLED':'enrollment',
              '403:NOT_ALLOWED':'not-allowed','503:GOOGLE_UNAVAILABLE':'unavailable'})[r.status+':'+data.error]||'unavailable';
            return false;
          }
          if(revision!==epoch||signingOut||data.authenticated!==true||!Number.isSafeInteger(data.expires)||data.expires<=Date.now()/1000)return false;
          sync(data.expires);return true;
        }catch{bridgeIssue='unavailable';return false;}
        finally{clearTimeout(timer);if(driveBridgeController===controller)driveBridgeController=null;driveBridge=null;}
      })();
      return driveBridge;
    }
    window.addEventListener('lhs-drive-connected',()=>{if(location.hash==='#member')void ensureDriveMember();});
    async function eduverseNavigate(e){
      if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
      const nav=e.currentTarget,url=nav.href,external=nav.target==='_blank';
      e.preventDefault();
      const popup=external?window.open('about:blank','_blank'):null;if(popup)popup.opener=null;
      const revision=epoch;
      workspaceStatus.textContent='Connecting member session…';
      try{
        await refresh();
        if(revision!==epoch||signingOut)throw new Error('Session changed');
        if(!active()){
          if(!await ensureDriveMember())throw new Error('Session unavailable');
          // Verify the browser retained the session cookie after the exchange.
          await refresh();
        }
        if(revision!==epoch||signingOut||!active())throw new Error('Session unavailable');
        workspaceStatus.textContent='';
        if(window.lhsOpenEduverseWorkspace){if(popup&&!popup.closed)popup.close();window.lhsOpenEduverseWorkspace();}
        else if(external){
          if(popup&&!popup.closed)popup.location.replace(url);
          else workspaceStatus.textContent='Member connected. Open Eduverse again.';
        }else location.assign(url);
      }catch{
        if(popup&&!popup.closed)popup.close();
        const messages={
          'sign-in':'Google session was not accepted. Check the authorized account.',
          'enrollment':'The member account is not enrolled for this staging session.',
          'not-allowed':'The account or OAuth grant was not accepted by the member service.',
          'client':'The Google OAuth client does not match the member service.',
          'scope':'The Google Drive read-only permission was not accepted.',
          'unavailable':'The member service could not verify the Google connection.'
        };
        workspaceStatus.textContent=messages[bridgeIssue]||'Member session could not be verified. Check the authorized account and try again.';
      }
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
    function purgePrivateShellCache(){
      navigator.serviceWorker?.controller?.postMessage({type:'LHS_PURGE_PRIVATE_CACHE'});
      globalThis.caches?.delete('lhs-bcs-thumbnails-v1').catch(()=>{});
    }
    document.addEventListener('lhs:member-signout',purgePrivateShellCache);
    window.addEventListener('lhs-drive-disconnected',purgePrivateShellCache);
    window.addEventListener('lhs-drive-session-required',purgePrivateShellCache);
    window.addEventListener('lhs-drive-connected',purgePrivateShellCache);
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
      selected=!selected;remember.setAttribute('aria-pressed',String(selected));enable();
    });
    window.lhsMemberSession=Object.freeze({active});
    // Keep cross-tab member logout; Eduverse content belongs only on its secured page.
    const d1Channel=typeof BroadcastChannel==='function'?new BroadcastChannel('lhs-member-session'):null;
    d1Channel?.addEventListener('message',e=>{if(e.data==='logout'){++epoch;driveBridgeController?.abort();useLegacy();sync();document.dispatchEvent(new Event('lhs:member-signout'));}});
    document.addEventListener('lhs:d1-local-logout',()=>{d1Channel?.postMessage('logout');});
    function onReturn(){
      if(document.hidden)return;
      if(location.hash==='#member')refresh().then(async()=>{if(!active())await ensureDriveMember();});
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
