import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../eduverse/app.mjs',import.meta.url),'utf8');
const range=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
class E{constructor(tag='div',text=''){this.tag=tag;this.textContent=text;this.children=[];this.value='';this.listeners={};}append(...children){this.children.push(...children)}replaceChildren(...children){this.children=children;this.textContent='';}addEventListener(n,f){this.listeners[n]=f;}}
const make=()=>{
 const els=Object.fromEntries(['examFilterStudent','examFilterGrade','examFilterReset','examReports','examClosed','examSnapshot','examStatus','nativeExamMonitor','nativeExamPdfs'].map(n=>[n,new E()]));els.examFilterStudent.value=els.examFilterGrade.value='all';
 const ctx=vm.createContext({$:(id)=>els[id],goodGrade:g=>Number.isInteger(g)&&g>=1&&g<=12,opt:(value,text)=>Object.assign(new E('option',text),{value}),node:(tag,text='')=>new E(tag,text),engineButton:(text,fn)=>Object.assign(new E('button',text),{fn}),roster:[{studentId:'STU-A',displayName:'Learner A'},{studentId:'STU-B',displayName:'Learner B'}],dummy:'DUMMY',access:true});
 vm.runInContext(range('let examEpoch=','function resetExam()')+range('function formatExamDate','async function loadExam()')+range('function renderEngineMonitor','async function loadEngine()'),ctx);
 const legacy={snapshotAt:0,closedRecords:[{id:'l1',title:'Legacy four',grade:'4',students:[{label:'Learner A',submitted:true},{label:'Learner B',submitted:false}]},{id:'l2',title:'Legacy five',grade:'5',students:[{label:'Learner A',submitted:true}]}],reports:[{id:'r1',kind:'archive',title:'Legacy four',student:'Learner A'},{id:'r2',kind:'archive',title:'Legacy five',student:'Learner A'},{id:'r3',kind:'historical',title:'Historic',student:'Learner B',studyGrade:4},{id:'r4',kind:'archive',title:'Unmatched PDF',student:'Learner B'}]};
 const examList={exams:[{id:'e1',title:'Native four',grade:4,status:'closed',participants:[{studentId:'STU-A',participantId:'p1',label:'Learner A',submittedAt:1,score:67},{studentId:'STU-B',participantId:'p2',label:'Learner B',submittedAt:1,score:100}]},{id:'e2',title:'Native five',grade:5,status:'closed',participants:[{studentId:null,participantId:'p3',label:'Guest QA',submittedAt:1,score:90}]}]};
 const archive={reports:[{examId:'e1',participantId:'p1',label:'Learner A',title:'Native four',showScore:true},{examId:'e1',participantId:'p2',label:'Learner B',title:'Native four',showScore:false},{examId:'e2',participantId:'p3',label:'Guest QA',title:'Native five',showScore:true},{examId:'missing',participantId:'px',label:'Learner A',title:'Older PDF',showScore:false}]};
 Object.assign(ctx,{legacy,examList,archive});
 vm.runInContext('examData=legacy;engineListData=examList;engineArchiveData=archive;examFilterOptions();redrawExamFilters()',ctx);
 const content=id=>{function text(n){return n.textContent+' '+n.children.map(text).join(' ');}return text(els[id]);};
 const filter=(st,g)=>{els.examFilterStudent.value=st;els.examFilterGrade.value=g;els.examFilterGrade.listeners.change();};
 return {els,ctx,content,filter,legacy,examList,archive};
};
test('student and grade intersect across live, legacy and both PDF archives',()=>{
 const f=make();f.filter('id:STU-A','4');
 assert.match(f.content('nativeExamMonitor'),/Learner A.*67/);assert.doesNotMatch(f.content('nativeExamMonitor'),/Learner B|Native five/);
 assert.match(f.content('nativeExamMonitor'),/1 of 2 participants shown/);
 assert.match(f.content('nativeExamPdfs'),/Learner A.*Grade 4/);assert.doesNotMatch(f.content('nativeExamPdfs'),/Learner B|Older PDF/);
 assert.match(f.content('examClosed'),/Legacy four/);assert.doesNotMatch(f.content('examClosed'),/Legacy five|Learner B/);
 assert.match(f.content('examReports'),/Legacy four/);assert.doesNotMatch(f.content('examReports'),/Legacy five|Historic|Unmatched/);
});
test('guest, grade unknown, zero matches and reset preserve source records',()=>{
 const f=make(); const original=JSON.stringify([f.legacy,f.examList,f.archive]);
 f.filter('name:guest qa','5');assert.match(f.content('nativeExamMonitor'),/Guest QA/);assert.match(f.content('nativeExamPdfs'),/Guest QA/);assert.doesNotMatch(f.content('examReports'),/Legacy/);
 f.filter('all','unknown');assert.match(f.content('examReports'),/Unmatched PDF/);assert.match(f.content('nativeExamPdfs'),/Older PDF/);assert.match(f.content('nativeExamMonitor'),/No matching exams/);
 f.filter('id:STU-A','12');assert.match(f.content('examReports'),/No matching/);assert.match(f.content('nativeExamPdfs'),/No matching/);
 f.els.examFilterReset.listeners.click();assert.match(f.content('nativeExamMonitor'),/Native four.*Native five/);assert.match(f.content('examReports'),/Legacy four/);assert.equal(JSON.stringify([f.legacy,f.examList,f.archive]),original);
});
test('filter options include registered students, guest labels, and preserve selection on refresh',()=>{
 const f=make();assert.deepEqual(f.els.examFilterStudent.children.map(x=>x.value),['all','name:guest qa','id:STU-A','id:STU-B']);
 f.filter('id:STU-B','4');vm.runInContext('examFilterOptions();redrawExamFilters()',f.ctx);assert.equal(f.els.examFilterStudent.value,'id:STU-B');assert.match(f.content('nativeExamMonitor'),/Learner B/);assert.doesNotMatch(f.content('nativeExamMonitor'),/Learner A/);
});
