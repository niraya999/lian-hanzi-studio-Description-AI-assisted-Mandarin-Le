import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import worker from '../member-session/eduverse-dashboard-worker.mjs';
class E{constructor(tag='div'){this.tag=tag;this.children=[];this.hidden=false;this.value='';this.disabled=false;this.textContent='';this.checked=false;this.listeners={};this.attrs={}}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x;this.textContent='';if(x[0]&&this.tag==='select')this.value=x[0].value}addEventListener(k,f){this.listeners[k]=f}setAttribute(k,v){this.attrs[k]=v}}
const ids=['gate','workspace','logout','d1Badge','student','currentLevel','studyLevel','saveLevel','refresh','levelStatus','levels','archiveCount','resume','checkpointForm','date','state','unit','summary','known','review','first','corrected','next','reviewed','saveCheckpoint','saveStatus','historyStatus','history','moreHistory'];
const els=Object.fromEntries(ids.map(x=>[x,new E(['student','currentLevel','studyLevel','state'].includes(x)?'select':'div')]));
const ev={};globalThis.document={hidden:false,getElementById:x=>els[x],createElement:t=>new E(t),addEventListener:(k,f)=>ev[k]=f};globalThis.window={addEventListener:(k,f)=>ev[k]=f};globalThis.BroadcastChannel=undefined;globalThis.setInterval=()=>0;globalThis.sessionStorage={getItem(){return null},removeItem(){}};globalThis.localStorage={removeItem(){}};
const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../member-session/eduverse-hanzi-schema.sql',import.meta.url),'utf8'));db.prepare('INSERT INTO hanzi_students(student_id,display_name,current_level,active) VALUES(?,?,?,?)').run('QA1','Synthetic QA One',1,1);
const d1={prepare(sql){const s=db.prepare(sql);return {bind(...a){return {first:async()=>s.get(...a)??null,all:async()=>({results:s.all(...a)}),run:async()=>({meta:s.run(...a)})}}}}};
const host='https://lhs.installindonesia.org',cookie='__Host-lhs-member='+'a'.repeat(64);let logged=true;
const env={EDUVERSE_HANZI:'1',EDUVERSE_D1_REAL:'1',EDUVERSE_DB:d1,LHS_SESSION:{fetch:async()=>Response.json({authenticated:logged,expires:Math.floor(Date.now()/1000)+3600})}};
globalThis.fetch=async(url,opt)=>{if(url.endsWith('/logout')){logged=false;return Response.json({authenticated:false});}return worker.fetch(new Request(host+url,{...opt,headers:{...opt.headers,Origin:host,Cookie:cookie}}),env);};
await import('../eduverse-hanzi/app.mjs');await new Promise(r=>setTimeout(r,25));
test('UI authenticates, saves actual reviewed study level, resumes, changes official level separately and clears on logout through actual candidate Worker',async()=>{
 assert.equal(els.workspace.hidden,false);assert.equal(els.currentLevel.children.length,5);assert.equal(els.studyLevel.children.length,5);assert.equal(els.currentLevel.value,'1');
 els.studyLevel.value='5';await els.studyLevel.listeners.change();assert.equal(els.studyLevel.value,'5');assert.equal(els.currentLevel.value,'1');
 els.unit.value='Synthetic QA';els.summary.value='Review record';els.state.value='PAUSED';els.reviewed.checked=true;
 await els.checkpointForm.listeners.submit({preventDefault(){}});assert.match(els.saveStatus.textContent,/Saved in D1/);assert.equal(els.history.children.length,1);assert.equal(db.prepare('SELECT study_level FROM hanzi_checkpoints').get().study_level,5);assert.equal(db.prepare('SELECT current_level FROM hanzi_students').get().current_level,1);
 els.currentLevel.value='2';await els.saveLevel.listeners.click();assert.match(els.levelStatus.textContent,/history preserved/);assert.equal(db.prepare('SELECT current_level FROM hanzi_students').get().current_level,2);assert.equal(els.history.children.length,1);
 await els.logout.listeners.click();assert.equal(els.workspace.hidden,true);assert.equal(els.d1Badge.hidden,true);for(const k of ['student','history','levels','resume'])assert.equal(els[k].children.length,0);assert.equal(els.summary.value,'');
});

