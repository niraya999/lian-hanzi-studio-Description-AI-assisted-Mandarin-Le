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
  zip.file('EPUB/book.opf',`<package unique-identifier="id" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:identifier id="id">${identifier}</dc:identifier></metadata><manifest><item id="t" href="title_page.xhtml"/><item id="c" href="chapter.xhtml"/></manifest><spine><itemref idref="t"/><itemref idref="c"/></spine></package>`);
  zip.file('EPUB/title_page.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Synthetic title</h1></body></html>');
  zip.file('EPUB/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter 1</h1><p>Synthetic text.</p><!--'+'x'.repeat(80000)+'--></body></html>');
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
    if(process.env.LHS_TEST_FOREGROUND==='1'){
      const trigger=page.locator('[data-epub-download-trigger]');
      for(const id of ['voices-of-dawn-s02','act1']){
        await reader.locator('#epubBookCard-'+id).click();
        await trigger.click();
        await page.getByText(/Foreground · Downloading/).waitFor();
        assert.equal(await page.getByRole('button',{name:'Pause',exact:true}).count(),0);
        await reader.locator('#epubReader [data-epub-back]').click();
        await trigger.waitFor({state:'hidden'});
        await reader.locator('#epubBookCard-'+id).click();
        await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:30000});
        await reader.frameLocator('[data-epub-frame]').getByText('Synthetic text.').waitFor();
        await trigger.waitFor({state:'hidden'});
        await reader.locator('#epubReader [data-epub-back]').click();
      }
      await context.close();continue;
    }
    await reader.locator('#epubBookCard-act1').click();
    const trigger=page.locator('[data-epub-download-trigger]');
    await trigger.waitFor();
    await nav.locator('[data-tab="library"]').click();
    await trigger.click();
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByText(/Paused ·/).waitFor();
    await nav.locator('[data-tab="living-book"]').click();
    await reader.locator('#epubReader [data-epub-back]').click();
    await reader.locator('#epubBookCard-act1').click();
    await page.getByText(/Paused ·/).waitFor();
    assert.equal(await page.evaluate(()=>window.__fixtureMedia.length),1,'reopening must coalesce');
    await nav.locator('[data-tab="library"]').click();
    await page.getByRole('button',{name:'Resume',exact:true}).click();
    await nav.locator('[data-tab="living-book"]').click();
    // Close the Reader while the shell-owned transfer is still running.
    await reader.locator('#epubReader [data-epub-back]').click();
    await nav.locator('[data-tab="library"]').click();
    await page.getByText(/Downloading ·/).waitFor({timeout:3000});
    await page.getByText('Ready · reopen from shelf').waitFor({timeout:30000});
    assert.match(await trigger.getAttribute('aria-label'),/available/);
    const header=page.locator('#studioAutoHeader');
    const drive=await header.locator('#lhsDriveSignIn').boundingBox(), badge=await trigger.boundingBox();
    assert.ok(drive&&badge&&(badge.x+badge.width<=drive.x||drive.x+drive.width<=badge.x||
      badge.y+badge.height<=drive.y||drive.y+drive.height<=badge.y),'header controls must not overlap');
    await nav.locator('[data-tab="living-book"]').click();
    await reader.locator('#epubBookCard-act1').click();
    await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:30000});
    assert.equal(await reader.locator('#epubReader').getAttribute('aria-label'),'Reading Voices of Dawn — Act I');
    const media=await page.evaluate(()=>window.__fixtureMedia);
    assert.equal(media.length,2,'reopen after background completion must not fetch media again');
    assert.equal(media[0].offset,0);assert.ok(media[1].offset>0);
    await reader.locator('#epubReader [data-epub-back]').click();
    await reader.locator('#epubBookCard-voices-of-dawn-s02').click();
    await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:30000});
    await reader.frameLocator('[data-epub-frame]').getByText('Synthetic text.').waitFor();
    await reader.locator('#epubReader [data-epub-back]').click();
    if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
    // Remove the completed S2 copy to exercise cancel on a fresh transfer.
    const dismiss=page.getByRole('button',{name:'Dismiss',exact:true});
    await dismiss.last().click();
    await reader.locator('#epubBookCard-voices-of-dawn-s02').click();
    await trigger.waitFor();
    if(await trigger.getAttribute('aria-expanded')==='false')await trigger.click();
    await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await reader.locator('#epubReader [data-epub-back]').click();
    await reader.locator('#epubBookCard-voices-of-dawn-s02').click();
    await trigger.waitFor();
    await page.evaluate(()=>{window.__fixtureAccount='other';window.dispatchEvent(new Event('lhs-drive-disconnected'));
      document.getElementById('livingBookFrame').contentWindow.postMessage({type:'lhs-drive-disconnected'},location.origin);});
    await trigger.waitFor({state:'hidden'});
    await context.close();
  }
  console.log(process.env.LHS_TEST_FOREGROUND==='1'
    ? 'PASS: desktop/mobile S1/S2 foreground fallback, close/cancel, reopen and release (mock Drive)'
    : 'PASS: desktop/mobile LHS navigation, background completion/reopen without media refetch, header layout, pause/resume, S1/S2, cancel and logout denial (mock Drive)');
}finally{await browser.close();}
