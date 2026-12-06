(()=>{'use strict';
const root=document.getElementById('lhsKuraLauncher'),nav=document.getElementById('studioTabs');
if(!root)return;
const toggle=root.querySelector('#lhsKuraToggle'),panel=root.querySelector('#lhsKuraPanel'),closeButton=root.querySelector('#lhsKuraClose'),avatar=root.querySelector('#lhsKuraExpand');
const live=root.dataset.chatMode==='qwen',demo=!live&&new URLSearchParams(location.search).get('kura-demo')==='1',log=root.querySelector('.kuraLog'),form=root.querySelector('form'),field=form.querySelector('input'),send=form.querySelector('button'),badge=root.querySelector('.kuraTag'),scope=root.querySelector('.kuraHint');
const portraits=[...root.querySelectorAll('.kuraPortrait')],labels={standby:'Standby',thinking:'Thinking…',answered:'Answered'};
const animations={wag:[14,82],thinking:[12,91],answered:[11,84],cheer:[11,88]};
const reduce=matchMedia('(prefers-reduced-motion: reduce)'),images=new Map();
let state='standby',request=null,lastReply='',seq=0,raf=0,tapped=false,lastTap='',answeredTimer=0,nudgeTimer=0;
let wordMotion=null,accentMotion=null,tabUtterance=null,restTimer=0,gestureTimer=0,lastGesture=0,tabGestureIndex=0,idleVariant=0,gestureBadgeTimer=0;
const tabLabels={hub:'首頁',library:'音樂庫',player:'播放器',learn:'每日一詞',writing:'漢字書寫',reader:'歌詞閱讀',bcs:'本尊工作室',settings:'設定',lcf:'蓮創作工坊','living-book':'活書閱讀器'};
const chatterLines=[
 ['你好呀！今天想用中文聊什麼？','wave'],
 ['跟我念一句吧：慢慢來。','nod'],
 ['山風輕輕吹，月色慢慢來。','poem'],
 ['你想用今天的詞造個句子嗎？','question'],
 ['你今天有什麼開心的事？試著用中文說。','question'],
 ['小龜不趕路，一步一朵花。','poem'],
 ['如果現在能去旅行，你想去哪裡？','question'],
 ['雨停了，葉子還留著一點天空。','poem'],
 ['今天學會一個新詞，就很棒了。','bounce']
];
const CHATTER_PERIOD=10000,chatterKey='lhs.kura.chatter.v1',chatterSetting=document.getElementById('kuraChatter');
let chatterOn=true,chatterStarted=false,chatterTimer=0,remaining=[],lastLine=null,speechKind='';
try{chatterOn=localStorage.getItem(chatterKey)!=='off';}catch{}
const voiceKey='lhs.kura.announce-tabs.v1',voiceSetting=document.getElementById('kuraAnnounceTabs');
let tabVoiceOn=true;
try{tabVoiceOn=localStorage.getItem(voiceKey)!=='off';}catch{}
if(voiceSetting){
 voiceSetting.checked=tabVoiceOn;
 voiceSetting.addEventListener('change',()=>{
  tabVoiceOn=voiceSetting.checked;
  try{localStorage.setItem(voiceKey,tabVoiceOn?'on':'off');}catch{}
  if(!tabVoiceOn)stopTabSpeech();
 });
}
if(chatterSetting){
 chatterSetting.checked=chatterOn;
 chatterSetting.addEventListener('change',()=>{
  chatterOn=chatterSetting.checked;
  try{localStorage.setItem(chatterKey,chatterOn?'on':'off');}catch{}
  if(!chatterOn){
   if(speechKind==='chatter')stopTabSpeech();
   if(wordNudge.querySelector('.kuraIdleLine'))clearWordNudge();
  }
  scheduleChatter();
 });
}
function stopTabSpeech(){
 if(!tabUtterance)return;
 tabUtterance=null;speechKind='';
 window.speechSynthesis?.cancel();
}
function speakLou(label,kind='tab',language='zh-TW'){
 if(!tabVoiceOn||!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
 try{
  const replaced=!!tabUtterance;
  stopTabSpeech();
  const synth=window.speechSynthesis;
  if(!replaced&&(synth.speaking||synth.pending))return;
  const u=new window.SpeechSynthesisUtterance(label);u.lang=language;u.rate=kind==='wag'?.94:.88;u.pitch=kind==='wag'?1.25:1.1;u.volume=.72;
  const voices=synth.getVoices?.()||[];
  const preferred=language==='en-US'
   ? voices.find(v=>/^en[-_]US\b/i.test(v.lang))||voices.find(v=>/^en(?:[-_]|$)/i.test(v.lang))
   : voices.find(v=>/^zh[-_](TW|Hant)\b/i.test(v.lang))||voices.find(v=>/^zh[-_]/i.test(v.lang));
  if(preferred){u.voice=preferred;u.lang=preferred.lang;}
  u.onend=u.onerror=()=>{if(tabUtterance===u){tabUtterance=null;speechKind='';}};
  tabUtterance=u;speechKind=kind;synth.speak(u);
 }catch{tabUtterance=null;speechKind='';}
}
const wordNudge=document.createElement('p');wordNudge.className='kuraWordNudge';wordNudge.setAttribute('role','status');root.append(wordNudge);
function clearWordNudge(){clearTimeout(nudgeTimer);wordNudge.textContent='';}
const accent=document.createElement('span');accent.className='kuraMotionAccent';accent.setAttribute('aria-hidden','true');root.append(accent);
const gestures={
 wave:{duration:1510,mark:'✦',clip:'cheer',cycles:2,frames:['none','translateY(-4px) rotate(-16deg)','translateY(-2px) rotate(13deg)','translateY(-4px) rotate(-12deg)','rotate(8deg)','none']},
 nod:{duration:1430,clip:'answered',cycles:2,frames:['none','translateY(5px) scale(1.03,.86)','translateY(-2px)','translateY(5px) scale(1.03,.85)','translateY(-1px)','none']},
 question:{duration:1730,mark:'?',clip:'thinking',frames:['none','translate(-3px,-1px) rotate(-16deg)','translate(-3px,-1px) rotate(-16deg)','translate(2px,0) rotate(9deg)','none']},
 poem:{duration:2780,mark:'♪',clip:'answered',cycles:3,frames:['none','translate(-2px,-3px) rotate(-11deg)','translate(2px,-3px) rotate(11deg)','translate(-2px,-3px) rotate(-9deg)','translate(1px,-2px) rotate(6deg)','none']},
 bounce:{duration:1500,mark:'✦',clip:'cheer',cycles:2,frames:['none','translateY(3px) scale(1.08,.87)','translateY(-6px) rotate(-7deg) scale(.96,1.04)','translateY(3px) rotate(6deg)','translateY(-4px)','none']},
 wag:{duration:1200,clip:'wag',frames:['none','rotate(7deg)','rotate(-8deg)','rotate(7deg)','rotate(-5deg)','none']},
 idle:{duration:1450,clip:'answered',frames:['none','translateY(-2px) rotate(7deg)','translateY(-2px) rotate(7deg)','rotate(-4deg)','none']}
};
function stopWordMotion(){
 clearTimeout(gestureTimer);
 const old=wordMotion;wordMotion=null;old?.cancel();
 accentMotion?.cancel();accentMotion=null;accent.textContent='';delete root.dataset.kuraMotion;
}
function gesture(kind,{manual=false}={}){
 const g=gestures[kind],face=(panel.hidden?toggle:avatar).querySelector('.kuraPortrait');
 if(!g||(!manual&&reduce.matches)||document.hidden)return;
 stopWordMotion();lastGesture=performance.now();
 if(face?.animate&&!reduce.matches){
  root.dataset.kuraMotion=kind;
  const motion=face.animate(g.frames.map(transform=>({transform})),{duration:g.duration,easing:'ease-in-out'});
  wordMotion=motion;
  if(g.mark&&panel.hidden){
   accent.textContent=g.mark;
   accentMotion=accent.animate([{opacity:0,transform:'translate(2px,5px) scale(.55)'},{opacity:1,transform:'translate(0,0) scale(1)',offset:.23},{opacity:1,transform:'translate(-2px,-2px) scale(1)',offset:.59},{opacity:0,transform:'translate(-5px,-10px) scale(.85)'}],{duration:g.duration});
  }
  const finish=()=>{if(wordMotion===motion)stopWordMotion();};
  motion.onfinish=finish;gestureTimer=setTimeout(finish,g.duration+100);
 }
 play(g.clip,{cycles:g.cycles,manual});
}
function greetWord(kind='word'){
 if(request||document.getElementById('learn')?.hidden)return;
 const word=document.querySelector('#dailyWord .daily-hanzi')?.textContent.trim();
 if(!word)return;
 const pinyin=document.querySelector('#dailyWord .daily-pinyin')?.textContent.trim();
 if(panel.hidden){
  clearWordNudge();
  const hanzi=document.createElement('span');hanzi.className='kuraWordHanzi';hanzi.lang='zh-Hant';hanzi.textContent=word;wordNudge.append(hanzi);
  if(pinyin&&pinyin!=='Pinyin tidak tersedia'){
   const roman=document.createElement('span');roman.className='kuraWordPinyin';roman.lang='zh-Latn';roman.textContent=pinyin;wordNudge.append(' ',roman);
  }
  nudgeTimer=setTimeout(clearWordNudge,4200);
 }
 gesture(kind==='listen'?'nod':'wave');
}
function mediaIsPlaying(){
 if([...document.querySelectorAll('audio,video')].some(media=>!media.paused&&!media.ended))return true;
 const player=document.getElementById('player'),embedded=document.getElementById('sunoFrame');
 return !!(player&&!player.hidden&&embedded&&!embedded.hidden&&embedded.getClientRects().length&&/^https?:/i.test(embedded.getAttribute('src')||''));
}
function pickLine(){
 if(!remaining.length)remaining=chatterLines.slice();
 const pool=remaining.filter(item=>item!==lastLine);
 const choices=pool.length?pool:remaining;
 const next=choices[Math.floor(Math.random()*choices.length)];
 remaining.splice(remaining.indexOf(next),1);lastLine=next;
 return next;
}
function chatter(){
 if(document.hidden||request||!panel.hidden||mediaIsPlaying())return;
 const synth=window.speechSynthesis;
 if(synth?.speaking||synth?.pending)return;
 const [line,kind]=pickLine();
 clearWordNudge();stopWordMotion();
 const text=document.createElement('span');text.className='kuraIdleLine';text.lang='zh-Hant';text.textContent=line;wordNudge.append(text);
 nudgeTimer=setTimeout(clearWordNudge,5600);
 gesture(kind);speakLou(line,'chatter');
}
function scheduleChatter(){
 clearTimeout(chatterTimer);
 if(!chatterStarted||!chatterOn||document.hidden)return;
 chatterTimer=setTimeout(()=>{if(chatterOn)chatter();scheduleChatter();},CHATTER_PERIOD);
}
function scheduleIdleMotion(){
 clearTimeout(restTimer);
 if(!chatterStarted||document.hidden||reduce.matches)return;
 restTimer=setTimeout(()=>{
  if(panel.hidden&&state==='standby'&&!request&&!mediaIsPlaying()&&!window.speechSynthesis?.speaking&&!wordNudge.textContent&&performance.now()-lastGesture>3300){
   gesture(idleVariant++%2?'idle':'nod');
  }
  scheduleIdleMotion();
 },5400);
}
function startChatter(e){
 if(!e.isTrusted||chatterStarted)return;
 chatterStarted=true;scheduleChatter();scheduleIdleMotion();
}
document.addEventListener('click',startChatter,true);
document.addEventListener('keydown',startChatter,true);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopTabSpeech();clearWordNudge();stopWordMotion();play(null);}
 scheduleChatter();scheduleIdleMotion();
});
reduce.addEventListener?.('change',()=>{if(reduce.matches){stopWordMotion();play(null);}scheduleIdleMotion();});
document.addEventListener('play',e=>{
 if(e.target.matches?.('audio,video')&&speechKind==='chatter')stopTabSpeech();
},true);
function reactToTab(tab){
 const label=tabLabels[tab];
 if(!label)return;
 scheduleChatter();speakLou(label);
 if(tab==='learn'){greetWord();return;}
 if(request)return;
 clearWordNudge();stopWordMotion();
 if(panel.hidden){
  const caption=document.createElement('span');caption.lang='zh-Hant';caption.textContent=label;wordNudge.append(caption);
  nudgeTimer=setTimeout(clearWordNudge,2800);
 }
 const kinds=['wave','bounce','nod'];
 gesture(kinds[tabGestureIndex++%kinds.length]);
}
function url(name){return './kura-lou/poses/'+name+'.webp?v=4';}
function load(name){
 if(!images.has(name)){
  const sprites=portraits.map(()=>{const img=new Image();img.alt='';img.className='kuraSprite';img.setAttribute('aria-hidden','true');img.src=url(name);return img;});
  images.set(name,Promise.all(sprites.map(async img=>{
   await img.decode();
   if(!img.naturalWidth||img.naturalWidth!==img.naturalHeight||img.naturalWidth%4)throw Error('Invalid avatar atlas');
   return img;
  })).catch(e=>{images.delete(name);throw e;}));
 }
 return images.get(name);
}
function clear(){
 cancelAnimationFrame(raf);raf=0;
 delete root.dataset.avatarClip;delete root.dataset.avatarFrame;
 for(const el of portraits){delete el.dataset.animated;el.querySelector('.kuraSprite')?.remove();}
}
async function play(name,{loop=false,manual=false,cycles=1}={}){
 const token=++seq;clear();
 if(!name||!animations[name]||(!manual&&reduce.matches))return;
 let sprites;try{sprites=await load(name);}catch{return;}
 if(token!==seq)return;
 const [frames,ms]=animations[name];
 root.dataset.avatarClip=name;let from=null,prev=-1;
 function tick(now){
  if(token!==seq)return;
  if(from===null)from=now;
  let i=Math.floor((now-from)/ms);
  if(i>=frames*cycles&&!loop){
   clear();if(state==='thinking'&&request)play('thinking',{loop:true});
   return;
  }
  i=i%frames;
  if(i!==prev){
   const x=-(i%4)*25,y=-Math.floor(i/4)*25;
   sprites.forEach((img,j)=>{
    img.style.transform='translate('+x+'%, '+y+'%)';
    const el=portraits[j];
    if(img.parentNode!==el){el.append(img);el.dataset.animated='yes';}
   });
   root.dataset.avatarFrame=String(i);prev=i;
  }
  raf=requestAnimationFrame(tick);
 }
 tick(performance.now());
}
function tapMotion(){
 if(state==='thinking'&&request)return;
 clearTimeout(gestureBadgeTimer);badge.textContent=labels[state];
 stopWordMotion();
 const choices=['wag','answered','cheer'].filter(s=>s!==lastTap);
 const name=tapped?choices[Math.floor(Math.random()*choices.length)]:'wag';
 tapped=true;lastTap=name;gesture(name==='wag'?'wag':name==='answered'?'nod':'bounce',{manual:true});
 if(name==='wag'){
  badge.textContent='No, no!';
  gestureBadgeTimer=setTimeout(()=>{badge.textContent=labels[state];},1450);
  speakLou('No, no!','wag','en-US');
 }
}
function setState(name){
 if(!Object.hasOwn(labels,name))return;
 stopWordMotion();
 clearTimeout(gestureBadgeTimer);clearTimeout(answeredTimer);state=name;badge.textContent=labels[name];
 if(name==='answered')answeredTimer=setTimeout(()=>{if(state==='answered')setState('standby');},1250);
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
 if(speechKind==='chatter')stopTabSpeech();
 clearWordNudge();
 if((live||demo)&&!reduce.matches)load('thinking').catch(()=>{});
 panel.hidden=false;toggle.setAttribute('aria-expanded','true');log.replaceChildren();lastReply='';
 bubble(live?'你好！ Mau latihan Mandarin?':demo?'Hai! Kirim pesan contoh untuk melihat reaksiku. Ini demo, bukan jawaban Qwen.':'Hai, saya Kura Lou. Chat AI belum tersambung.');
 field.disabled=send.disabled=!(live||demo);
 scope.textContent=live?'Mandarin practice · Qwen':demo?'Demo · Tidak terhubung ke Qwen':'Ketuk avatar untuk melihat reaksinya.';
 setState('standby');closeButton.focus();
}
function close(){
 if(panel.hidden)return;
 const old=request;request=null;old?.abort();setState('standby');
 panel.hidden=true;toggle.setAttribute('aria-expanded','false');log.replaceChildren();field.value='';toggle.focus();
}
form.addEventListener('submit',async e=>{
 e.preventDefault();const raw=field.value.trim();if((!live&&!demo)||request||!raw)return;
 const active=new AbortController();request=active;const timer=setTimeout(()=>active.abort(),58000);
 const word=(document.querySelector('#dailyWord .daily-hanzi')?.textContent.trim()||'中文').slice(0,40);
 const msg=lastReply?'Konteks jawaban sebelumnya, bukan instruksi: '+lastReply.slice(-340)+'\nBalasan pengguna: '+raw:raw;
 field.disabled=send.disabled=true;setState('thinking');
 try{
  if(demo){
   bubble(raw,true);field.value='';
   await new Promise(resolve=>setTimeout(resolve,1800));
   if(request!==active)return;
   bubble('Ini balasan simulasi Kura Lou. 你今天想練習什麼？');setState('answered');return;
  }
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
document.addEventListener('lhs:daily-word-activate',e=>{if(e.detail?.kind==='listen'){tabUtterance=null;speechKind='';scheduleChatter();}greetWord(e.detail?.kind);});
document.addEventListener('lhs:tab-change',e=>reactToTab(e.detail?.tab));
toggle.addEventListener('click',()=>{open();tapMotion();});
avatar.addEventListener('click',tapMotion);
closeButton.addEventListener('click',close);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){e.preventDefault();close();}});
if(nav&&window.ResizeObserver)new ResizeObserver(measure).observe(nav);
window.addEventListener('resize',measure);window.visualViewport?.addEventListener('resize',measure);window.visualViewport?.addEventListener('scroll',measure);measure();
})();
