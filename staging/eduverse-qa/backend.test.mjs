import test from 'node:test';
import assert from 'node:assert/strict';
import {startHarness,testCookie} from './harness.mjs';

test('real local D1 and member session gate the read-only teacher route',async()=>{
  const h=await startHarness();
  try{
    const call=async(data,{cookie=testCookie,origin=h.origin}={})=>{
      const r=await fetch(h.origin+'/api/eduverse-d1/teacher',{method:'POST',
        headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:'__Host-lhs-member='+cookie}:{})},
        body:JSON.stringify(data)});
      return {status:r.status,data:await r.json()};
    };
    const snapshot=async()=>JSON.stringify(await h.db.batch([
      h.db.prepare('SELECT * FROM students ORDER BY student_id'),
      h.db.prepare('SELECT * FROM checkpoints ORDER BY student_id,checkpoint_id'),
      h.db.prepare('SELECT * FROM eduverse_reference ORDER BY key')]).then(rows=>rows.map(r=>r.results)));
    const before=await snapshot();
    for(const path of ['/eduverse/','/eduverse/app.mjs?v=7','/eduverse/dashboard.css?v=4']){
      const denied=await fetch(h.origin+path);assert.equal(denied.status,401);
      const authorized=await fetch(h.origin+path,{headers:{Cookie:'__Host-lhs-member='+testCookie}});
      assert.equal(authorized.status,200);assert.match(authorized.headers.get('cache-control'),/no-store/);
    }
    assert.equal((await fetch(h.origin+'/eduverse/exam/')).status,404);
    assert.equal((await call({op:'list'},{cookie:''})).status,401);
    assert.equal((await call({op:'list'},{cookie:'b'.repeat(64)})).status,401);
    assert.equal((await call({op:'list'},{origin:'https://other.example'})).status,403);
    const list=await call({op:'list'});
    assert.equal(list.status,200);assert.equal(list.data.students.length,2);
    assert.ok(list.data.students.every(s=>s.studentId.startsWith('QA-SYNTH-')));
    const get=await call({op:'get',studentId:'QA-SYNTH-A'});
    assert.equal(get.status,200);assert.equal(get.data.checkpoints.length,1);
    const dash=await call({op:'dashboard',studentId:'QA-SYNTH-A',studyGrade:4});
    assert.equal(dash.status,200);assert.equal(dash.data.dashboard.studyGrade,4);
    assert.equal((await call({op:'get',studentId:'NOT-SYNTHETIC'})).status,403);
    assert.equal((await call({op:'grade',studentId:'QA-SYNTH-A',expectedGrade:4,newGrade:5})).status,403);
    assert.equal(await snapshot(),before,'navigation must not write');
    await h.db.prepare("UPDATE qa_store_identity SET identity='wrong'").run();
    assert.equal((await call({op:'list'})).status,503);
  }finally{await h.close();}
});
