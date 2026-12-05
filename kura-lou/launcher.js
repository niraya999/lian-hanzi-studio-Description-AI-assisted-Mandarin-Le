(()=>{'use strict';
const root=document.getElementById('lhsKuraLauncher'),nav=document.getElementById('studioTabs');
if(!root)return;
const toggle=root.querySelector('#lhsKuraToggle'),panel=root.querySelector('#lhsKuraPanel'),closeButton=root.querySelector('#lhsKuraClose'),avatar=root.querySelector('#lhsKuraExpand');
const live=root.dataset.chatMode==='qwen',log=root.querySelector('.kuraLog'),form=root.querySelector('form'),field=form.querySelector('input'),send=form.querySelector('button'),badge=root.querySelector('.kuraTag'),scope=root.querySelector('.kuraHint');
const portraits=[...root.querySelectorAll('.kuraPortrait')],labels={standby:'Standby',thinking:'Thinking…',answered:'Answered'};
const animations={wag:[14,82],thinking:[12,91],answered:[11,84],cheer:[11,88]};
const reduce=matchMedia('(prefers-reduced-motion: reduce)'),images=new Map();
let state='standby',request=null,lastReply='',seq=0,raf=0,tapped=false,lastTap='';
function url(name){return './kura-lou/poses/'+name+'.webp?v=4';}
function load(name){
 if(!images.has(name)){
  const img=new Image();img.src=url(name);
  images.set(name,img.decode().catch(e=>{images.delete(name);throw e;}));
 }
 return images.get(name);
}
function clear(){
 cancelAnimationFrame(raf);raf=0;
 delete root.dataset.avatarClip;delete root.dataset.avatarFrame;
 for(const el of portraits){delete el.dataset.animated;el.style.backgroundImage='';}
}
async function play(name,{loop=false,manual=false}={}){
 const token=++seq;clear();
 if(!name||!animations[name]||(!manual&&reduce.matches))return;
 try{await load(name);}catch{return;}
 if(token!==seq)return;
 const [frames,ms]=animations[name];
 for(const el of portraits){el.style.backgroundImage='url("'+url(name)+'")';el.dataset.animated='yes';}
 root.dataset.avatarClip=name;let from=null,prev=-1;
 function tick(now){
  if(token!==seq)return;
  if(from===null)from=now;
  let i=Math.floor((now-from)/ms);
  if(i>=frames&&!loop){
   clear();if(state==='thinking'&&request)play('thinking',{loop:true});
   return;
  }
  i=i%frames;
  if(i!==prev){
   const x=(i%4)*100/3,y=Math.floor(i/4)*100/3;
   for(const el of portraits)el.style.backgroundPosition=x+'% '+y+'%';
   root.dataset.avatarFrame=String(i);prev=i;
  }
  raf=requestAnimationFrame(tick);
 }
 tick(performance.now());
}
function tapMotion(){
 const choices=['wag','answered','cheer'].filter(s=>s!==lastTap);
 const name=tapped?choices[Math.floor(Math.random()*choices.length)]:'wag';
 tapped=true;lastTap=name;play(name,{manual:true});
}
function setState(name){
 if(!Object.hasOwn(labels,name))return;
 state=name;badge.textContent=labels[name];
 play(name==='standby'?null:name,{loop:name==='thinking'});
}
function measure(){
 const height=nav?.getBoundingClientRect().height||66,v=window.visualViewport;
 const keyboard=v?Math.max(0,window.innerHeight-v.height-v.offsetTop):0;
 root.style.setProperty('--kura-nav-h',Math.round(height)+'px');
 root.style.setProperty('--kura-keyboard',Math.round(keyboard)+'px');
}
function bubble(value,isUser=false){
 const p=document.createElement('p');p.className='kuraBubble'+(isUser?' isUser':'');p.append(document.createTextNode(value));
 const t=document.createElement('time'),now=new Date();t.dateTime=now.toISOString();t.textContent=new Intl.DateTimeFormat(undefined,{hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
 p.append(t);log.append(p);log.scrollTop=log.scrollHeight;
}
function open(){
 if(!panel.hidden)return;
 panel.hidden=false;toggle.setAttribute('aria-expanded','true');log.replaceChildren();lastReply='';
 bubble(live?'你好！ Mau latihan Mandarin?':'Hai, saya Kura Lou. Chat AI belum tersambung.');
 field.disabled=send.disabled=!live;
 scope.textContent=live?'Mandarin practice · Qwen':'Ketuk avatar untuk melihat reaksinya.';
 setState('standby');closeButton.focus();
}
function close(){
 if(panel.hidden)return;
 const old=request;request=null;old?.abort();setState('standby');
 panel.hidden=true;toggle.setAttribute('aria-expanded','false');log.replaceChildren();field.value='';toggle.focus();
}
form.addEventListener('submit',async e=>{
 e.preventDefault();const raw=field.value.trim();if(!live||request||!raw)return;
 const active=new AbortController();request=active;const timer=setTimeout(()=>active.abort(),58000);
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
toggle.addEventListener('click',()=>{open();tapMotion();});
avatar.addEventListener('click',tapMotion);
closeButton.addEventListener('click',close);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();}});
if(nav&&window.ResizeObserver)new ResizeObserver(measure).observe(nav);
window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);measure();
})();
