import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {handleEnrollment,enrollmentTeacher,verifyStudentGoogle,instructions} from '../member-session/eduverse-enrollment.mjs';
function setup(){const db=new DatabaseSync(':memory:');db.exec("CREATE TABLE students(student_id TEXT PRIMARY KEY,display_name TEXT NOT NULL,current_grade INTEGER NOT NULL); INSERT INTO students VALUES('legacy','Existing',4);");db.exec(readFileSync(new URL('../member-session/eduverse-enrollment-schema.sql',import.meta.url),'utf8'));const d1={prepare(sql){return {bind(...args){const s=db.prepare(sql);return {first:()=>s.get(...args),all:()=>({results:s.all(...args)}),run:()=>({meta:{changes:Number(s.run(...args).changes)}})};}};},async batch(stmts){db.exec('BEGIN');try{const a=stmts.map(s=>s.run());db.exec('COMMIT');return a;}catch(e){db.exec('ROLLBACK');throw e;}}};return {db,env:{EDUVERSE_ENROLLMENT:'1',EDUVERSE_D1_REAL:'1',EDUVERSE_STUDENT_GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',EDUVERSE_DB:d1}}}
const origin='https://lhs.installindonesia.org';const now=1700000000;
function req(d,cookie='',o=origin){return new Request(origin+'/api/eduverse-d1/enrollment',{method:'POST',headers:{Origin:o,'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(d)});}
function cookies(r,n){return r.headers.getSetCookie().find(c=>c.startsWith(n+'=')).split(';')[0]}
async function login(env,sub){const challenge=await handleEnrollment(req({op:'challenge'}),env,{now});const c=cookies(challenge,'__Host-lhs-eduverse-challenge');const r=await handleEnrollment(req({op:'login',credential:'synthetic'},c),env,{now,verify:async()=>({sub,email:sub+'@example.net'})});assert.equal(r.status,200);const retry=await handleEnrollment(req({op:'login',credential:'synthetic'},c),env,{now,verify:async()=>({sub,email:sub+'@example.net'})});assert.equal(retry.status,401);return cookies(r,'__Host-lhs-eduverse-student');}
test('fail closed and same origin; owner cookie cannot authenticate student',async()=>{const {env}=setup();assert.equal((await handleEnrollment(req({op:'challenge'}),{...env,EDUVERSE_ENROLLMENT:'0'})).status,404);assert.equal((await handleEnrollment(req({op:'challenge'},'','https://other.example'),env)).status,403);assert.equal((await handleEnrollment(req({op:'status'},'__Host-lhs-member='+'a'.repeat(64)),env,{now})).status,401);});
test('real synthetic SQL: separate student identity, approval, stable id, no cross-account read or grade write',async()=>{const {env,db}=setup();const a=await login(env,'123'),b=await login(env,'456');let r=await handleEnrollment(req({op:'register',displayName:'Synthetic A',requestedGrade:5},a),env,{now});const p=(await r.json()).profile;assert.equal(p.status,'PENDING');assert.equal(p.studentId,undefined);assert.equal((await handleEnrollment(req({op:'instructions'},a),env,{now})).status,403);assert.equal((await handleEnrollment(req({op:'instructions'},b),env,{now})).status,403);
assert.equal((await enrollmentTeacher(env,{op:'enroll-approve',requestId:p.requestId},now)).status,200);assert.equal((await enrollmentTeacher(env,{op:'enroll-approve',requestId:p.requestId},now)).status,409);r=await handleEnrollment(req({op:'instructions'},a),env,{now});assert.equal(r.status,200);const j=await r.json();assert.match(j.instructions,/Student ID: EDU-[a-f0-9]{32}/);assert.match(j.instructions,/Official Current Grade: 5/);assert.equal(j.saveConnector,'NOT_CONNECTED');assert.doesNotMatch(j.instructions,/example.net/);assert.equal((await handleEnrollment(req({op:'instructions',studentId:'legacy'},b),env,{now})).status,400);assert.equal((await handleEnrollment(req({op:'grade',newGrade:6},a),env,{now})).status,400);assert.equal(db.prepare("SELECT current_grade FROM students WHERE student_id='legacy'").get().current_grade,4);assert.equal(db.prepare('SELECT COUNT(*) n FROM students').get().n,2);assert.equal((await handleEnrollment(req({op:'logout'},a),env,{now})).status,200);assert.equal((await handleEnrollment(req({op:'status'},a),env,{now})).status,401);});
test('reject wrong Google token before network',async()=>{let fetched=false;const get=async()=>{fetched=true;throw Error()};assert.equal(await verifyStudentGoogle('not-a-jwt','test','a'.repeat(64),now,get),null);assert.equal(fetched,false);});

test('manual private draft fallback: approval required, idempotent, learner isolated, no official record write',async()=>{
 const {env,db}=setup(); const a=await login(env,'111'),b=await login(env,'222');
 const draft={schema:'eduverse-manual-v1',studyGrade:8,subject:'IPAS',lessonTitle:'Synthetic lesson',summary:'Private draft',nextStep:'Practice one question'};
 for(const c of [a,b]){
 let p=(await (await handleEnrollment(req({op:'register',displayName:'Synthetic Student',requestedGrade:4},c),env,{now})).json()).profile;
 assert.equal((await handleEnrollment(req({op:'draft-save',draft},c),env,{now})).status,403);
 await enrollmentTeacher(env,{op:'enroll-approve',requestId:p.requestId},now);
 }
 const save=await handleEnrollment(req({op:'draft-save',draft},a),env,{now});assert.equal(save.status,200);assert.equal((await save.json()).officialCheckpoint,false);
 assert.equal((await handleEnrollment(req({op:'draft-save',draft},a),env,{now})).status,200);
 assert.equal(db.prepare('SELECT count(*) n FROM eduverse_student_drafts').get().n,1);
 const filter={op:'draft-resume',studyGrade:8,subject:'ipas'};
 let resume=await handleEnrollment(req(filter,a),env,{now});assert.deepEqual((await resume.json()).draft,draft);
 assert.equal((await (await handleEnrollment(req(filter,b),env,{now})).json()).status,'NO_DRAFT');
 assert.equal((await handleEnrollment(req({...filter,studentId:'legacy'},b),env,{now})).status,400);
 assert.equal((await handleEnrollment(req({op:'draft-save',draft:{...draft,status:'COMPLETED'}},a),env,{now})).status,400);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM students WHERE current_grade=4").get().n,3);
});

test('verified v3.0 template includes reusable policy only, exposes this approved learner and no supplied unrelated roster or secrets',()=>{
 const own='EDU-'+'c'.repeat(32), another='EDU-'+'a'.repeat(32);
 const r={status:'APPROVED',student_id:own,current_grade:5,email:'synthetic-private@example.net',display_name:'Private Learner',otherStudent:another,privateKey:'private-key-canary',workbook:'workbook-canary'};
 const t=instructions(r);
 for(const q of ['v3.0 D1','SD 1–6','SMP 7–9','SMA 10–12','A 1–2, B 3–4, C 5–6, D 7–9, E 10, F 11–12','Kak Lian Xin','Bahasa Indonesia/Bahasa Inggris','Kak Lian Yue','Matematika/Pendidikan Pancasila','Kak Lian Meng (MengEr)','IPAS/PJOK','Kak Lian Zhou (蓮舟)','assess understanding, never beliefs','never Bu Guru','never Pak Guru','PAI inactive','Advisor','Teacher teaches','Recorder','KOSP/ATP','OFFICIAL, CLASSROOM, AI-ADAPTED or UNVERIFIED','Mulai sekolah, Pilih kelas, Lanjutkan pelajaran, Latihan soal, Lihat progres, Jeda belajar, Selesai belajar, Simpan','NOT_STARTED, IN_PROGRESS, PAUSED, ASSESSMENT_PENDING, COMPLETED, NEEDS_REVIEW','NO WRITE','student-scoped','NO_CHECKPOINT',"confirmation='Simpan'",'checkpointId','lessonId','resumeQuestion','SAVED_CONFIRMED','read back first','no Sheets or demo writes','UNSAVED JSON','DRAFT_SAVED','Nama/Tanggal','9/10=90','BELUM DAPAT DIHITUNG','no Eduverse branding',own,'Official Current Grade: 5'])assert.ok(t.toLowerCase().includes(q.toLowerCase()),q);
 for(const q of [another,r.email,r.display_name,r.privateKey,r.workbook])assert.ok(!t.includes(q));
 assert.equal(instructions({...r,status:'PENDING'}),null);
 assert.equal(instructions({...r,current_grade:0}),null);
});
