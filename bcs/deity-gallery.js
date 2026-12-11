(()=>{
const host=document.getElementById('bcsRoot'),drive=window.lhsBcsDrive;
if(!host||!drive)return;
const ROOT='16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1',FOLDER='application/vnd.google-apps.folder';
const gallery=document.createElement('section');gallery.id='bcsGallery';host.before(gallery);host.hidden=true;
const workspace=document.createElement('div');workspace.id='deityWorkspace';gallery.before(workspace);
const style=document.createElement('style');style.textContent=`
#deityWorkspace{padding:12px 14px 3px}#deityWorkspace h2{margin:0 0 3px}#deityWorkspace p{color:#bbbfd0;margin:0 0 7px}#deityWorkspace button[aria-pressed=true]{background:#353149;color:#ffdc9a}#deityWorkspace button[hidden]{display:none!important}#bcsGallery{padding:16px 14px 100px;color:inherit}#bcsGallery .dg-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:16px}#bcsGallery h2{font-size:1.35rem;margin:0}#bcsGallery .dg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(135px,1fr));gap:14px}#bcsGallery button{cursor:pointer}#bcsGallery .dg-card{background:#202630;border:1px solid #444b58;color:#f5f5f5;border-radius:13px;overflow:hidden;text-align:left;padding:0}#bcsGallery .dg-cover{display:grid;place-items:center;height:155px;background:#333b49;font-size:42px}#bcsGallery .dg-cover img{height:100%;width:100%;object-fit:cover}#bcsGallery .dg-label{display:block;padding:10px;overflow-wrap:anywhere;font-size:.9rem}#bcsGallery .dg-row{display:flex;align-items:center;gap:10px;padding:10px;border-bottom:1px solid #404550;overflow-wrap:anywhere}#bcsGallery .dg-row button{color:inherit;background:transparent;border:0;text-align:left}#bcsGallery .dg-section{margin:18px 0}#bcsGallery .dg-section h3{font-size:1rem;margin:0 0 8px}#bcsGallery .dg-action{border:1px solid #687383;border-radius:8px;background:#263242;color:white;padding:9px 12px}#bcsGallery .dg-preview{max-width:100%;max-height:65vh;object-fit:contain}#bcsGallery .dg-video{width:100%;max-height:65vh}#bcsGallery .dg-search{background:#222936;color:white;border:1px solid #697384;border-radius:8px;padding:10px;width:min(100%,320px)}`;document.head.append(style);
style.textContent+=`
.dg-mudra-dialog{box-sizing:border-box;width:min(calc(100% - 28px),510px);max-height:85dvh;overflow:auto;background:#202631;border:1px solid #596376;border-radius:14px;color:#fff;padding:20px}
.dg-mudra-dialog::backdrop{background:#0c101bcc}.dg-mudra-dialog form{display:grid;gap:12px}.dg-mudra-dialog :is(h3,p){margin:0}.dg-mudra-dialog label{display:grid;gap:6px}
.dg-mudra-dialog :is(input,select){box-sizing:border-box;width:100%;font:inherit;padding:10px;color:#fff;background:#131923;border:1px solid #626d81;border-radius:8px}
.dg-mudra-actions{display:flex;flex-wrap:wrap;gap:8px}.dg-mudra-dialog .dg-action{display:inline-block;border-radius:8px;background:#303c51;color:#fff;border:1px solid #687383;padding:9px 12px;text-decoration:none}
#bcsGallery a.dg-action{text-decoration:none;flex-shrink:0}#bcsGallery .dg-row{flex-wrap:wrap}#bcsGallery .dg-reference{border:1px solid #535b68;border-radius:12px;padding:14px}#bcsGallery .dg-reference-figure{margin:10px 0}#bcsGallery .dg-reference-figure img{max-width:min(100%,430px)}#bcsGallery .dg-reference figcaption{color:#bbbfd0;font-size:.82rem}
`;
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
const drafts=window.lhsMudraDeityDrafts;
// Public reference records are indexed by deity, separately from private Drive media.
const catalog=Object.freeze([
 Object.freeze({id:'di-mu',name:'Di Mu Bodhisattva',
 aliases:['Di Mu Bodhisattva','Di Mu','Dìmǔ Púsà','Earth Mother Bodhisattva','地母菩薩','地母菩萨','地母','Di Mu Bodhisattva · 地母菩薩','地母菩薩 Di Mu Bodhisattva'],
 source:'./mudra/data/DI_MU_MUDRA_DRAFT_V0.1.json'})
]);
const tidyName=s=>String(s??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const recordForName=name=>catalog.find(record=>record.aliases.some(alias=>tidyName(alias)===tidyName(name)));
const recordForId=id=>catalog.find(record=>record.id===id);
const refPromises=new Map();
let requestedRecord=null;
function referenceData(record){
 if(!refPromises.has(record.id))refPromises.set(record.id,fetch(record.source).then(response=>{
  if(!response.ok)throw new Error('Reference record unavailable');
  return response.json();
 }).catch(error=>{refPromises.delete(record.id);throw error;}));
 return refPromises.get(record.id);
}
function sourceLink(label,href){
 let target;
 try{target=new URL(href);if(target.protocol!=='https:')return null;}catch{return null;}
 const a=el('a','dg-action',label);a.href=target.href;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function openStudioLink(){const a=el('a','dg-action','Open Mudra Studio');a.href='./mudra/#studio';return a;}
function renderReference(record){
 const section=el('section','dg-section dg-reference');
 section.append(el('h3','','Mudra media & references'));
 const body=el('div','','Loading source record…');section.append(body);
 referenceData(record).then(data=>{
  body.replaceChildren();
  body.append(el('p','',data.deityAssociation+' · '+data.approval.status));
  const refs=data.references??[],original=refs.find(r=>r.type==='original-post');
  const image=sourceLink('Open reference drawing',original?.imageUrl);
  if(image){
   const figure=el('figure','dg-reference-figure'),img=el('img','dg-preview');img.alt=record.name+' mudra reference drawing';img.loading='lazy';
   const caption=el('figcaption','',original.attribution+' · '+original.published);
   img.onerror=()=>{img.hidden=true;caption.textContent='Image unavailable here. Use the source links below.';};
   img.src=image.href;figure.append(img,caption);body.append(figure);
  }
  const actions=el('div','dg-mudra-actions');
  for(const link of [image,sourceLink('Original post',original?.url),sourceLink('Download catalog',refs.find(r=>r.type==='download-catalog')?.url),openStudioLink()])if(link)actions.append(link);
  body.append(actions);
  const check=data.poseVerification;
  if(check){
   body.append(el('p','','The source is a single view. The 3D pose has not been verified.'));
   if(check.unverified?.length){
    const details=el('details',''),list=el('ul','');details.append(el('summary','','What still needs review'));
    check.unverified.forEach(text=>list.append(el('li','',text)));details.append(list);body.append(details);
   }
  }
 }).catch(()=>{
  body.replaceChildren(el('p','','Could not load the source record.'),button('Retry source',()=>section.replaceWith(renderReference(record))),openStudioLink());
 });
 return section;
}
function openReference(record,fromDirectory=false){
 requestedRecord=fromDirectory?record.id:null;
 mode='record';++generation;clearUrls();
 gallery.replaceChildren(top(record.name,true),renderReference(record));
 mountMudras({kind:'catalog',id:record.id});
}
function renderMudras(target){
 const rows=drafts?.list().filter(r=>!target||(r.target.kind===target.kind&&r.target.id===target.id)
  ||(target.catalogId&&r.target.kind==='catalog'&&r.target.id===target.catalogId))||[];
 if(!rows.length)return null;
 const section=el('section','dg-section');
 section.append(el('h3','','3D Mudra drafts'),el('p','','Saved in this browser only. Not published.'));
 for(const r of rows){
  const line=el('div','dg-row');
  const a=el('a','dg-action','View 3D Mudra');a.href=drafts.viewer(r.id);a.setAttribute('aria-label','View 3D Mudra: '+r.name);
  line.append(el('span','',target?r.name:r.target.name+' · '+r.name),a);section.append(line);
 }
 return section;
}
function mountMudras(target){const section=renderMudras(target);if(section)gallery.append(section)}
function chooseMudraTarget(id){
 const draft=drafts?.pending(id);
 if(!draft){
  workspace.append(el('p','','No pose draft was found for this tab. Open Mudra Studio and try Add to Deity again.'));
  return;
 }
 const dialog=el('dialog','dg-mudra-dialog'),form=el('form','');
 const h=el('h3','','Add to Deity');h.id='dgMudraTitle';dialog.setAttribute('aria-labelledby',h.id);
 const hint=el('p','','Select a deity and save the current pose as a local draft. No files are written to Drive.');
 const label=el('label','','Deity'), select=el('select','');select.required=true;select.setAttribute('aria-label','Deity');
 const local=el('optgroup',''), remote=el('optgroup',''), sources=el('optgroup','');
 local.label='Local projects';remote.label='Drive deity folders';sources.label='Deity catalog';remote.hidden=true;
 const placeholder=el('option','','Choose a deity');placeholder.value='';placeholder.disabled=true;placeholder.selected=true;
 select.append(placeholder,local,remote,sources);label.append(select);
 const nameLabel=el('label','','Mudra draft name'), name=el('input','');
 name.required=true;name.maxLength=100;name.value=(String(draft.pose.name||'').startsWith('Añjali')?'':String(draft.pose.name||'')).slice(0,100);
 name.placeholder='e.g. Gesture study 1';nameLabel.append(name);
 const feedback=el('p','');feedback.setAttribute('role','status');
 const actions=el('div','dg-mudra-actions'),cancel=el('a','dg-action','Back to Mudra Studio'),save=el('button','dg-action','Save as Draft');
 cancel.href=drafts.viewer(id,true);save.type='submit';actions.append(cancel,save);
 const targets=new Map();
 function options(group,entries){
  const before=select.value;
  for(const child of group.children)targets.delete(child.value);
  group.replaceChildren();
  for(const target of entries){
   const key=target.kind+':'+target.id;
   const option=el('option','',target.name);option.value=key;targets.set(key,target);group.append(option);
  }
  group.hidden=!entries.length;
  select.value=targets.has(before)?before:'';
 }
 const currentProjects=()=>window.lhsDeityDrafts?.list()||[];
 const projectOptions=(folders=[])=>currentProjects().filter(p=>!folders.some(f=>p.driveFolderId===f.id)).map(p=>({kind:p.driveFolderId?'drive':'project',id:p.driveFolderId||p.id,name:p.name}));
 const catalogOptions=(folders=[])=>catalog.filter(r=>!folders.some(f=>recordForName(f.name)?.id===r.id)).map(r=>({kind:'catalog',id:r.id,name:r.name}));
 options(local,projectOptions());options(sources,catalogOptions());
 let seq=0;
 const nonDeity=new Set(['app data','music albums','dharma knowledge','testing']);
 async function listDeities(){
  const n=++seq;
  options(remote,[]);options(local,projectOptions());options(sources,catalogOptions());
  if(!drive.connected()){feedback.textContent='Sign in to Google in LHS to also choose from the Drive library.';return}
  feedback.textContent='Loading Deity Library…';
  try{
   const all=await drive.list(ROOT);
   if(n!==seq||!dialog.open)return;
   const folders=all.filter(f=>f.mimeType===FOLDER&&!nonDeity.has(f.name.trim().toLowerCase()));
   const old=select.value,previous=targets.get(old);
   options(local,projectOptions(folders));
   options(remote,folders.map(f=>({kind:'drive',id:f.id,name:f.name})));options(sources,catalogOptions(folders));
   if(targets.has(old))select.value=old;
   else if(previous?.kind==='catalog'){const matched=folders.find(f=>recordForName(f.name)?.id===previous.id);if(matched)select.value='drive:'+matched.id;}
   feedback.textContent=folders.length?'':'No deity folders were found.';
  }catch{if(n===seq&&dialog.open)feedback.textContent='Could not load the Deity Library. Local projects are still available.'}
 }
 for(const event of ['lhs-drive-connected','lhs-drive-disconnected','lhs-drive-session-required'])window.addEventListener(event,listDeities);
 dialog.addEventListener('close',()=>{
  seq++;
  for(const event of ['lhs-drive-connected','lhs-drive-disconnected','lhs-drive-session-required'])window.removeEventListener(event,listDeities);
  dialog.remove();
 });
 dialog.addEventListener('cancel',e=>{e.preventDefault();location.href=cancel.href;});
 form.addEventListener('submit',e=>{
  e.preventDefault();
  try{
   const r=drafts.save(id,targets.get(select.value),name.value);
   dialog.close();history.replaceState(null,'',location.pathname);
   const note=el('p','','Draft saved to '+r.target.name+' on this browser.');note.setAttribute('role','status');workspace.append(note);
   showGallery(r.target.kind==='catalog'?r.target.id:recordForName(r.target.name)?.id);
  }catch(error){feedback.textContent=error.message;}
 });
 form.append(h,hint,label,nameLabel,feedback,actions);dialog.append(form);document.body.append(dialog);dialog.showModal();
 // The existing LHS account flow is available outside the modal.
 if(!drive.connected()){
  const signIn=button('Sign in to see Drive deities',()=>{
   dialog.close();
   drive.focusSignIn();
   workspace.append(button('Continue linking mudra',e=>{e.currentTarget.remove();chooseMudraTarget(id)}));
  });
  actions.insertBefore(signIn,save);
 }
 listDeities();
}

function status(message,action){gallery.replaceChildren(top('Deity Library'));gallery.append(el('p','',message));if(action)gallery.append(button(action.label,action.run));mountMudras()}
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
async function showGallery(preferred,fromPublic=''){
 const record=recordForId(typeof preferred==='string'?preferred:null);
 requestedRecord=record?.id??null;mode='gallery';host.hidden=true;gallery.hidden=false;folder=null;updateWorkspace();
 const seq=++generation;clearUrls();files=[];
 if(!drive.connected()){
  if(record){openReference(record,true);return;}
  renderGallery('Sign in with Google to also see your private Drive media.',{label:'Go to LHS sign-in',run:()=>drive.focusSignIn()});return;
 }
 status('Loading deity folders…');
 try{
  const all=await drive.list(ROOT);if(seq!==generation)return;
  const excluded=new Set(['app data','music albums','dharma knowledge','testing']);
  files=all.filter(x=>x.mimeType===FOLDER&&!excluded.has(x.name.trim().toLowerCase()));
  if(fromPublic){
   const exact=files.filter(f=>tidyName(f.name)===tidyName(fromPublic));
   if(exact.length===1){openFolder(exact[0]);return;}
   search=fromPublic;
   renderGallery(exact.length?'More than one entry matches. Choose a folder.':'Exact folder not available to this Google account.');
   return;
  }
  if(record){
   const match=files.find(f=>recordForName(f.name)?.id===record.id);
   if(match){openFolder(match,record.id);return;}
   openReference(record,true);return;
  }
  renderGallery();
 }catch(e){if(seq===generation){
  if(record){openReference(record,true);return;}
  if(!drive.connected())showGallery();
  else renderGallery('Could not load Drive folders: '+e.message,{label:'Retry loading folders',run:()=>showGallery()});
 }}
}
function renderGallery(message,action){
 const seq=generation;gallery.replaceChildren(top('Deity Library'));
 if(message)gallery.append(el('p','',message));
 if(action)gallery.append(button(action.label,action.run));
 const input=el('input','dg-search');input.type='search';input.placeholder='Search deities';input.value=search;
 mountMudras();gallery.append(input);const grid=el('div','dg-grid');gallery.append(grid);
 let observer;
 if('IntersectionObserver'in window)observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);cover(entry.target.dataset.folder,entry.target,seq)}},{rootMargin:'150px'});
 const draw=()=>{
  grid.replaceChildren();const query=tidyName(search);
  const entries=files.map(f=>({f,r:recordForName(f.name)}));
  for(const r of catalog)if(!entries.some(entry=>entry.r?.id===r.id))entries.push({r});
  for(const {f,r} of entries.filter(({f,r})=>[f?.name,r?.name,...(r?.aliases??[])].some(n=>tidyName(n).includes(query)))){
   const name=f?.name??r.name,card=el('button','dg-card'),thumb=el('span','dg-cover','🪷');
   card.setAttribute('aria-label',name);thumb.setAttribute('aria-hidden','true');
   card.append(thumb,el('span','dg-label',name));card.onclick=()=>f?openFolder(f):openReference(r);grid.append(card);
   if(f){thumb.dataset.folder=f.id;if(observer)observer.observe(thumb);else if(grid.children.length<=12)cover(f.id,thumb,seq);}
  }
 };
 input.oninput=()=>{search=input.value;observer?.disconnect();draw();};draw();
}
async function openFolder(f,preferred=null){
 requestedRecord=preferred;mode='folder';folder=f;const seq=++generation;clearUrls();
 gallery.replaceChildren(top(f.name,true),el('p','','Loading files…'));
 try{const items=await drive.list(f.id);if(seq===generation)renderFolder(f,items);}
 catch(e){if(seq===generation){renderFolder(f,[]);gallery.append(el('p','','Could not read Drive media: '+e.message));}}
}
function category(f){const m=f.mimeType||'';if(m===FOLDER)return'Folders';if(m.startsWith('image/'))return'Images';if(m.startsWith('video/'))return'Videos';if(m.startsWith('audio/'))return'Audio';if(m.startsWith('text/')||m.includes('document')||m==='application/pdf')return'Text & documents';return'Other files'}
function renderFolder(f,items){gallery.replaceChildren(top(f.name,true),folderDraft(f));
 const record=recordForName(f.name);if(record)gallery.append(renderReference(record));
 mountMudras({kind:'drive',id:f.id,catalogId:record?.id});for(const type of ['Folders','Images','Videos','Text & documents','Audio','Other files']){const group=items.filter(x=>category(x)===type);if(!group.length)continue;const section=el('section','dg-section');section.append(el('h3','',type+' ('+group.length+')'));for(const item of group){const row=el('div','dg-row');const b=el('button','',item.name);b.onclick=()=>item.mimeType===FOLDER?openFolder(item):preview(item,f,items);row.append(el('span','',type==='Folders'?'📁':type==='Images'?'🖼️':type==='Videos'?'🎬':type==='Audio'?'🎵':'📄'),b);section.append(row)}gallery.append(section)}if(!items.length)gallery.append(el('p','','No Drive media in this folder.'))}
