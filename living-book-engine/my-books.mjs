import { effects, suggestEffect, chapterTarget, chapterKey, cleanExperience, previewEffect } from './chapter-experience.mjs?v=2';
import { EPUB_BOOKS, publishedBooks } from './published-books.mjs?v=act2-multilingual-1';
import { createBookAction } from './book-actions.mjs?v=1';

const DRIVE = 'https://www.googleapis.com/drive/v3/';
const UPLOAD_ROOT = 'https://www.googleapis.com/upload/drive/v3/files';
const UPLOAD = UPLOAD_ROOT+'?uploadType=multipart&fields=id';
const LIMIT = 96 * 1024 * 1024;
const ENTRY_LIMIT = 18 * 1024 * 1024;
const CATALOG = "appProperties has { key='lhsKind' and value='my-book-v1' }";
const PROFILE = "appProperties has { key='lhsKind' and value='book-profile-v1' }";
const isPublished = id=>Object.values(EPUB_BOOKS).some(book=>book.id===id);
const usableCatalog = f=>f.ownedByMe===true&&f.shared===false&&!f.trashed&&f.mimeType==='application/json'&&VALID_ID.test(f.id||'')&&+f.size<=325000;
const VALID_ID = /^[A-Za-z0-9_-]{5,180}$/;
const coverPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0,n);
const fquery = ({q,fields,pageToken}) => new URLSearchParams({q,fields,pageSize:'100',...(pageToken?{pageToken}:{})});
const publishedYear = value => /^(?:1[0-9]{3}|20[0-9]{2}|21[0-9]{2})$/.test(clean(value,12)) ? clean(value,12) : '';
const genres = value => [...new Set(String(value || '').split(/[,;]+/).map(v=>clean(v,45)).filter(Boolean))].slice(0,6).join(';');
const epub = f => !f.trashed && (f.mimeType === 'application/epub+zip' || /\.epub$/i.test(f.name || ''));
export function shareDriveBook(fileId) {
  if (!VALID_ID.test(fileId || '')) throw new Error('Book link unavailable.');
  return 'https://drive.google.com/file/d/' + fileId + '/view';
}
export async function showShareLink(url) {
  const dialog = document.createElement('dialog');
  dialog.className = 'my-books-share';
  dialog.dataset.lhsBookShare = '';
  dialog.innerHTML = '<h2>Share Book</h2><p>This link does not change Google Drive permissions.</p><label>Book link <input readonly></label><div class="mb-actions"><button type="button" data-copy>Copy link</button><button type="button" data-close>Close</button></div><p role="status"></p>';
  const input = dialog.querySelector('input');
  input.value = url;
  dialog.querySelector('[data-copy]').onclick = async () => {
    try { await navigator.clipboard.writeText(url); dialog.querySelector('[role=status]').textContent = 'Link copied.'; }
    catch { input.focus(); input.select(); dialog.querySelector('[role=status]').textContent = 'Press Ctrl+C (or Copy on mobile).'; }
  };
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
  input.focus(); input.select();
}
export function createMyBooksStore({fetchImpl=fetch} = {}) {
  async function request(session, path, options = {}) {
    if (!session?.token || !session?.accountId) throw new Error('Sign in with Google to use My Books.');
    const response = await fetchImpl(path.startsWith(UPLOAD_ROOT) ? path : DRIVE + path, {
      ...options, headers:{...options.headers,Authorization:'Bearer ' + session.token}, cache:'no-store'
    });
    if (!response.ok) {
      const e = new Error(response.status === 403 ? 'Google Drive denied access. Check this account’s file access or authorize Drive save.' : 'Google Drive request failed (HTTP ' + response.status + ').');
      e.status = response.status;
      throw e;
    }
    return response;
  }
  async function enumerate(session,q,fields,maxPages=3) {
    const files = [];
    let pageToken;
    for (let i=0;i<maxPages;i++) {
      const v=await (await request(session,'files?'+fquery({q,fields:'nextPageToken,files('+fields+')',pageToken}))).json();
      files.push(...(v.files || []));
      pageToken=v.nextPageToken;
      if (!pageToken) break;
    }
    return files;
  }
  async function metadata(session,id) {
    shareDriveBook(id);
    const f=await (await request(session,'files/'+id+'?fields=id,name,mimeType,size,trashed,capabilities(canDownload)&supportsAllDrives=true')).json();
    if (f.id!==id || !epub(f) || f.capabilities?.canDownload===false || !Number.isSafeInteger(+f.size) || +f.size<22 || +f.size>LIMIT) {
      throw new Error('Choose a downloadable EPUB no larger than 96 MB.');
    }
    return f;
  }
  async function download(session, id) {
    const file = await metadata(session,id);
    const response=await request(session,'files/'+id+'?alt=media&supportsAllDrives=true');
    if (!response.body?.getReader) throw new Error('This browser cannot stream the EPUB safely.');
    const reader=response.body.getReader();
    const chunks=[];
    let n=0;
    try {
      for (;;) {
        const {done,value}=await reader.read();
        if (done) break;
        n+=value.byteLength;
        if(n>LIMIT || n>+file.size) { await reader.cancel(); throw new Error('The EPUB changed while downloading or exceeds the size limit.'); }
        chunks.push(value);
      }
    } finally { reader.releaseLock(); }
    if(n!==+file.size) throw new Error('The EPUB changed while downloading. Try again.');
    const bytes=new Uint8Array(n);
    let pos=0;
    for(const chunk of chunks){bytes.set(chunk,pos);pos+=chunk.length;}
    return {file,bytes:bytes.buffer};
  }
  async function list(session) {
    const files=await enumerate(session,"trashed = false and 'me' in owners and "+CATALOG,'id,mimeType,ownedByMe,shared,size,appProperties');
    const byFile=new Map();
    for(const f of files) {
      if(!usableCatalog(f)||
        !VALID_ID.test(f.appProperties?.lhsEpub||'')) continue;
      try{
        const v=await (await request(session,'files/'+f.id+'?alt=media')).json();
        if(v.version!==1||v.fileId!==f.appProperties.lhsEpub||!clean(v.title,150)) continue;
        if(!byFile.has(v.fileId)) byFile.set(v.fileId,{...safe(v),catalogId:f.id});
      }catch(error){if(error.status!==403&&error.status!==404&&!(error instanceof SyntaxError))throw error;}
    }
    return [...byFile.values()].sort((a,b)=>a.title.localeCompare(b.title));
  }
  function safe(v) {
    return {version:1,fileId:v.fileId,title:clean(v.title,150),language:clean(v.language,32),year:publishedYear(v.year),genres:genres(v.genres),
      experience:cleanExperience(v.experience),cover:typeof v.cover==='string'&&v.cover.length<=48000&&coverPattern.test(v.cover)?v.cover:''};
  }
  async function listProfiles(session) {
    const files=await enumerate(session,"trashed = false and 'me' in owners and "+PROFILE,'id,mimeType,ownedByMe,shared,size,appProperties');
    const result=new Map();
    for(const f of files){
      const id=f.appProperties?.lhsBook;
      if(!usableCatalog(f)||f.appProperties?.lhsKind!=='book-profile-v1'||!isPublished(id)||result.has(id))continue;
      try{
        const v=await (await request(session,'files/'+f.id+'?alt=media')).json();
        if(v.version===1&&v.publishedId===id&&clean(v.title,150))result.set(id,{...safe(v),publishedId:id,catalogId:f.id});
      }catch(error){if(error.status!==403&&error.status!==404&&!(error instanceof SyntaxError))throw error;}
    }
    return result;
  }
  async function patchCatalog(session,catalogId,key,value,kind,record) {
    if(!VALID_ID.test(catalogId||''))throw new Error('This book setting is no longer available. Reopen Manage Books.');
    const meta=await (await request(session,'files/'+catalogId+'?fields=id,mimeType,ownedByMe,shared,trashed,size,appProperties')).json();
    if(!usableCatalog(meta)||meta.id!==catalogId||meta.appProperties?.lhsKind!==kind||meta.appProperties?.[key]!==value)
      throw new Error('This file is not a private settings record you can edit.');
    const response=await request(session,UPLOAD_ROOT+'/'+catalogId+'?uploadType=media&fields=id',{
      method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(record)
    });
    if((await response.json()).id!==catalogId)throw new Error('Drive did not confirm the changes.');
  }
  async function update(session,record) {
    const v=safe(record);
    if(!v.title||!VALID_ID.test(v.fileId||''))throw new Error('Enter a book title.');
    await patchCatalog(session,record.catalogId,'lhsEpub',v.fileId,'my-book-v1',v);
  }
  async function saveProfile(session,record){
    const id=record.publishedId;
    if(!isPublished(id)||!clean(record.title,150))throw new Error('Enter a book title.');
    const v={...safe({...record,fileId:undefined}),publishedId:id};
    const existing=(await listProfiles(session)).get(id);
    if(existing)await patchCatalog(session,existing.catalogId,'lhsBook',id,'book-profile-v1',v);
    else await createRecord(session,{name:'LHS Book Settings '+id+'.json',mimeType:'application/json',appProperties:{lhsKind:'book-profile-v1',lhsBook:id}},v);
  }
  async function add(session, record) {
    const v=safe(record);
    if(!v.title || !VALID_ID.test(v.fileId||''))throw new Error('Enter a book title and select an EPUB.');
    await metadata(session,v.fileId);
    if((await list(session)).some(x=>x.fileId===v.fileId))throw new Error('That EPUB is already on My Books.');
    return createRecord(session,{name:'LHS My Book '+crypto.randomUUID()+'.json',mimeType:'application/json',appProperties:{lhsKind:'my-book-v1',lhsEpub:v.fileId}},v);
  }
  async function createRecord(session,meta,v) {
    const boundary='lhs_epub_'+crypto.randomUUID().replaceAll('-','');
    const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(v)+'\r\n--'+boundary+'--\r\n';
    const response=await request(session,UPLOAD,{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
    const saved=await response.json();
    if(!VALID_ID.test(saved.id||''))throw new Error('Drive did not confirm the saved book.');
    return saved.id;
  }
  async function choices(session,term='') {
    const search=clean(term,90).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const q="trashed = false and (mimeType = 'application/epub+zip' or name contains '.epub')"+(search?" and name contains '"+search+"'":'');
    return (await enumerate(session,q,'id,name,mimeType,trashed',1)).filter(f=>VALID_ID.test(f.id||'')&&epub(f));
  }
  return {choices,list,download,add,update,listProfiles,saveProfile};
}

// Check the central directory before JSZip inflates any content. Zero/oversized,
// multi-volume and ZIP64 inputs are not supported by this reader.
export function guardEpubZip(bytes) {
  const d=new DataView(bytes), len=d.byteLength;
  if(len<22||len>LIMIT)throw new Error('The EPUB size is outside the supported range.');
  let eocd=-1;
  for(let i=len-22;i>=Math.max(0,len-65557);i--) if(d.getUint32(i,true)===0x06054b50&&i+22+d.getUint16(i+20,true)===len){eocd=i;break;}
  const err=()=>new Error('Unsupported or oversized EPUB archive.');
  if(eocd<0||d.getUint16(eocd+4,true)||d.getUint16(eocd+6,true)||d.getUint16(eocd+8,true)!==d.getUint16(eocd+10,true))throw err();
  const entries=d.getUint16(eocd+10,true), end=d.getUint32(eocd+12,true)+d.getUint32(eocd+16,true);
  let pos=d.getUint32(eocd+16,true), total=0;
  if(!entries||entries>1600||end!==eocd)throw err();
  for(let i=0;i<entries;i++) {
    if(pos+46>end||d.getUint32(pos,true)!==0x02014b50||(d.getUint16(pos+8,true)&1))throw err();
    const size=d.getUint32(pos+24,true);
    total+=size;
    if(size>ENTRY_LIMIT||total>180*1024*1024)throw err();
    pos+=46+d.getUint16(pos+28,true)+d.getUint16(pos+30,true)+d.getUint16(pos+32,true);
  }
  if(pos!==end)throw err();
}

// Bound the actual decompressed output as well as its claimed directory size.
export function boundedEpubEntries(zip) {
  let total=0;
  return {file(path){
    const entry=zip.file(path);
    if(!entry)return null;
    return {async(type){
      return new Promise((resolve,reject)=>{
        const stream=entry.internalStream('uint8array');
        const pieces=[];
        let size=0,failed=false;
        stream.on('data',part=>{
          if(failed)return;
          size+=part.length;total+=part.length;
          if(size>ENTRY_LIMIT||total>180*1024*1024){failed=true;stream.pause();pieces.length=0;reject(new Error('The expanded EPUB exceeds the reader’s limit.'));return;}
          pieces.push(part);
        }).on('error',reject).on('end',()=>{
          if(failed)return;
          if(type==='blob'){resolve(new Blob(pieces));return;}
          if(type==='text'){const decoder=new TextDecoder();resolve(pieces.map(x=>decoder.decode(x,{stream:true})).join('')+decoder.decode());return;}
          const data=new Uint8Array(size);let offset=0;
          for(const piece of pieces){data.set(piece,offset);offset+=piece.length;}
          resolve(data);
        }).resume();
      });
    }};
  }};
}

export async function inspectPersonalEpub(bytes, fallback, JSZip) {
  guardEpubZip(bytes);
  const zip=boundedEpubEntries(await JSZip.loadAsync(bytes));
  const xml=async path=>{
    if(!zip.file(path))throw new Error('The EPUB package is incomplete.');
    const source=await zip.file(path).async('text');
    if(source.length>512000 || /<!DOCTYPE/i.test(source))throw new Error('Unsupported EPUB package metadata.');
    const doc=new DOMParser().parseFromString(source,'application/xml');
    if(doc.querySelector('parsererror'))throw new Error('The EPUB package is invalid.');
    return doc;
  };
  const elems=(doc,tag)=>Array.from(doc.getElementsByTagName('*')).filter(n=>n.localName===tag);
  const container=await xml('META-INF/container.xml');
  const path=elems(container,'rootfile')[0]?.getAttribute('full-path');
  if(!path)throw new Error('The EPUB package is missing.');
  const opf=await xml(path);
  if(!elems(opf,'itemref').length)throw new Error('The EPUB has no readable sections.');
  const title=clean(elems(opf,'title')[0]?.textContent||fallback?.replace(/\.epub$/i,''),150);
  const language=clean(elems(opf,'language')[0]?.textContent,32);
  const year=publishedYear(elems(opf,'date')[0]?.textContent?.trim().match(/^\d{4}(?=-|$)/)?.[0]);
  const subjects=genres(elems(opf,'subject').map(n=>n.textContent).join(';'));
  const legacy=elems(opf,'meta').find(n=>n.getAttribute('name')==='cover')?.getAttribute('content');
  const coverItem=elems(opf,'item').find(n=>(n.getAttribute('properties')||'').split(/\s+/).includes('cover-image')||(legacy&&n.getAttribute('id')===legacy));
  let cover='';
  const type=coverItem?.getAttribute('media-type');
  const href=coverItem?.getAttribute('href');
  if(href&&['image/jpeg','image/png','image/webp'].includes(type))try {
    const url=new URL(href,'https://epub.invalid/'+path);
    const f=url.origin==='https://epub.invalid'&&zip.file(decodeURIComponent(url.pathname.slice(1)));
    if(f) {
      const blob=new Blob([await f.async('uint8array')],{type});
      if(blob.size<=ENTRY_LIMIT){
        const bitmap=await createImageBitmap(blob,{resizeWidth:200,resizeQuality:'medium'});
        try {
          const canvas=document.createElement('canvas');
          canvas.width=bitmap.width;canvas.height=Math.min(360,bitmap.height);
          canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
          const data=canvas.toDataURL('image/jpeg',.72);
          if(data.length<=48000)cover=data;
        } finally { bitmap.close(); }
      }
    }
  } catch { /* missing/invalid cover uses a placeholder */ }
  const chapters=[];
  try {
    const manifest=elems(opf,'item');
    const items=new Map(manifest.map(n=>[n.getAttribute('id'),n]));
    const spine=elems(opf,'itemref').map(n=>items.get(n.getAttribute('idref'))).filter(n=>n&&/\.(xhtml|html?)$/i.test(n.getAttribute('href')||''));
    const navItem=manifest.find(n=>(n.getAttribute('properties')||'').split(/\s+/).includes('nav'));
    const paths=new Set(spine.filter(n=>n!==navItem).map(n=>chapterTarget(path,n.getAttribute('href'))?.path).filter(Boolean));
    const cache=new Map();
    async function getDoc(file){
      if(cache.has(file))return cache.get(file);
      const entry=zip.file(file);
      const source=entry?await entry.async('text'):'';
      // Parse into an inert XML document, not an HTML context which might fetch resources.
      const doc=source.length<=512000&&!/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(source)?new DOMParser().parseFromString(source.replace(/<!DOCTYPE[^>]*>/ig,''),'application/xhtml+xml'):null;
      const valid=doc?.querySelector('parsererror')?null:doc;
      cache.set(file,valid);return valid;
    }
    async function add(target,label){
      if(!target?.key||target.key.length>360||!paths.has(target.path)||chapters.some(c=>c.key===target.key)||chapters.length>=120)return;
      const doc=await getDoc(target.path);
      const anchor=target.fragment?doc?.getElementById(target.fragment):null;
      if(target.fragment&&!anchor)return;
      // Limit a chapter range to before the next same-level heading where possible.
      let excerpt='';
      if(anchor){
        const heading=/^h[1-6]$/i.test(anchor.localName)?anchor:anchor.closest('h1,h2,h3,h4,h5,h6');
        if(heading){
          for(let node=heading.nextElementSibling;node&&excerpt.length<6400;node=node.nextElementSibling){
            if(/^h[1-6]$/i.test(node.localName)&&+node.localName.slice(1)<=+heading.localName.slice(1))break;
            if(!/^(script|style)$/i.test(node.localName))excerpt+=' '+node.textContent.slice(0,6400);
          }
        }
      }else{
        const body=elems(doc||{getElementsByTagName:()=>[]},'body')[0];
        body?.querySelectorAll('script,style').forEach(n=>n.remove());
        excerpt=body?.textContent?.slice(0,6400)||'';
      }
      const name=clean(label,130)||'Section '+(chapters.length+1);
      chapters.push({key:target.key,label:name,suggestion:suggestEffect(name,excerpt)});
    }
    const navPath=navItem&&chapterTarget(path,navItem.getAttribute('href'))?.path;
    const navs=navPath?elems(await getDoc(navPath)||{getElementsByTagName:()=>[]},'nav'):[];
    const nav=navs.find(n=>n.getAttribute('epub:type')==='toc'||n.getAttributeNS('http://www.idpf.org/2007/ops','type')==='toc')||navs[0];
    if(nav)for(const link of elems(nav,'a').slice(0,120)){const href=link.getAttribute('href');if(href)await add(chapterTarget(navPath,href),link.textContent);}
    if(!chapters.length)for(const file of [...paths].slice(0,120)){
      const doc=await getDoc(file);
      const heading=doc?.querySelector('h1,h2,h3');
      if(heading)await add({path:file,fragment:'',key:chapterKey(file)},heading.textContent);
    }
  } catch { /* A book can still be added without chapter experience. */ }
  return {title,language,year,genres:subjects,cover,chapters};
}

export function mountMyBooks({shelf,settings,getSession,openBook,loadZip,onSaved,onProfiles,resolvePublishedFile,requestDriveSave,musicLibrary,store=createMyBooksStore()}) {
  if (!shelf && !settings) return {reset(){},refresh(){}};
  const root=document.createElement('section');
  if (settings) {
    root.className='studio-settings-category my-books-settings';
    root.setAttribute('aria-label','Living Book settings');
    root.innerHTML='<h3 class="studio-settings-category-title">Living Book</h3><div class="settings-group"><p>Add an EPUB from Google Drive to your private shelf.</p><div class="mb-actions"><button type="button" data-mb-add>＋ Add Book</button><button type="button" data-mb-manage>Manage Books</button></div><p data-mb-state role="status"></p><div data-mb-items hidden></div></div>';
    settings.append(root);
  } else {
    root.className='shelf my-books';
    root.setAttribute('aria-label','My Books');
    root.innerHTML='<div class="section-heading"><div><p class="eyebrow">PRIVATE LIBRARY</p><h2>My Books</h2></div></div><p class="privacy-note" data-mb-state role="status">Connect Google Drive to show your private books.</p><div data-mb-items></div>';
    shelf.after(root);
  }
  const sheet=document.createElement('dialog');
  sheet.className='my-books-share';
  sheet.innerHTML='<h2>Add EPUB from Drive</h2><div class="mb-actions" data-mb-search-bar><label>Find an EPUB <input type="search" placeholder="File name" data-mb-search maxlength="90"></label><button type="button" data-mb-find>Search</button></div><div data-mb-list></div><button type="button" data-mb-back hidden>Back to books</button><div data-mb-edit hidden><img data-mb-cover alt="" hidden><label>Book title <input data-mb-title maxlength="150"></label><label>Language <input data-mb-language placeholder="e.g. id or zh-Hant" maxlength="32"></label><label>Published year <input data-mb-year inputmode="numeric" placeholder="Optional" maxlength="4"></label><label>Genre <input data-mb-genres placeholder="Optional, separated by commas" maxlength="180"></label><details data-mb-experience hidden><summary>Chapter Experience</summary><p>Pick music and effects for each chapter, or suggest effects based on its atmosphere.</p><label>Chapter <select aria-label="Chapter" data-mb-chapter></select></label><div class="mb-actions"><button type="button" data-mb-auto>Auto-assign animations</button><button type="button" data-mb-preview>Preview effect</button></div><label>Visual effect <select aria-label="Visual effect" data-mb-effect></select></label><div data-mb-visual hidden aria-hidden="true"></div><label>Music album <select aria-label="Music album" data-mb-album></select></label><label>Track <select aria-label="Track" data-mb-track></select></label><p data-mb-experience-status role="status"></p></details><div class="mb-actions"><button type="button" data-mb-save>Add to Shelf</button><button type="button" data-mb-permission hidden>Authorize Drive save</button></div></div><p data-mb-note role="status" aria-live="polite"></p><button type="button" data-mb-close>Close</button>';
  if (settings) document.body.append(sheet);
  const q=(s)=>sheet.querySelector(s);
  const state=root.querySelector('[data-mb-state]');
  const items=root.querySelector('[data-mb-items]');
  const note=q('[data-mb-note]');
  const edit=q('[data-mb-edit]');
  const select=q('[data-mb-list]');
  let account='', epoch=0, pending, dialogVersion=0, refreshVersion=0;
  let manageMode=false;
  const isCurrent=(s,v)=>v===epoch&&s.accountId===account;
  const mkButton=(text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;};
  const expStatus=q('[data-mb-experience-status]');
  const chapterSelect=q('[data-mb-chapter]'), effectSelect=q('[data-mb-effect]'), albumSelect=q('[data-mb-album]'), trackSelect=q('[data-mb-track]');
  let expChoices=new Map(), trackEpoch=0, libraryEpoch=0;
  const options=(select,items,empty)=>select.replaceChildren(new Option(empty,''),...items.map(x=>new Option(x.label,x.id)));
  const choice=()=>{
    if(!expChoices.has(chapterSelect.value))expChoices.set(chapterSelect.value,{effect:'',music:null});
    return expChoices.get(chapterSelect.value);
  };
  function renderExperience() {
    options(effectSelect,[...(pending?.publishedId?[{id:'off',label:'No effect'}]:[]),...Object.entries(effects).map(([id,label])=>({id,label}))],
      pending?.publishedId?'Book default':'No effect');
    ++libraryEpoch;++trackEpoch;
    expChoices=new Map((pending?.experience??[]).map(({key,...choice})=>[key,{...choice,manual:true}]));
    q('[data-mb-experience]').hidden=!pending?.chapters?.length;
    q('[data-mb-experience]').open=false;
    chapterSelect.replaceChildren(...(pending?.chapters??[]).map(c=>new Option(c.label,c.key)));
    showExperience();
    expStatus.textContent='';
  }
  async function fillTracks(selected=''){
    const version=++trackEpoch, key=chapterSelect.value, album=albumSelect.value;
    options(trackSelect,[],'No music');
    trackSelect.disabled=true;
    if(!album||album==='mute')return;
    try {
      const list=await musicLibrary()?.tracks(album);
      if(version!==trackEpoch||chapterSelect.value!==key||!sheet.open)return;
      options(trackSelect,(list||[]).map(x=>({id:x.id,label:x.name})),'No music');
      trackSelect.value=selected;
      trackSelect.disabled=false;
      expStatus.textContent=list?.length?'':'No selectable tracks in this album.';
    }catch{if(version===trackEpoch)expStatus.textContent='Could not load tracks. Reconnect Google Drive and try again.';}
  }
  function showExperience(){
    const chosen=expChoices.get(chapterSelect.value);
    effectSelect.value=chosen?.effect||'';
    previewEffect(q('[data-mb-visual]'),'');
    albumSelect.value=chosen?.mute?'mute':chosen?.music?.albumId||'';
    void fillTracks(chosen?.music?.trackId||'');
  }
  q('[data-mb-experience]').addEventListener('toggle',async()=>{
    if(!q('[data-mb-experience]').open||!pending||!musicLibrary)return;
    const v=++libraryEpoch;
    try{
      const albums=await musicLibrary()?.albums();
      if(v!==libraryEpoch||!sheet.open)return;
      options(albumSelect,[...(pending?.publishedId?[{id:'mute',label:'No music'}]:[]),...(albums||[]).map(x=>({id:x.id,label:x.name}))],pending?.publishedId?'Book default':'No music');
      showExperience();
    }catch{if(v===libraryEpoch)expStatus.textContent='Could not load Music Library.';}
  });
  chapterSelect.onchange=showExperience;
  albumSelect.onchange=()=>{Object.assign(choice(),{music:null,mute:albumSelect.value==='mute'});void fillTracks();};
  trackSelect.onchange=()=>{choice().music=trackSelect.value?{albumId:albumSelect.value,trackId:trackSelect.value,label:trackSelect.selectedOptions[0].textContent}:null;};
  effectSelect.onchange=()=>{Object.assign(choice(),{effect:effectSelect.value,manual:true});previewEffect(q('[data-mb-visual]'),'');};
  q('[data-mb-auto]').onclick=()=>{
    let count=0;
    for(const c of pending?.chapters??[]){
      const previous=expChoices.get(c.key);
      if(previous?.manual||!c.suggestion)continue;
      expChoices.set(c.key,{...previous,effect:c.suggestion});count++;
    }
    effectSelect.value=expChoices.get(chapterSelect.value)?.effect||'';
    previewEffect(q('[data-mb-visual]'),'');
    expStatus.textContent=count?count+' animation suggestions applied. Review or change any chapter before saving.':'No new confident matches. Choose an effect manually if you like.';
  };
  q('[data-mb-preview]').onclick=()=>{previewEffect(q('[data-mb-visual]'),effectSelect.value);if(!effectSelect.value||effectSelect.value==='off')expStatus.textContent='Choose an effect to preview.';};
  function cleanDialog(){
    dialogVersion++;pending=null;renderExperience();edit.hidden=true;note.textContent='';select.replaceChildren();
    for(const field of ['search','title','language','year','genres'])q('[data-mb-'+field+']').value='';
    const cover=q('[data-mb-cover]');cover.hidden=true;cover.removeAttribute('src');
    q('[data-mb-permission]').hidden=true;
  }
  function reset(){
    epoch++;refreshVersion++;account='';onProfiles?.(new Map(),'');items.replaceChildren();state.textContent=settings?'':'Connect Google Drive to show your private books.';
    if(sheet.open)sheet.close();cleanDialog();
    document.querySelectorAll('dialog[data-lhs-book-share][open]').forEach(d=>d.close());
  }
  function useAccount(s){
    if(account!==s.accountId){
      if(account&&sheet.open){sheet.close();cleanDialog();}
      epoch++;account=s.accountId;onProfiles?.(new Map(),'');items.replaceChildren();
    }
    return epoch;
  }
  function render(records,s,v){
    items.replaceChildren();
    state.textContent=records.length?'Saved privately in your Google Drive.':'No books yet. Add an EPUB from Home → Settings.';
    for(const book of records){
      const row=document.createElement('div');row.className='mb-book-row';
      Object.assign(row.dataset,{bookTitle:book.title,bookLanguage:book.language,bookYear:book.year,bookGenres:book.genres});
      const card=mkButton('',async()=>{
        try {
          const current=await getSession(false);
          if(!isCurrent(current,v))throw new Error('Your Google Drive account changed. Reopen My Books.');
          openBook({...book,id:'my-book-'+book.fileId,personal:true,accountId:s.accountId,
            bookKey:JSON.stringify([s.accountId,book.fileId]),edition:book.language||'EPUB'},card);
        } catch(error){state.textContent=error.message;}
      });
      card.className='book-card mb-book';
      const cover=document.createElement(book.cover?'img':'span');
      cover.className='mb-thumbnail';
      if(book.cover){cover.src=book.cover;cover.alt='';cover.loading='lazy';}
      else {cover.textContent='📖';cover.setAttribute('aria-hidden','true');}
      const box=document.createElement('span'); box.className='card-info';
      const title=document.createElement('strong');title.textContent=book.title;
      const language=document.createElement('span');language.textContent=(book.language||'EPUB')+' · Google Drive';
      box.append(title,language);card.append(cover,box);
      const share=createBookAction('share','Share Book',async()=>{
        try {
          const current=await getSession(false);
          if(!isCurrent(current,v))throw new Error('Your Google Drive account changed.');
          await showShareLink(shareDriveBook(book.fileId));
        } catch(error){state.textContent=error.message;}
      });
      row.append(card,share);items.append(row);
    }
  }
  async function refresh(){
    if (!shelf) return;
    let s,v;
    const version=++refreshVersion;
    try{
      s=await getSession(false);
      if(version!==refreshVersion)return;
      v=useAccount(s);
      const [records,profiles]=await Promise.all([store.list(s),onProfiles?store.listProfiles(s).catch(()=>new Map()):null]);
      if(version===refreshVersion&&isCurrent(s,v)){render(records,s,v);if(profiles)onProfiles(profiles,s.accountId);}
    }catch(error){
      if(version!==refreshVersion)return;
      if(s&&isCurrent(s,v))state.textContent=error.message;
      else if(!s)reset();
    }
  }
  async function find(){
    const d=++dialogVersion;
    note.textContent='Looking for EPUB files…';
    select.replaceChildren();edit.hidden=true;pending=null;q('[data-mb-permission]').hidden=true;
    try{
      const s=await getSession(false),v=useAccount(s);
      const choices=await store.choices(s,q('[data-mb-search]').value);
      if(d!==dialogVersion||!isCurrent(s,v)||!sheet.open)return;
      note.textContent=choices.length?'Choose an EPUB to preview.':'No EPUB found. Try a different file name.';
      for(const f of choices)select.append(mkButton(f.name,()=>choose(f,s,v)));
    }catch(error){if(d===dialogVersion&&sheet.open)note.textContent=error.message;}
  }
  async function choose(file,s,v){
    const d=++dialogVersion;
    pending=null;renderExperience();edit.hidden=true;q('[data-mb-permission]').hidden=true;note.textContent='Reading the EPUB title and cover…';
    try{
      const {bytes}=await store.download(s,file.id);
      const lib=await loadZip();
      const metadata=await inspectPersonalEpub(bytes,file.name,lib);
      if(d!==dialogVersion||!isCurrent(s,v)||!sheet.open)return;
      pending={...metadata,fileId:file.id,accountId:s.accountId};
      renderExperience();
      q('[data-mb-title]').value=metadata.title;q('[data-mb-language]').value=metadata.language;
      q('[data-mb-year]').value=metadata.year; q('[data-mb-genres]').value=metadata.genres.replaceAll(';',', ');
      const cover=q('[data-mb-cover]');cover.hidden=!metadata.cover;
      if(metadata.cover)cover.src=metadata.cover;else cover.removeAttribute('src');
      edit.hidden=false;note.textContent='Review the title and language, then save to your shelf.';
      q('[data-mb-title]').focus();
    }catch(error){if(d===dialogVersion&&sheet.open)note.textContent=error.message;}
  }
  function showFields(metadata){
    q('[data-mb-title]').value=metadata.title;q('[data-mb-language]').value=metadata.language||'';
    q('[data-mb-year]').value=metadata.year||'';q('[data-mb-genres]').value=(metadata.genres||'').replaceAll(';',', ');
    const cover=q('[data-mb-cover]');cover.hidden=!metadata.cover;
    if(metadata.cover)cover.src=metadata.cover;else cover.removeAttribute('src');
    edit.hidden=false;
  }
  function setupMode(manage){
    manageMode=manage;
    state.textContent='';
    q('h2').textContent=manage?'Manage Books':'Add EPUB from Drive';
    q('[data-mb-search-bar]').hidden=manage;
    q('[data-mb-save]').textContent=manage?'Save changes':'Add to Shelf';
    q('[data-mb-back]').hidden=true;
  }
  async function openEdit(record,s,v){
    const d=++dialogVersion;
    pending={...record,accountId:s.accountId};
    renderExperience();showFields(record);
    select.hidden=true;q('[data-mb-back]').hidden=false;
    note.textContent='Loading chapters… You can edit book details now.';
    q('[data-mb-title]').focus();
    try{
      const fileId=record.publishedId?await resolvePublishedFile(record.publishedId,s):record.fileId;
      const [{file,bytes},lib]=await Promise.all([store.download(s,fileId),loadZip()]);
      const metadata=await inspectPersonalEpub(bytes,file.name,lib);
      if(d!==dialogVersion||!isCurrent(s,v)||!sheet.open)return;
      pending.chapters=metadata.chapters;
      renderExperience();
      note.textContent=metadata.chapters.length?'Changes apply to your account only.':'No editable chapter list was found. Existing chapter settings are kept.';
    }catch(error){
      if(d===dialogVersion&&sheet.open)note.textContent='Chapter settings could not load: '+error.message+' You can still change the book details.';
    }
  }
  async function listManage(allowPrompt){
    cleanDialog();setupMode(true);
    const d=dialogVersion;
    select.hidden=false;
    note.textContent='Loading your books…';
    try{
      const s=await getSession(allowPrompt);if(d!==dialogVersion||!sheet.open)return;
      const v=useAccount(s);
      const [books,profiles]=await Promise.all([store.list(s),store.listProfiles(s)]);
      if(d!==dialogVersion||!isCurrent(s,v)||!sheet.open)return;
      const rows=[...publishedBooks.map(book=>({...profiles.get(book.id),title:profiles.get(book.id)?.title||book.title,
        language:profiles.get(book.id)?.language??book.language,cover:'',publishedId:book.id})),...books];
      for(const book of rows){
        const button=mkButton(book.title,()=>openEdit(book,s,v));
        button.setAttribute('aria-label','Edit '+book.title);
        select.append(button);
      }
      note.textContent='Select a book. Changes apply only to this Google account.';
    }catch(error){if(d===dialogVersion&&sheet.open)note.textContent=error.message;}
  }
  if(settings)root.querySelector('[data-mb-manage]').onclick=()=>{
    if(!sheet.open)sheet.showModal();
    void listManage(true);
  };
  q('[data-mb-back]').onclick=()=>listManage(false);
  if (settings) root.querySelector('[data-mb-add]').onclick=async()=>{
    cleanDialog();setupMode(false);select.hidden=false;
    sheet.showModal();note.textContent='Connecting to Drive…';
    try{
      const s=await getSession(true);
      if(!sheet.open)return;
      useAccount(s);
      if(sheet.open)await find();
    }catch(error){if(sheet.open)note.textContent=error.message;}
  };
  q('[data-mb-find]').onclick=find;
  q('[data-mb-search]').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find();}});
  q('[data-mb-close]').onclick=()=>sheet.close();
  sheet.addEventListener('close',cleanDialog);
  q('[data-mb-save]').onclick=async()=>{
    if(!pending)return;
    const before=pending,d=dialogVersion;
    const save=q('[data-mb-save]');save.disabled=true;
    try{
      const s=await getSession(false),v=epoch;
      if(d!==dialogVersion||before.accountId!==s.accountId||!isCurrent(s,v))throw new Error('Your Google Drive account changed. Select the book again.');
      const year=q('[data-mb-year]').value.trim();
      if(year&&!publishedYear(year))throw new Error('Enter a four-digit publication year, or leave it blank.');
      const fields={...before,experience:Array.from(expChoices,([key,v])=>({key,...v})),title:q('[data-mb-title]').value,language:q('[data-mb-language]').value,year,genres:q('[data-mb-genres]').value};
      if(before.publishedId)await store.saveProfile(s,fields);
      else if(manageMode)await store.update(s,fields);
      else await store.add(s,fields);
      if(d!==dialogVersion||!isCurrent(s,v))return;
      sheet.close();state.textContent=manageMode?'Book settings saved.':'Book added. Open Living Book to read it.';onSaved?.();
    }catch(error){
      if(d===dialogVersion&&sheet.open){note.textContent=error.message;if(error.status===403)q('[data-mb-permission]').hidden=false;}
    }finally{save.disabled=false;}
  };
  q('[data-mb-permission]').onclick=()=>{
    // Reuse LHS’s existing incremental drive.file consent, never request broad write access.
    if(!requestDriveSave?.()){note.textContent='Connect Google Drive, or check that Drive permits saving.';return;}
    note.textContent='After accepting Google Drive save access, press '+(manageMode?'Save changes':'Add to Shelf')+' again.';
  };
  return {refresh,reset};
}
