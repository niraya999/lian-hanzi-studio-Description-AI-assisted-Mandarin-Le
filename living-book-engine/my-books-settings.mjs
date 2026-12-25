import { resolveSeason1Registry } from './season1-registry.mjs?v=s1-multilingual-1';
import { resolveAct2Registry } from './season2-act2.mjs?v=act2-multilingual-1';
import { createDriveAuthorization } from './drive-auth.mjs';
import { EPUB_BOOKS, publishedBooks } from './published-books.mjs?v=s1-multilingual-1';
import { resolveSeason2Registry } from './season2-registry.mjs?v=r6-release-1';
import { mountMyBooks } from './my-books.mjs?v=s1-multilingual-1';

const settings = document.querySelector('#settings .studio-settings-grid');
if (settings) {
  const style = document.createElement('style');
  style.textContent = '.my-books-settings .settings-group{padding:12px}.my-books-settings p{margin:0 0 8px}.my-books-settings [data-mb-state]:empty{display:none}' +
    '.my-books-share{border:1px solid #596275;border-radius:14px;background:#202631;color:#f8f3e6;padding:20px;width:min(520px,90vw);max-height:84vh;overflow:auto}.my-books-share::backdrop{background:#090d16bc}' +
    '.my-books-share label{display:grid;gap:4px;margin:8px 0;min-width:0}.my-books-share input{box-sizing:border-box;max-width:100%;width:100%;background:#151a23;color:#fff;border:1px solid #7c899a;border-radius:6px;padding:8px}' +
    '.my-books-share button{margin:0;padding:7px 11px;min-height:36px;border-radius:8px}.my-books-share img{width:90px;height:auto;display:block}.my-books-share img[hidden]{display:none}.my-books-share h2{margin:0 0 10px}' +
    '.my-books-share [data-mb-list]{max-height:180px;overflow:auto;display:grid;gap:4px}.my-books-share .mb-actions{display:flex;gap:8px;align-items:end;flex-wrap:wrap}.my-books-share .mb-actions label{flex:1;min-width:130px}';
  style.textContent += '.my-books-share [data-mb-experience]{margin:12px 0;padding:10px;border:1px solid #596275;border-radius:8px}.my-books-share summary{cursor:pointer;font-weight:650}.my-books-share select{width:100%;max-width:100%;padding:8px;border:1px solid #7c899a;border-radius:6px;background:#151a23;color:#fff}.my-books-share [data-mb-visual][hidden]{display:none}';
  document.head.append(style);
  const auth = createDriveAuthorization();
  let zipScript;
  function loadZip() {
    if (globalThis.JSZip) return Promise.resolve(globalThis.JSZip);
    if (zipScript) return zipScript;
    zipScript = new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
      script.async=true;
      script.onload=()=>globalThis.JSZip?resolve(globalThis.JSZip):reject(new Error('EPUB inspection could not initialize.'));
      script.onerror=()=>reject(new Error('Could not load EPUB inspection. Try again.'));
      document.head.append(script);
    }).catch(error=>{zipScript=null;throw error;});
    return zipScript;
  }
  const actions = mountMyBooks({
    settings, loadZip,
    async resolvePublishedFile(id,session){
      const book=publishedBooks.find(entry=>entry.id===id);
      if(!book)throw new Error('Unknown book.');
      if(book.verifiedRelease)return (await resolveSeason1Registry({book,session})).fileId;
      if(book.multilingual)return (await resolveAct2Registry({book,session})).epubFileId;
      if(book!==EPUB_BOOKS.season2)return book.fileId;
      let registryId='';
      try{registryId=localStorage.getItem(JSON.stringify(['lhs.s02.r6PrivateRegistry',session.accountId]))||'';}catch{}
      return (await resolveSeason2Registry({session,registryId})).epubFileId;
    },
    musicLibrary:()=>window.lhsMusicForBooks,
    getSession:async(allowPrompt)=>{
      auth.clear();
      try { return await auth.getAccessToken(); }
      catch (error) { if (!allowPrompt || error.code!=='AUTH_REQUIRED') throw error; return auth.connect(); }
    },
    requestDriveSave(){
      const control=document.getElementById('authorizeMusicSync');
      if (!control || control.disabled) return false;
      control.click();
      return true;
    },
    onSaved:()=>window.dispatchEvent(new Event('lhs-my-books-updated'))
  });
  window.addEventListener('lhs-drive-disconnected',()=>{auth.clear();actions.reset();});
}

const bookTab=document.querySelector('#livingBookFrame')?.closest('section');
if(bookTab) new MutationObserver(()=>{
  if(bookTab.hidden)bookTab.querySelector('#livingBookFrame')?.contentWindow?.postMessage({type:'lhs-book-tab-hidden'},location.origin);
}).observe(bookTab,{attributes:true,attributeFilter:['hidden']});
