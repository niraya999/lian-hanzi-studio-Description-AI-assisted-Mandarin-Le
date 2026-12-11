(() => {
  'use strict';
  const canvas=document.getElementById('inkHeroRain');
  const hero=canvas?.closest('.ink-hero');
  const toggle=document.getElementById('inkRainToggle');
  const title=document.getElementById('lhsPublicTitle');
  const art=document.getElementById('inkWindScene');
  const ctx=canvas?.getContext('2d');
  if(!hero||!ctx||!toggle||!title||!('IntersectionObserver' in window)||!('ResizeObserver' in window))return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!motion.matches, inView=false, frame=0, previous=0, nextDrip=0, width=0, height=0;
  let rain=[], glass=[], drips=[], edges=[];
  const rand=(a,b)=>a+Math.random()*(b-a);
  function drop(initial=false){
    return {x:rand(-12,width+160),y:initial?rand(0,height):rand(-height*.38,-20),v:rand(130,330),l:rand(10,33),a:rand(.08,.26)};
  }
  function bead(initial=false){
    const x=Math.random()<.22?rand(11,width*.15):rand(width*.72,width-9);
    return {x,y:initial?rand(16,height-16):rand(5,height*.5),r:rand(1.5,4.2),delay:rand(.1,3.7),v:rand(18,59),life:0};
  }
  function layout(){
    const box=hero.getBoundingClientRect();
    width=box.width;height=box.height;
    if(width<1||height<1)return;
    if(art){
      const artScale=Math.max(width/1440,height/800),vw=width/artScale,vh=height/artScale;
      const pct=getComputedStyle(hero).backgroundPosition.split(/\s+/).map(v=>parseFloat(v)/100);
      const x=(1440-vw)*(Number.isFinite(pct[0])?pct[0]:.5),y=(800-vh)*(Number.isFinite(pct[1])?pct[1]:.5);
      art.setAttribute('viewBox',[x,y,vw,vh].map(n=>n.toFixed(3)).join(' '));
      art.removeAttribute('hidden');
    }
    const scale=Math.min(devicePixelRatio||1,1.5,Math.sqrt(1750000/(width*height)));
    canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
    ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
    rain=Array.from({length:Math.round(Math.min(104,Math.max(36,width*height/13500)))},()=>drop(true));
    glass=Array.from({length:width<560?8:17},()=>bead(true));
    drips=[];edges=[];
    const walker=document.createTreeWalker(title,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    for(let node=walker.nextNode();node;node=walker.nextNode()){
      const size=parseFloat(getComputedStyle(node.parentElement).fontSize)||44;
      for(let i=0;i<node.length;i++){
        if(!/[\p{L}]/u.test(node.data[i]))continue;
        range.setStart(node,i);range.setEnd(node,i+1);
        const glyph=range.getBoundingClientRect();
        if(glyph.width>1&&glyph.height>1)edges.push({x:glyph.left-box.left+glyph.width*(/[iltr]/i.test(node.data[i])?.42:.60),y:glyph.top-box.top+glyph.height/2+size*.29});
      }
    }
  }
  function stroke(x,y,dx,dy,alpha,weight=1){
    ctx.strokeStyle='rgba(255,235,196,'+alpha+')';ctx.lineWidth=weight;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.stroke();
  }
  function water(x,y,r,alpha){
    ctx.fillStyle='rgba(235,228,201,'+alpha*.17+')';
    ctx.strokeStyle='rgba(27,21,15,'+alpha*.53+')';ctx.lineWidth=.8;
    ctx.beginPath();ctx.ellipse(x,y,r,r*1.35,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    stroke(x-r*.62,y-r*.58,r*.9,-r*.34,alpha,.9);
  }
  function animate(now){
    frame=0;
    const dt=previous?Math.min((now-previous)/1000,.035):.016;previous=now;
    ctx.clearRect(0,0,width,height);
    for(let i=0;i<rain.length;i++){
      const d=rain[i];d.y+=d.v*dt;d.x-=d.v*.21*dt;
      if(d.y-d.l>height||d.x<-50){rain[i]=drop();continue;}
      const localX=d.x/width;
      const textSide=width<620?.63:.38+Math.max(0,Math.min(1,(localX-.30)/.45))*.62;
      stroke(d.x,d.y,d.l*.21,-d.l,d.a*textSide);
    }
    for(let i=0;i<glass.length;i++){
      const g=glass[i];g.life+=dt;
      if(g.life>g.delay){g.y+=g.v*dt;g.x+=dt*2.6;}
      if(g.y>height+16||g.life>9){glass[i]=bead();continue;}
      const opacity=Math.min(.43,g.life*.7,(9-g.life)*.22);
      if(g.life>g.delay)stroke(g.x,g.y,-.7,-Math.min(42,(g.life-g.delay)*19),opacity*.47,g.r*.68);
      water(g.x,g.y,g.r,opacity);
    }
    nextDrip-=dt;
    if(nextDrip<=0&&edges.length){
      const at=edges[Math.floor(Math.random()*edges.length)];
      drips.push({x:at.x,y:at.y,age:0,hang:rand(.37,.73),r:rand(1.15,2.65)});
      nextDrip=rand(.20,.46);
    }
    drips=drips.filter(d=>d.age<1.55);
    for(const d of drips){
      d.age+=dt;
      const fly=Math.max(0,d.age-d.hang),y=d.y+fly*fly*155;
      const opacity=Math.min(.72,d.age*3,(1.55-d.age)*1.6);
      if(fly>0)stroke(d.x-fly*6,y,.7,-Math.min(15,5+fly*14),opacity*.5);
      water(d.x-fly*6,y,d.r,opacity);
    }
    frame=requestAnimationFrame(animate);
  }
  function sync(){
    const visible=playing&&inView&&!document.hidden&&document.documentElement.dataset.lhsView==='public'&&width>0&&height>0;
    canvas.dataset.running=String(visible);
    const name=playing?'Pause rain':'Play rain';
    toggle.setAttribute('aria-label',name);toggle.title=name;
    toggle.querySelector('[data-pause]').toggleAttribute('hidden',!playing);
    toggle.querySelector('[data-play]').toggleAttribute('hidden',playing);
    if(visible&&!frame){previous=0;frame=requestAnimationFrame(animate);}
    if(!visible){if(frame)cancelAnimationFrame(frame);frame=0;ctx.clearRect(0,0,width,height);}
  }
  toggle.addEventListener('click',()=>{playing=!playing;sync();});
  motion.addEventListener('change',()=>{playing=!motion.matches;sync();});
  new ResizeObserver(()=>{layout();sync();}).observe(hero);
  new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;sync();}).observe(hero);
  document.addEventListener('visibilitychange',sync);
  document.addEventListener('lhs:view-change',sync);
  document.fonts?.ready.then(()=>{layout();sync();});
  toggle.hidden=false;layout();sync();
})();

