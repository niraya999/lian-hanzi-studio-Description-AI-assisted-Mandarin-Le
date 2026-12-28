import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import JSZip from 'jszip';
import {REGISTRY_NAME} from '../season2-registry.mjs';

// Entirely synthetic. Multiple spine documents, multilingual text, large images,
// and a delayed image size change during the first asynchronous font scan.
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const require=createRequire(import.meta.url);
const zip=new JSZip();
zip.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
const chapters=Array.from({length:7},(_,i)=>i);
zip.file('EPUB/book.opf',`<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:vod:s02:act1:multilingual:r6-v4.7</dc:identifier></metadata><manifest>${chapters.map(i=>`<item id="c${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="image" href="image.png" media-type="image/png"/></manifest><spine>${chapters.map(i=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`);
zip.file('EPUB/nav.xhtml',`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${chapters.map(i=>`<li><a href="ch${i}.xhtml">Bab ${i+1} — Synthetic</a></li>`).join('')}</ol></nav></body></html>`);
zip.file('EPUB/image.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZ0AAAAASUVORK5CYII=','base64'));
const modes='<div class="r6-languages"><input type="radio" name="mode" class="r6-lang-id" value="id" checked="checked"/></div>';
for(const i of chapters)zip.file(`EPUB/ch${i}.xhtml`,`<html xmlns="http://www.w3.org/1999/xhtml"><head><style>html{overflow-anchor:none!important}img{width:80%;height:480px!important} [data-lang=en]{display:none}</style></head><body><h1>Bab ${i+1}</h1>${i===0?modes:''}<img ${i===0?'data-fixture-shift="1"':i===3?'data-fixture-anchor="1"':''} src="image.png" alt="Fixture"/>${Array.from({length:40},(_,j)=>`<p data-lang="id">Synthetic chapter ${i+1}, paragraph ${j+1}. ${'Reading text for a stable visual anchor. '.repeat(12)}</p><p data-lang="en">Hidden translation.</p>`).join('')}<img src="image.png" alt="Fixture end"/></body></html>`);
// Optional owner-authorized local copy. Never upload, log, or persist its contents.
const realPath=process.env.LHS_S2_REAL_EPUB;
const bytes=realPath?await readFile(realPath):await zip.generateAsync({type:'nodebuffer'});
const sha=createHash('sha256').update(bytes).digest('hex'),md5=createHash('md5').update(bytes).digest('hex');
if(realPath)assert.equal(sha,'1ef344e6b90fbcf58ccab8a42024db50381b066174c468e54c962747936fc013','Expected the verified S2 Act I release');
const types={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://127.0.0.1');if(url.pathname==='/__epub'){res.writeHead(200,{'Content-Type':'application/epub+zip'});return res.end(bytes);}let p=resolve(root,'.'+decodeURIComponent(url.pathname));if(p!==root&&!p.startsWith(root+sep))throw Error();if((await stat(p)).isDirectory())p=resolve(p,'index.html');res.setHeader('Content-Type',types[extname(p)]||'application/octet-stream');res.end(await readFile(p));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  for(const cpu of (process.env.LHS_FONT_CPUS?process.env.LHS_FONT_CPUS.split(',').map(Number):[1,4])){
    const ctx=await browser.newContext({viewport:cpu===1?{width:1280,height:800}:{width:390,height:844},serviceWorkers:'block'});
    await ctx.route('**/*',async r=>{const u=new URL(r.request().url());
      if(u.origin===origin&&u.pathname.endsWith('/epub-reader.mjs')&&process.env.LHS_MULTISPINE_BASELINE==='1'){
        const response=await r.fetch();const body=execFileSync('git',['show','HEAD:living-book-engine/epub-reader.mjs'],{cwd:root,encoding:'utf8',maxBuffer:5*1024*1024});return r.fulfill({response,body});}
      if(u.origin===origin&&u.pathname.startsWith('/api/member-session'))return r.fulfill({json:{ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}});
      if(u.origin===origin)return r.continue();
      if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.endsWith('/jszip.min.js'))return r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'});
      return r.abort();
    });
    await ctx.addInitScript(b=>{
      Object.defineProperty(window,'lhsDriveBroker',{configurable:true,set(){},get:()=>({getAccessToken:async()=>({token:'synthetic',expires:Date.now()+3600000}),requestAccessToken:async()=>({token:'synthetic',expires:Date.now()+3600000}),connected:()=>true,identity:async()=> 'owner'})});
      const fetch0=window.fetch.bind(window);window.fetch=async(input,init={})=>{const u=new URL(typeof input==='string'?input:input.url,location.href);if(u.hostname!=='www.googleapis.com')return fetch0(input,init);const p=u.pathname,q=u.searchParams.get('q')||'';
        if(p.endsWith('/about'))return Response.json({user:{permissionId:'synthetic-owner'}});
        if(p.endsWith('/files')&&q.includes(b.registry))return Response.json({files:[{id:'synthetic-registry',name:b.registry,mimeType:'application/json',trashed:false}]});
        if(p.endsWith('/synthetic-registry'))return Response.json({schemaVersion:1,bookId:'voices-of-dawn-s02',edition:'act1-multilingual-r6-v4.7',releaseStatus:'OWNER_APPROVED',stagingOnly:false,epubIdentifier:'urn:vod:s02:act1:multilingual:r6-v4.7',epubFileId:'synthetic-epub',epubMd5:b.md5,epubSha256:b.sha});
        if(p.endsWith('/synthetic-epub'))return u.searchParams.get('alt')==='media'?fetch0('/__epub'):Response.json({id:'synthetic-epub',mimeType:'application/epub+zip',size:String(b.size),version:'1',trashed:false,md5Checksum:b.md5,sha256Checksum:b.sha,capabilities:{canDownload:true}});
        return Response.json({files:[]});};
      const set=Element.prototype.setAttribute;let count=0;
      Element.prototype.setAttribute=function(k,v){const result=set.call(this,k,v);if(k==='data-lhs-reader-font-base'&&++count===10){const shift=this.ownerDocument.querySelector('[data-fixture-shift]');if(shift){shift.style.setProperty('height','960px','important');window.top.__shifted=true;}}return result;};
    },{registry:REGISTRY_NAME,sha,md5,size:bytes.length});
    const page=await ctx.newPage();if(cpu>1){const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});}
    await page.goto(origin+'/');await page.getByRole('link',{name:'Member Area',exact:true}).click();await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});await page.locator('#studioTabs [data-tab="living-book"]').click();
    const shell=page.frameLocator('#livingBookFrame');await shell.locator('#epubBookCard-voices-of-dawn-s02').click();
    await page.waitForFunction(()=>document.getElementById('livingBookFrame')?.contentDocument?.querySelector('#epubReader [data-epub-status][hidden]')&&document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]')?.contentDocument?.getElementById('epub-contents'),null,{timeout:120000});
    const toc=shell.locator('[data-epub-toc]');const target=await toc.locator('option').evaluateAll(a=>a.find(o=>o.textContent.includes('Bab 4'))?.value);assert.ok(target);await toc.selectOption(target);
    await shell.locator('[data-epub-font-toggle]').click();
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));await settle();
    if(realPath){
      const found=await page.evaluate(target=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument,w=d.defaultView,heading=d.getElementById(target);
        const p=[...d.querySelectorAll('p')].find(p=>heading&&(heading.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING)&&p.getBoundingClientRect().height>0&&p.textContent.trim().length>60&&p.getBoundingClientRect().top>heading.getBoundingClientRect().top+250);
        if(!p)return false;w.scrollTo(0,w.scrollY+p.getBoundingClientRect().top+12);return true;},target);
      assert.ok(found,'A visible paragraph in the selected chapter is required');await settle();
      const realAnchor=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument,w=d.defaultView;
        if(!w.__realAnchor){const r=d.caretRangeFromPoint(Math.round(w.innerWidth*.25),8),n=r?.startContainer;if(n?.nodeType!==3||!n.length)throw Error('No visible text anchor');w.__realAnchor={n,o:Math.min(r.startOffset,n.length-1)};}
        const {n,o}=w.__realAnchor,r=d.createRange();r.setStart(n,o);r.setEnd(n,o+1);return r.getBoundingClientRect().top;});
      const before=await realAnchor();
      const base=await page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return parseFloat(d.defaultView.getComputedStyle(d.defaultView.__realAnchor.n.parentElement).fontSize);});
      for(const [control,size] of [['[data-epub-font-up]',19],['[data-epub-font-up]',20],['[data-epub-font-reset]',18]]){
        await shell.locator(control).click();
        await page.waitForFunction(({base,size})=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;const n=d.defaultView.__realAnchor.n;return Math.abs(parseFloat(d.defaultView.getComputedStyle(n.parentElement).fontSize)-base*size/18)<0.3;},{base,size},{timeout:300000});
        await settle();assert.ok(Math.abs((await realAnchor())-before)<5,'real EPUB visual anchor');assert.equal(await toc.inputValue(),target);
      }
      console.log(JSON.stringify({cpu,realS2ActI:true,chapter:'PASS',fontAnchor:'PASS',repeatAndReset:'PASS'}));await ctx.close();continue;
    }
    await page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;const w=d.defaultView;const p=[...d.querySelectorAll('[data-lang="id"]')].find(e=>e.textContent.includes('chapter 4, paragraph 12.'));w.scrollTo(0,w.scrollY+p.getBoundingClientRect().top+24);});await settle();
    const anchor=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument,w=d.defaultView;if(!w.__anchor){const r=d.caretRangeFromPoint(Math.round(w.innerWidth*.25),8),n=r?.startContainer;if(n?.nodeType!==3)throw Error('No visible text anchor');w.__anchor={n,o:Math.min(r.startOffset,n.length-1)};}const {n,o}=w.__anchor,r=d.createRange();r.setStart(n,o);r.setEnd(n,o+1);return r.getBoundingClientRect().top;});
    const before=await anchor();await shell.locator('[data-epub-font-up]').click();
    await page.waitForFunction(()=>{const d=document.getElementById('livingBookFrame')?.contentDocument?.querySelector('[data-epub-frame]')?.contentDocument;return d&&d.defaultView.getComputedStyle(d.querySelector('[data-lang="id"]')).fontSize!=='18px';},null,{timeout:120000});await settle();
    const after=await anchor();assert.ok(await page.evaluate(()=>window.__shifted),'layout perturbation was exercised');assert.ok(Math.abs(after-before)<5,`first preparation moved text anchor: ${before} -> ${after}`);assert.equal(await toc.inputValue(),target);
    for(const control of ['[data-epub-font-up]','[data-epub-font-reset]']){await shell.locator(control).click();await settle();assert.ok(Math.abs((await anchor())-before)<5,`${control} moved anchor`);assert.equal(await toc.inputValue(),target);}
    // When the viewport is inside an illustration, do not anchor to a distant heading.
    const imageTop=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return d.querySelector('[data-fixture-anchor]').getBoundingClientRect().top;});
    await page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument,w=d.defaultView,im=d.querySelector('[data-fixture-anchor]');w.scrollTo(0,w.scrollY+im.getBoundingClientRect().top+120);});await settle();
    const imageBefore=await imageTop();
    for(const control of ['[data-epub-font-up]','[data-epub-font-reset]']){await shell.locator(control).click();await settle();assert.ok(Math.abs((await imageTop())-imageBefore)<5,'illustration anchor preserved');}
    console.log(JSON.stringify({cpu,multiSpine:true,asyncLayoutShift:true,firstAnchorDelta:Math.round(after-before),repeatAndReset:'PASS',chapter:'PASS',illustration:'PASS'}));await ctx.close();
  }
}finally{await browser.close();server.close();}
