import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import worker from '../member-session/eduverse-dashboard-worker.mjs';
const host='https://lhs.installindonesia.org',COOKIE='__Host-lhs-member='+'a'.repeat(64);
const p={state:'PAUSED',unit:'Synthetic Unit',summary:'QA checkpoint',known:'一',review:'二',first:'1/2',corrected:'2/2',next:'Practice'};
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON;CREATE TABLE students(student_id TEXT PRIMARY KEY,current_grade INTEGER);INSERT INTO students VALUES('001',4);CREATE TABLE checkpoints(student_id TEXT, checkpoint_id TEXT);INSERT INTO checkpoints VALUES('001','SCHOOL-KEEP');");
 db.exec(readFileSync(new URL('../member-session/eduverse-hanzi-schema.sql',import.meta.url),'utf8'));
 db.prepare('INSERT INTO hanzi_students(student_id,display_name,current_level,active) VALUES(?,?,?,?)').run('001','QA Learner A',1,1);
 db.prepare('INSERT INTO hanzi_students(student_id,display_name,current_level,active) VALUES(?,?,?,?)').run('002','QA Learner B',2,1);
 db.prepare('INSERT INTO hanzi_students(student_id,display_name,current_level,active) VALUES(?,?,?,?)').run('003','QA Inactive',1,0);
 const d1={prepare(sql){const st=db.prepare(sql);return {bind(...a){return {first:async()=>st.get(...a)??null,all:async()=>({results:st.all(...a)}),run:async()=>({meta:st.run(...a)})}}}}};
 const env={EDUVERSE_HANZI:'1',EDUVERSE_D1_REAL:'1',EDUVERSE_DB:d1,LHS_SESSION:{fetch:async req=>req.headers.get('Cookie')===COOKIE?Response.json({authenticated:true,expires:Math.floor(Date.now()/1000)+3600}):Response.json({authenticated:false},{status:401})}};
 const call=async(d,{auth=true,origin=host,method='POST',cookie=auth?COOKIE:'',path='/api/eduverse-d1/hanzi',body,contentType='application/json'}={})=>{const r=await worker.fetch(new Request(host+path,{method,headers:{'Content-Type':contentType,Origin:origin,...(cookie?{Cookie:cookie}:{})},...(method==='POST'?{body:body??JSON.stringify(d)}:{})}),env);return {s:r.status,d:await r.json(),h:r.headers};};
 return {db,env,call};
}
const save=(requestId='1'.repeat(32),studyLevel=1,extra={})=>({op:'save',studentId:'001',requestId,studyLevel,date:'2026-12-22',progress:p,reviewed:true,...extra});
test('flag, origin, method, query and owner session fail closed; private no-store',async()=>{
 const f=fixture();
 for(const [opts,status] of [[{auth:false},401],[{origin:'https://invalid.example'},403],[{cookie:COOKIE+'; '+COOKIE},401],[{method:'GET'},405],[{path:'/api/eduverse-d1/hanzi?q=1'},404],[{contentType:'text/plain'},400],[{body:'[]'},400]])assert.equal((await f.call({op:'list'},opts)).s,status);
 f.env.EDUVERSE_D1_REAL='0';assert.equal((await f.call({op:'list'})).s,404);f.env.EDUVERSE_D1_REAL='1';f.env.EDUVERSE_HANZI='0';assert.equal((await f.call({op:'list'})).s,404);f.env.EDUVERSE_HANZI='1';
 const live=await f.call({op:'list'});assert.equal(live.s,200);assert.equal(live.h.get('Cache-Control'),'private, no-store');assert.equal(live.d.students.length,2);assert.ok(!JSON.stringify(live.d).includes('QA Inactive'));
});
test('save/resume all five study levels, official HSK and school grade independent, paused retained',async()=>{
 const f=fixture();for(let level=1;level<=5;level++){
 const s=await f.call(save(String(level).repeat(32),level));assert.equal(s.s,201);assert.equal(s.d.checkpoint.studyLevel,level);assert.equal(s.d.currentLevel,1);assert.equal(s.d.checkpoint.progress.state,'PAUSED');
 const r=await f.call({op:'resume',studentId:'001',studyLevel:level});assert.equal(r.d.status,'RESUME_CONFIRMED');assert.equal(r.d.checkpoint.checkpointId,s.d.checkpoint.checkpointId);
 const e=await f.call({op:'checkpoint',studentId:'001',checkpointId:s.d.checkpoint.checkpointId});assert.equal(e.s,200);assert.deepEqual(e.d.checkpoint,s.d.checkpoint);
 }assert.equal(f.db.prepare("SELECT current_grade FROM students WHERE student_id='001'").get().current_grade,4);assert.equal(f.db.prepare('SELECT count(*) n FROM checkpoints').get().n,1);
 const none=await f.call({op:'resume',studentId:'002',studyLevel:1});assert.equal(none.d.status,'NO_CHECKPOINT');
});
test('only active student and valid record; idempotency immutable, conflicting replay denied',async()=>{
 const f=fixture();const s=await f.call(save());assert.equal(s.s,201);const again=await f.call(save());assert.equal(again.s,200);assert.equal(again.d.status,'ALREADY_SAVED');assert.deepEqual(s.d.checkpoint,again.d.checkpoint);
 assert.equal((await f.call(save(undefined,2))).s,409);
 for(const invalid of [{studentId:'003'},{studentId:'UNKNOWN'},{studyLevel:6},{date:'2026-02-30'},{reviewed:false},{progress:{...p,state:'SAVED'}},{progress:{...p,summary:'\u0000'}},{currentLevel:5}])assert.ok((await f.call(save('9'.repeat(32),1,invalid))).s>=400);
 assert.equal(f.db.prepare('SELECT count(*) n FROM hanzi_checkpoints').get().n,1);
 assert.equal((await f.call({op:'checkpoint',studentId:'002',checkpointId:s.d.checkpoint.checkpointId})).s,404);
});
test('teacher current level compare-and-set does not rewrite historical records',async()=>{
 const f=fixture();await f.call(save());
 const r=await f.call({op:'level',studentId:'001',expectedLevel:1,newLevel:5});assert.equal(r.d.currentLevel,5);
 assert.equal((await f.call({op:'level',studentId:'001',expectedLevel:1,newLevel:3})).s,409);
 const cp=await f.call({op:'resume',studentId:'001',studyLevel:1});assert.equal(cp.d.currentLevel,5);assert.equal(cp.d.checkpoint.studyLevel,1);assert.equal(f.db.prepare('SELECT current_grade FROM students').get().current_grade,4);
});
test('history pagination uses exact level, student and cursor; no silent truncation',async()=>{
 const f=fixture();
 for(let i=0;i<101;i++){const id=i.toString(16).padStart(32,'0');assert.equal((await f.call(save(id,3))).s,201);}
 let r=await f.call({op:'history',studentId:'001',studyLevel:3,cursor:null});assert.equal(r.s,200);assert.equal(r.d.checkpoints.length,100);assert.ok(r.d.nextCursor);
 assert.equal((await f.call({op:'history',studentId:'002',studyLevel:3,cursor:r.d.nextCursor})).s,400);
 let b=await f.call({op:'history',studentId:'001',studyLevel:3,cursor:r.d.nextCursor});assert.equal(b.d.checkpoints.length,1);assert.equal(b.d.nextCursor,null);assert.equal(new Set([...r.d.checkpoints,...b.d.checkpoints].map(x=>x.checkpointId)).size,101);
});
test('reconciled pending archive contributes zero additional checkpoint count and raw origins never leave owner API',async()=>{
 const f=fixture();const r=await f.call(save());
 f.db.prepare('INSERT INTO hanzi_pending_archive VALUES(?,?,?,?,?,?)').run('a'.repeat(64),'001',JSON.stringify({privateConversationId:'QA_PRIVATE'}),'ALREADY_SAVED',r.d.checkpoint.checkpointId,'2026-12-22');
 const s=await f.call({op:'overview',studentId:'001'});assert.equal(s.d.levels[0].count,1);assert.equal(s.d.reconciled,1);assert.equal(s.d.pendingReview,0);assert.ok(!JSON.stringify(s.d).includes('QA_PRIVATE'));
 assert.equal((await f.call({op:'overview',studentId:'001'}, {auth:false})).s,401);
 assert.throws(()=>f.db.prepare('INSERT INTO hanzi_pending_archive VALUES(?,?,?,?,?,?)').run('b'.repeat(64),'002','{}','ALREADY_SAVED',r.d.checkpoint.checkpointId,'2026-12-22'));
});

