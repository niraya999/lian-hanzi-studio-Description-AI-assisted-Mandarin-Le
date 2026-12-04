(()=>{
const host=document.getElementById('bcsRoot'),drive=window.lhsBcsDrive;
if(!host||!drive)return;
const ROOT='16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1',FOLDER='application/vnd.google-apps.folder';
const gallery=document.createElement('section');gallery.id='bcsGallery';host.before(gallery);host.hidden=true;
const workspace=document.createElement('div');workspace.id='deityWorkspace';gallery.before(workspace);
const style=document.createElement('style');style.textContent=`
#deityWorkspace{padding:12px 14px 3px}#deityWorkspace h2{margin:0 0 3px}#deityWorkspace p{color:#bbbfd0;margin:0 0 7px}#deityWorkspace button[aria-pressed=true]{background:#353149;color:#ffdc9a}#deityWorkspace button[hidden]{display:none!important}#bcsGallery{padding:16px 14px 100px;color:inherit}#bcsGallery .dg-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}#bcsGallery h2{font-size:1.35rem;margin:0}#bcsGallery .dg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:14px}#bcsGallery button{cursor:pointer}#bcsGallery .dg-card{background:#202630;border:1px solid #444b58;color:#f5f5f5;border-radius:13px;overflow:hidden;text-align:left;padding:0}#bcsGallery .dg-cover{display:grid;place-items:center;height:155px;background:#333b49;font-size:42px}#bcsGallery .dg-cover img{height:100%;width:100%;object-fit:cover}#bcsGallery .dg-label{display:block;padding:10px;overflow-wrap:anywhere;font-size:.9rem}#bcsGallery .dg-row{display:flex;align-items:center;gap:10px;padding:10px;border-bottom:1px solid #404550;overflow-wrap:anywhere}#bcsGallery .dg-row button{color:inherit;background:transparent;border:0;text-align:left}#bcsGallery .dg-section{margin:18px 0}#bcsGallery .dg-section h3{font-size:1rem;margin:0 0 8px}#bcsGallery .dg-action{border:1px solid #687383;border-radius:8px;background:#263242;color:white;padding:9px 12px}#bcsGallery .dg-preview{max-width:100%;max-height:65vh;object-fit:contain}#bcsGallery .dg-video{width:100%;max-height:65vh}#bcsGallery .dg-search{background:#222936;color:white;border:1px solid #697384;border-radius:8px;padding:10px;width:min(100%,320px)}`;document.head.append(style);
let folder=null,files=[],urls=[],generation=0,mode='gallery',search='';
const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
function clearUrls(){urls.forEach(x=>URL.revokeObjectURL(x));urls=[]}
function button(label,fn){const b=el('button','dg-action',label);b.type='button';b.onclick=fn;return b}
const librarySwitch=button('Deity Library',()=>showGallery()),projectsSwitch=button('Projects',()=>showEditor()),newDraft=button('＋ New draft',()=>{if(window.lhsDeityDrafts?.open())showEditor()});
workspace.append(el('h2','','Deity Studio'),el('p','','Browse Drive assets and manage BCS drafts in one place.'),librarySwitch,projectsSwitch,newDraft);
function updateWorkspace(){
 const editing=mode==='editor';librarySwitch.setAttribute('aria-pressed',String(!editing));projectsSwitch.setAttribute('aria-pressed',String(editing));newDraft.hidden=editing;
}
function showEditor(){++generation;clearUrls();gallery.hidden=true;host.hidden=false;mode='editor';updateWorkspace()}
function folderDraft(f){
 return button(window.lhsDeityDrafts?.has(f)?'Edit local draft':'Create local draft',()=>{if(window.lhsDeityDrafts?.open(f))showEditor()});
}
function top(title,back){const bar=el('div','dg-top');const h=el('h2','',title);bar.append(h);if(title==='Deity Library')bar.append(button('Mudra 3D',()=>{window.location.href='/mudra/'}));if(back)bar.append(button('← All deities',()=>showGallery()));return bar}
function status(message,action){gallery.replaceChildren(top('Deity Library'));gallery.append(el('p','',message));if(action)gallery.append(button(action.label,action.run))}
async function findArtwork(id,depth=0,visited=new Set()){
  if(visited.has(id))return null;
  visited.add(id);
  const children=await drive.list(id);
  const images=children.filter(f=>f.mimeType?.startsWith('image/'));
  const preferred=images.find(f=>/cover|thumb|poster|front|artwork/i.test(f.name||''));
  if(preferred||images.length)return preferred||images[0];
  if(depth>=2)return null;
  for(const sub of children.filter(f=>f.mimeType===FOLDER).slice(0,12)){
    try{const found=await findArtwork(sub.id,depth+1,visited);if(found)return found}catch{}
  }
  return null;
}
const CACHE_NAME='lhs-bcs-thumbnails-v1',CACHE_LIMIT=150,CACHE_AGE=7*24*60*60*1000;
let accountKey='',accountPromise=null;
async function accountScope(){
  if(accountKey)return accountKey;
  if(!accountPromise)accountPromise=(async()=>{
    if(!drive.identity||!window.crypto?.subtle||!window.caches)return '';
    const email=await drive.identity();
    if(!email)return '';
    const bytes=new TextEncoder().encode(email.trim().toLowerCase());
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash)).map(x=>x.toString(16).padStart(2,'0')).join('').slice(0,24);
  })().catch(()=> '');
  return accountKey=await accountPromise;
}
async function cacheGet(key){
  const cache=await caches.open(CACHE_NAME),res=await cache.match(key);
  if(!res)return null;
  const saved=Number(res.headers.get('x-bcs-saved')||0);
  if(!saved||Date.now()-saved>CACHE_AGE){await cache.delete(key);return null}
  return res.blob();
}
async function cachePut(key,blob){
  if(!blob?.type.startsWith('image/')||!blob.size)return;
  const cache=await caches.open(CACHE_NAME);
  await cache.put(key,new Response(blob,{headers:{'Content-Type':blob.type,'x-bcs-saved':String(Date.now())}}));
  const keys=await cache.keys();
  if(keys.length>CACHE_LIMIT){
    const entries=await Promise.all(keys.map(async k=>({key:k,saved:Number((await cache.match(k))?.headers.get('x-bcs-saved')||0)})));
    entries.sort((a,b)=>a.saved-b.saved);
    await Promise.all(entries.slice(0,keys.length-CACHE_LIMIT).map(x=>cache.delete(x.key)));
  }
}
async function shrink(blob){
  if(!blob.type.startsWith('image/')||blob.type==='image/svg+xml')return blob;
  try{
    const bitmap=await createImageBitmap(blob);
    const scale=Math.min(1,360/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
    return await new Promise(resolve=>canvas.toBlob(b=>resolve(b||blob),'image/webp',.78));
  }catch{return blob}
}
async function cover(id,container,seq){
  try{
    const first=await findArtwork(id);
    if(seq!==generation||!container.isConnected)return;
    if(!first){container.title='No image found in this folder or its first two subfolder levels';return}
    const scope=await accountScope();
    const key=scope?new URL('/__bcs_thumb__/'+scope+'/'+encodeURIComponent(first.id)+'/'+encodeURIComponent(first.modifiedTime||'unknown'),location.origin).href:null;
    let blob=key?await cacheGet(key).catch(()=>null):null;
    if(!blob){
      blob=await drive.blob(first.id);
      if(!blob.type.startsWith('image/'))throw Error('Not an image');
      blob=await shrink(blob);
      if(key)cachePut(key,blob).catch(()=>{});
    }
    if(seq!==generation||!container.isConnected)return;
    const url=URL.createObjectURL(blob);
    const img=el('img');img.alt='Folder artwork';img.onload=()=>{if(seq===generation&&container.isConnected){urls.push(url);container.replaceChildren(img)}else URL.revokeObjectURL(url)};
    img.onerror=()=>{URL.revokeObjectURL(url);container.title='Image preview could not be decoded'};
    img.src=url;
  }catch(e){if(seq===generation&&container.isConnected)container.title='Thumbnail unavailable: '+(e?.message||'Drive error')}
}
async function showGallery(){mode='gallery';host.hidden=true;gallery.hidden=false;folder=null;updateWorkspace();const seq=++generation;clearUrls();if(!drive.connected()){status('Use the shared Google sign-in at the top of LHS to display deity folders.',{label:'Go to LHS sign-in',run:()=>drive.focusSignIn()});return}status('Loading deity folders…');try{const all=await drive.list(ROOT);if(seq!==generation)return;const nonDeity=new Set(['app data','music albums','dharma knowledge','testing']);files=all.filter(x=>x.mimeType===FOLDER&&!nonDeity.has(x.name.trim().toLowerCase()));renderGallery()}catch(e){if(seq===generation){if(!drive.connected())showGallery();else status('Could not load Drive folders: '+e.message,{label:'Retry loading folders',run:showGallery})}}}
function renderGallery(){const seq=generation;gallery.replaceChildren(top('Deity Library'));const input=el('input','dg-search');input.type='search';input.placeholder='Search deity folders';input.value=search;gallery.append(input);const grid=el('div','dg-grid');gallery.append(grid);const draw=()=>{grid.replaceChildren();for(const f of files.filter(x=>x.name.toLowerCase().includes(search.toLowerCase()))){const card=el('button','dg-card'),thumb=el('span','dg-cover','🪷');card.setAttribute('aria-label',f.name);thumb.setAttribute('aria-hidden','true');card.append(thumb,el('span','dg-label',f.name));card.onclick=()=>openFolder(f);grid.append(card);thumb.dataset.folder=f.id;if(observer)observer.observe(thumb);else if(grid.children.length<=12)cover(f.id,thumb,seq)}};let observer;if('IntersectionObserver'in window)observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);const id=entry.target.dataset.folder;if(id)cover(id,entry.target,seq)}}},{rootMargin:'150px'});input.oninput=()=>{search=input.value;observer?.disconnect();draw()};draw()}
async function openFolder(f){mode='folder';folder=f;const seq=++generation;clearUrls();gallery.replaceChildren(top(f.name,true),el('p','','Loading files…'));try{const items=await drive.list(f.id);if(seq!==generation)return;renderFolder(f,items)}catch(e){if(seq===generation)gallery.append(el('p','','Could not read folder: '+e.message))}}
function category(f){const m=f.mimeType||'';if(m===FOLDER)return'Folders';if(m.startsWith('image/'))return'Images';if(m.startsWith('video/'))return'Videos';if(m.startsWith('audio/'))return'Audio';if(m.startsWith('text/')||m.includes('document')||m==='application/pdf')return'Text & documents';return'Other files'}
function renderFolder(f,items){gallery.replaceChildren(top(f.name,true),folderDraft(f));for(const type of ['Folders','Images','Videos','Text & documents','Audio','Other files']){const group=items.filter(x=>category(x)===type);if(!group.length)continue;const section=el('section','dg-section');section.append(el('h3','',type+' ('+group.length+')'));for(const item of group){const row=el('div','dg-row');const b=el('button','',item.name);b.onclick=()=>item.mimeType===FOLDER?openFolder(item):preview(item,f,items);row.append(el('span','',type==='Folders'?'📁':type==='Images'?'🖼️':type==='Videos'?'🎬':type==='Audio'?'🎵':'📄'),b);section.append(row)}gallery.append(section)}if(!items.length)gallery.append(el('p','','This folder is empty.'))}
async function preview(item,parent,items){const seq=++generation;clearUrls();gallery.replaceChildren(top(item.name,true));gallery.append(button('← Back to '+parent.name,()=>{++generation;clearUrls();renderFolder(parent,items)}));const target=el('div','dg-section','Loading preview…');gallery.append(target);try{const m=item.mimeType||'';if(m.startsWith('image/')||m.startsWith('video/')||m.startsWith('audio/')||m.startsWith('text/')){const blob=await drive.blob(item.id);if(seq!==generation)return;target.replaceChildren();if(m.startsWith('text/')){const contents=await blob.text();if(seq!==generation)return;const pre=el('pre','',contents.slice(0,100000));pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';target.append(pre)}else{const url=URL.createObjectURL(blob);urls.push(url);const media=el(m.startsWith('image/')?'img':m.startsWith('video/')?'video':'audio',m.startsWith('image/')?'dg-preview':'dg-video');media.src=url;if(media.tagName!=='IMG')media.controls=true;media.alt=item.name;target.append(media)}}else{target.textContent='This file opens in Google Drive.';target.append(button('Open in Drive',()=>window.open('https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view','_blank','noopener,noreferrer')))}}catch(e){if(seq===generation)target.textContent='Preview unavailable: '+e.message}}
const nav=document.querySelector('nav [data-tab="bcs"]');nav?.addEventListener('click',()=>showGallery());
showGallery();
window.addEventListener('lhs-drive-connected',()=>{accountKey='';accountPromise=null;if(mode!=='editor')showGallery()});
for(const event of ['lhs-drive-disconnected','lhs-drive-session-required'])window.addEventListener(event,()=>{accountKey='';accountPromise=null;files=[];if(mode!=='editor')showGallery()});
window.lhsBcsGallery={refresh:showGallery};
})();