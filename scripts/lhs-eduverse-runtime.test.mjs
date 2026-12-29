import {createHash} from 'node:crypto';
const sha256=b=>createHash('sha256').update(b).digest('hex');
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {guardRuntimeWrapper,pins} from './lhs-eduverse-staging.mjs';
const read=p=>execFileSync('git',['show',pins.candidate+':'+p]);
const wrapper=guardRuntimeWrapper(read('staging/eduverse-qa/worker.mjs'));
const dashboard=read('member-session/eduverse-dashboard-worker.mjs');
const dashboardUrl='data:text/javascript;base64,'+dashboard.toString('base64');
const code=wrapper.replace("import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';",
  'import dashboard from '+JSON.stringify(dashboardUrl)+';');
const {createStagingEduverse}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
function fixture(){
  const sql=new DatabaseSync(':memory:');sql.exec(read('staging/eduverse-qa/001-synthetic.sql').toString());
  for(const p of ['member-session/migrations/0001_member_sessions.sql','member-session/migrations/0002_pilot_identity.sql'])
    sql.exec(read(p).toString());
  const expires=Math.floor(Date.now()/1000)+300;
  sql.prepare('INSERT INTO pilot_identities VALUES(?,?)').run('martin@installindonesia.org','123');
  sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha256('0'.repeat(64)),'123',expires);
  const sessions={prepare(q){const stmt=sql.prepare(q);return {bind(...args){return {first:async()=>stmt.get(...args)};}};}};
  const queries=[];const db={prepare(q){queries.push(q);assert.match(q,/^SELECT\b/i);
    const stmt=sql.prepare(q);return {first:async()=>stmt.get(),all:async()=>({results:stmt.all()}),
      bind(...args){return {first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)})};}};}};
  let authenticated=true;
  const legacy={fetch:async()=>Response.json(authenticated?{authenticated:true,email:'martin@installindonesia.org',expires}:{authenticated:false})};
  const app=createStagingEduverse(legacy,{ui:{'index.html':'fixture'}});
  const env={STAGING_ONLY:'1',MEMBER_ORIGIN:origin,EDUVERSE_DB:db,MEMBER_SESSIONS:sessions};
  const request=(data={op:'list'})=>app.fetch(new Request(origin+'/api/eduverse-d1/teacher',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'__Host-lhs-member='+'0'.repeat(64)},body:JSON.stringify(data)}),env,{});
  return {sql,queries,request,auth:v=>{authenticated=v;}};
}
test('pinned SQL and guarded runtime accept only the isolated synthetic fixture',async()=>{
  const f=fixture();try{
    const listed=await f.request();assert.equal(listed.status,200);
    const body=await listed.json();assert.equal(body.storage,'D1');assert.equal(body.students.length,2);
    assert.deepEqual(body.students.map(x=>x.studentId),['QA-SYNTH-A','QA-SYNTH-B']);
    const got=await f.request({op:'get',studentId:'QA-SYNTH-A'});assert.equal(got.status,200);
    const history=await got.json();assert.equal(history.storage,'D1');
    const dashboard=await f.request({op:'dashboard',studentId:'QA-SYNTH-A',studyGrade:4});
    assert.equal(dashboard.status,200);const view=await dashboard.json();assert.equal(view.storage,'D1');assert.ok(view.dashboard);
    assert.equal((await f.request({op:'dashboard',studentId:'QA-SYNTH-B',studyGrade:5})).status,200);
    assert.equal((await f.request({op:'get',studentId:'QA-SYNTH-X'})).status,503);
    assert.equal((await f.request({op:'save',studentId:'QA-SYNTH-A'})).status,403);
    f.auth(false);const count=f.queries.length;assert.equal((await f.request()).status,401);assert.equal(f.queries.length,count);
  }finally{f.sql.close();}
});
test('wrong marker or unexpected fixture blocks before dashboard access',async()=>{
  for(const change of ["UPDATE qa_store_identity SET identity='wrong'",
    "INSERT INTO students VALUES('QA-SYNTH-X',4,'Synthetic extra')",
    "UPDATE students SET display_name='Unexpected' WHERE student_id='QA-SYNTH-A'",
    "UPDATE checkpoints SET progress_json='{\"unexpected\":true}'",
    "DELETE FROM checkpoints", "DELETE FROM eduverse_reference"]){
    const f=fixture();try{f.sql.exec(change);assert.equal((await f.request()).status,503);}finally{f.sql.close();}
  }
});

test('attestation seed digest matches the exact pinned SQL',()=>{
  assert.equal(sha256(read('staging/eduverse-qa/001-synthetic.sql')),'d702c5d21874ce7f1287459c98a12a7909d31c264ee8db407a63de9ef2b0852d');
});