(() => {
  const home=document.getElementById('lhsPublic');
  if(!home)return;
  const sections=[...home.querySelectorAll('.ink-chapter')];
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  let queued=0;
  function paint(){
    queued=0;
    if(home.hidden||document.hidden||motion.matches)return;
    const height=window.innerHeight||1,limit=innerWidth<620?15:26;
    for(const section of sections){
      const box=section.getBoundingClientRect();
      if(box.bottom<0||box.top>height)continue;
      const progress=Math.max(-1,Math.min(1,((box.top+box.height/2)-height/2)/(height*.68)));
      section.style.setProperty('--chapter-shift',(progress*limit).toFixed(2)+'px');
      section.style.setProperty('--detail-shift',(-progress*(limit*.25)).toFixed(2)+'px');
    }
  }
  function schedule(){
    if(!queued&&!motion.matches&&!home.hidden&&!document.hidden)queued=requestAnimationFrame(paint);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule,{passive:true});
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('lhs:view-change',schedule);
  motion.addEventListener('change',()=>{
    if(motion.matches){
      sections.forEach(s=>{s.style.removeProperty('--chapter-shift');s.style.removeProperty('--detail-shift');});
      if(queued){cancelAnimationFrame(queued);queued=0;}
    }else schedule();
  });
  schedule();
})();

