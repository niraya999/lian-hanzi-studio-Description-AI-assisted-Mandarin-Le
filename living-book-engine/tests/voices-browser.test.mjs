import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';

const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
const errors=[]; let media=0; let audioMedia=0; let driveDeniedStatus=0; let docsDeniedStatus=0; let artworkFailure=false;
const output=process.env.LIVING_BOOK_SCREENSHOTS||'/tmp/living-book-engine-screenshots';
await mkdir(output,{recursive:true});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZ0AAAAASUVORK5CYII=','base64');
try {
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'}); const page=await ctx.newPage();
 page.on('pageerror', e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__lhsAuthRequests=Number(sessionStorage.getItem('test.lhsAuthRequests')||'0');window.__lhsAuthOptions=[];window.lhsDriveBroker={getAccessToken:async()=>{const saved=JSON.parse(sessionStorage.getItem('lhs.drive.session.v1')||'null');if(!saved?.token||saved.expires<Date.now()+60000)throw new Error('not connected');return saved},requestAccessToken:async options=>{window.__lhsAuthRequests++;window.__lhsAuthOptions.push(options);sessionStorage.setItem('test.lhsAuthRequests',String(window.__lhsAuthRequests));const session={token:'mock-token',expires:Date.now()+3600000};sessionStorage.setItem('lhs.drive.session.v1',JSON.stringify(session));return session}};const p=HTMLMediaElement.prototype;Object.defineProperty(window,'__audioPlayCalls',{value:0,writable:true});Object.defineProperty(p,'duration',{configurable:true,get(){return 77.184}});Object.defineProperty(p,'paused',{configurable:true,get(){return !this._testPlaying}});Object.defineProperty(p,'currentTime',{configurable:true,get(){return this._testTime||0},set(v){this._testTime=Number(v);this.dispatchEvent(new Event('timeupdate'))}});Object.defineProperty(p,'load',{configurable:true,value(){if(this.src)queueMicrotask(()=>{this.dispatchEvent(new Event('loadstart'));this.dispatchEvent(new Event('loadedmetadata'));this.dispatchEvent(new Event('canplay'))})}});Object.defineProperty(p,'play',{configurable:true,value(){window.__audioPlayCalls++;this._testPlaying=true;this.dispatchEvent(new Event('play'));return Promise.resolve()}});Object.defineProperty(p,'pause',{configurable:true,value(){this._testPlaying=false;this.dispatchEvent(new Event('pause'))}})});
 await page.route('https://docs.googleapis.com/**',r=>{
  if(r.request().url().includes('1jD-QfDLh-T3WHTRp6OdjoUvuFSn9XaJAlI3hYKBsfmg')) {
   if(docsDeniedStatus===403) return r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:{message:'Document access denied.',errors:[{reason:'insufficientFilePermissions'}]}})});
   const content=[],inlineObjects={};
   const para=text=>({paragraph:{elements:[{textRun:{content:text+'\n'}}]}});
   content.push(para('PROLOGUE · PROLOG'),para('灰燼中的哭聲'),para('Tangisan di Tengah Abu'));
   for(let i=1;i<=6;i++) { const id=`prologue-art-${i}`; content.push({paragraph:{elements:[{inlineObjectElement:{inlineObjectId:id}}]}}); content.push(para(i===1?'Pada malam itu, anjing-anjing berhenti menggonggong.':`Paragraf sumber Drive ${i}.`)); inlineObjects[id]={inlineObjectProperties:{embeddedObject:{title:`Prologue scene ${i}`,imageProperties:{contentUri:`data:image/png;base64,${png.toString('base64')}`}}}}; }
   content.push(para('破曉之聲'),para('VOICE OF DAWN'));
   return r.fulfill({json:{title:'VoD — Prologue — 灰燼中的哭聲 — FINAL APPROVED v1.0',body:{content},inlineObjects}});
  }
  return r.fulfill({json:{title:'Test Chapter',body:{content:[{paragraph:{elements:[{textRun:{content:'Pagi turun di 青林村.\n'}}]}},{paragraph:{elements:[{textRun:{content:'(Lian Xin)\n'}}]}},{paragraph:{elements:[{textRun:{content:'A'.repeat(1401)+'\n'}}]}},{paragraph:{elements:[{inlineObjectElement:{inlineObjectId:'art-1'}}]}}]},inlineObjects:{'art-1':{inlineObjectProperties:{embeddedObject:{title:'Dawn illustration',imageProperties:{contentUri:`data:image/png;base64,${png.toString('base64')}`}}}}}}});
 });
 await page.route('https://www.googleapis.com/**',async r=>{const url=r.request().url(); if(driveDeniedStatus===403 && url.includes('/files/')) return r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:{message:'Insufficient file permissions.',errors:[{reason:'insufficientFilePermissions'}]}})}); if(driveDeniedStatus && url.includes('/files/')) return r.fulfill({status:driveDeniedStatus}); if(url.includes('/about?'))return r.fulfill({json:{user:{permissionId:'mock-account',emailAddress:'martin@installindonesia.org'}}}); const audio=url.includes('1HkgdFww3WUCB3jXh8S2sc1SG6QvdGp1b'); if(url.includes('alt=media')){if(audio){audioMedia++;return r.fulfill({contentType:'audio/mpeg',body:Buffer.from('private-pilot-audio')})}if(artworkFailure)return r.fulfill({status:503,body:'temporary artwork failure'});media++;return r.fulfill({contentType:'image/png',body:png});}return r.fulfill({json:{mimeType:audio?'audio/mpeg':'image/png',md5Checksum:'v1'}});});
 await page.goto(process.env.LIVING_BOOK_URL||'http://127.0.0.1:4173/');
 assert.equal(await page.locator('#voicesCard').isVisible(),false,'legacy reader must stay hidden in the production shelf');
 assert.equal(await page.locator('#voicesConnect').count(),0,'legacy reader must not be loaded by the production shelf');
 // Test the retained legacy module in isolation; it is not the deployed EPUB reader.
 await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
   for(const id of ['voicesCard','bookCard']) { const el=document.getElementById(id); el.hidden=false; el.removeAttribute('aria-hidden'); }
   import('./voices-reader.mjs');
 }));
 await page.locator('#voicesCard').evaluate(el=>{el.hidden=false;el.removeAttribute('aria-hidden')});
 await page.locator('#bookCard').evaluate(el=>{el.hidden=false;el.removeAttribute('aria-hidden')});
 await page.evaluate(()=>import('./voices-reader.mjs'));
 await page.locator('#voicesConnect').waitFor();
 await page.locator('#voicesConnect').click(); await page.locator('.voices-card-cover').waitFor(); assert.equal(await page.evaluate(()=>window.__lhsAuthRequests),1,'LBE must send one auth request through the LHS broker');
 await page.locator('#voicesCard').click(); await page.locator('#voicesReader:not([hidden]) .voices-cover-image').waitFor(); assert.equal(media,5);
 await page.locator('#voicesReader [data-act=next]').click(); await page.locator('.voices-inner').waitFor();
 await page.locator('#voicesReader [data-act=next]').click(); await page.locator('.voices-title-page').waitFor(); assert.equal(await page.locator('.voices-title-page h1').innerText(),'破曉之聲');
 await page.locator('#voicesReader [data-act=bookmark]').click(); await page.waitForFunction(() => document.querySelector('[data-bookmark-count]')?.textContent === '1');
 await page.locator('#voicesReader [data-act=library]').click(); await page.reload(); await page.locator('.voices-card-cover').waitFor(); assert.equal(await page.locator('#voicesConnect').isVisible(),false,'an active LHS session should hide the reader connect prompt'); await page.locator('#bookCard').click(); await page.locator('#nextPage').click(); await page.locator('#book[data-state=content]').waitFor(); assert.equal(await page.locator('#bookmarkCount').innerText(),'0');
 await page.locator('#backLibrary').click(); await page.locator('#voicesCard').click(); await page.locator('.voices-title-page').waitFor(); assert.equal(await page.evaluate(()=>window.__lhsAuthRequests),1,'reader reload must reuse the LHS session without requesting Google again');
 await page.locator('#voicesReader [data-act=next]').click(); await page.locator('.voices-prologue-page').waitFor();
 assert.equal(await page.locator('#voicesReader [data-page-label]').innerText(),'Prologue · Page 1 / 6');
 assert.equal(await page.locator('.voices-prologue-page h2').innerText(),'灰燼中的哭聲');
 assert.match(await page.locator('.voices-page-status').innerText(),/FINAL APPROVED v1.0/);
 assert.equal(await page.locator('.voices-prologue-paragraph').first().innerText(),'Pada malam itu, anjing-anjing berhenti menggonggong.');
 assert.equal(await page.locator('.voices-page-illustration').count(),1);
 for(let i=1;i<=6;i++) { assert.match(await page.locator('#voicesReader [data-page-label]').innerText(),new RegExp(`Page ${i} / 6`)); assert.equal(await page.locator('.voices-page-illustration').count(),1); if(i<6) { await page.locator('#voicesReader [data-act=next]').click(); await page.waitForFunction(expected=>document.querySelector('#voicesReader [data-page-label]')?.textContent===expected,`Prologue · Page ${i+1} / 6`); } }
 for(let i=0;i<5;i++) await page.locator('#voicesReader [data-act=previous]').click();

 await page.locator('[data-section]').selectOption('chapter-01');
 await page.locator('.voices-chapter-page').waitFor();
 assert.match(await page.locator('.voices-chapter-page').innerText(),/Pagi turun di 青林村/);
 assert.equal(await page.locator('.voices-speaker-line').innerText(),'(Lian Xin)');
 assert.equal(await page.locator('.voices-audio-player').isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__audioPlayCalls),0,'audio must not autoplay');
 await page.locator('[data-mode="audiobook"]').click();
 await page.locator('.voices-audiobook-scene img').waitFor();
 await page.locator('.voices-audio-player').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('[data-scene-narrator]')?.textContent.includes('Lian Zhou'));
 await page.locator('[data-audio-element]').evaluate(audio=>audio.dispatchEvent(new Event('loadedmetadata')));
 await page.waitForFunction(()=>document.querySelector('[data-audio-duration]')?.textContent==='1:17');
 assert.match(await page.locator('[data-scene-narrator]').innerText(),/Lian Zhou/);
 assert.match(await page.locator('[data-scene-language]').innerText(),/Bahasa Indonesia/);
 await new Promise((resolve,reject)=>{const deadline=Date.now()+5000;const check=()=>audioMedia===1?resolve():Date.now()>deadline?reject(new Error('audiobook audio request did not complete')):setTimeout(check,25);check()});
 assert.equal(audioMedia,1);
 assert.equal(await page.locator('.voices-chapter-page').isVisible(),false,'Audiobook mode should focus on narration art');
 await page.screenshot({path:`${output}/audiobook-mobile.png`,fullPage:true});
 await page.locator('[data-audio-action="play"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-audio-action="play"]')?.textContent==='Pause');
 await page.locator('[data-mode="read-listen"]').click();
 await page.locator('.voices-chapter-page').waitFor();
 await page.locator('[data-audio-seek]').fill('260');
 while(await page.locator('#voicesReader [data-act=next]').isDisabled() && !await page.locator('#voicesReader [data-act=previous]').isDisabled()) await page.locator('#voicesReader [data-act=previous]').click();
 assert.equal(await page.locator('#voicesReader [data-act=next]').isDisabled(),false,'the test chapter should have a manual next page');
 const beforeTurn=await page.locator('[data-audio-element]').evaluate(a=>a.currentTime);
 await page.locator('#voicesReader [data-act=next]').click();
 const afterTurn=await page.locator('[data-audio-element]').evaluate(a=>a.currentTime);
 assert.equal(afterTurn,beforeTurn,'manual page turn must keep the current audio position');
 assert.equal(audioMedia,1,'page turns must not reload or restart audio');
 await page.locator('[data-audio-rate]').selectOption('1.5');
 await page.locator('[data-audio-volume]').fill('0.35');
 await page.locator('[data-audio-action="rewind"]').click();
 await page.locator('[data-audio-action="forward"]').click();
 assert.equal(await page.locator('[data-audio-element]').evaluate(a=>a.playbackRate),1.5);
 assert.equal(await page.locator('[data-audio-element]').evaluate(a=>a.volume),0.35);
 await page.setViewportSize({width:1440,height:960});
 await page.screenshot({path:`${output}/audiobook-desktop.png`,fullPage:true});
 await page.locator('.voices-chapter-page').waitFor(); await page.locator('.voices-audio-player').waitFor({state:'visible'});
 await page.locator('[data-mode="reading"]').click();
 assert.equal(await page.locator('.voices-audio-player').isVisible(),false);
 assert.equal(await page.locator('[data-audio-element]').evaluate(a=>a.paused),true);

 await page.locator('[data-section]').selectOption('prologue');
 await page.locator('.voices-prologue-page').waitFor();
 for (let i=0;i<7;i++) await page.locator('#voicesReader [data-act=next]').click();
 assert.equal(await page.locator('#voicesReader [data-page-label]').innerText(),'Back cover');
 for (let i=0;i<7;i++) await page.locator('#voicesReader [data-act=previous]').click();
 await page.waitForFunction(()=>document.querySelector('#voicesReader [data-page-label]')?.textContent==='Prologue · Page 1 / 6');
 await page.locator('#voicesReader [data-act=library]').click(); await page.locator('#library:not([hidden])').waitFor();
 const manifest=JSON.parse(await readFile(new URL('../voices-of-dawn-manifest.json',import.meta.url),'utf8')); manifest.chapters[0].audio=[];
 await page.route('**/voices-of-dawn-manifest.json',r=>r.fulfill({contentType:'application/json',body:JSON.stringify(manifest)}));
 await page.reload(); await page.locator('.voices-card-cover').waitFor(); await page.locator('#voicesCard').click(); await page.locator('#voicesReader:not([hidden])').waitFor(); await page.locator('.voices-prologue-page').waitFor();
 await page.locator('[data-section]').selectOption('chapter-01'); await page.locator('.voices-chapter-page').waitFor();
 assert.equal(await page.locator('.voices-reader-modes').isVisible(),false,'chapter without audio must remain readable without live-looking audio controls');
 assert.equal(await page.locator('.voices-audio-player').isVisible(),false);
 await page.locator('[data-section]').selectOption('prologue');
 await page.locator('#voicesReader [data-act=library]').click();
 await page.evaluate(()=>new Promise(resolve=>{const req=indexedDB.open('lian-living-book-asset-cache',1);req.onsuccess=()=>{const db=req.result;const tx=db.transaction('assets','readwrite');tx.objectStore('assets').clear();tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();resolve()}};req.onerror=resolve}));
 artworkFailure=true; await page.reload(); await page.locator('#voicesCard').waitFor(); await page.locator('#voicesCard').click();
 await page.locator('#voicesReader:not([hidden])').waitFor(); assert.equal(await page.locator('#library').isVisible(),false,'artwork failure must keep the user in the book reader');
 await page.locator('.voices-prologue-page').waitFor();
 await page.waitForFunction(()=>document.querySelector('.voices-message')?.textContent.includes('503'));
 assert.match(await page.locator('.voices-message').innerText(),/artwork is unavailable/);
 artworkFailure=false; await page.locator('#voicesReader [data-act=library]').click(); await page.locator('#voicesCard').click(); await page.locator('.voices-prologue-page').waitFor();
 await page.waitForFunction(()=>!document.querySelector('.voices-message')?.textContent.includes('503'));
 assert.equal(await page.locator('#voicesReader:not([hidden])').isVisible(),true,'book should reopen after artwork recovers');
 await page.locator('#voicesReader [data-act=library]').click();
 await page.evaluate(()=>new Promise(resolve=>{const req=indexedDB.open('lian-living-book-asset-cache',1);req.onsuccess=()=>{const db=req.result;const tx=db.transaction('assets','readwrite');tx.objectStore('assets').clear();tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();resolve()}};req.onerror=resolve}));
 driveDeniedStatus=403; await page.reload(); await page.locator('#voicesCard').waitFor(); await page.locator('#voicesCard').click(); await page.locator('#voicesReader:not([hidden])').waitFor();
 await page.waitForFunction(()=>document.querySelector('.voices-message')?.textContent.includes('403'));
 assert.match(await page.locator('.voices-message').innerText(),/artwork is unavailable/,'denied optional artwork must be reported without blocking the text');
 await page.locator('.voices-prologue-page').waitFor();
 driveDeniedStatus=0;
 await page.locator('#voicesReader [data-act=library]').click(); docsDeniedStatus=403; await page.reload(); await page.locator('#voicesCard').waitFor(); await page.locator('#voicesCard').click();
 await page.waitForFunction(()=>document.querySelector('.voices-message')?.textContent.includes('insufficientFilePermissions'));
 assert.match(await page.locator('.voices-message').innerText(),/Connected account: martin@installindonesia\.org\./,'Docs API 403 should identify the connected Google account');
 assert.match(await page.locator('.voices-message').innerText(),/Drive reason: insufficientFilePermissions\./,'Docs API 403 should show the Google reason');
 docsDeniedStatus=0; await page.locator('.voices-message button').click(); await page.locator('.voices-prologue-page').waitFor();
 assert.equal(await page.evaluate(()=>window.__lhsAuthRequests),2,'a denied Docs request should reconnect through LHS once');
 assert.equal(await page.evaluate(()=>window.__lhsAuthOptions.at(-1)?.force),true,'a denied Docs request should request account selection');
 assert.deepEqual(errors,[]);
 console.log(`Mocked Drive browser flow passed: LHS-only authentication, prologue, illustrations, annotations, Chapter 01, reader modes, player controls, manual-turn continuity, no-audio fallback. Screenshots: ${output}/audiobook-mobile.png, ${output}/audiobook-desktop.png; images ${media}, audio ${audioMedia}.`);
 await ctx.close();
} finally {await browser.close();}
