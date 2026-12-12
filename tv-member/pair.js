(() => {
  'use strict';
  const get=id=>document.getElementById(id), s=get('status');
  const params=new URLSearchParams(location.search);
  const incoming=params.get('pair');
  const base='/api/member-session/tv/';
  let active=null, poll=null, revision=0, busy=false;
  async function fetchWithin(url, options, ms) {
    const controller=typeof AbortController==='function'?new AbortController():null;
    const timer=controller?setTimeout(()=>controller.abort(),ms):null;
    try { return await fetch(url,controller?{...options,signal:controller.signal}:options); }
    finally { if(timer!==null)clearTimeout(timer); }
  }
  const post=async (route,data={})=>{
    const r=await fetchWithin(base+route,{method:'POST',credentials:'same-origin',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(data)},8000);
    return {ok:r.ok,status:r.status,data:await r.json()};
  };
  function reset(text=''){
    ++revision;clearTimeout(poll);active=null;
    get('ticket').hidden=true;get('qr').removeAttribute('src');get('code').textContent='';
    get('start').hidden=false;get('start').disabled=false;
    s.textContent=text;
  }
  function member(){location.replace('../?tvMember=1#member');}
  async function claim(id,version,until){
    if(active!==id||version!==revision)return;
    if(performance.now()>=until){reset('This QR code expired. Start again.');return;}
    try{
      const r=await post('claim',{id});
      if(active!==id||version!==revision)return;
      if(r.data.authenticated===true){member();return;}
      if(r.status===401||r.status===404){reset('This QR code is no longer valid. Start again.');return;}
      s.textContent=r.status===202?'Waiting for approval on your phone…':'Could not check yet. Retrying…';
    }catch{if(version!==revision)return;s.textContent='Connection interrupted. Retrying…';}
    poll=setTimeout(()=>claim(id,version,until),3500);
  }
  get('start').addEventListener('click',async()=>{
    if(active||busy)return;
    busy=true;get('start').disabled=true;
    try{
      const p=await post('start');
      if(!p.ok)throw Error('not ready');
      const id=p.data.id;
      const uri=new URL(location.pathname,location.origin);
      uri.searchParams.set('pair',id);
      const qr=qrcode(0,'M');qr.addData(uri.href);qr.make();
      get('qr').src=qr.createDataURL(6,24);
      get('code').textContent=p.data.code;
      get('start').hidden=true;get('ticket').hidden=false;
      active=id;get('cancel').focus();
      claim(id,++revision,performance.now()+300000);
    }catch{reset('TV pairing is not available yet, or the connection failed.');}
    finally{busy=false;}
  });
  get('cancel').addEventListener('click',async()=>{
    if(!active)return;
    const id=active;
    ++revision;clearTimeout(poll);
    get('cancel').disabled=true;
    try{await post('cancel',{id});}
    catch{/* The server expires an unreachable challenge in 5 minutes. */}
    finally{reset('QR closed. Start again to show a new one.');get('cancel').disabled=false;get('start').focus();}
  });
  let gis;
  function googleReady(){
    if(window.google?.accounts?.id)return Promise.resolve();
    return gis||(gis=new Promise((yes,no)=>{
      const script=document.createElement('script');
      script.src='https://accounts.google.com/gsi/client';
      script.onload=yes;script.onerror=()=>{gis=null;no(Error('Google unavailable'));};
      document.head.append(script);
    }));
  }
  get('check').addEventListener('click',async()=>{
    const code=get('match').value.trim();
    if(!/^\d{6}$/.test(code)){s.textContent='Enter all six digits from your TV.';return;}
    const btn=get('check');btn.disabled=true;
    try{
      const r=await post('challenge',{id:incoming,code});
      if(!r.ok){s.textContent='Code did not match or the QR expired.';btn.disabled=false;return;}
      await googleReady();
      google.accounts.id.initialize({client_id:r.data.clientId,nonce:r.data.nonce,auto_select:false,callback:async result=>{
        try{
          const a=await post('approve',{id:incoming,credential:result.credential,confirm:true});
          if(!a.ok){s.textContent=a.status===403?'This account is not allowed in the TV pilot.':'Approval failed or expired. Try again.';btn.disabled=false;get('google').hidden=true;return;}
          get('google').hidden=true;btn.hidden=true;get('match').disabled=true;
          get('approved').hidden=false;s.textContent='';
        }catch{btn.disabled=false;get('google').hidden=true;s.textContent='Connection failed. Try again.';}
      }});
      const g=get('google');g.hidden=false;g.replaceChildren();
      google.accounts.id.renderButton(g,{type:'standard',text:'continue_with',theme:'outline',size:'large'});
      s.textContent='Continue with Google to approve the TV you just verified.';
    }catch{s.textContent='Could not start Google sign-in. Try again.';btn.disabled=false;}
  });
  if(incoming){
    if(/^[a-f0-9]{32}$/.test(incoming))get('approver').hidden=false;
    else s.textContent='This QR link is not valid.';
  }else{
    get('viewer').hidden=false;
    (async()=>{
      try{
        const r=await post('status');
        if(r.data.paired===true){member();return;}
        if(!r.ok){get('start').disabled=true;s.textContent='TV sign-in is not enabled.';return;}
        get('start').focus();
      }catch{get('start').disabled=true;s.textContent='LHS TV could not reach the sign-in service.';}
    })();
  }
})();