(() => {
  const home=document.getElementById('lhsPublic');
  if(!home||!('IntersectionObserver' in window))return;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const chapters=[...home.querySelectorAll('.ink-chapter')];
  let watcher;
  function arm(){
    watcher?.disconnect();
    if(motion.matches){chapters.forEach(s=>delete s.dataset.reveal);return;}
    watcher=new IntersectionObserver(entries=>{
      for(const {isIntersecting,target} of entries){
        if(!isIntersecting||home.hidden)continue;
        target.dataset.reveal='shown';
        watcher.unobserve(target);
      }
    },{rootMargin:'0px 0px -8% 0px'});
    for(const chapter of chapters){
      if(chapter.dataset.reveal==='shown')continue;
      const top=chapter.getBoundingClientRect().top;
      if(!home.hidden&&top<innerHeight*.90)chapter.dataset.reveal='shown';
      else{chapter.dataset.reveal='pending';watcher.observe(chapter);}
    }
  }
  motion.addEventListener('change',arm);
  arm();
})();

(() => {
  const home=document.getElementById('lhsPublic');
  const shelf=document.getElementById('living-book');
  if(!home||!shelf||!('IntersectionObserver' in window))return;
  const cards=[...shelf.querySelectorAll('.ink-book')];
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  let pending=0, observer;
  const revealed=new WeakSet();
  function move(){
    pending=0;
    if(home.hidden||document.hidden||preference.matches)return;
    const viewport=innerHeight||1, strength=innerWidth>=800?42:29;
    for(const card of cards){
      const box=card.getBoundingClientRect();
      if(box.bottom<-80||box.top>viewport+80)continue;
      const progress=Math.max(0,Math.min(1,(viewport-box.top)/(viewport+Math.min(box.height,viewport)*.40)));
      card.style.setProperty('--book-drift',((.44-progress)*strength).toFixed(2)+'px');
    }
  }
  function queue(){
    if(!pending&&!home.hidden&&!document.hidden&&!preference.matches)pending=requestAnimationFrame(move);
  }
  function activate(){
    observer?.disconnect();
    for(const card of cards){
      card.style.removeProperty('--book-drift');
      if(preference.matches)delete card.dataset.bookMotion;
    }
    if(preference.matches)return;
    observer=new IntersectionObserver(items=>{
      for(const {isIntersecting,target} of items)if(isIntersecting&&!home.hidden){
        revealed.add(target);target.dataset.bookMotion='shown';observer.unobserve(target);
      }
      queue();
    },{rootMargin:'0px 0px -9% 0px'});
    for(const c of cards){
      c.dataset.bookMotion=revealed.has(c)?'shown':'waiting';
      if(!revealed.has(c))observer.observe(c);
    }
    queue();
  }
  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue,{passive:true});
  document.addEventListener('visibilitychange',queue);
  document.addEventListener('lhs:view-change',queue);
  preference.addEventListener('change',activate);activate();
})();

async function loadOpenChapter(panel){
  const reader=panel.querySelector('[data-open-chapter]');
  if(!reader||reader.dataset.loadState==='ready'||reader.dataset.loadState==='loading')return;
  const name=reader.dataset.openChapter;
  const chapterNumbers={'act-i':1,'act-ii':11,'aftermath':1};
  if(!Object.hasOwn(chapterNumbers,name))return;
  reader.dataset.loadState='loading';reader.setAttribute('aria-busy','true');
  reader.replaceChildren();
  try{
    const response=await fetch('./public-showcase/open-chapter-'+name+'.json');
    if(!response.ok)throw Error('Open chapter unavailable');
    const data=await response.json();
    if(data.edition!=='id'||data.chapter!==chapterNumbers[name]||!Array.isArray(data.rows))throw Error('Wrong chapter');
    const fragment=document.createDocumentFragment();
    for(const row of data.rows){
      if(row[0]==='text'&&typeof row[1]==='string'){
        const p=document.createElement('p');p.textContent=row[1];fragment.append(p);
      }else if(row[0]==='separator')fragment.append(document.createElement('hr'));
      else if(row[0]==='image'&&Number.isInteger(row[1])&&Number.isInteger(row[2])&&typeof row[3]==='string'&&/^[A-Za-z0-9+/]+={0,2}$/.test(row[3])){
        const img=document.createElement('img');img.src='data:image/webp;base64,'+row[3];img.width=row[1];img.height=row[2];img.loading='lazy';img.decoding='async';img.alt='';
        const fig=document.createElement('figure');fig.append(img);fragment.append(fig);
      }
    }
    if(!fragment.children.length)throw Error('Empty chapter');
    reader.replaceChildren(fragment);reader.dataset.loadState='ready';
  }catch{
    const p=document.createElement('p');p.textContent='Bab belum bisa dimuat. Tutup dan buka kembali untuk mencoba lagi.';reader.replaceChildren(p);reader.dataset.loadState='failed';
  }finally{reader.setAttribute('aria-busy','false');}
}

