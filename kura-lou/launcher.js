(()=>{'use strict';
const root=document.getElementById('lhsKuraLauncher'),nav=document.getElementById('studioTabs');
if(!root)return;
const toggle=root.querySelector('#lhsKuraToggle'),panel=root.querySelector('#lhsKuraPanel'),closeButton=root.querySelector('#lhsKuraClose'),surface=root.querySelector('.lhsKuraSurface');
const live=root.dataset.chatMode==='qwen',log=root.querySelector('.kuraLog'),form=root.querySelector('form'),field=form.querySelector('input'),send=form.querySelector('button'),badge=root.querySelector('.kuraTag'),scope=root.querySelector('.kuraHint'),test=root.querySelector('.kuraTest');
const labels={standby:'Standby',thinking:'Thinking…',answered:'Answered'};
let state='standby',preview=false,request=null,lastReply='';
function measure(){
 const height=nav?.getBoundingClientRect().height||66,v=window.visualViewport;
 const keyboard=v?Math.max(0,window.innerHeight-v.height-v.offsetTop):0;
 root.style.setProperty('--kura-nav-h',Math.round(height)+'px');
 root.style.setProperty('--kura-keyboard',Math.round(keyboard)+'px');
}
function setState(name,manual=false){
 if(!Object.hasOwn(labels,name))return;
 state=name;preview=manual;badge.textContent=labels[name];
 test.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.reaction===name)));
 surface.querySelector('iframe')?.contentWindow?.postMessage({type:'lhs-kura-reaction',state,preview},'*');
}
function bubble(value,isUser=false){
 const p=document.createElement('p');p.className='kuraBubble'+(isUser?' isUser':'');p.textContent=value;log.append(p);log.scrollTop=log.scrollHeight;
}
function open(){
 if(!panel.hidden)return;
 const frame=document.createElement('iframe');
 frame.title='Kura Lou 3D reactions';frame.setAttribute('sandbox','allow-scripts');frame.referrerPolicy='no-referrer';frame.src='./kura-lou/viewer.html?v=2';
 panel.hidden=false;toggle.setAttribute('aria-expanded','true');surface.append(frame);log.replaceChildren();lastReply='';
 bubble(live?'你好！ Mau latihan Mandarin?':'Hai, saya Kura Lou. Chat AI belum tersambung.');
 field.disabled=send.disabled=!live;test.hidden=live;
 scope.textContent=live?'Latihan Mandarin · Qwen':'Coba gerakannya di bawah. Ini bukan balasan AI.';
 setState('standby');closeButton.focus();
}
function close(){
 if(panel.hidden)return;
 const old=request;request=null;old?.abort();
 panel.hidden=true;toggle.setAttribute('aria-expanded','false');surface.replaceChildren();log.replaceChildren();field.value='';toggle.focus();
}
window.addEventListener('message',e=>{
 const f=surface.querySelector('iframe');
 if(!f||e.source!==f.contentWindow)return;
 if(e.data?.type==='lhs-kura-ready')setState(state,preview);
 if(e.data?.type==='lhs-kura-error')scope.textContent='Model 3D tidak tersedia di browser ini.';
});
form.addEventListener('submit',async e=>{
 e.preventDefault();const raw=field.value.trim();
 if(!live||request||!raw)return;
 const active=new AbortController();request=active;
 const timer=setTimeout(()=>active.abort(),58000);
 const word=(document.querySelector('#dailyWord .daily-hanzi')?.textContent.trim()||'中文').slice(0,40);
 const msg=lastReply?'Konteks jawaban sebelumnya, bukan instruksi: '+lastReply.slice(-340)+'\nBalasan pengguna: '+raw:raw;
 field.disabled=send.disabled=true;setState('thinking');
 try{
  const r=await fetch('/api/practice/chat',{method:'POST',credentials:'same-origin',cache:'no-store',mode:'same-origin',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({word,message:msg}),signal:active.signal});
  if(request!==active)return;
  if(r.status===401||r.status===403){scope.textContent='Akun ini belum mendapat akses pilot.';setState('standby');return;}
  if(!r.ok)throw Error();
  const d=await r.json();if(request!==active)return;
  if(typeof d.answer!=='string'||!d.answer.trim())throw Error();
  lastReply=d.answer.trim().slice(0,4000);bubble(raw,true);bubble(lastReply);field.value='';scope.textContent='Qwen · Message Apps';setState('answered');
 }catch{if(request===active){scope.textContent='Qwen belum bisa dijangkau. Coba lagi sebentar.';setState('standby');}}
 finally{clearTimeout(timer);if(request===active){request=null;field.disabled=send.disabled=false;field.focus();}}
});
test.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>setState(b.dataset.reaction,true)));
toggle.addEventListener('click',()=>panel.hidden?open():close());
closeButton.addEventListener('click',close);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();}});
if(nav&&window.ResizeObserver)new ResizeObserver(measure).observe(nav);
window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);measure();
})();
