import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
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
    await page.evaluate(()=>{window.__originalLhsDocument='retained';});
    const trigger=page.locator('[data-epub-download-trigger]');
    await reader.locator('#epubBookCard-act1').click();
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
    await context.close();
  }
  console.log(process.env.LHS_BASELINE_NAV==='1'?'PASS: baseline unload reproduced':'PASS: desktop/mobile Eduverse 360 → Home retains two authorized downloads, ready reopen without refetch, signout purge (mock Drive)');
}finally{await browser.close();}


 // This second browser fixture controls the worker claim while real shelf
 // downloads are in flight. It runs once in the existing navigation CI step.
 if(process.env.LHS_TEST_PWA!=='1'){
 const http=(await import('node:http')).default;
 const fs=(await import('node:fs')).default;
 const path=(await import('node:path')).default;
 const os=(await import('node:os')).default;
 const {fileURLToPath,pathToFileURL}=await import('node:url');
const root=path.resolve(process.env.LHS_ROOT||fileURLToPath(new URL('../..',import.meta.url)));
const require=createRequire(path.join(process.env.LHS_DEPS||root,'package.json'));
const {chromium}=require('playwright'), JSZip=require('jszip');
const {S1_RELEASES}=await import(pathToFileURL(path.join(root,'living-book-engine/season1-registry.mjs')));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lhs-lifecycle-'));
const books={};
const definitions=[
 ['act1','urn:synthetic:act1',S1_RELEASES.act1.name,process.env.LHS_LARGE_FIXTURE==='1'?31762855:96000],
 ['act2','urn:synthetic:act2',S1_RELEASES.act2.name,process.env.LHS_LARGE_FIXTURE==='1'?42852899:96000],
 ['vod-s02-act2-id','urn:vod:s02:act2:multilingual:v1.0','LHS-VoiceOfDawn-S02-ActII-Multilingual-Final-Registry-v1.json',process.env.LHS_LARGE_FIXTURE==='1'?134217728:96000]
];
for(const [id,identifier,name,size] of definitions){
 const zip=new JSZip();
 zip.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
 zip.file('EPUB/book.opf',`<package unique-identifier="id" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:identifier id="id">${identifier}</dc:identifier></metadata><manifest><item id="t" href="title_page.xhtml"/><item id="c" href="chapter.xhtml"/></manifest><spine><itemref idref="t"/><itemref idref="c"/></spine></package>`);
 zip.file('EPUB/title_page.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Synthetic title</h1></body></html>');
 zip.file('EPUB/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter 1</h1><p>Synthetic text.</p></body></html>');
 // A non-spine stored member models the compressed size without costly rendering.
 zip.file('EPUB/padding.bin',Buffer.alloc(size-2048),{binary:true});
 const file=path.join(tmp,id+'.epub');
 await new Promise((resolve,reject)=>zip.generateNodeStream({type:'nodebuffer',compression:'STORE',streamFiles:true}).pipe(fs.createWriteStream(file)).on('finish',resolve).on('error',reject));
 const hash=createHash('sha256'),md5=createHash('md5');
 for await(const chunk of fs.createReadStream(file)){hash.update(chunk);md5.update(chunk);}
 const actualSha=hash.digest('hex');
 books[id]={name,identifier,size:fs.statSync(file).size,actualSha,sha:id==='vod-s02-act2-id'?'d5b55c1a29bb1a2d50733b5219ebe49fa8bdc9a0ccb4bb74e5e40407f99475b6':actualSha,md5:md5.digest('hex'),commitment:S1_RELEASES[id]?.commitment,file};
}
let release, swReleased=false, swRequested=false, swRevision=1;
const pending=new Set();let completed=0;
const gate=new Promise(r=>release=r);let port=Number(process.env.LHS_TEST_PORT||0);
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1:'+port), p=decodeURIComponent(url.pathname);
 pending.add(p);res.on('finish',()=>{pending.delete(p);completed++;});
 if(p.startsWith('/api/member-session')){res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}));return;}
 if(p==='/__fixture/vendor/jszip.js'){res.writeHead(200,{'Content-Type':'text/javascript'}).end(fs.readFileSync(require.resolve('jszip/dist/jszip.min.js')));return;}
 if(p==='/__fixture/release-sw'&&req.method==='POST'){swReleased=true;release();res.end('ok');return;}
 if(p==='/__fixture/update-sw'&&req.method==='POST'){swRevision++;res.end('ok');return;}
 if(p.startsWith('/__fixture/vendor/')){res.writeHead(200,{'Content-Type':'text/javascript'}).end('/* local vendor fixture */');return;}
 if(p.startsWith('/__fixture/media/')){
  const b=books[p.split('/').at(-1)];if(!b){res.writeHead(404).end();return;}
  const offset=Number((req.headers.range||'').match(/bytes=(\d+)-/)?.[1]||0);
  const headers={'Content-Type':'application/epub+zip','Content-Length':b.size-offset,'Accept-Ranges':'bytes'};
  if(offset)headers['Content-Range']=`bytes ${offset}-${b.size-1}/${b.size}`;
  res.writeHead(offset?206:200,headers);
  const third=p.endsWith('/act2');
  const stream=fs.createReadStream(path.join(tmp,p.split('/').at(-1)+'.epub'),{start:offset,highWaterMark:third?Math.min(64*1024,Math.max(1024,Math.floor(books.act2.size/32))):512*1024});
  const resume=()=>setTimeout(()=>stream.resume(),third?20:8);
  stream.on('data',chunk=>{stream.pause();if(!res.write(chunk))res.once('drain',resume);else resume();});
  stream.on('end',()=>res.end());res.on('close',()=>stream.destroy());return;
 }
 if(p==='/sw.js'){swRequested=true;await gate;let s=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  // The fixture controls installation timing; retain the real activation and
  // clients.claim logic, without prefetching the entire public shell.
  s=s.replace('const publicURLs=new Set(APP_URLS.map','const publicURLs=new Set(APP_URLS.slice(0,0).map');
  s=s.replaceAll('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js','http://127.0.0.1:'+port+'/__fixture/vendor/jszip.js')
   .replaceAll('https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js','http://127.0.0.1:'+port+'/__fixture/vendor/epub.js');
  res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(s+'\n// fixture-revision:'+swRevision);return;}
 try{
  let f=path.resolve(root,'.'+p);if(f!==root&&!f.startsWith(root+path.sep))throw Error();
  if(fs.statSync(f).isDirectory())f=path.join(f,'index.html');
  res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});
  if(p.endsWith('/epub-reader.mjs')){res.end(fs.readFileSync(f,'utf8').replaceAll('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js','http://127.0.0.1:'+port+'/__fixture/vendor/jszip.js'));return;}
  fs.createReadStream(f).pipe(res);
 }catch{console.log('fixture missing asset',p);res.writeHead(404).end('not found');}
});
await new Promise(r=>server.listen(port,'127.0.0.1',r));port=server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{}),args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
 context.on('console',m=>{if(m.type()==='error'&&/service.worker|Failed to register/i.test(m.text()))console.log('fixture SW error',m.text().slice(0,400));});
 const publicBooks=Object.fromEntries(Object.entries(books).map(([id,{file,...b}])=>[id,b]));
 await context.addInitScript(books=>{
  if(window===window.top){window.__fixtureAccount='owner';window.__fixtureMedia=[];window.__documentMarker=crypto.randomUUID();}
  const top=window.top, session=()=>({token:'synthetic',expires:Date.now()+3600000});
  Object.defineProperty(window,'lhsDriveBroker',{configurable:true,set(){},get:()=>({getAccessToken:async()=>session(),requestAccessToken:async()=>session(),connected:()=>true,identity:async()=>top.__fixtureAccount})});
  // Synthetic-only digest substitution satisfies fixed release commitments;
  // real hash verification still runs before substituting the known fixture.
  const digest=crypto.subtle.digest.bind(crypto.subtle);
  crypto.subtle.digest=async(algorithm,data)=>{
   for(const b of Object.values(books))if(data.byteLength<512&&b.commitment&&new TextDecoder().decode(data)===JSON.stringify([b.identifier,b.sha]))
    return Uint8Array.from(b.commitment.match(/../g),v=>parseInt(v,16)).buffer;
   const result=await digest(algorithm,data);
   for(const b of Object.values(books))if(b.sha!==b.actualSha&&data.byteLength===b.size&&
     Array.from(new Uint8Array(result),x=>x.toString(16).padStart(2,'0')).join('')===b.actualSha)
     return Uint8Array.from(b.sha.match(/../g),v=>parseInt(v,16)).buffer;
   return result;
  };
  const original=window.fetch.bind(window);
  window.fetch=async(input,init={})=>{
   const u=new URL(typeof input==='string'?input:input.url,location.href);
   if(u.hostname!=='www.googleapis.com')return original(input,init);
   if(top.__fixtureAccount!=='owner')return new Response(null,{status:403});
   const p=u.pathname,q=u.searchParams.get('q')||'';
   if(p.endsWith('/about'))return Response.json({user:{permissionId:'synthetic-owner'}});
   for(const [id,b] of Object.entries(books)){
    const reg='registry-'+id,file='epub-'+id+'-fixture';
    if(p.endsWith('/files')&&q.includes(b.name))return Response.json({files:id.startsWith('act')?[{id:reg,name:b.name,mimeType:'application/json',trashed:false}]:[{id:reg}]});
    if(p.endsWith('/'+reg)&&id==='vod-s02-act2-id')return Response.json(u.searchParams.get('alt')==='media'?
     {schemaVersion:1,bookId:id,locale:'id-ID',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',epubIdentifier:b.identifier,sha256:b.sha,epubFileId:file,epubMd5:b.md5,supportedLanguages:['id','en','zh-Hant'],legacyBookIds:['vod-s02-act2-id','vod-s02-act2-zh']}:
     {id:reg,name:b.name,mimeType:'application/json',trashed:false});
    if(p.endsWith('/'+reg))return Response.json(id.startsWith('act')?
     {schemaVersion:1,bookId:id,version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:b.identifier,sha256:b.sha,epubFileId:file,epubMd5:b.md5,supportedLanguages:['zh-Hant','en','id']}:
     {schemaVersion:1,bookId:id,edition:'act1-multilingual-r6-v4.7',releaseStatus:'OWNER_APPROVED',stagingOnly:false,epubIdentifier:b.identifier,epubSha256:b.sha,epubFileId:file,epubMd5:b.md5});
    if(p.endsWith('/'+file)){
     if(u.searchParams.get('alt')!=='media')return Response.json({id:file,mimeType:'application/epub+zip',size:String(b.size),version:'1',trashed:false,md5Checksum:b.md5,sha256Checksum:b.sha,capabilities:{canDownload:true}});
     top.__fixtureMedia.push(id);
     return original('/__fixture/media/'+id,{signal:init.signal,headers:init.headers?.Range?{Range:init.headers.Range}:{}});
    }
   }
   return new Response(null,{status:404});
  };
 },publicBooks);
 const page=await context.newPage();let navigations=0;
 page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations++;});
 // All media is synthetic. LHS_LARGE_FIXTURE=1 exercises large compressed buffers.
 await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
 // Navigate through the real Member Area and Living Book entry.
 await page.getByRole('link',{name:'Member Area',exact:true}).click();
 await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
 const nav=page.locator('#studioTabs'),frame=page.frameLocator('#livingBookFrame'),trigger=page.locator('[data-epub-download-trigger]');
 await nav.locator('[data-tab="living-book"]').click();
 for(const id of ['act1','vod-s02-act2-id']){
  // Open the real shelf card.
  await frame.locator('#epubBookCard-'+id).click();
  await frame.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
  await frame.locator('#epubReader [data-epub-back]').click();
  // Keep the completed in-memory job while returning to the shelf.
 }
 await frame.locator('#epubBookCard-act2').click();
 await page.waitForFunction(()=>window.__fixtureMedia.includes('act2'),null,{timeout:30000});
 await page.waitForFunction(()=>window.lhsEpubDownloadManager?.snapshot().some(j=>j.state==='downloading'&&j.received>0));
 const before=await page.evaluate(()=>({marker:window.__documentMarker,media:window.__fixtureMedia.slice(),controller:!!navigator.serviceWorker.controller,jobs:window.lhsEpubDownloadManager.snapshot().map(j=>j.state)}));
 assert.equal(before.jobs.filter(s=>s==='ready').length,2);
 assert.ok(before.jobs.includes('downloading'));
 await trigger.waitFor();assert.ok(swRequested);assert.equal(before.controller,false);
 await fetch('http://127.0.0.1:'+port+'/__fixture/release-sw',{method:'POST'});

 try{await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:25000});}
 catch(e){console.log('fixture SW states',await page.evaluate(async()=>({controller:!!navigator.serviceWorker.controller,registrations:(await navigator.serviceWorker.getRegistrations()).map(r=>({installing:r.installing?.state,waiting:r.waiting?.state,active:r.active?.state}))})));throw e;}
 await page.waitForTimeout(1500);
 const after=await page.evaluate(()=>({marker:window.__documentMarker,media:window.__fixtureMedia.slice(),controller:!!navigator.serviceWorker.controller,jobs:window.lhsEpubDownloadManager?.snapshot().map(j=>j.state)||[]}));
 console.log(JSON.stringify({sizes:Object.fromEntries(Object.entries(books).map(([id,b])=>[id,b.size])),before:before.jobs,after:after.jobs,documentPreserved:after.marker===before.marker,navigations,swReleased}));
 if(process.env.LHS_EXPECT_RELOAD!=='1'){
  assert.equal(after.marker,before.marker,'document must survive initial SW claim');
  assert.equal(after.jobs.length,3,'all jobs must survive initial SW claim');
  await fetch('http://127.0.0.1:'+port+'/__fixture/update-sw',{method:'POST'});
  await page.evaluate(async()=>{
   const changed=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('controller update timed out')),30000);
    navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(timer);resolve();},{once:true});
   });
   await (await navigator.serviceWorker.getRegistration()).update();
   await changed;
  });
  const updated=await page.evaluate(()=>({marker:window.__documentMarker,jobs:window.lhsEpubDownloadManager?.snapshot().length}));
  assert.equal(updated.marker,before.marker,'document must survive SW update');
  assert.equal(updated.jobs,3,'all jobs must survive SW update');
  await frame.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
  await page.waitForFunction(()=>window.lhsEpubDownloadManager?.snapshot().filter(j=>j.state==='ready').length===3,null,{timeout:120000});
  await frame.locator('#epubReader [data-epub-back]').click();
  await frame.locator('#epubBookCard-act2').click();
  await frame.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
  assert.equal(await page.evaluate(()=>window.__fixtureMedia.length),3,'reopen must reuse verified bytes');
  const databases=await page.evaluate(async()=>(await indexedDB.databases()).map(d=>d.name));
  assert.ok(!databases.includes('lhs-epub-offline-v1'),'private EPUBs must not enter IndexedDB');
  await page.evaluate(()=>{
   window.__fixtureAccount='other';
   window.dispatchEvent(new Event('lhs-drive-disconnected'));
   document.getElementById('livingBookFrame').contentWindow.postMessage({type:'lhs-drive-disconnected'},location.origin);
  });
  await page.waitForFunction(()=>window.lhsEpubDownloadManager?.snapshot().length===0);
 }else {assert.notEqual(after.marker,before.marker,'baseline should reproduce reload');assert.equal(after.jobs.length,0,'reload loses in-memory jobs');}
 await context.close();
}finally{release();await browser.close();server.closeAllConnections();server.close();fs.rmSync(tmp,{recursive:true,force:true});}

}
