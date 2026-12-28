import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {extname,resolve,dirname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import JSZip from 'jszip';
import {S1_RELEASES} from '../season1-registry.mjs';
const require=createRequire(import.meta.url);
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png'};
let fixtureBytes, slowRequests=0;
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname==='/__slow_image'){slowRequests++;const timer=setTimeout(()=>{res.writeHead(200,{'Content-Type':'image/svg+xml'});res.end('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');},10000);res.on('close',()=>clearTimeout(timer));return;}
    if(url.pathname==='/__fixture_epub' && fixtureBytes){res.writeHead(200,{'Content-Type':'application/epub+zip','Content-Length':fixtureBytes.length});res.end(fixtureBytes);return;}
    let path=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(path!==root&&!path.startsWith(root+sep))throw Error();
    if((await stat(path)).isDirectory())path=resolve(path,'index.html');
    res.setHeader('Content-Type',types[extname(path)]||'application/octet-stream');
    res.end(await readFile(path));
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  const gate=process.env.LHS_RENDER_NO_GATE!=='1';
  const generator=await browser.newPage();
  const encoded=await generator.evaluate(stress=>{
    const c=document.createElement('canvas');c.width=stress?2048:100;c.height=stress?1024:50;
    const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
    let n=123456789;
    for(let i=0;i<im.data.length;i+=4){n=(Math.imul(n,1664525)+1013904223)>>>0;const v=n>>>24;im.data[i]=v;im.data[i+1]=v;im.data[i+2]=v;im.data[i+3]=255;}
    ctx.putImageData(im,0,0);return c.toDataURL('image/jpeg',0.55).split(',')[1];
  },process.env.LHS_RENDER_STRESS==='1');
  await generator.close();
  const image=Buffer.from(encoded,'base64'),count=Number(process.env.LHS_PERF_IMAGES||14);
  const zip=new JSZip(),identifier='urn:synthetic:act1';
  zip.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
  zip.file('EPUB/book.opf','<package unique-identifier="id" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:identifier id="id">'+identifier+'</dc:identifier></metadata><manifest><item id="t" href="title_page.xhtml"/><item id="nav" href="nav.xhtml" properties="nav"/></manifest><spine><itemref idref="t"/></spine></package>');
  const modes=['zh','pinyin','en','id','all'];
  const radios='<div class="r6-languages">'+modes.map(m=>'<input type="radio" name="lang" class="r6-lang-'+m+'" value="'+m+'"/>').join('')+'</div>';
  const svgNodes=Number(process.env.LHS_PERF_SVG_NODES||40),textNodes=Number(process.env.LHS_PERF_TEXT_NODES||80);
  const sections=Array.from({length:count},(_,i)=>{
    zip.file('EPUB/image'+i+'.jpg',image,{compression:'STORE'});
    return '<section class="vod-group" data-source-id="fixture" id="g'+i+'"><h2 id="c'+i+'">Chapter '+(i+1)+'</h2><p style="font-size:22px"><span data-inline-important="1" style="font-size:12px!important">Annotation</span> '+('Synthetic reading text. '.repeat(25))+'</p><img src="image'+i+'.jpg" alt="Synthetic illustration"/>'+('<span>Synthetic text </span>'.repeat(textNodes))+(svgNodes?'<svg xmlns="http://www.w3.org/2000/svg">'+'<path d="M0 0 L10 10"/>'.repeat(svgNodes)+'</svg>':'')+'</section>';
  }).join('');
  zip.file('EPUB/title_page.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Synthetic</title></head><body><h1>Synthetic title</h1><p>Season I · Act I · Multilingual WORKING CANDIDATE</p>'+radios+sections+'</body></html>');
  zip.file('EPUB/nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><nav>'+Array.from({length:14},(_,i)=>'<a href="title_page.xhtml#c'+i+'">Chapter '+(i+1)+'</a>').join('')+'</nav></body></html>');
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'STORE'});
  fixtureBytes=bytes;
  const fixture={origin,gate,size:bytes.length,identifier,sha:createHash('sha256').update(bytes).digest('hex'),md5:createHash('md5').update(bytes).digest('hex'),commitment:S1_RELEASES.act1.commitment,name:S1_RELEASES.act1.name};
  for(const cpu of (process.env.LHS_FONT_CPUS ? process.env.LHS_FONT_CPUS.split(',').map(Number) : [1,4])){
    const ctx=await browser.newContext({viewport:cpu===1?{width:1280,height:800}:{width:390,height:844},serviceWorkers:'block'});
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin===origin && u.pathname.endsWith('/epub-reader.mjs')) return (async()=>{const response=await r.fetch();let code=process.env.LHS_ANCHOR_BASELINE==='1'?execFileSync('git',['show','HEAD:living-book-engine/epub-reader.mjs'],{cwd:root,encoding:'utf8',maxBuffer:5*1024*1024}):process.env.LHS_FONT_BASELINE==='1'?execFileSync('git',['show','af1b870827fef4a57a7cbc20d78aaa04403a3760:living-book-engine/epub-reader.mjs'],{cwd:root,encoding:'utf8',maxBuffer:5*1024*1024}):await response.text();code=code.replace('function applyEpubFontSize() {','function originalApplyEpubFontSize() {');code+='\nfunction applyEpubFontSize(){const t=performance.now(),w=epubFrame?.contentDocument?.defaultView,original=w?.getComputedStyle;let count=0;if(w)w.getComputedStyle=function(...args){count++;return original.apply(this,args)};try{return originalApplyEpubFontSize()}finally{if(w)w.getComputedStyle=original;try{window.top.__perf.push({name:"font-application",ms:performance.now()-t},{name:"font-style-reads",ms:count})}catch{}}}';return r.fulfill({response,body:code});})();
      if(u.origin===origin && u.pathname.endsWith('/season1-presentation.mjs')) return (async()=>{const response=await r.fetch();let code=await response.text();code=code.replace('export function applySeason1FinalTitle(', 'function originalApplySeason1FinalTitle(');code+='\nexport function applySeason1FinalTitle(...args){const t=performance.now();try{return originalApplySeason1FinalTitle(...args)}finally{try{window.top.__perf.push({name:"title-scan",ms:performance.now()-t})}catch{}}}';return r.fulfill({response,body:code});})();
      if(u.origin===origin){if(u.pathname.startsWith('/api/member-session'))return r.fulfill({json:{ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}});return r.continue();}
      if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.endsWith('/jszip.min.js'))return r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'});
      return r.abort();
    });
    await ctx.addInitScript(b=>{
      if(window===window.top){window.__perf=[];window.__media=0;window.__longTasks=[];try{new PerformanceObserver(list=>window.__longTasks.push(...list.getEntries().map(e=>Math.round(e.duration)))).observe({type:'longtask',buffered:true});}catch{}}
      const mark=(name,ms)=>{try{window.top.__perf.push({name,ms});}catch{}};
      const wrap=(obj,key,label)=>{const fn=obj[key];obj[key]=function(...args){const t=performance.now();try{return fn.apply(this,args);}finally{mark(label,performance.now()-t);}}};
      wrap(DOMParser.prototype,'parseFromString','parse');wrap(XMLSerializer.prototype,'serializeToString','serialize');
      const sd=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'srcdoc');
      Object.defineProperty(HTMLIFrameElement.prototype,'srcdoc',{...sd,set(v){mark('srcdoc-set',0);if(b.gate&&this.hasAttribute('data-epub-frame')&&v){v=v.replace('img-src blob: data:', 'img-src blob: data: '+b.origin).replace('</body>','<img loading="eager" src="'+b.origin+'/__slow_image" alt="Synthetic delayed image"/></body>');}return sd.set.call(this,v);}});
      const it=Object.getOwnPropertyDescriptor(HTMLElement.prototype,'innerText');
      if(it?.get)Object.defineProperty(HTMLElement.prototype,'innerText',{...it,get(){const t=performance.now();try{return it.get.call(this);}finally{mark('innerText',performance.now()-t);}}});
      const rect=Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect=function(...args){const t=performance.now();try{return rect.apply(this,args);}finally{const ms=performance.now()-t;if(ms>2)mark('geometry',ms);}};
      const session=()=>({token:'synthetic',expires:Date.now()+3600000});
      Object.defineProperty(window,'lhsDriveBroker',{configurable:true,set(){},get:()=>({getAccessToken:async()=>session(),requestAccessToken:async()=>session(),connected:()=>true,identity:async()=> 'owner'})});
      const digest=crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest=async(alg,data)=>data.byteLength<1024 && new TextDecoder().decode(data)===JSON.stringify([b.identifier,b.sha])?Uint8Array.from(b.commitment.match(/../g),v=>parseInt(v,16)).buffer:digest(alg,data);
      const fetch0=window.fetch.bind(window);
      window.fetch=async(input,init={})=>{
        const u=new URL(typeof input==='string'?input:input.url,location.href);
        if(u.hostname!=='www.googleapis.com')return fetch0(input,init);
        const p=u.pathname,q=u.searchParams.get('q')||'';
        if(p.endsWith('/about'))return Response.json({user:{permissionId:'synthetic-owner'}});
        if(p.endsWith('/files')&&q.includes(b.name))return Response.json({files:[{id:'registry-act1-fixture',name:b.name,mimeType:'application/json',trashed:false}]});
        if(p.endsWith('/registry-act1-fixture'))return Response.json({schemaVersion:1,bookId:'act1',version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:b.identifier,sha256:b.sha,epubFileId:'epub-act1-fixture',epubMd5:b.md5,supportedLanguages:['zh-Hant','en','id']});
        if(p.endsWith('/epub-act1-fixture')){
          if(u.searchParams.get('alt')==='media'){window.top.__media++;return fetch0('/__fixture_epub');}
          return Response.json({id:'epub-act1-fixture',mimeType:'application/epub+zip',size:String(b.size),version:'1',trashed:false,md5Checksum:b.md5,sha256Checksum:b.sha,capabilities:{canDownload:true}});
        }
        return new Response(null,{status:404});
      };
    },fixture);
    const page=await ctx.newPage();
    if(cpu>1){const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu});}
    await page.goto(origin+'/');
    await page.getByRole('link',{name:'Member Area',exact:true}).click();
    await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
    await page.locator('#studioTabs [data-tab="living-book"]').click();
    const frame=page.frameLocator('#livingBookFrame');
    const t=Date.now();
    await frame.locator('#epubBookCard-act1').click();
    await page.waitForFunction(()=>{
      const d=document.getElementById('livingBookFrame')?.contentDocument;
      return d?.querySelector('#epubReader:not([hidden]) [data-epub-status][hidden]')&&d?.querySelector('[data-epub-frame]')?.contentDocument?.getElementById('epub-contents');
    },null,{timeout:120000});
    const elapsed=Date.now()-t;
    const imagePending=gate?await page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return !d.querySelector('img[alt="Synthetic delayed image"]').complete;}):null;
    if(gate)assert.ok(slowRequests>0,'delayed image request was not observed');
    if(gate)assert.equal(imagePending,process.env.LHS_FONT_BASELINE!=='1','reader should mount without waiting for the delayed image');
    const initialReads=await page.evaluate(()=>window.__perf.find(x=>x.name==='font-style-reads')?.ms);
    assert.equal(initialReads,0,'default font should not restyle the whole document');
    const fontSample=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;const p=d.querySelector('section[data-source-id="fixture"]:first-of-type p');return {size:parseFloat(d.defaultView.getComputedStyle(p).fontSize),inline:p.style.getPropertyValue('font-size'),priority:p.style.getPropertyPriority('font-size')};});
    const originalFont=await fontSample();
    const controls=page.frameLocator('#livingBookFrame');
    await controls.locator('[data-epub-font-toggle]').click();
    const headingSample=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return ['section[data-source-id="fixture"]:first-of-type h2','[data-inline-important]'].map(q=>parseFloat(d.defaultView.getComputedStyle(d.querySelector(q)).fontSize));});
    const originalHead=await headingSample();
    await page.evaluate(()=>{
      const w=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentWindow;
      const fn=w.getComputedStyle;window.__fontReads=0;w.getComputedStyle=function(...args){window.top.__fontReads++;return fn.apply(this,args);};
      window.__gaps=[];let last=performance.now();window.__timer=setInterval(()=>{const now=performance.now();window.__gaps.push(Math.round(now-last));last=now;},16);
    });
    const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));
    const chapterTop=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return d.getElementById('title-page--c1').getBoundingClientRect().top;});
    // Start at a real chapter boundary before the first asynchronous font preparation.
    await controls.locator('[data-epub-toc]').selectOption('title-page--c1');await settle();
    const chapterBefore=await chapterTop();
    const chapterSelection=await controls.locator('[data-epub-toc]').inputValue();
    const fontStart=Date.now();
    await controls.locator('[data-epub-font-up]').click();
    await page.waitForFunction(old=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return parseFloat(d.defaultView.getComputedStyle(d.querySelector('section[data-source-id="fixture"]:first-of-type p')).fontSize)>old;},originalFont.size,{timeout:120000});
    await settle();
    assert.ok(Math.abs((await chapterTop())-chapterBefore)<4,'first font preparation preserves chapter boundary');
    assert.equal(await controls.locator('[data-epub-toc]').inputValue(),chapterSelection,'first font change preserves selected chapter');
    const increaseMs=Date.now()-fontStart; const interaction=await page.evaluate(()=>{clearInterval(window.__timer);return {styleReads:window.__fontReads,heartbeatMaxGapMs:Math.max(0,...window.__gaps),heartbeats:window.__gaps.length};});
    assert.ok((await fontSample()).size>originalFont.size,'font size should increase');
    const scaledHead=await headingSample();
    assert.ok(scaledHead.every((v,i)=>v>originalHead[i]),'heading and important annotation scale');
    const readsBeforeSecond=await page.evaluate(()=>window.__fontReads);
    await controls.locator('[data-epub-font-up]').click();
    await page.waitForFunction(old=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return parseFloat(d.defaultView.getComputedStyle(d.querySelector('section[data-source-id="fixture"]:first-of-type p')).fontSize)>old*1.07;},originalFont.size,{timeout:120000});
    const secondReads=(await page.evaluate(()=>window.__fontReads))-readsBeforeSecond;
    if(process.env.LHS_FONT_BASELINE!=='1')assert.ok(secondReads<100,'repeat font changes must not rescan the document');
    const stored=await page.evaluate(()=>localStorage.getItem('lhs.epub.fontSize.v1')); assert.equal(stored,'20');
    const resetStart=Date.now();
    await controls.locator('[data-epub-font-reset]').click();
    if(process.env.LHS_FONT_BASELINE!=='1'){assert.deepEqual(await fontSample(),originalFont,'reset must restore original inline font');assert.deepEqual(await headingSample(),originalHead,'reset restores heading and annotation');} const resetMs=Date.now()-resetStart;
    await settle();
    assert.ok(Math.abs((await chapterTop())-chapterBefore)<4,'reset preserves chapter boundary');
    assert.equal(await controls.locator('[data-epub-toc]').inputValue(),chapterSelection,'reset preserves selected chapter');
    // Capture a real character in the middle of a chapter, independent of the implementation.
    await page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;
      const w=d.defaultView,p=d.querySelector('#title-page--c1 + p');w.scrollTo(0,w.scrollY+p.getBoundingClientRect().top+24);});
    await settle();
    const textAnchor=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;
      if(!d.defaultView.__testAnchor){const r=d.caretRangeFromPoint(Math.round(d.defaultView.innerWidth*.25),8),n=r?.startContainer;
        if(n?.nodeType!==3)throw Error('No visible test text');d.defaultView.__testAnchor={n,o:Math.min(r.startOffset,n.length-1)};}
      const {n,o}=d.defaultView.__testAnchor,r=d.createRange();r.setStart(n,o);r.setEnd(n,o+1);return r.getBoundingClientRect().top;});
    const midBefore=await textAnchor();
    for(const control of ['[data-epub-font-up]','[data-epub-font-up]','[data-epub-font-reset]']){
      await controls.locator(control).click();await settle();
      const midAfter=await textAnchor();assert.ok(Math.abs(midAfter-midBefore)<4,'font change preserves mid-chapter character '+JSON.stringify({control,midBefore,midAfter}));
    }
    await controls.locator('[data-epub-toc]').selectOption('title-page--c2');
    if(process.env.LHS_FONT_BASELINE!=='1'){
      const position=()=>page.evaluate(()=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return {top:d.defaultView.scrollY,section:d.getElementById('title-page--c2').getBoundingClientRect().top};});
      const before=await position();
      await controls.locator('[data-epub-font-up]').click();
      await page.waitForFunction(old=>{const d=document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument;return parseFloat(d.defaultView.getComputedStyle(d.querySelector('section[data-source-id="fixture"]:first-of-type p')).fontSize)>old;},originalFont.size);
      const after=await position();
      assert.ok(Math.abs(after.section)<80,'selected chapter remains at the viewport after font change');
      await controls.locator('[data-epub-font-reset]').click();
      const reset=await position();
      assert.ok(Math.abs(reset.section)<80,'selected chapter remains after reset');
    }
    const perf=await page.evaluate(()=>({events:window.__perf,longTasks:window.__longTasks,media:window.__media,images:document.getElementById('livingBookFrame').contentDocument.querySelector('[data-epub-frame]').contentDocument.images.length}));
    const grouped={};for(const e of perf.events){const a=grouped[e.name]??={count:0,ms:0};a.count++;a.ms+=e.ms;}
    for(const x of Object.values(grouped))x.ms=Math.round(x.ms);
    assert.equal(perf.images,count+(gate?1:0));assert.equal(perf.media,1);
    console.log(JSON.stringify({cpu,images:count,svgNodes,textNodes,imagePending,initialStyleReads:initialReads,imageBytes:image.length,epubBytes:bytes.length,elapsedMs:elapsed,increaseMs,resetMs,interaction,secondReads,stored,longTasks:perf.longTasks.length,maxLongTaskMs:Math.max(0,...perf.longTasks),grouped}));
    await ctx.close();
  }
}finally{await browser.close();server.close();}
