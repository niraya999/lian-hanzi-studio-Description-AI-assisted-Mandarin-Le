import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import worker from '../member-session/eduverse-dashboard-worker.mjs';
const host='https://lhs.installindonesia.org',cookie='__Host-lhs-member='+'a'.repeat(64);
const ids=['1'.repeat(24),'2'.repeat(24)];
const rec=(id,parentExamId=null,followUpMode=null)=>({id,title:parentExamId?'Historical remedial':'Historical exam',grade:'4',subject:'IPAS',chapters:[{id:'chapter',grade:'4',subject:'IPAS',number:'1',title:'Synthetic chapter'}],questions:[{chapterId:'chapter',prompt:'Synthetic question',options:['yes','no','maybe','later'],correct:0}],createdAt:100,opensAt:200,closesAt:300,closed:true,parentExamId,followUpMode,students:[{label:'Synthetic A',result:{answers:[0],score:100,submittedAt:250,receipt:'RECEIPT1'}},...(!parentExamId?[{label:'Synthetic B',result:null}]:[])]});
function fixture({imported=true}={}){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE eduverse_reference(key TEXT PRIMARY KEY,value_json TEXT NOT NULL);CREATE TABLE students(student_id TEXT PRIMARY KEY,current_grade INTEGER,display_name TEXT);CREATE TABLE checkpoints(student_id TEXT,checkpoint_id TEXT,study_grade INTEGER,subject TEXT,progress_json TEXT,saved_at TEXT);');
 db.exec(readFileSync(new URL('../member-session/eduverse-exam-schema.sql',import.meta.url),'utf8'));
 const detail={schema:1,sourceUpdatedAt:'2026-12-08T00:00:00Z',records:[rec(ids[0]),rec(ids[1],ids[0],'remedial')]};
 const old={schema:1,snapshotAt:'2026-12-22T00:00:00Z',closedRecords:detail.records.map(({id,title,grade,subject,opensAt,closesAt,closed,students})=>({id,title,grade,subject,opensAt,closesAt,closed,students:students.map(s=>({label:s.label,submitted:!!s.result,score:s.result?.score??null}))})),reports:[]};
 db.prepare('INSERT INTO eduverse_reference VALUES(?,?)').run('exam-v1',JSON.stringify(old));
 const put=()=>db.prepare("INSERT INTO eduverse_reference VALUES('exam-detail-v1',?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json").run(JSON.stringify(detail));
 if(imported)put();
 const d1={prepare(sql){const st=db.prepare(sql);return {bind(...p){return {first:async()=>st.get(...p)??null,all:async()=>({results:st.all(...p)}),run:async()=>st.run(...p)}}}}};
 const env={EDUVERSE_DB:d1,EDUVERSE_D1_REAL:'1',EDUVERSE_D1_GENERAL:'1',EDUVERSE_D1_PILOT:'1',EDUVERSE_EXAM_ENGINE:'1',LHS_SESSION:{fetch:async req=>req.headers.get('Cookie')===cookie?Response.json({authenticated:true,expires:Math.floor(Date.now()/1000)+3600}):Response.json({authenticated:false},{status:401})}};
 const call=async(body,{auth=true,origin=host,path='teacher'}={})=>{const r=await worker.fetch(new Request(host+'/api/eduverse-d1/'+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(auth?{Cookie:cookie}:{})},body:JSON.stringify(body)}),env);return [r.status,await r.json()]};
 return {db,put,old,detail,call,env};
}
const req=(id=ids[0],participantIndex=0)=>({op:'exam-detail',id,participantIndex});
test('owner-only comparison, no access credentials or other participant data, and no writes',async()=>{
 const f=fixture();assert.equal((await f.call(req(),{auth:false}))[0],401);assert.equal((await f.call(req(),{origin:'https://wrong.example'}))[0],403);assert.notEqual((await f.call(req(),{path:'exam-student',auth:false}))[0],200);
 const before=f.db.prepare('SELECT * FROM eduverse_reference ORDER BY key').all();
 const [s,r]=await f.call(req());assert.equal(s,200);assert.equal(r.kind,'HISTORICAL_READ_ONLY');assert.equal(r.items[0].isCorrect,true);assert.equal(r.score,100);assert.equal(r.followUps[0].mode,'remedial');assert.ok(!JSON.stringify(r).includes('Synthetic B'));assert.ok(!JSON.stringify(r).includes('RECEIPT1'));assert.ok(!JSON.stringify(r).includes('digest'));assert.ok(!JSON.stringify(r).includes('recovery'));assert.deepEqual(f.db.prepare('SELECT * FROM eduverse_reference ORDER BY key').all(),before);
 assert.equal(f.db.prepare('SELECT count(*) n FROM exams').get().n,0);
});
test('historical remedial link and unsubmitted participant faithfully preserved',async()=>{
 const f=fixture();const [,r]=await f.call(req(ids[1]));assert.equal(r.parent.id,ids[0]);assert.equal(r.parent.mode,'remedial');
 const [,n]=await f.call(req(ids[0],1));assert.equal(n.submitted,false);assert.equal(n.score,null);assert.deepEqual(n.items,[]);assert.deepEqual(n.followUps,[]);
 assert.equal((await f.call(req(ids[1],1)))[0],404);assert.equal((await f.call(req('3'.repeat(24))))[0],404);assert.equal((await f.call({...req(),extraneous:'x'}))[0],400);
});
test('unavailable and tampered detail fail closed but existing archive remains accessible',async()=>{
 const f=fixture({imported:false});assert.equal((await f.call(req()))[0],503);let [s,list]=await f.call({op:'exam-list'});assert.equal(s,200);assert.equal(list.closedRecords[0].detailAvailable,false);
 f.put();[,list]=await f.call({op:'exam-list'});assert.ok(list.closedRecords.every(x=>x.detailAvailable));
 f.detail.records[0].students[0].result.answers=[1];f.put();assert.equal((await f.call(req()))[0],503);[,list]=await f.call({op:'exam-list'});assert.equal(list.closedRecords[0].detailAvailable,false);
 assert.deepEqual(JSON.parse(f.db.prepare("SELECT value_json FROM eduverse_reference WHERE key='exam-v1'").get().value_json),f.old);
});
test('strict whitelist quarantines unexpected credential fields and invalid followup links',async()=>{
 const f=fixture();f.detail.records[0].students[0].digest='forbidden';f.put();assert.equal((await f.call(req()))[0],503);
 delete f.detail.records[0].students[0].digest;f.detail.records[1].parentExamId='3'.repeat(24);f.put();assert.equal((await f.call(req()))[0],503);
});
test('UI filters retain original participant index and stale read cannot render',async()=>{
 const source=readFileSync(new URL('../eduverse/app.mjs',import.meta.url),'utf8');
 const fragment=source.slice(source.indexOf('function formatExamDate'),source.indexOf('async function loadExam'));
 class E{constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];this.value='all';this.listeners={};}append(...x){this.children.push(...x)}replaceChildren(...x){this.children=x;this.textContent=''}addEventListener(event,fn){this.listeners[event]=fn}}
 const els=Object.fromEntries(['examReports','examClosed','examSnapshot','examStatus','examFilterStudent','examFilterGrade'].map(x=>[x,new E('div')]));
 const calls=[];let resolve;const ctx=vm.createContext({$:(x)=>els[x],node:(tag,t)=>new E(tag,t),examPass:(_g,label)=>label==='Synthetic B',legacyReportGrade:()=>4,access:true,qa:false,document:{hidden:false},examEpoch:0,api:async args=>{calls.push(args);return new Promise(r=>resolve=r)}});
 vm.runInContext(fragment,ctx);
 const data={snapshotAt:0,closedRecords:[{id:ids[0],title:'Legacy',grade:4,students:[{label:'Synthetic A',submitted:true,score:100},{label:'Synthetic B',submitted:false,score:null}],detailAvailable:true}],reports:[]};ctx.data=data;vm.runInContext('renderExam(data)',ctx);
 const row=els.examClosed.children[0].children[1],button=row.children.find(x=>x.tag==='button'),panel=row.children.at(-1);
 const pending=button.listeners.click();assert.equal(calls[0].participantIndex,1);
 vm.runInContext('renderExam(data)',ctx);resolve({storage:'D1',kind:'HISTORICAL_READ_ONLY',id:ids[0],participantIndex:1,label:'Synthetic B',submitted:false,score:null,items:[],followUps:[]});await pending;assert.equal(panel.children.length,0);
});
