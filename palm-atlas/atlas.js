(() => {
'use strict';
const root=document.querySelector('main'), get=id=>document.getElementById(id);
if(window.parent===window){
  root.replaceChildren(Object.assign(document.createElement('p'),{textContent:'Open Palm Atlas from LHS Member Area → Home.'}));
  return;
}
const descriptions={
  heart:['Heart line','The upper crease beneath the fingers.','In palmistry, this line is traditionally associated with emotions and relationships.','#ff9896'],
  head:['Head line','A crease crossing near the middle of the palm.','In palmistry, this line is traditionally associated with thinking and decision-making.','#83dfbd'],
  life:['Life line','The curve that wraps around the base of the thumb.','In traditional palmistry, this name describes the crease around the thumb. Its length has no established predictive meaning.','#f3c670']
};
const canvas=get('image'), svg=get('markers'), fields=[get('camera'),get('gallery')];
const clamp=(n)=>Math.max(0,Math.min(1,n));
const info=(s)=>get('status').textContent=s;
const newLines=()=>({heart:[],head:[],life:[]});
let lines=newLines(), sources={}, current='heart', drawing=false, drag=null, generation=0, ready=false, detector=null, initializing=false, analysisStatus='';
function make(tag,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  return el;
}
function paint(){
  svg.replaceChildren();
  if(!ready)return;
  const w=canvas.width,h=canvas.height;
  svg.setAttribute('viewBox','0 0 '+w+' '+h);
  for(const key of [...Object.keys(lines).filter(k=>k!==current),current]){
    const points=lines[key], color=descriptions[key][3], picked=key===current;
    if(points.length>1)svg.append(make('polyline',{class:'trace',points:points.map(([x,y])=>x*w+','+y*h).join(' '),stroke:color,'stroke-width':picked?3.5:2.2,opacity:picked?1:.58}));
    if(picked)points.forEach(([x,y],i)=>{
      const p=make('circle',{class:'handle','data-point':i,cx:x*w,cy:y*h,r:Math.min(w,h)*.018,fill:color,tabindex:0,role:'button','aria-label':descriptions[current][0]+' point '+(i+1)+', adjust with arrow keys'});
      svg.append(p);
    });
  }
  get('undo').disabled=!lines[current].length;
}
function mode(on){drawing=on;get('manual').setAttribute('aria-pressed',String(on));get('done').hidden=!on;}
function select(key){
  if(!descriptions[key])return;
  current=key;mode(false);
  document.querySelectorAll('[data-line]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.line===key)));
  const [name,place,tradition]=descriptions[current];
  get('lineTitle').textContent=name;get('location').textContent=place;get('meaning').textContent=tradition;
  paint();
  if(ready)info(sources[current]==='suggested'?'Photo-contrast suggestion. Review and drag points to correct it.':sources[current]==='manual'?'Manually marked. Drag points to refine the line.':analysisStatus.startsWith('Review')?'No reliable suggestion for this line. Retake the photo in even light.':analysisStatus||'No reliable suggestion for this line. Retake the photo in even light.');
}
function clear(){
  generation++;ready=false;drag=null;mode(false);lines=newLines();sources={};
  canvas.width=0;canvas.height=0;svg.replaceChildren();get('empty').hidden=false;get('photo').hidden=true;
  get('edit').hidden=true;get('discard').disabled=true;get('undo').disabled=true;
  fields.forEach(f=>f.value='');info('Nothing is uploaded or saved.');
}
async function initialize(){
  if(initializing||detector)return;
  initializing=true;get('retryModel').hidden=true;info('Loading local hand alignment… No photo is uploaded or saved.');
  try{
    const vision=window.PalmVision;
    const files={wasmLoaderPath:new URL('./vendor/wasm/vision_wasm_nosimd_internal.js',document.baseURI).href,
      wasmBinaryPath:new URL('./vendor/wasm/vision_wasm_nosimd_internal.wasm',document.baseURI).href};
    detector=await vision.HandLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:new URL('./vendor/hand_landmarker.task',document.baseURI).href,delegate:'CPU'},
      runningMode:'IMAGE',numHands:1,minHandDetectionConfidence:.65,minHandPresenceConfidence:.65
    });
    get('take').disabled=false;get('pick').disabled=false;info('Ready. Frame one open palm with fingers and wrist visible. Nothing is uploaded or saved.');
  }catch{
    detector=null;info('Local hand alignment could not start. Retry or use a supported browser.');
    get('retryModel').hidden=false;
  }finally{initializing=false;}
}
async function analyze(){
  if(!ready||!detector)return;
  const attempt=generation;mode(false);info('Aligning the hand and checking photo creases locally…');
  await new Promise(resolve=>setTimeout(resolve,30));
  if(attempt!==generation||!ready)return;
  let found=newLines();analysisStatus='';
  try{
    const result=detector.detect(canvas), points=result.landmarks?.[0], confidence=result.handedness?.[0]?.[0]?.score;
    const frame=confidence>=.65&&window.PalmAtlasLines.palmFrame(points,canvas.width,canvas.height);
    if(!frame)analysisStatus='No reliable open hand detected. Show one palm, fingers and wrist in even light.';
    else{
      found=window.PalmAtlasLines.suggestPalmLines(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),points);
      analysisStatus=Object.values(found).some(p=>p.length)?'Review the suggested photo creases. Unclear lines are left blank.':'Hand aligned, but no reliable creases found. Try more even light or retake.';
    }
  }catch{analysisStatus='Local analysis failed. Try another photo or retry suggestions.';}
  for(const key of Object.keys(lines))if(sources[key]!=='manual'){
    lines[key]=found[key];sources[key]=found[key].length?'suggested':undefined;
  }
  select(current);
}
function load(file){
  if(!file)return;
  clear();
  if(!/^image\/(jpeg|png|webp)$/i.test(file.type)||file.size>12*1024*1024){
    info('Use a JPEG, PNG, or WebP photo under 12 MB.');return;
  }
  const attempt=generation,img=new Image(), url=URL.createObjectURL(file);
  info('Reading the photo on this device…');
  img.addEventListener('load',()=>{
    URL.revokeObjectURL(url);
    if(attempt!==generation)return;
    const w=img.naturalWidth,h=img.naturalHeight;
    if(Math.min(w,h)<80||w*h>40000000){
      info('This photo is too small or too large. Take a new photo.');return;
    }
    const s=Math.min(1,960/w,960/h);
    canvas.width=Math.round(w*s);canvas.height=Math.round(h*s);
    get('stage').style.setProperty('--stage-width',canvas.width+'px');
    const cx=canvas.getContext('2d',{willReadFrequently:true});
    cx.fillStyle='#b49b80';cx.fillRect(0,0,canvas.width,canvas.height);cx.drawImage(img,0,0,canvas.width,canvas.height);
    ready=true;get('empty').hidden=true;get('photo').hidden=false;get('edit').hidden=false;get('discard').disabled=false;
    if(Math.min(canvas.width,canvas.height)<80)select(current);else analyze();
  },{once:true});
  img.addEventListener('error',()=>{URL.revokeObjectURL(url);if(attempt===generation)info('This photo could not be opened. Try another.');},{once:true});
  img.src=url;
}
function xy(event){
  const r=svg.getBoundingClientRect();
  return [clamp((event.clientX-r.left)/r.width),clamp((event.clientY-r.top)/r.height)];
}
document.querySelectorAll('[data-line]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.line)));
get('take').addEventListener('click',()=>get('camera').click());
get('pick').addEventListener('click',()=>get('gallery').click());
fields.forEach(f=>f.addEventListener('change',()=>load(f.files[0])));
get('retryModel').addEventListener('click',initialize);
get('suggest').addEventListener('click',analyze);
get('discard').addEventListener('click',clear);
get('manual').addEventListener('click',()=>{
  if(!ready)return;
  if(drawing){select(current);return;}
  if(sources[current]!=='manual')lines[current]=[];
  sources[current]='manual'; mode(true);paint();info('Tap along the crease to add points, then press the check mark.');
});
get('done').addEventListener('click',()=>select(current));
get('undo').addEventListener('click',()=>{lines[current].pop();sources[current]='manual';paint();});
svg.addEventListener('pointerdown',event=>{
  if(!ready||!event.isPrimary||event.button!==0)return;
  const i=event.target.dataset.point;
  if(i!==undefined){drag={i:+i,id:event.pointerId,key:current};svg.setPointerCapture(event.pointerId);event.preventDefault();}
  else if(drawing&&lines[current].length<18){
    lines[current].push(xy(event));sources[current]='manual';paint();
    if(lines[current].length===18)info('Point limit reached. Drag points or finish the trace.');
  }
});
svg.addEventListener('pointermove',event=>{
  if(drag?.id!==event.pointerId||drag.key!==current)return;
  lines[current][drag.i]=xy(event);sources[current]='manual';paint();
});
for(const n of ['pointerup','pointercancel','lostpointercapture'])svg.addEventListener(n,()=>{drag=null;});
svg.addEventListener('keydown',event=>{
  const i=event.target.dataset.point, keys={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]};
  if(i===undefined||!keys[event.key])return;
  event.preventDefault();const [dx,dy]=keys[event.key], [x,y]=lines[current][+i];
  lines[current][+i]=[clamp(x+dx),clamp(y+dy)];sources[current]='manual';paint();svg.querySelector('[data-point="'+i+'"]').focus();
});
window.addEventListener('pagehide',()=>{clear();detector?.close();detector=null;});
initialize();
})();
