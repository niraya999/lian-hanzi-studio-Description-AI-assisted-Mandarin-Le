import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import { S1_RELEASES } from '../season1-registry.mjs';
import { REGISTRY_NAME } from '../season2-registry.mjs';
const require=createRequire(import.meta.url);

const books={};
for(const [id,identifier,name] of [
  ['act1','urn:synthetic:act1',S1_RELEASES.act1.name],
  ['voices-of-dawn-s02','urn:vod:s02:act1:multilingual:r6-v4.7',REGISTRY_NAME]
]){
  const zip=new JSZip();
  zip.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');

  const chapters=Array.from({length:8},(_,i)=>i+1);
  zip.file('EPUB/book.opf',`<package unique-identifier="id" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:identifier id="id">${identifier}</dc:identifier></metadata><manifest><item id="t" href="title_page.xhtml"/><item id="nav" href="nav.xhtml" properties="nav"/>${chapters.map(i=>`<item id="c${i}" href="chapter${i}.xhtml"/>`).join('')}</manifest><spine><itemref idref="t"/>${chapters.map(i=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`);
  zip.file('EPUB/title_page.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Synthetic title</h1></body></html>');
  zip.file('EPUB/nav.xhtml',`<html xmlns="http://www.w3.org/1999/xhtml"><body><nav>${chapters.map(i=>`<a href="chapter${i}.xhtml">Chapter ${i}</a>`).join('')}</nav></body></html>`);
  for(const i of chapters)zip.file('EPUB/chapter'+i+'.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter '+i+'</h1>'+Array(100).fill('<p>Synthetic chapter text for layout and scrolling.</p>').join('')+'</body></html>');
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'STORE'});
  books[id]={name,identifier,sha:createHash('sha256').update(bytes).digest('hex'),
    md5:createHash('md5').update(bytes).digest('hex'),data:bytes.toString('base64'),
    commitment:S1_RELEASES.act1.commitment};
}
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    // No external requests leave the fixture browser.
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname.startsWith('/api/member-session'))
        return route.fulfill({json:{ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}});
      if(['127.0.0.1','localhost'].includes(u.hostname)){
        if(process.env.LHS_TEST_FOREGROUND==='1'&&u.pathname.endsWith('/epub-download-manager.mjs'))
          return (async()=>{const response=await route.fetch();const source=await response.text();
            const needle='checkMs = 30000, maxBytes = MAX_BYTES,';
            assert.ok(source.includes(needle));
            return route.fulfill({response,body:source.replace(needle,'checkMs = 30000, maxBytes = 65536,')});
          })();
        return route.continue();
      }
      if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.endsWith('/jszip.min.js'))
        return route.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'});
      return route.abort();
    });
    await context.addInitScript(books=>{
      if(window===window.top){window.__fixtureAccount='owner';window.__fixtureMedia=[];}
      const top=window.top;
      const session=()=>({token:'synthetic',expires:Date.now()+3600000});
      Object.defineProperty(window,'lhsDriveBroker',{configurable:true,set(){},get:()=>({
        getAccessToken:async()=>session(),requestAccessToken:async()=>session(),
        connected:()=>true,identity:async()=>top.__fixtureAccount
      })});
      const digest=crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest=async (algorithm,data)=>{
        const b=books.act1;
        if(new TextDecoder().decode(data)===JSON.stringify([b.identifier,b.sha]))
          return Uint8Array.from(b.commitment.match(/../g),v=>parseInt(v,16)).buffer;
        return digest(algorithm,data);
      };
      const original=window.fetch.bind(window);
      window.fetch=async(input,init={})=>{
        const url=new URL(typeof input==='string'?input:input.url,location.href);
        if(url.hostname!=='www.googleapis.com')return original(input,init);
        if(top.__fixtureAccount!=='owner')return new Response(null,{status:403});
        const path=url.pathname,query=url.searchParams.get('q')||'';
        if(path.endsWith('/about'))return Response.json({user:{permissionId:'synthetic-owner'}});
        for(const [id,b] of Object.entries(books)){
          const reg='registry-'+id, file='epub-'+id+'-fixture';
          if(path.endsWith('/files')&&query.includes(b.name))
            return Response.json({files:id==='act1'?[{id:reg,name:b.name,mimeType:'application/json',trashed:false}]:[{id:reg}]});
          if(path.endsWith('/'+reg))return Response.json(id==='act1'
            ?{schemaVersion:1,bookId:id,version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:b.identifier,sha256:b.sha,epubFileId:file,epubMd5:b.md5,supportedLanguages:['zh-Hant','en','id']}
            :{schemaVersion:1,bookId:id,edition:'act1-multilingual-r6-v4.7',releaseStatus:'OWNER_APPROVED',stagingOnly:false,epubIdentifier:b.identifier,epubSha256:b.sha,epubFileId:file,epubMd5:b.md5});
          if(path.endsWith('/'+file)){
            if(url.searchParams.get('alt')!=='media')return Response.json({id:file,mimeType:'application/epub+zip',
              size:String(atob(b.data).length),version:'1',trashed:false,md5Checksum:b.md5,sha256Checksum:b.sha,capabilities:{canDownload:true}});
            const data=Uint8Array.from(atob(b.data),c=>c.charCodeAt(0));
            const range=init.headers?.Range,offset=Number(range?.match(/bytes=(\d+)-/)?.[1]||0);
            top.__fixtureMedia.push({id,offset});
            let pos=offset,timer;
            const stream=new ReadableStream({start(controller){
              const pump=()=>{try{
                const end=Math.min(data.length,pos+1024);controller.enqueue(data.slice(pos,end));pos=end;
                if(pos===data.length){clearInterval(timer);controller.close();}
              }catch{clearInterval(timer);}};
              timer=setInterval(pump,50);
              init.signal?.addEventListener('abort',()=>{clearInterval(timer);try{controller.error(new DOMException('Aborted','AbortError'));}catch{}},{once:true});
            },cancel(){clearInterval(timer);}});
            return new Response(stream,{status:offset?206:200,headers:offset?{'Content-Range':`bytes ${offset}-${data.length-1}/${data.length}`}:{}});
          }
        }
        return new Response(null,{status:404});
      };
    },books);
    const page=await context.newPage();
    await page.goto(process.env.LHS_DOWNLOAD_TEST_URL||'http://127.0.0.1:4174/');
    await page.getByRole('link',{name:'Member Area',exact:true}).click();
    await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
    const nav=page.locator('#studioTabs');
    await nav.locator('[data-tab="living-book"]').click();
    const reader=page.frameLocator('#livingBookFrame');

    const card=reader.locator('#epubBookCard-voices-of-dawn-s02');
    const toc=reader.locator('[data-epub-toc]');
    const ready=async()=>page.waitForFunction(()=>{
      const d=document.getElementById('livingBookFrame')?.contentDocument;
      return d?.querySelector('#epubReader:not([hidden]) [data-epub-status][hidden]') && d?.querySelector('[data-epub-frame]')?.contentDocument?.getElementById('epub-spine-4');
    },null,{timeout:30000});
    await card.click(); await ready();
    await toc.selectOption('epub-spine-4'); await page.waitForTimeout(300);
    const snapshot=()=>page.evaluate(()=>{
      const w=document.getElementById('livingBookFrame').contentWindow,d=w.document;
      const keys=Object.keys(w.localStorage).filter(k=>k.includes('position')&&k.includes('season2'));
      return {toc:d.querySelector('[data-epub-toc]')?.value, saved:keys.map(k=>JSON.parse(w.localStorage.getItem(k))?.id), y:d.querySelector('[data-epub-frame]')?.contentWindow.scrollY};
    });
    const before=await snapshot();
    await reader.locator('#epubReader [data-epub-back]').click();
    await card.click();
    await nav.locator('[data-tab="hub"]').click();
    await ready(); await page.waitForTimeout(500);
    const hidden=await snapshot();
    await nav.locator('[data-tab="living-book"]').click();await page.waitForTimeout(500);
    const after=await snapshot();
    console.log(JSON.stringify({viewport, before,hidden,after}));
    assert.equal(before.toc,'epub-spine-4');
    assert.equal(after.toc,before.toc,'visible chapter changed after hidden completion');
    assert.deepEqual(hidden.saved,before.saved,'hidden completion overwrote saved position');
    assert.deepEqual(after.saved,before.saved,'reveal overwrote saved position');

    await toc.selectOption('epub-spine-6'); await page.waitForTimeout(300);
    await page.evaluate(()=>document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentWindow.scrollBy(0,300));
    await page.waitForTimeout(300);
    const visiblePosition=await snapshot();
    await nav.locator('[data-tab="hub"]').click();
    await page.evaluate(()=>{
      const d=document.getElementById('livingBookFrame').contentDocument;
      d.querySelector('[data-epub-frame]').contentWindow.dispatchEvent(new Event('scroll'));
    });
    const hiddenPosition=await snapshot();
    await nav.locator('[data-tab="living-book"]').click();await page.waitForTimeout(500);
    const revealedPosition=await snapshot();
    if(true){
      assert.deepEqual(hiddenPosition.saved,visiblePosition.saved,'hidden scroll changed saved position');
      assert.equal(revealedPosition.toc,visiblePosition.toc,'reveal changed chapter');
      assert.ok(Math.abs(revealedPosition.y-visiblePosition.y)<=8,'reveal changed scroll offset');
    }
    await context.close();
  }
}finally{await browser.close();}
