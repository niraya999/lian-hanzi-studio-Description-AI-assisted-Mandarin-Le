(()=>{
const host=document.getElementById('bcsRoot'),drive=window.lhsBcsDrive;
const assets=window.lhsDeityAssets;
if(!host||!drive||!assets)return;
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
let folder=null,files=[],urls=[],generation=0,mode='gallery',search='',assetObserver=null;
const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x};
function clearUrls(){assetObserver?.disconnect();urls.forEach(x=>URL.revokeObjectURL(x));urls=[]}
function button(label,fn){const b=el('button','dg-action',label);b.type='button';b.onclick=fn;return b}
const librarySwitch=button('Deity Library',()=>showGallery()),projectsSwitch=button('Projects',()=>showEditor()),newDraft=button('＋ New draft',()=>{if(window.lhsDeityDrafts?.open())showEditor()});
workspace.append(el('h2','','Deity Studio'),el('p','','Artwork, knowledge, music and creative projects in one library.'),librarySwitch,projectsSwitch,newDraft);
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
 
 async function listDeities(){
  const n=++seq;
  options(remote,[]);options(local,projectOptions());options(sources,catalogOptions());
  if(!drive.connected()){feedback.textContent='Sign in to Google in LHS to also choose from the Drive library.';return}
  feedback.textContent='Loading Deity Library…';
  try{
   const all=await drive.list(ROOT);
   if(n!==seq||!dialog.open)return;
   const folders=assets.orderedDeityFolders(all);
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
 if(visited.has(id))return null;visited.add(id);
 const children=await drive.list(id),direct=assets.coverCandidates(children);if(direct)return direct;
 if(depth>=2)return null;
 const priority=['character','raw','storyboard'];
 const folders=children.filter(f=>f.mimeType===FOLDER),visual=folders.filter(f=>priority.includes(assets.roleOfFolder(f.name))).sort((a,b)=>priority.indexOf(assets.roleOfFolder(a.name))-priority.indexOf(assets.roleOfFolder(b.name)));
 for(const sub of (visual.length?visual:folders.filter(f=>!assets.roleOfFolder(f.name))).slice(0,8)){try{const found=await findArtwork(sub.id,depth+1,visited);if(found)return found}catch{}}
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
async function fileThumbnail(first,container,seq){
 try{
  if(!first||seq!==generation||!container.isConnected)return;
  const scope=await accountScope();if(seq!==generation||!container.isConnected)return;
  const key=scope?new URL('/__bcs_thumb__/'+scope+'/'+encodeURIComponent(first.id)+'/'+encodeURIComponent(first.modifiedTime||'unknown'),location.origin).href:null;
  let blob=key?await cacheGet(key).catch(()=>null):null;
  if(!blob){blob=await drive.blob(first.id);if(!blob.type.startsWith('image/'))throw Error('Not an image');blob=await shrink(blob);if(key&&seq===generation)cachePut(key,blob).catch(()=>{});}
  if(seq!==generation||!container.isConnected)return;
  const url=URL.createObjectURL(blob),img=el('img');img.alt=first.name||'Deity artwork';
  img.onload=()=>{if(seq===generation&&container.isConnected){urls.push(url);container.replaceChildren(img)}else URL.revokeObjectURL(url)};
  img.onerror=()=>{URL.revokeObjectURL(url);container.title='Image preview could not be decoded'};
  img.src=url;
 }catch{if(seq===generation&&container.isConnected)container.title='Artwork preview unavailable';}
}
async function cover(id,container,seq){
 try{const first=await findArtwork(id);if(!first){if(seq===generation&&container.isConnected)container.title='No artwork available';return;}await fileThumbnail(first,container,seq);}
 catch{if(seq===generation&&container.isConnected)container.title='Artwork preview unavailable';}
}
async function showGallery(preferred,fromPublic=''){
 const record=recordForId(typeof preferred==='string'?preferred:null);
 requestedRecord=record?.id??null;mode='gallery';host.hidden=true;gallery.hidden=false;folder=null;updateWorkspace();
 const seq=++generation;clearUrls();files=[];
 if(!drive.connected()){
  if(record){openReference(record,true);return;}
  renderGallery('Sign in with Google to also see your private Drive media.',{label:'Go to LHS sign-in',run:()=>drive.focusSignIn()});return;
 }
 status('Loading Deity Library…');
 try{
  const all=await drive.list(ROOT);if(seq!==generation)return;
  files=assets.orderedDeityFolders(all);
  if(fromPublic){
   const exact=files.filter(f=>tidyName(f.name)===tidyName(fromPublic));
   if(exact.length===1){openFolder(exact[0]);return;}
   search=fromPublic;
   renderGallery(exact.length?'More than one entry matches. Choose a collection.':'Exact deity is not available to this Google account.');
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
  else renderGallery('Could not load Deity Library: '+e.message,{label:'Retry library',run:()=>showGallery()});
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
   card.append(thumb,el('span','dg-label',name));if(f?.collectionCount>1)card.append(el('span','dg-collection','Collection '+f.collectionNumber+' / '+f.collectionCount));card.onclick=()=>f?openFolder(f):openReference(r);grid.append(card);
   if(f){thumb.dataset.folder=f.id;if(observer)observer.observe(thumb);else if(grid.children.length<=12)cover(f.id,thumb,seq);}
  }
 };
 input.oninput=()=>{search=input.value;observer?.disconnect();draw();};draw();
}
async function openFolder(f,preferred=null){
 requestedRecord=preferred;mode='folder';folder=f;const seq=++generation;clearUrls();
 gallery.replaceChildren(top(f.name,true),el('p','','Loading artwork, knowledge and media…'));
 const record=recordForName(f.name);if(record)gallery.append(renderReference(record));
 try{
  const model=await assets.collect(f,drive,{alive:()=>seq===generation&&drive.connected()});
  if(seq!==generation||model.cancelled)return;
  renderDeity(f,model);
 }catch{if(seq===generation){gallery.replaceChildren(top(f.name,true),el('p','','Could not load this deity.'));if(record)gallery.append(renderReference(record));gallery.append(button('Retry',()=>openFolder(f,preferred)));}}
}
const roleTabs=[
 {id:'all',label:'Overview',roles:assets.roles.map(r=>r.id)},
 {id:'visual',label:'Artwork',roles:['character','raw','storyboard']},
 {id:'film',label:'Video',roles:['teaser','music-video']},
 {id:'sound',label:'Music & lyrics',roles:['music','lyrics']},
 {id:'learning',label:'Knowledge & sources',roles:['knowledge','source','map','caption','other']}
];
function assetCard(item,role,parent,model,seq){
 const type=item.mimeType||'',card=el('button','dg-asset-card'),visual=el('span','dg-asset-visual',role.icon),body=el('span','dg-asset-body');
 const title=el('strong','',item.name);body.append(title);
 const label=type.startsWith('image/')?'Image':type.startsWith('video/')?'Watch video':type.startsWith('audio/')?'Play audio':type==='application/vnd.google-apps.document'?'Read document':type==='application/vnd.google-apps.presentation'?'Open content map':type==='application/pdf'?'PDF':type.startsWith('text/')?'Read text':'Open file';
 body.append(el('small','',label));if(item.path?.length>1)body.append(el('small','dg-asset-location',item.path.slice(1).join(' / ')));
 card.type='button';card.setAttribute('aria-label',item.name);visual.setAttribute('aria-hidden','true');card.append(visual,body);card.onclick=()=>preview(item,parent,model);
 if(type.startsWith('image/'))observeAsset(visual,item,seq);
 return card;
}
function observeAsset(node,item,seq){
 if('IntersectionObserver'in window){
  if(!assetObserver)assetObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){assetObserver?.unobserve(e.target);const info=e.target.__assetThumb;if(info&&info.seq===generation)void fileThumbnail(info.item,e.target,info.seq)}},{rootMargin:'100px'});
  node.__assetThumb={item,seq};assetObserver.observe(node);
 }else void fileThumbnail(item,node,seq);
}
function renderDeity(f,model,tabId='all'){
 const seq=generation;assetObserver?.disconnect();assetObserver=null;gallery.replaceChildren(top(f.name,true));
 const hero=el('div','dg-record-hero'),art=el('div','dg-record-art','🪷'),meta=el('div','dg-record-meta');
 const image=assets.preferredArtwork(model.groups);art.setAttribute('aria-label',image?'Deity artwork':'No artwork available');
 if(image){observeAsset(art,image,seq);art.onclick=()=>preview(image,f,model);art.setAttribute('role','button');art.tabIndex=0;art.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();preview(image,f,model);}};}
 meta.append(el('span','dg-record-kicker','PRIVATE DEITY COLLECTION'),el('h3','',f.name));
 if(f.collectionCount>1)meta.append(el('p','','Collection '+f.collectionNumber+' of '+f.collectionCount+' · separate source'));
 const stats=el('div','dg-record-stats'),count=(ids)=>ids.reduce((n,k)=>n+(model.groups[k]?.length||0),0);
 for(const [value,label] of [[model.total,'Assets'],[count(['character','raw','storyboard']),'Artwork'],[count(['teaser','music-video','music']),'Media'],[count(['knowledge','source','lyrics','caption','map','other']),'Documents']]){
  const stat=el('span','dg-stat');stat.append(el('strong','',String(value)),el('small','',label));stats.append(stat);
 }
 meta.append(stats,folderDraft(f));if(!image)meta.append(el('p','dg-muted','No character artwork was found in this collection.'));hero.append(art,meta);gallery.append(hero);
 const record=recordForName(f.name);if(record)gallery.append(renderReference(record));mountMudras({kind:'drive',id:f.id,catalogId:record?.id});
 if(model.issues.length||model.truncated){const notice=el('p','dg-notice',model.rootError?'Could not read this collection.':(model.issues.length?model.issues.length+' asset group(s) unavailable. ':'')+(model.truncated?'Showing a bounded catalog; some assets may remain.':''));notice.setAttribute('role','status');gallery.append(notice,button('Retry',()=>openFolder(f,requestedRecord)));}
 if(!model.total){gallery.append(el('p','dg-empty',model.issues.length?'No assets could be loaded yet.':'No files have been added to this collection yet.'));return;}
 const tabs=el('div','dg-record-tabs'),content=el('div','dg-record-content');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Deity content');
 function setTab(id){
  tabId=id;content.replaceChildren();for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.section===id));const selection=roleTabs.find(t=>t.id===id)||roleTabs[0];
  for(const role of assets.roles.filter(r=>selection.roles.includes(r.id))){
   const items=model.groups[role.id]||[];if(!items.length)continue;
   const section=el('section','dg-content-section');section.append(el('h3','',role.label+' · '+items.length));const grid=el('div','dg-asset-grid');items.forEach(item=>grid.append(assetCard(item,role,f,model,seq)));section.append(grid);content.append(section);
  }
  if(!content.children.length)content.append(el('p','dg-empty','No assets in this category.'));
 }
 for(const t of roleTabs){const b=button(t.label,()=>setTab(t.id));b.dataset.section=t.id;if(t.id!=='all'&&!count(t.roles))b.disabled=true;tabs.append(b);}
 gallery.append(tabs,content);setTab(tabId);
}
async function preview(item,parent,model){
 const seq=++generation;assetObserver?.disconnect();assetObserver=null;clearUrls();gallery.replaceChildren(top(item.name,true));
 gallery.append(button('← Back to '+parent.name,()=>{++generation;clearUrls();renderDeity(parent,model);}));
 const target=el('div','dg-section dg-asset-preview','Loading preview…');gallery.append(target);
 try{
  const m=item.mimeType||'';
  if(m==='application/vnd.google-apps.document'&&drive.exportText){
   const contents=await drive.exportText(item.id);if(seq!==generation)return;target.replaceChildren();const article=el('article','dg-document-text',String(contents).slice(0,100000));target.append(article);const a=sourceLink('Open original document','https://docs.google.com/document/d/'+encodeURIComponent(item.id)+'/edit');if(a)target.append(a);
  }else if(m.startsWith('image/')||m.startsWith('video/')||m.startsWith('audio/')||m.startsWith('text/')){
   const blob=await drive.blob(item.id);if(seq!==generation)return;target.replaceChildren();
   if(m.startsWith('text/')){const contents=await blob.text();if(seq!==generation)return;target.append(el('article','dg-document-text',contents.slice(0,100000)));}
   else{const url=URL.createObjectURL(blob);urls.push(url);const media=el(m.startsWith('image/')?'img':m.startsWith('video/')?'video':'audio',m.startsWith('image/')?'dg-preview':'dg-video');media.src=url;if(media.tagName!=='IMG')media.controls=true;media.alt=item.name;target.append(media);}
  }else{target.replaceChildren(el('p','','Open the original asset in Google Drive.'));const a=sourceLink('Open in Drive','https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view');if(a)target.append(a);}
 }catch{if(seq===generation){target.replaceChildren(el('p','','Preview unavailable. Open the original file in Google Drive.'));const a=sourceLink('Open in Drive','https://drive.google.com/file/d/'+encodeURIComponent(item.id)+'/view');if(a)target.append(a);}}
}
style.textContent+=`
#bcsGallery{max-width:1180px;margin-inline:auto;padding:12px 14px 100px}
#bcsGallery .dg-grid{grid-template-columns:repeat(auto-fill,minmax(min(100%,150px),1fr));gap:12px;margin-top:12px}
#bcsGallery .dg-card{margin:0;min-width:0;background:#20232d;border-color:#574e42}
#bcsGallery .dg-collection{display:block;padding:0 10px 8px;color:#a9acbd;font-size:.72rem}
#bcsGallery .dg-record-hero{display:grid;grid-template-columns:minmax(0,1fr);gap:18px;align-items:center;border:1px solid #6d5944;border-radius:20px;padding:16px;background:radial-gradient(ellipse at top left,#443024,#20232d 68%);margin:0 0 16px}
#bcsGallery .dg-record-art{display:grid;place-items:center;border-radius:14px;background:#2d3441;min-height:180px;aspect-ratio:4/3;font-size:54px;overflow:hidden;color:#c7a16e}
#bcsGallery .dg-record-art img{width:100%;height:100%;object-fit:contain}
#bcsGallery .dg-record-meta{min-width:0}
#bcsGallery .dg-record-meta h3{font-size:clamp(1.15rem,3vw,1.75rem);margin:.2rem 0 .9rem;overflow-wrap:anywhere;color:#f4dfb6}
#bcsGallery .dg-record-kicker{font-size:11px;color:#d7b783;letter-spacing:.14em}
#bcsGallery .dg-record-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:10px}
#bcsGallery .dg-stat{background:#181a23;border:1px solid #55505a;border-radius:9px;padding:10px;display:grid;gap:4px}
#bcsGallery .dg-stat strong{font-size:1.25rem;color:#f4dfb6}
#bcsGallery .dg-stat small{font-size:.77rem;color:#b9bdc9}
#bcsGallery .dg-record-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0}
#bcsGallery .dg-record-tabs button{margin:0;min-height:44px}
#bcsGallery .dg-record-tabs button[aria-pressed=true]{border-color:#ddbd7f;background:#674d32;color:#fff2d4}
#bcsGallery .dg-record-tabs button:disabled{opacity:.5;cursor:default}
#bcsGallery .dg-content-section{margin:0 0 16px;padding:12px;border:1px solid #414651;background:#1b1e28;box-shadow:none}
#bcsGallery .dg-content-section h3{margin:0 0 10px;color:#ead6b0}
#bcsGallery .dg-asset-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,170px),1fr));gap:10px}
#bcsGallery .dg-asset-card{display:grid;grid-template-rows:auto 1fr;text-align:left;margin:0;padding:0;overflow:hidden;background:#272b37;border:1px solid #515563;min-width:0;color:#f1f2f5}
#bcsGallery .dg-asset-visual{display:grid;place-items:center;min-height:82px;aspect-ratio:16/10;background:#323746;color:#dcb97d;font-size:30px}
#bcsGallery .dg-asset-visual img{width:100%;height:100%;object-fit:cover}
#bcsGallery .dg-asset-body{padding:10px;display:grid;gap:4px;overflow-wrap:anywhere}
#bcsGallery .dg-asset-body strong{font-size:.9rem;line-height:1.35}
#bcsGallery .dg-asset-body small{font-size:.76rem;color:#c6cbd9}
#bcsGallery .dg-asset-location{font-size:.7rem!important;color:#9b9fad!important}
#bcsGallery .dg-document-text{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.85;background:#191c25;border:1px solid #3f4754;border-radius:12px;padding:clamp(12px,3vw,24px);margin:12px 0;color:#e9e6e1}
#bcsGallery .dg-notice,#bcsGallery .dg-empty{background:#252734;border:1px solid #555563;border-radius:12px;padding:12px;color:#c7cad4}
#bcsGallery .dg-muted{color:#b9bdc9;font-size:.86rem}
#bcsGallery button:focus-visible,#bcsGallery [tabindex]:focus-visible{outline:2px solid #efd08c;outline-offset:2px}
@media(min-width:700px){#bcsGallery .dg-record-hero{grid-template-columns:minmax(0,.58fr) minmax(0,1fr)}#bcsGallery .dg-record-stats{grid-template-columns:repeat(4,minmax(0,1fr))}#bcsGallery .dg-grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}}
`;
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