(() => {
  const shelf=document.querySelector('#lhsPublic #living-book');
  if(!shelf)return;
  let active=null;
  for(const card of shelf.querySelectorAll('.ink-book')){
    const toggle=card.querySelector('.ink-volume-toggle');
    const paper=document.getElementById(toggle?.getAttribute('aria-controls'));
    const cover=card.querySelector('.ink-cover');
    const spine=card.querySelector('.ink-spine');
    if(!toggle||!paper||!cover||!spine)continue;
    toggle.style.setProperty('--volume-cover','url('+JSON.stringify(cover.src)+')');
    toggle.style.setProperty('--volume-spine','url('+JSON.stringify(spine.src)+')');
    const setOpen=open=>{
      card.toggleAttribute('data-volume-open',open);
      toggle.setAttribute('aria-expanded',String(open));
      paper.hidden=!open;
    };
    toggle.addEventListener('click',()=>{
      if(active===setOpen){setOpen(false);active=null;return;}
      active?.();
      active=setOpen;
      setOpen(true);
      loadOpenChapter(paper);
      // Do not jump away mid-rotation on desktop; on stacked layouts bring the shared panel into view.
      if(matchMedia('(max-width: 660px)').matches)paper.scrollIntoView({block:'nearest'});
    });
    const close=event=>{
      if(event.key==='Escape'&&active===setOpen){
        setOpen(false);active=null;toggle.focus();
      }
    };
    card.addEventListener('keydown',close);
    paper.addEventListener('keydown',close);
    card.setAttribute('data-volume-ready','');
    toggle.hidden=false;
  }
})();

(() => {
  const shelf=document.getElementById('living-book');
  const picker=document.getElementById('inkBookLanguage');
  if(!shelf||!picker)return;
  const messages={
    en:['Preview language','Living Book','THE ILLUSTRATED SAGA','Open chapter','Preview'],
    id:['Bahasa pratinjau','Living Book','KISAH BERILUSTRASI','Bab terbuka','Pratinjau'],
    'zh-Hant':['試讀語言','活書','插畫長篇故事','免費試讀章節','預覽']
  };
  const pref='lhs.public.living-book.locale';
  let initial='en';
  try{initial=localStorage.getItem(pref)||'en';}catch{}
  function apply(value){
    const locale=Object.hasOwn(messages,value)?value:'en';
    const [label,heading,kicker,samples,preview]=messages[locale];
    picker.value=locale;
    shelf.lang=locale;
    shelf.querySelector('#inkBooksTitle').textContent=heading;
    shelf.querySelector('.ink-heading .ink-kicker').textContent=kicker;
    shelf.querySelector('label[for="inkBookLanguage"]').textContent=label;
    shelf.querySelectorAll('[data-shelf-lang]').forEach(el=>{el.hidden=el.dataset.shelfLang!==locale;});
    shelf.querySelectorAll('.ink-volume-toggle').forEach((button,i)=>{
      if(locale==='en'){button.setAttribute('aria-label',['Preview Voices of Dawn, Act I','Preview Voices of Dawn, Act II','Preview Voices of Dawn II: Aftermath'][i]);return;}
      const card=button.closest('.ink-book'), summary=card.querySelector('[data-shelf-lang="'+locale+'"]');
      button.setAttribute('aria-label',preview+' '+summary.querySelector('h3').textContent+' · '+summary.querySelector('.ink-kicker').textContent);
    });
    shelf.querySelectorAll('.ink-preview-title').forEach(el=>{el.textContent=samples;});
    shelf.querySelectorAll('.ink-preview-body').forEach(el=>{el.setAttribute('aria-label',samples);el.scrollTop=0;});
  }
  apply(initial);
  picker.closest('.ink-book-language').hidden=false;
  picker.addEventListener('change',()=>{apply(picker.value);try{localStorage.setItem(pref,picker.value);}catch{}});
})();