async function preview(item,parent,items){const seq=++generation;clearUrls();gallery.replaceChildren(top(item.name,true));gallery.append(button('← Back to '+parent.name,()=>{++generation;clearUrls();renderFolder(parent,items)}));const target=el('div','dg-section','Loading preview…');gallery.append(target);try{const m=item.mimeType||'';if(m.startsWith('image/')||m.startsWith('video/')||m.startsWith('audio/')||m.startsWith('text/')){const blob=await drive.blob(item.id);if(seq!==generation)return;target.replaceChildren();if(m.startsWith('text/')){const contents=await blob.text();if(seq!==generation)return;const pre=el('pre','',contents.slice(0,100000));pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';target.append(pre)}else{const url=URL.createObjectURL(blob);urls.push(url);const media=el(m.startsWith('image/')?'img':m.startsWith('video/')?'video':'audio',m.startsWith('image/')?'dg-preview':'dg-video');media.src=url;if(media.tagName!=='IMG')media.controls=true;media.alt=item.name;target.append(media)}}else{target.textContent='This file opens in Google Drive.';target.append(button('Open in Drive',()=>window.open('https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view','_blank','noopener,noreferrer')))}}catch(e){if(seq===generation)target.textContent='Preview unavailable: '+e.message}}
const nav=document.querySelector('nav [data-tab="bcs"]');nav?.addEventListener('click',()=>showGallery());
const params=new URLSearchParams(location.search),pendingId=params.get('linkMudra'),catalogRoute=params.get('deity');
if(catalogRoute!==null){window.showTab?.('bcs');showGallery(catalogRoute);}else showGallery();
function openPublicSelection(){
 const view=document.documentElement.dataset.lhsView,name=window.lhsPublicDeitySelection;
 if(view!=='member'||!name||!drive.connected())return false;
 window.lhsPublicDeitySelection='';
 window.showTab?.('bcs');showGallery(null,name);return true;
}
document.addEventListener('lhs:view-change',()=>{
 if(document.documentElement.dataset.lhsView==='public')window.lhsPublicDeitySelection='';
 else queueMicrotask(openPublicSelection);
});
window.addEventListener('lhs-drive-connected',()=>{accountKey='';accountPromise=null;if(openPublicSelection())return;if(mode!=='editor')showGallery(requestedRecord)});
for(const event of ['lhs-drive-disconnected','lhs-drive-session-required'])window.addEventListener(event,()=>{accountKey='';accountPromise=null;files=[];if(mode!=='editor')showGallery(requestedRecord)});
window.lhsBcsGallery={refresh:()=>showGallery(requestedRecord)};
if(pendingId){
 window.showTab?.('bcs');
 chooseMudraTarget(pendingId);
}
window.addEventListener('storage',e=>{if(e.key==='lhs.mudra.deity-drafts.v1'&&mode==='gallery')showGallery(requestedRecord)});
})();
