import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import {startHarness,testCookie} from './harness.mjs';
import JSZip from 'jszip';
import { S1_RELEASES } from '../../living-book-engine/season1-registry.mjs';
import { REGISTRY_NAME } from '../../living-book-engine/season2-registry.mjs';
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
const harness=await startHarness();
const snapshot=async()=>JSON.stringify(await harness.db.batch([
  harness.db.prepare('SELECT * FROM students ORDER BY student_id'),
  harness.db.prepare('SELECT * FROM checkpoints ORDER BY student_id,checkpoint_id'),
  harness.db.prepare('SELECT * FROM eduverse_reference ORDER BY key')]).then(rows=>rows.map(r=>r.results)));
const baseline=await snapshot();
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    const context=await browser.newContext({viewport,serviceWorkers:process.env.LHS_TEST_PWA==='1'?'allow':'block'});
    // No external requests leave the fixture browser.
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(['127.0.0.1','localhost'].includes(u.hostname)){
        if(process.env.LHS_BASELINE_NAV==='1'&&['/','/index.html','/member-session-ui.js'].includes(u.pathname)){
          const file=u.pathname.includes('member-session')?'member-session-ui.js':'index.html';
          return route.fulfill({body:execFileSync('git',['show','1f42820a8135fd8319dd1429f537a439c46fb0a5:'+file]),contentType:file.endsWith('.html')?'text/html':'text/javascript'});
        }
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
              timer=setInterval(pump,200);
              init.signal?.addEventListener('abort',()=>{clearInterval(timer);try{controller.error(new DOMException('Aborted','AbortError'));}catch{}},{once:true});
            },cancel(){clearInterval(timer);}});
            return new Response(stream,{status:offset?206:200,headers:offset?{'Content-Range':`bytes ${offset}-${data.length-1}/${data.length}`}:{}});
          }
        }
        return new Response(null,{status:404});
      };
    },books);
    await context.addCookies([{name:'__Host-lhs-member',value:testCookie,url:harness.origin.replace('http:','https:'),httpOnly:true,secure:true,sameSite:'Lax'}]);
    const page=await context.newPage();
    const checkPrivateCache=async()=>{
      if(process.env.LHS_TEST_PWA!=='1')return;
      const cached=await page.evaluate(async()=>{for(const name of await caches.keys()){
        const cache=await caches.open(name);for(const req of await cache.keys()){
          const u=new URL(req.url);if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/eduverse/')||
            u.hostname==='www.googleapis.com')return true;
        }}return false;});
      assert.equal(cached,false,'private data must not enter the service worker cache');
    };
    const failures=[];
    page.on('response',r=>{if(r.status()>=400){const u=new URL(r.url());if(u.origin===harness.origin)failures.push([r.status(),u.pathname]);}});
    page.on('pageerror',e=>failures.push(['pageerror',e.name,String(e.message).slice(0,160)]));
    page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))failures.push(['console',m.text().slice(0,180)]);});
    await page.goto(harness.origin+'/');
    if(process.env.LHS_TEST_PWA==='1'){
      try{await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:120000});}
      catch(e){const states=await page.evaluate(async()=>({secure:isSecureContext,
        registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({installing:r.installing?.state,
          waiting:r.waiting?.state,active:r.active?.state}))}));
        console.error('PWA fixture diagnostic',JSON.stringify({states,missing:[...new Set(harness.publicFailures)].slice(0,12)}));throw e;}
      await page.waitForTimeout(500);
      await checkPrivateCache();
    }
    await page.getByRole('link',{name:'Member Area',exact:true}).click();
    await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
    const nav=page.locator('#studioTabs');
    await nav.locator('[data-tab="living-book"]').click();
    const reader=page.frameLocator('#livingBookFrame');
    await page.evaluate(()=>{window.__originalLhsDocument='retained';});
    const trigger=page.locator('[data-epub-download-trigger]');
    try{await reader.locator('#epubBookCard-act1').click({timeout:12000});}
    catch(e){
      const f=page.frames().find(f=>f.url().includes('/living-book-engine/'));
      const state=f?await f.evaluate(()=>({shelf:!!document.querySelector('.shelf'),card:!!document.querySelector('#epubBookCard-act1'),
        readerScript:[...document.querySelectorAll('script[type=module]')].some(s=>s.src.includes('epub-reader')),
        readerLoaded:performance.getEntriesByType('resource').some(r=>r.name.includes('/epub-reader.mjs'))})):null;
      console.error('Local fixture diagnostic',JSON.stringify({state,errors:failures.filter(x=>['pageerror','console'].includes(x[0])),failures:failures.slice(-8)}));throw e;
    }
    await reader.locator('#epubReader [data-epub-back]').click();
    await reader.locator('#epubBookCard-voices-of-dawn-s02').click();
    await reader.locator('#epubReader [data-epub-back]').click();
    assert.equal(await page.evaluate(()=>window.__fixtureMedia.length),2);
    await page.locator('#openEduverse').click();
    if(process.env.LHS_BASELINE_NAV==='1'){
      await page.waitForURL('**/eduverse/');
      assert.equal(await page.evaluate(()=>window.__originalLhsDocument),undefined);
      await page.locator('#homeLink').click();
      await page.waitForURL('**/?memberPilot=1#member');
      assert.equal(await page.evaluate(()=>window.__originalLhsDocument),undefined);
      console.log('BASELINE: Eduverse and Home replaced the LHS document');
      await context.close();continue;
    }
    const edu=page.frameLocator('#eduverseWorkspaceFrame');
    await edu.locator('#homeLink').waitFor();
    try{await edu.locator('#workspace').waitFor({state:'visible',timeout:12000});}
    catch(e){
      console.error('Local dashboard gate',JSON.stringify({requests:harness.observations.slice(-8),
        gate:await edu.locator('#gate').innerText(),errors:failures.filter(x=>['pageerror','console'].includes(x[0])).slice(-8)}));throw e;
    }
    assert.match(await edu.locator('#learnerLabel').innerText(),/Synthetic learner/);
    await checkPrivateCache();
    const inDashboard=await page.evaluate(()=>window.lhsEpubDownloadManager.snapshot());
    assert.equal(inDashboard.length,2);
    assert.ok(inDashboard.some(j=>['checking','downloading','verifying'].includes(j.state)),
      'at least one transfer must still be active inside Eduverse');
    assert.equal(await page.evaluate(()=>window.__originalLhsDocument),'retained');
    assert.equal(new URL(page.url()).pathname,'/');
    await trigger.waitFor();
    await trigger.click();
    await page.getByText(/Downloading ·/).first().waitFor();
    const active=await page.evaluate(()=>window.lhsEpubDownloadManager.snapshot());
    assert.equal(active.length,2,'both transfers remain in the original shell');
    assert.ok(active.every(j=>['checking','downloading','verifying','ready'].includes(j.state)));
    await trigger.click();
    await edu.locator('#homeLink').click();
    await page.locator('#eduverseWorkspace').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__originalLhsDocument),'retained');
    await page.evaluate(async()=>{
      const rate=8000, samples=rate*60, buffer=new ArrayBuffer(44+samples*2), view=new DataView(buffer);
      const str=(at,value)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i));};
      str(0,'RIFF');view.setUint32(4,36+samples*2,true);str(8,'WAVE');str(12,'fmt ');
      view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
      view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);
      view.setUint16(34,16,true);str(36,'data');view.setUint32(40,samples*2,true);
      const audio=document.getElementById('nativeTrackAudio');
      audio.src=URL.createObjectURL(new Blob([buffer],{type:'audio/wav'}));await audio.play();
    });
    await page.locator('#openEduverse').click();
    await edu.locator('#homeLink').waitFor();
    await edu.locator('#workspace').waitFor({state:'visible'});
    assert.match(await edu.locator('#learnerLabel').innerText(),/Synthetic learner/);
    await page.goBack();
    await page.locator('#eduverseWorkspace').waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.__originalLhsDocument),'retained');
    assert.equal(await page.evaluate(()=>document.getElementById('nativeTrackAudio').paused),false,'music continues');
    assert.equal(context.pages().length,1,'Eduverse must not open another tab');
    await trigger.click();
    await page.getByText('Ready · reopen from shelf').first().waitFor({timeout:30000});
    await page.getByText('Ready · reopen from shelf').nth(1).waitFor({timeout:30000});
    await trigger.click();
    await nav.locator('[data-tab="living-book"]').click();
    await reader.locator('#epubBookCard-act1').click();
    await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:30000});
    await reader.locator('#epubReader [data-epub-back]').click();
    await reader.locator('#epubBookCard-voices-of-dawn-s02').click();
    await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:30000});
    assert.equal(await page.evaluate(()=>window.__fixtureMedia.length),2,'ready files must not be fetched again');
    await page.evaluate(()=>document.dispatchEvent(new Event('lhs:member-signout')));
    await trigger.waitFor({state:'hidden'});
    assert.equal(await page.locator('#eduverseWorkspaceFrame').evaluate(f=>f.contentWindow.location.href),'about:blank');
    await checkPrivateCache();
    assert.equal(await snapshot(),baseline,'navigation must not change the synthetic D1');
    await context.close();
  }
  console.log(process.env.LHS_BASELINE_NAV==='1'?'PASS: baseline unload reproduced':'PASS: desktop/mobile actual candidate UI, local D1 Eduverse → Home, two mock Drive transfers and signout purge');
}finally{await browser.close();await harness.close();}
