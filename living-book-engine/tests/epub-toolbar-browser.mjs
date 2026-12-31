import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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
  zip.file('EPUB/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body>'+Array.from({length:240},(_,i)=>'<section class="vod-group" data-source-id="fixture" id="g'+i+'"><h2 id="c'+i+'">Chapter '+(i+1)+'</h2>'+Array(6).fill('<p>Synthetic text for scrolling and layout. '+('More reading text. '.repeat(12))+'</p>').join('')+'</section>').join('')+'<!--'+'x'.repeat(80000)+'--></body></html>');
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'STORE'});
  books[id]={name,identifier,sha:createHash('sha256').update(bytes).digest('hex'),
    md5:createHash('md5').update(bytes).digest('hex'),data:bytes.toString('base64'),
    commitment:S1_RELEASES.act1.commitment};
}
const browser=await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required'],...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    const context=await browser.newContext({viewport,serviceWorkers:process.env.LHS_TEST_PWA==='1'?'allow':'block'});
    // No external requests leave the fixture browser.
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.pathname.startsWith('/api/member-session'))
        return route.fulfill({json:{ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}});
      if(u.pathname.startsWith('/api/eduverse'))return route.fulfill({status:401,json:{error:'Synthetic fixture only'}});
      if(process.env.LHS_TOOLBAR_BASELINE==='1'&&(u.pathname.endsWith('/epub-reader.mjs')||u.pathname==='/')){
        const file=u.pathname==='/'?'index.html':'living-book-engine/epub-reader.mjs';
        return route.fulfill({body:execFileSync('git',['show','1f42820a8135fd8319dd1429f537a439c46fb0a5:'+file],{maxBuffer:5*1024*1024}),contentType:file.endsWith('.html')?'text/html':'text/javascript'});
      }
      if(['127.0.0.1','localhost'].includes(u.hostname)){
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
        if(url.origin===location.origin&&url.pathname.startsWith('/api/member-session'))
          return Response.json({ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600});
        if(url.origin===location.origin&&url.pathname.startsWith('/api/eduverse'))
          return new Response(null,{status:401});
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
    if(process.env.LHS_TEST_PWA==='1'){
      await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:30000});
      await page.waitForTimeout(500);
      const privateCached=await page.evaluate(async()=>{const names=await caches.keys();for(const name of names){
        const cache=await caches.open(name);for(const req of await cache.keys()){
          const u=new URL(req.url);if(u.pathname.includes('/api/eduverse')||u.hostname==='www.googleapis.com')return true;
        }}return false;});
      assert.equal(privateCached,false,'private data must not enter the service worker cache');
    }
    await page.getByRole('link',{name:'Member Area',exact:true}).click();
    await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
    const nav=page.locator('#studioTabs');
    await nav.locator('[data-tab="living-book"]').click();
    const reader=page.frameLocator('#livingBookFrame');
    const cdp=await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    await reader.locator('#epubBookCard-act1').click();
    await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
    const controls=reader.locator('#epubReader');
    await controls.locator('[data-epub-autoscroll]').waitFor();
    const geometry=await page.evaluate(()=>{
      const d=document.getElementById('livingBookFrame').contentDocument;
      const r=e=>{const b=e.getBoundingClientRect();return {top:Math.round(b.top),bottom:Math.round(b.bottom),height:Math.round(b.height)}};
      const frame=r(document.getElementById('livingBookFrame')), controls=r(d.querySelector('.epub-controls'));
      controls.top+=frame.top;controls.bottom+=frame.top;
      return {frame,controls,nav:r(document.getElementById('studioTabs')),viewport:innerHeight};
    });
    await page.evaluate(()=>{
      const w=document.getElementById('livingBookFrame').contentWindow;
      const d=w.document.querySelector('[data-epub-frame]').contentDocument;
      const m=window.__toolbarMetrics={rects:0,writes:0,heightReads:0};
      for(const win of [w,d.defaultView]){
        const rect=win.Element.prototype.getBoundingClientRect;
        win.Element.prototype.getBoundingClientRect=function(...args){m.rects++;return rect.apply(this,args)};
      }
      const set=w.Storage.prototype.setItem;
      w.Storage.prototype.setItem=function(...args){m.writes++;return set.apply(this,args)};
      const proto=d.defaultView.Element.prototype, height=Object.getOwnPropertyDescriptor(proto,'scrollHeight');
      if(height?.get)Object.defineProperty(proto,'scrollHeight',{...height,get(){m.heightReads++;return height.get.call(this)}});
    });
    const play=controls.locator('[data-epub-autoscroll]'),speed=controls.locator('[data-epub-scroll-speed]');
    const t=Date.now();await play.click();assert.equal(await play.getAttribute('aria-pressed'),'true');
    await speed.selectOption('0.2');await page.waitForTimeout(1200);
    await play.click();assert.equal(await play.getAttribute('aria-pressed'),'false');
    const metrics=await page.evaluate(()=>{const w=document.getElementById('livingBookFrame').contentWindow;return {...window.__toolbarMetrics,scroll:w.document.querySelector('[data-epub-frame]').contentWindow.scrollY}});
    assert.ok(metrics.scroll>0,'auto-scroll advances');
    if(process.env.LHS_TOOLBAR_BASELINE!=='1'){
      assert.ok(metrics.writes<=12&&metrics.rects<170&&metrics.heightReads<=12,'bounded scroll work: '+JSON.stringify(metrics));
      await reader.locator('#epubReader [data-epub-back]').click();
      await reader.locator('#epubBookCard-act1').click();
      await reader.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
      await page.waitForFunction(()=>document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]')?.contentWindow.scrollY>0);
    }
    await controls.locator('[data-epub-font-toggle]').click();
    assert.equal(await controls.locator('[data-epub-font-toggle]').getAttribute('aria-expanded'),'true');
    await controls.locator('[data-epub-font-reset]').click();
    if(viewport.width<600){
      await page.setViewportSize({width:844,height:390});
      await controls.locator('[data-epub-font-toggle]').click();
      assert.equal(await controls.locator('[data-epub-font-toggle]').getAttribute('aria-expanded'),'false');
      await page.setViewportSize({width:320,height:700});
      await controls.locator('[data-epub-font-toggle]').click();
      await controls.locator('[data-epub-font-up]').click();
      await controls.locator('[data-epub-font-reset]').click();
    }
    if(process.env.LHS_TOOLBAR_BASELINE!=='1'&&viewport.width<600){
      assert.ok(geometry.nav.top-geometry.controls.bottom>=0&&geometry.nav.top-geometry.controls.bottom<=12,'mobile controls sit above bottom nav: '+JSON.stringify(geometry));
    }
    console.log(JSON.stringify({viewport:viewport.width,cpu:4,geometry,metrics,interactionMs:Date.now()-t,baseline:process.env.LHS_TOOLBAR_BASELINE==='1'}));
    await context.close();
  }
}finally{await browser.close();}
