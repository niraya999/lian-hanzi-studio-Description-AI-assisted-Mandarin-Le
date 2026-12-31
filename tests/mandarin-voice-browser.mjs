import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const bin=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch(bin?{executablePath:bin}:{});
const base=process.env.LHS_MANDARIN_TEST_URL||'http://127.0.0.1:8765/';
try {
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
 await context.addInitScript(()=>{
  const events=new EventTarget();
  const female={name:'Microsoft HsiaoChen',lang:'zh-TW',voiceURI:'female',localService:true};
  const male={name:'Microsoft YunJhe',lang:'zh-TW',voiceURI:'male',localService:true};
  let voices=[];let speaking=false;let timer;
  const captured=[];
  Object.defineProperty(window,'speechSynthesis',{value:{
   addEventListener:events.addEventListener.bind(events),getVoices:()=>voices,
   get speaking(){return speaking;},pending:false,
   cancel(){speaking=false;clearTimeout(timer);},
   speak(u){captured.push({text:u.text,voice:u.voice.voiceURI,rate:u.rate,pitch:u.pitch});speaking=true;timer=setTimeout(()=>{speaking=false;u.onend?.();},40);}
  },configurable:true});
  Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class{constructor(text){this.text=text;}},configurable:true});
  window.fixtureVoice={captured,load(reverse=false){voices=reverse?[female,male]:[male,female];events.dispatchEvent(new Event('voiceschanged'));},english(){voices=[{name:'English',lang:'en-US',voiceURI:'English'}];events.dispatchEvent(new Event('voiceschanged'));}};
 });
 await context.addInitScript(()=>{if(location.hostname==='127.0.0.1'||location.hostname==='localhost')sessionStorage.setItem('lhs.drive.session.v1',JSON.stringify({token:'fixture-read-only',expires:Date.now()+3600000,upload:false,subjectVersion:1,clientId:'405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com'}))});
 await context.route('https://www.googleapis.com/drive/v3/**',route=>route.fulfill({json:{files:[],user:{emailAddress:'fixture@example.test'}}}));
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(new URL('#member',base).href,{waitUntil:'domcontentloaded'});
 await page.locator('#openLearn').click();
 const audio=page.getByRole('button',{name:'Dengarkan kata'});
 await audio.click();
 // Explicit pronunciation defers until the Mandarin list arrives.
 await page.evaluate(()=>window.fixtureVoice.load());
 await page.waitForFunction(()=>window.fixtureVoice.captured.length===1);
 await page.evaluate(()=>window.fixtureVoice.load(true));
 await page.locator('#lhsKuraToggle').click();
 await page.waitForFunction(()=>window.fixtureVoice.captured.some(call=>call.text==='No, no!'));
 const calls=await page.evaluate(()=>window.fixtureVoice.captured);
 assert.ok(calls.length>=2);
 assert.ok(calls.every(v=>v.voice==='female'&&v.rate===.88&&v.pitch===1.1));
 await page.locator('#lhsKuraClose').click();
 await page.evaluate(()=>window.fixtureVoice.english());
 await audio.click();
 await page.getByRole('status').filter({hasText:'Suara Mandarin yang dipilih tidak tersedia.'}).waitFor();
 assert.equal((await page.evaluate(()=>window.fixtureVoice.captured)).length,calls.length);
 await page.evaluate(()=>{
   // The hidden settings controls feed the same production listeners as click/change.
   for(const id of ['kuraAnnounceTabs','kuraChatter']){
    const input=document.getElementById(id);input.checked=false;input.dispatchEvent(new Event('change',{bubbles:true}));
   }
   window.fixtureVoice.load();
 });
 await audio.click();
 await page.waitForFunction(count=>window.fixtureVoice.captured.length===count+1,calls.length);
 const before=await page.evaluate(()=>window.fixtureVoice.captured.length);
 await page.evaluate(()=>document.dispatchEvent(new CustomEvent('lhs:tab-change',{detail:{tab:'hub'}})));
 assert.equal(await page.evaluate(()=>window.fixtureVoice.captured.length),before,'Disabling Kura voice suppresses Kura without disabling manual Word of the Day');
 assert.deepEqual(errors,[]);
 console.log('PASS: real Learn button and Kura dialog share the pinned Mandarin voice; no fallback');
} finally {await browser.close();}
