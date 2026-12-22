import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import worker from '../member-session/eduverse-dashboard-worker.mjs';
const host='https://lhs.installindonesia.org',domain='lhs.eduverse.hanzi.v1';
const progress={state:'PAUSED',unit:'Synthetic QA unit',summary:'Synthetic checkpoint',known:'一',review:'二',first:'1/2',corrected:'2/2',next:'Review'};
const save=(studyLevel=1,checkpointId='TEST-CP',extra={})=>({op:'save',studentId:'QA-HANZI-1',studyLevel,subject:'HANZI',checkpointId,date:'2026-12-22',progress,confirmation:'Simpan',...extra});
const resume=(studyLevel=1,extra={})=>({op:'resume',studentId:'QA-HANZI-1',studyLevel,subject:'HANZI',...extra});
async function fixture(){
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON;CREATE TABLE students(student_id TEXT PRIMARY KEY,current_grade INTEGER);INSERT INTO students VALUES('QA-HANZI-1',4);CREATE TABLE checkpoints(student_id TEXT,checkpoint_id TEXT);INSERT INTO checkpoints VALUES('QA-HANZI-1','SCHOOL-PRESERVE');");
 db.exec(readFileSync(new URL('../member-session/eduverse-hanzi-schema.sql',import.meta.url),'utf8'));db.exec(readFileSync(new URL('../member-session/eduverse-hanzi-plugin-schema.sql',import.meta.url),'utf8'));
 for(const row of [['QA-HANZI-1','Synthetic learner 1',1,1],['QA-HANZI-2','Synthetic learner 2',2,1],['QA-INACTIVE','Inactive',1,0]])db.prepare('INSERT INTO hanzi_students(student_id,display_name,current_level,active) VALUES(?,?,?,?)').run(...row);
 const d1={prepare(sql){const st=db.prepare(sql);return {bind(...a){return {first:async()=>st.get(...a)??null,all:async()=>({results:st.all(...a)}),run:async()=>({meta:st.run(...a)})}}}}};
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const b64=bytes=>Buffer.from(bytes).toString('base64'),pub=b64(await crypto.subtle.exportKey('spki',keys.publicKey));
 const env={EDUVERSE_DB:d1,EDUVERSE_D1_REAL:'1',EDUVERSE_HANZI:'1',EDUVERSE_HANZI_PLUGIN:'1',EDUVERSE_HANZI_PLUGIN_PUBLIC_KEY:pub,LHS_SESSION:{fetch:async()=>Response.json({authenticated:false},{status:401})}};
 const envelope=async(p,opts={})=>{const timestamp=opts.timestamp??Date.now(),nonce=opts.nonce??crypto.randomUUID().replace(/-/g,''),payload=JSON.stringify(p);const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},opts.privateKey??keys.privateKey,new TextEncoder().encode((opts.domain??domain)+'|'+timestamp+'|'+nonce+'|'+payload));return {timestamp,nonce,payload,signature:b64(sig)};};
 const direct=async(body,path='/api/eduverse-d1/hanzi-lesson')=>{const r=await worker.fetch(new Request(host+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),env);assert.equal(r.headers.get('Cache-Control'),'private, no-store');return [r.status,await r.json()]};
 const call=async(p,opts)=>direct(await envelope(p,opts));
 return {db,env,envelope,direct,call};
}
test('signed Hanzi route through integrated Worker roundtrips all HSK levels without school/official HSK changes',async()=>{
 const f=await fixture();for(let level=1;level<=5;level++){let [s,a]=await f.call(save(level,'CP-'+level));assert.equal(s,200);assert.equal(a.status,'SAVED_CONFIRMED');assert.equal(a.currentLevel,1);assert.equal(a.checkpoint.studyLevel,level);assert.deepEqual(a.checkpoint.progress,progress);const [t,b]=await f.call(resume(level));assert.equal(t,200);assert.deepEqual(b.checkpoint,a.checkpoint);}
 assert.equal(f.db.prepare('SELECT count(*) n FROM hanzi_checkpoints').get().n,5);assert.equal(f.db.prepare('SELECT current_level FROM hanzi_students WHERE student_id=?').get('QA-HANZI-1').current_level,1);assert.equal(f.db.prepare('SELECT current_grade FROM students').get().current_grade,4);assert.equal(f.db.prepare('SELECT count(*) n FROM checkpoints').get().n,1);
});
test('replayed signature denied; fresh retry with same checkpoint immutable; conflict cannot overwrite',async()=>{
 const f=await fixture(),e=await f.envelope(save());const [s,a]=await f.direct(e);assert.equal(s,200);assert.equal((await f.direct(e))[0],409);const [,b]=await f.call(save());assert.deepEqual(a.checkpoint,b.checkpoint);
 assert.equal((await f.call(save(2)))[0],409);assert.equal((await f.call(save(1,'TEST-CP',{progress:{...progress,summary:'Conflict'}})))[0],409);assert.equal(f.db.prepare('SELECT count(*) n FROM hanzi_checkpoints').get().n,1);
});
test('signed route fails closed on wrong signer, domain, expiry, subject, scope, flags and no Simpan',async()=>{
 const f=await fixture(),other=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);assert.equal((await f.direct({}))[0],401);assert.equal((await f.call(resume(),{privateKey:other.privateKey}))[0],401);assert.equal((await f.call(resume(),{domain:'wrong.domain'}))[0],401);assert.equal((await f.call(resume(),{timestamp:Date.now()-121000}))[0],401);
 assert.equal((await f.call(resume(6)))[0],400);assert.equal((await f.call(resume(1,{subject:'IPAS'})))[0],400);assert.equal((await f.call(resume(1,{studentId:'QA-INACTIVE'})))[0],403);assert.equal((await f.call(save(1,'TEST-CP',{confirmation:'Later'})))[0],400);assert.equal((await f.call({...save(),currentLevel:5}))[0],400);assert.equal(f.db.prepare('SELECT count(*) n FROM hanzi_checkpoints').get().n,0);
 f.env.EDUVERSE_HANZI_PLUGIN='0';assert.equal((await f.call(resume()))[0],404);f.env.EDUVERSE_HANZI_PLUGIN='1';f.env.EDUVERSE_HANZI='0';assert.equal((await f.call(resume()))[0],404);
});
test('expired nonce cleanup keeps active replay guard; signed route cannot substitute teacher cookie',async()=>{
 const f=await fixture();const expired='0'.repeat(32);f.db.prepare('INSERT INTO hanzi_plugin_nonces VALUES(?,?)').run(expired,Date.now()-300000);const e=await f.envelope(resume());assert.equal((await f.direct(e))[0],200);assert.equal(f.db.prepare('SELECT count(*) n FROM hanzi_plugin_nonces WHERE nonce=?').get(expired).n,0);assert.equal((await f.direct(e))[0],409);assert.equal((await f.direct(e,'/api/eduverse-d1/hanzi'))[0],403);
});