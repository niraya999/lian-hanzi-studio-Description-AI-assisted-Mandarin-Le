// Exam read-only snapshot: no legacy answer keys or access codes, no active exam writes.
const EXAM_REPORT_ID=/^(?:historical-pak-[12]|[a-f0-9]{24})$/;
const archivedReportKeys=['id','kind','title','subtitle','student','studyGrade','subject','date','questions','points','score','filename','sha256','showScore','archivedAt'];
const examQuestionKeys=['Question_Record_ID','Student_ID','Session_ID','Checkpoint_ID','Subject','Exam_Date','Exam_Chapter','Question_No','Question_Prompt','First_Response','Final_Answer','Source_Conversation_URL','Prompt_Message_ID','Attempt_Message_IDs','Feedback_Message_ID','Save_Request_Message_ID','Status','Curriculum_Lesson','Mapping_Status','Mapping_Note'];
async function examHistoricalProof(db,report){
 if(!gId(report.studentId)||!gId(report.checkpointId)||!gId(report.sessionId)||report.studyGrade!==4||report.subject!=='PAK'||! /^[a-f0-9]{64}$/.test(report.proofHash))return false;
 const row=await db.prepare("SELECT study_grade,subject,progress_json FROM checkpoints WHERE student_id=? AND checkpoint_id=?").bind(report.studentId,report.checkpointId).first();
 if(!row||row.study_grade!==4||row.subject!=='PAK')return false;
 const p=JSON.parse(row.progress_json),c=p.legacy?.checkpoint,qs=p.legacy?.questions;
 if(!c||c.Checkpoint_ID!==report.checkpointId||c.Student_ID!==report.studentId||c.Session_ID!==report.sessionId||String(c.Revision)!=='1'||!Array.isArray(qs)||qs.length!==50)return false;
 const valid=validatedQuestions(qs,report.studentId,report.sessionId,report.checkpointId,'PAK');if(valid.length!==50)return false;
 const sorted=qs.map(q=>Array.isArray(q)?q:examQuestionKeys.map(k=>q[k])).sort((a,b)=>Number(a[6])-Number(b[6])||Number(a[7])-Number(b[7]));
 const digest=await sha(JSON.stringify([String(c.Checkpoint_ID),String(c.Student_ID),String(c.Session_ID),String(c.Grade),String(c.Subject),String(c.Revision),String(c.Learning_Summary),sorted.map(q=>q.map(v=>String(v??'')))]));
 return digest===report.proofHash;
}
async function getExamReference(db){
 const r=await db.prepare("SELECT value_json FROM eduverse_reference WHERE key=?").bind('exam-v1').first();if(!r)return null;
 const d=JSON.parse(r.value_json);
 if(d.schema!==1||!Array.isArray(d.closedRecords)||!Array.isArray(d.reports)||d.reports.length>100||!Number.isFinite(Date.parse(d.snapshotAt)))return null;
 return d;
}
function safeExamReport(r){
 const p={};for(const k of archivedReportKeys)if(r[k]!==undefined)p[k]=r[k];
 return p;
}
async function examTeacher(env,data,reply){
 const db=env.EDUVERSE_DB;if(!gStatus(env)||env.EDUVERSE_D1_REAL!=='1')return reply(404,{error:'NOT_ENABLED'});
 const ref=await getExamReference(db);if(!ref)return reply(503,{error:'EXAM_REFERENCE_UNAVAILABLE'});
 if(data.op==='exam-list'&&gKeys(data,['op'])){
  const reports=[];for(const r of ref.reports){
   if(!EXAM_REPORT_ID.test(r.id)||!['archive','historical'].includes(r.kind))continue;
   if(r.kind==='historical'&&!await examHistoricalProof(db,r))continue;
   reports.push(safeExamReport(r));
  }
  return reply(200,{storage:'D1',snapshotAt:ref.snapshotAt,closedRecords:ref.closedRecords.map(r=>({id:r.id,title:r.title,grade:r.grade,subject:r.subject,opensAt:r.opensAt,closesAt:r.closesAt,closed:Boolean(r.closed),students:(r.students||[]).map(s=>({label:s.label,submitted:Boolean(s.submitted),score:s.score??null}))})),reports,liveMonitor:'LEGACY'});
 }
 if(data.op==='exam-pdf'&&gKeys(data,['op','reportId'])&&typeof data.reportId==='string'&&EXAM_REPORT_ID.test(data.reportId)){
  const r=ref.reports.find(x=>x.id===data.reportId);if(!r||!['archive','historical'].includes(r.kind)||r.kind==='historical'&&!await examHistoricalProof(db,r))return reply(404,{error:'REPORT_NOT_FOUND'});
  if(typeof r.pdf!=='string'||r.pdf.length>1000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(r.pdf)||typeof r.filename!=='string'||!/^[-\p{L}\p{N}_]+\.pdf$/u.test(r.filename)||!/^[a-f0-9]{64}$/.test(r.sha256))return reply(503,{error:'REPORT_INVALID'});
  const bytes=Uint8Array.from(atob(r.pdf),c=>c.charCodeAt(0));if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-'||bytesHex(await crypto.subtle.digest('SHA-256',bytes))!==r.sha256)return reply(503,{error:'REPORT_HASH'});
  return reply(200,{storage:'D1',reportId:r.id,filename:r.filename,sha256:r.sha256,pdf:r.pdf});
 }
 return reply(400,{error:'INVALID_REQUEST'});
}

// D1 dashboard compatibility model. No student names, learner evidence or private source IDs embedded.
const norm=s=>String(s??'').trim().toUpperCase().replace(/[_\s]+/g,' ');
const labels={'IPAS':'Science & Social Studies (IPAS)','ILMU PENGETAHUAN ALAM DAN SOSIAL (IPAS)':'Science & Social Studies (IPAS)','PAK':'Christian Education (PAK)','PENDIDIKAN AGAMA KRISTEN DAN BUDI PEKERTI (PAK)':'Christian Education (PAK)','MATEMATIKA':'Mathematics','MATH':'Mathematics','PJOK':'Physical Education','PENDIDIKAN JASMANI, OLAHRAGA, DAN KESEHATAN':'Physical Education','BAHASA INDONESIA':'Indonesian','BAHASA INGGRIS':'English','PENDIDIKAN PANCASILA':'Pancasila','SENI DAN BUDAYA — MUSIK OPTION':'Arts · Music (option)','SENI DAN BUDAYA — SENI RUPA OPTION':'Arts · Visual Arts (option)','SENI DAN BUDAYA — TARI OPTION':'Arts · Dance (option)','SENI DAN BUDAYA — TEATER OPTION':'Arts · Theatre (option)'};
const subjectLabel=s=>labels[norm(s)]||String(s??'').trim();
const grade=g=>/^(?:[1-9]|1[0-2])$/.test(String(g));
const iso=s=>{if(!/^20\d{2}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===s;};
function coverageDate(section){
 const s=String(section??'');const set=new Set(s.match(/\b20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])\b/g)||[]);
 const months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
 for(const m of s.matchAll(new RegExp('\\b(\\d{1,2}) ('+months.join('|')+') (20\\d{2})\\b','gi')))set.add(m[3]+'-'+String(months.findIndex(x=>x.toLowerCase()===m[2].toLowerCase())+1).padStart(2,'0')+'-'+m[1].padStart(2,'0'));
 if(set.size!==1)return null;const d=[...set][0];return iso(d)?d:null;
}
function curriculumFromSheets(src){
 const idx=src['GRADE4_SUBJECT_INDEX'],cat=src['Curriculum Catalog'],map=src.CURRICULUM_MAPPING,cross=src.CROSS_GRADE_CHAPTER_INDEX;
 const check=(rows,headers)=>{if(!headers.every((v,i)=>rows?.[0]?.[i]===v))throw Error('Source schema mismatch');};
 check(idx,['Grade','Phase','Subject group','Applicability','Unit / chapter','Topics from official source','Learning objective and provenance','Source IDs / roles','Official source URL(s)','Drive file IDs / URLs','Verified printed page reference','Suggested teaching order','Completion status']);
 check(cat,['Curriculum_ID','Grade','Subject','Chapter_No','Chapter_Title','Section','Section_Title','Source_Title','Source_URL','Content_Status']);
 check(map,['Education level','Grade','Phase','Subject']);
 check(cross,['Grade','Subject','Chapter No','Chapter','Printed start page','Textbook','Textbook URL']);
 const out=new Map(),get=(g,s)=>{const key=JSON.stringify([Number(g),subjectLabel(s)]);if(!out.has(key))out.set(key,{grade:Number(g),subject:subjectLabel(s),chapters:[]});return out.get(key)};
 const add=(group,c)=>{if(!group.chapters.some(v=>v.title===c.title))group.chapters.push(c);};
 for(const r of idx.slice(1)){
  if(!grade(r[0])||!r[2]||!r[4]||! /^(?:INDEXED—|OPTION INDEXED|CHAPTER\/PAGE VERIFIED)/i.test(String(r[12]||'')))continue;
  const n=String(r[4]).match(/^Bab\s+(\d+)\b/i)?.[1];
  const entries=subjectLabel(r[2])==='Science & Social Studies (IPAS)'&&n?cat.slice(1).filter(x=>String(x[1])===String(r[0])&&x[2]==='IPAS'&&String(x[3])===n&&x[6]).map(x=>({id:x[0],label:x[6],status:String(x[9]||'').trim().toUpperCase()})):[];
  const release=entries.length&&entries.every(x=>/^(APPROVED|PUBLISHED)$/.test(x.status))?'Ready':entries.some(x=>x.status==='DRAFT')?'Draft':'Indexed';
  add(get(r[0],r[2]),{title:r[4],topics:r[5]||'',objective:r[6]||'',page:r[10]||'',entries,release,verified:/\bverified\b/i.test(r[12])&&!/\b(?:not|un)\s*verified\b/i.test(r[12])&&Boolean(String(r[10]||'').trim()),source:String(r[9]||'').match(/https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]+\/view\b/)?.[0]||''});
 }
 for(const r of map.slice(1))if(grade(r[1])&&String(r[1])!=='4'&&r[3])get(r[1],r[3]);
 for(const r of cross.slice(1)){
  if(!grade(r[0])||String(r[0])==='4'||!r[1]||!r[3]||!r[5]||!/^\d{1,3}$/.test(r[2])||!/^\d{1,4}$/.test(r[4])||!/^https:\/\/(?:repositori\.kemendikdasmen\.go\.id\/\d+\/\d+\/|static\.sc\.cloudapp\.web\.id\/content\/pdf\/bukuteks\/kurikulum21\/)[A-Za-z0-9_-]+\.pdf$/.test(r[6]))continue;
  add(get(r[0],r[1]),{title:'Bab '+r[2]+' — '+r[3],page:r[4],book:r[5],source:r[6],entries:[],release:'Indexed',verified:true});
 }
 return [...out.values()].sort((a,b)=>a.grade-b.grade||a.subject.localeCompare(b.subject,'en'));
}
const validUuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function validatedQuestions(rows,student,session,checkpoint,subject){
 const questionKeys=['Question_Record_ID','Student_ID','Session_ID','Checkpoint_ID','Subject','Exam_Date','Exam_Chapter','Question_No','Question_Prompt','First_Response','Final_Answer','Source_Conversation_URL','Prompt_Message_ID','Attempt_Message_IDs','Feedback_Message_ID','Save_Request_Message_ID','Status','Curriculum_Lesson','Mapping_Status','Mapping_Note'];
 const seen=new Map();for(const qrow of rows||[]){
  const r=Array.isArray(qrow)?qrow:qrow&&typeof qrow==='object'?questionKeys.map(k=>qrow[k]):null;
  if(!r)continue;
  const [id,l,s,c,sub,date]=r,chapter=Number(r[6]),n=Number(r[7]);
  if(l!==student||s!==session||c!==checkpoint||norm(sub)!==norm(subject)||!iso(date)||!Number.isInteger(chapter)||chapter<=0||!Number.isInteger(n)||n<=0||id!==c+'-C'+chapter+'-Q'+String(n).padStart(2,'0')||!r[8]||!String(r[10]||'').trim()||String(r[10]).length>100||!/^https:\/\/chatgpt\.com\/c\/[a-f0-9-]{36}$/i.test(r[11]||'')||![r[12],r[14],r[15]].every(x=>validUuid.test(x||''))||!String(r[13]||'').split(' | ').every(x=>validUuid.test(x))||r[16]!=='SAVED_CONFIRMED')continue;
  const q={id,chapter,n,date,lesson:String(r[17]||''),mapping:String(r[18]||''),ref:r[12]};
  if(!seen.has(id))seen.set(id,q);else if(seen.get(id)?.ref!==q.ref)seen.set(id,null);
 }
 return [...seen.values()].filter(Boolean);
}
const bytesHex=buf=>[...new Uint8Array(buf)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>bytesHex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
async function dashboard({studentId,studyGrade,today,rows,curriculum,audit={},mappings={},historicExams={}}){
 if(!grade(studyGrade)||!iso(today))throw Error('Invalid dashboard filter');
 const year=Number(today.slice(0,4))-(today.slice(5,7)<'07'?1:0), start=year+'-07-01';
 const groups=curriculum.filter(g=>g.grade===Number(studyGrade)).map(g=>({...g,chapters:g.chapters.map(c=>({...c,sessions:[]})),questionCount:0,sessions:0,examCount:0}));
 const bySubject=new Map(groups.map(g=>[g.subject,g])),match=(g,title)=>g?.chapters.find(c=>c.title===title);
 const candidates=mappings;
 const active=[],unmatched=[],seen=new Map(),ambiguous=new Set(),subjects=new Set();
 const compare=(a,b)=>norm(a)===norm(b);
 for(const r of rows){
  if(r.study_grade!==Number(studyGrade))continue;
  let p;try{p=typeof r.progress_json==='string'?JSON.parse(r.progress_json):r.progress_json;}catch{continue;}
  if(!p?.sessionId||!p.lessonTitle||!p.status)continue;
  const l=p.legacy||{},raw=l.checkpoint&&l.checkpoint.Checkpoint_ID===r.checkpoint_id&&l.checkpoint.Student_ID===studentId&&l.checkpoint.Session_ID===p.sessionId?l.checkpoint:null;
  const date=l.sourceDate||r.saved_at?.slice(0,10);
  if(!iso(date)||date<start||date>today)continue;
  const subject=subjectLabel(r.subject),g=bySubject.get(subject);
  const rec={checkpointId:r.checkpoint_id,sessionId:p.sessionId,title:p.lessonTitle,status:p.status,date,subject,teacher:p.teacher};
  active.push(rec);subjects.add(subject);
  const q=validatedQuestions(l.questions,studentId,p.sessionId,r.checkpoint_id,r.subject);
  if(g){g.questionCount+=q.length;g.sessions++;}
  let matched=false;
  const c=candidates[p.lessonId],ch=studyGrade===4&&c&&compare(subject,c[0])&&compare(p.lessonTitle,c[1])&&match(g,c[2]);if(ch){ch.sessions.push(rec);matched=true;}
  if(!matched&&p.curriculumSource==='OFFICIAL'&&p.lessonId){const linked=g?.chapters.filter(c=>c.entries?.some(e=>e.id===p.lessonId&&/^(APPROVED|PUBLISHED)$/.test(e.status)));if(linked?.length===1){linked[0].sessions.push(rec);matched=true;}}
  if(subject==='Christian Education (PAK)'&&studyGrade===4){
   const counts=new Map();for(const x of q)if(x.date===date&&x.mapping==='ALIGNED'&&match(g,x.lesson))counts.set(x.lesson,(counts.get(x.lesson)||0)+1);
   for(const [title,n] of counts){match(g,title).sessions.push({...rec,mappedQuestions:n});matched=true;}
   // Original 2 historical exams only when corresponding verified saved-question series exists.
   const historical=historicExams[p.lessonId];if(historical&&q.length===historical.questions&&g)g.examCount=historical.count;
  }
  if(!matched)unmatched.push(rec);
  const note=String(raw?.Learning_Summary??p.summary??'').normalize('NFC').replace(/\s+/gu,' ').trim(),key=JSON.stringify([studentId,p.sessionId,p.lessonId||'',note]);
  if(seen.has(p.sessionId)&&seen.get(p.sessionId).key!==key)ambiguous.add(p.sessionId);
  seen.set(p.sessionId,{key,subject});
 }
 let reviewed=0;const totals={q:[0,0],retry:[0,0],fix:[0,0]},metrics=new Map();
 for(const [id,r] of seen){if(ambiguous.has(id))continue;const obs=audit[await sha(r.key)];if(!obs)continue;reviewed++;if(!metrics.has(r.subject))metrics.set(r.subject,{n:0,q:[0,0],retry:[0,0],fix:[0,0]});const x=metrics.get(r.subject);x.n++;for(const k of Object.keys(totals))if(obs[k]){for(let n=0;n<2;n++){totals[k][n]+=obs[k][n];x[k][n]+=obs[k][n];}}}
 for(const g of groups){g.covered=g.chapters.filter(c=>c.sessions.length).length;g.percent=g.chapters.length?Math.round(100*g.covered/g.chapters.length):null;}
 const axes=[['Recorded participation',reviewed?[reviewed,seen.size]:null],['First-try accuracy',totals.q],['Retried after an error',totals.retry],['Corrected after feedback',totals.fix],['Learner initiative',null]].map(([title,v])=>({title,numerator:v?.[1]?v[0]:null,denominator:v?.[1]||null,percent:v?.[1]?Math.round(Number(v[0])*100/Number(v[1])):null}));
 return {studyGrade:Number(studyGrade),year,groups,unmatched,stats:{sessions:seen.size,subjects:subjects.size,records:active.length},radar:{reviewed,saved:seen.size,axes,bySubject:[...metrics].map(([subject,data])=>({subject,...data}))}};
}

// Standalone Eduverse API. All operations are restricted to synthetic data.
const LHS='https://lhs.installindonesia.org';
const nativeD1Enabled=env=>env.EDUVERSE_D1_PILOT==='1'&&typeof env.EDUVERSE_DB?.prepare==='function';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
async function safeBody(req){
  if(!(req.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')||!req.body)return null;
  const reader=req.body.getReader();let size=0,text='';const dec=new TextDecoder();
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();return null;}text+=dec.decode(value,{stream:true});}
  try{const parsed=JSON.parse(text+dec.decode());return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed:null;}catch{return null;}
}
async function standardMember(req,env){
 const vals=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-lhs-member='));
 if(vals.length!==1||!/^__Host-lhs-member=[a-f0-9]{64}$/.test(vals[0])||!env.LHS_SESSION)return false;
 const result=await env.LHS_SESSION.fetch(new Request(LHS+'/api/member-session',{method:'POST',headers:{Origin:LHS,'Content-Type':'application/json',Cookie:vals[0]},body:'{}'}));
 if(!result.ok)return false;
 const data=await result.json();
 return data.authenticated===true&&Number.isSafeInteger(data.expires)&&data.expires>Date.now()/1000;
}
const NATIVE_D1_PUBLIC_KEY='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEc/nEiYi/EgZPna3YzHz7dMpyMC21k3j4tSBRmJrj1OMogvYV0c3hyH24D9ip4tdgfHKUUntO4TOql5rk0hV4Pg==';
const NATIVE_D1_STUDENT='DUMMY-D1-ACCEPTANCE';
const NATIVE_D1_EVENT='DEMO-PLUGIN-01';
const NATIVE_D1_PROGRESS='{"status":"PAUSED","resumeQuestion":2}';
const nativeMessage=ts=>new TextEncoder().encode('lhs.eduverse.native-d1.v1|'+ts+'|'+NATIVE_D1_STUDENT+'|'+NATIVE_D1_EVENT);
const nativeBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));

async function saveNativeEduverseDummy(env,data,reply,now=Date.now(),publicKey=NATIVE_D1_PUBLIC_KEY) {
  if(!nativeD1Enabled(env))return reply(404,{error:'NOT_ENABLED'});
  if(!data||Object.keys(data).sort().join(',')!=='signature,timestamp'||!Number.isSafeInteger(data.timestamp)||Math.abs(now-data.timestamp)>120000||typeof data.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(data.signature))
    return reply(401,{error:'UNAUTHORIZED'});
  let verified=false;
  try{
    const key=await crypto.subtle.importKey('spki',nativeBytes(publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    verified=await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,nativeBytes(data.signature),nativeMessage(data.timestamp));
  }catch{}
  if(!verified)return reply(401,{error:'UNAUTHORIZED'});
  await env.EDUVERSE_DB.prepare('INSERT INTO checkpoints(student_id,checkpoint_id,study_grade,subject,progress_json) VALUES(?,?,5,\'IPAS\',?) ON CONFLICT(student_id,checkpoint_id) DO NOTHING').bind(NATIVE_D1_STUDENT,NATIVE_D1_EVENT,NATIVE_D1_PROGRESS).run();
  return readNativePluginCheckpoint(env,reply);
}
async function readNativePluginCheckpoint(env,reply) {
  const row=await env.EDUVERSE_DB.prepare('SELECT s.current_grade,c.study_grade,c.checkpoint_id,c.subject,c.progress_json FROM students s JOIN checkpoints c ON c.student_id=s.student_id WHERE s.student_id=? AND c.checkpoint_id=?').bind(NATIVE_D1_STUDENT,NATIVE_D1_EVENT).first();
  if(!row)return reply(200,{storage:'D1',synthetic:true,checkpoint:null});
  if(row.checkpoint_id!==NATIVE_D1_EVENT||row.study_grade!==5||row.current_grade!==5||row.subject!=='IPAS'||row.progress_json!==NATIVE_D1_PROGRESS)return reply(503,{error:'D1_UNVERIFIED'});
  return reply(200,{storage:'D1',synthetic:true,checkpoint:{checkpointId:NATIVE_D1_STUDENT+':'+NATIVE_D1_EVENT,grade:5,currentGrade:5,subject:'IPAS',progressStatus:'PAUSED',resumeQuestion:2}});
}

// Direct D1 Save/Resume contract, independent of the legacy pilot routes.
// No automatic student enrollment. Immutable checkpoint snapshots; stable IDs are idempotency keys.
const G_STATES=new Set(['NOT_STARTED','IN_PROGRESS','PAUSED','ASSESSMENT_PENDING','COMPLETED','NEEDS_REVIEW']);
const G_FIELDS=new Set(['sessionId','lessonId','lessonTitle','status','teacher','curriculumSource','summary','evidence','answered','correct','resumeQuestion']);
const G_ID=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
const G_DUMMY='DUMMY-D1-ACCEPTANCE';
const gText=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const gId=v=>typeof v==='string'&&G_ID.test(v);
const gGrade=v=>Number.isInteger(v)&&v>=1&&v<=12;
const gSubject=v=>gText(v,80)&&!/[<>]/.test(v);
const gKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const gEq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const gAllowed=(env,id)=>id===G_DUMMY || env.EDUVERSE_D1_REAL==='1';
const gStatus=(env)=>env.EDUVERSE_D1_GENERAL==='1'&&typeof env.EDUVERSE_DB?.prepare==='function';

function normalizeProgress(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!G_FIELDS.has(k)))return null;
 if(!gId(p.sessionId)||!gText(p.lessonTitle,250)||!G_STATES.has(p.status)||!gText(p.summary,2000)||!gText(p.teacher,80))return null;
 const normalized={sessionId:p.sessionId,lessonTitle:p.lessonTitle,status:p.status,teacher:p.teacher,summary:p.summary};
 if(p.lessonId!==undefined){if(!gId(p.lessonId))return null;normalized.lessonId=p.lessonId;}
 if(p.curriculumSource!==undefined){if(!['OFFICIAL','CLASSROOM','AI-ADAPTED','UNVERIFIED'].includes(p.curriculumSource))return null;normalized.curriculumSource=p.curriculumSource;}
 if(p.evidence!==undefined){if(!gText(p.evidence,3000))return null;normalized.evidence=p.evidence;}
 for(const key of ['answered','correct','resumeQuestion']){
   if(p[key]!==undefined){if(!Number.isInteger(p[key])||p[key]<(key==='resumeQuestion'?1:0)||p[key]>10000)return null;normalized[key]=p[key];}
 }
 if(p.correct!==undefined&&(p.answered===undefined||p.correct>p.answered))return null;
 if(p.status==='COMPLETED'&&!normalized.evidence)return null;
 return normalized;
}
async function generalAuthenticated(data,publicKey,now=Date.now()){
 if(!gKeys(data,['timestamp','payload','signature'])||!Number.isSafeInteger(data.timestamp)||Math.abs(now-data.timestamp)>120000||typeof data.payload!=='string'||data.payload.length>6500||typeof data.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(data.signature))return null;
 try{
  const raw=Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey('spki',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const signed=new TextEncoder().encode('lhs.eduverse.general.v1|'+data.timestamp+'|'+data.payload);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,Uint8Array.from(atob(data.signature),c=>c.charCodeAt(0)),signed))return null;
  const p=JSON.parse(data.payload);return p&&typeof p==='object'&&!Array.isArray(p)?p:null;
 }catch{return null;}
}
async function gStudent(db,id){
 return db.prepare('SELECT student_id,current_grade FROM students WHERE student_id=?').bind(id).first();
}
function checkpointOutput(row,currentGrade){
 let parsed;try{parsed=JSON.parse(row.progress_json)}catch{return null;}
 const {legacy,...rawProgress}=parsed;
 const progress=normalizeProgress(rawProgress);
 if(!progress||!gId(row.checkpoint_id)||!gGrade(row.study_grade)||!gSubject(row.subject))return null;
 return {checkpointId:row.checkpoint_id,studyGrade:row.study_grade,subject:row.subject,progress,currentGrade,savedAt:row.saved_at,...(legacy?.sourceDate?{sourceDate:legacy.sourceDate}:{})};
}
async function generalLesson(env,data,reply,publicKey,now=Date.now()){
 if(!gStatus(env))return reply(404,{error:'NOT_ENABLED'});
 const p=await generalAuthenticated(data,publicKey,now);
 if(!p)return reply(401,{error:'UNAUTHORIZED'});
 if(!gId(p.studentId)||!gAllowed(env,p.studentId))return reply(403,{error:'STUDENT_NOT_AUTHORIZED'});
 const db=env.EDUVERSE_DB;
 const student=await gStudent(db,p.studentId);
 if(!student||!gGrade(student.current_grade))return reply(403,{error:'STUDENT_NOT_AUTHORIZED'});
 if(p.op==='save'){
  if(!gKeys(p,['op','studentId','checkpointId','studyGrade','subject','progress'])||!gId(p.checkpointId)||!gGrade(p.studyGrade)||!gSubject(p.subject))return reply(400,{error:'INVALID_CHECKPOINT'});
  const progress=normalizeProgress(p.progress);if(!progress)return reply(400,{error:'INVALID_PROGRESS'});
  const snapshot=JSON.stringify(progress);
  await db.prepare('INSERT INTO checkpoints(student_id,checkpoint_id,study_grade,subject,progress_json) VALUES(?,?,?,?,?) ON CONFLICT(student_id,checkpoint_id) DO NOTHING').bind(p.studentId,p.checkpointId,p.studyGrade,p.subject,snapshot).run();
  const stored=await db.prepare('SELECT checkpoint_id,study_grade,subject,progress_json,saved_at FROM checkpoints WHERE student_id=? AND checkpoint_id=?').bind(p.studentId,p.checkpointId).first();
  if(!stored||stored.study_grade!==p.studyGrade||stored.subject!==p.subject||stored.progress_json!==snapshot)return reply(409,{error:'CONFLICT'});
  const cp=checkpointOutput(stored,student.current_grade);
  if(!cp)return reply(503,{error:'UNVERIFIED'});
  return reply(200,{status:'SAVED_CONFIRMED',storage:'D1',studentId:p.studentId,checkpoint:cp});
 }
 if(p.op==='resume'){
  if(!gKeys(p,['op','studentId','studyGrade','subject'])||!gGrade(p.studyGrade)||!gSubject(p.subject))return reply(400,{error:'INVALID_FILTER'});
  const row=await db.prepare("SELECT checkpoint_id,study_grade,subject,progress_json,saved_at FROM checkpoints WHERE student_id=? AND study_grade=? AND subject=? COLLATE NOCASE AND json_type(progress_json,'$.sessionId')='text' ORDER BY COALESCE(json_extract(progress_json,'$.legacy.sourceDate'),saved_at) DESC,checkpoint_id DESC LIMIT 1").bind(p.studentId,p.studyGrade,p.subject).first();
  const cp=row?checkpointOutput(row,student.current_grade):null;
  if(row&&!cp)return reply(503,{error:'UNVERIFIED'});
  return reply(200,{status:cp?'RESUME_CONFIRMED':'NO_CHECKPOINT',storage:'D1',studentId:p.studentId,currentGrade:student.current_grade,checkpoint:cp});
 }
 return reply(400,{error:'UNKNOWN_OPERATION'});
}
async function generalTeacher(env,data,reply){
 if(!gStatus(env))return reply(404,{error:'NOT_ENABLED'});
 if(data?.op==='exam-list'||data?.op==='exam-pdf')return examTeacher(env,data,reply);
 if(data?.op==='list'&&gKeys(data,['op'])){
  if(env.EDUVERSE_D1_REAL!=='1')return reply(404,{error:'NOT_ENABLED'});
  const roster=await env.EDUVERSE_DB.prepare("SELECT student_id,current_grade,display_name FROM students WHERE student_id<>? AND length(trim(display_name))>0 ORDER BY display_name,student_id LIMIT 100").bind(G_DUMMY).all();
  const students=(roster.results||[]).filter(r=>gId(r.student_id)&&gGrade(r.current_grade)&&gText(r.display_name,80)).map(r=>({studentId:r.student_id,currentGrade:r.current_grade,displayName:r.display_name}));
  return reply(200,{storage:'D1',students});
 }

 if(!data||!gId(data.studentId)||!gAllowed(env,data.studentId))return reply(403,{error:'STUDENT_NOT_AUTHORIZED'});
 const db=env.EDUVERSE_DB,student=await gStudent(db,data.studentId);
 if(!student||!gGrade(student.current_grade))return reply(403,{error:'STUDENT_NOT_AUTHORIZED'});

 if(data.op==='dashboard'&&gKeys(data,['op','studentId','studyGrade'])&&gGrade(data.studyGrade)){
  // Existing owner-only standardMember gate protects this route. All values read from D1.
  const ref=await db.prepare("SELECT value_json FROM eduverse_reference WHERE key=?").bind('dashboard-v1').first();
  if(!ref)return reply(503,{error:'DASHBOARD_REFERENCE_UNAVAILABLE'});
  const reference=JSON.parse(ref.value_json);
  if(reference.schema!==1||!Array.isArray(reference.curriculum)||!reference.audit)return reply(503,{error:'DASHBOARD_REFERENCE_INVALID'});
  const results=await db.prepare("SELECT checkpoint_id,study_grade,subject,progress_json,saved_at FROM checkpoints WHERE student_id=? AND study_grade=? ORDER BY COALESCE(json_extract(progress_json,'$.legacy.sourceDate'),saved_at) DESC,checkpoint_id DESC LIMIT 2001").bind(data.studentId,data.studyGrade).all();
  if((results.results||[]).length>2000)return reply(503,{error:'DASHBOARD_LIMIT_EXCEEDED'});
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value])); const today=parts.year+'-'+parts.month+'-'+parts.day;
  const view=await dashboard({studentId:data.studentId,studyGrade:data.studyGrade,today,rows:results.results||[],curriculum:reference.curriculum,audit:reference.audit,mappings:reference.mappings,historicExams:reference.historicExams});
  return reply(200,{storage:'D1',studentId:data.studentId,currentGrade:student.current_grade,dashboard:view,curriculum:reference.curriculum});
 }

 if(data.op==='get'&&gKeys(data,['op','studentId'])){
  const results=await db.prepare("SELECT checkpoint_id,study_grade,subject,progress_json,saved_at FROM checkpoints WHERE student_id=? ORDER BY COALESCE(json_extract(progress_json,'$.legacy.sourceDate'),saved_at) DESC,checkpoint_id DESC LIMIT 100").bind(data.studentId).all();
  const checkpoints=(results.results||[]).map(r=>checkpointOutput(r,student.current_grade)).filter(Boolean);
  return reply(200,{storage:'D1',studentId:data.studentId,currentGrade:student.current_grade,checkpoints});
 }
 if(data.op==='grade'&&gKeys(data,['op','studentId','expectedGrade','newGrade'])&&gGrade(data.expectedGrade)&&gGrade(data.newGrade)){
  if(student.current_grade===data.newGrade&&data.expectedGrade===data.newGrade)return reply(200,{status:'GRADE_CONFIRMED',studentId:data.studentId,currentGrade:student.current_grade});
  if(student.current_grade!==data.expectedGrade)return reply(409,{error:'GRADE_CONFLICT'});
  const q=await db.prepare('UPDATE students SET current_grade=? WHERE student_id=? AND current_grade=?').bind(data.newGrade,data.studentId,data.expectedGrade).run();
  if(q.meta?.changes!==1)return reply(409,{error:'GRADE_CONFLICT'});
  const after=await gStudent(db,data.studentId);
  return after?.current_grade===data.newGrade?reply(200,{status:'GRADE_CONFIRMED',studentId:data.studentId,currentGrade:after.current_grade}):reply(503,{error:'UNVERIFIED'});
 }
 return reply(400,{error:'INVALID_REQUEST'});
}

export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.origin!==LHS||url.search||!['/api/eduverse-d1/progress','/api/eduverse-d1/save','/api/eduverse-d1/lesson','/api/eduverse-d1/teacher'].includes(url.pathname))return reply(404,{error:'NOT_FOUND'});
 if(req.method!=='POST')return reply(405,{error:'METHOD'});
 if(!nativeD1Enabled(env))return reply(404,{error:'NOT_ENABLED'});
 try{
  const data=await safeBody(req);
  if(!data)return reply(400,{error:'REQUEST'});
  if(url.pathname.endsWith('/save'))return await saveNativeEduverseDummy(env,data,reply);
  if(url.pathname.endsWith('/lesson'))return await generalLesson(env,data,reply,NATIVE_D1_PUBLIC_KEY);
  if(req.headers.get('Origin')!==LHS)return reply(403,{error:'ORIGIN'});
  if(url.pathname.endsWith('/teacher')){
    if(!await standardMember(req,env))return reply(401,{error:'SIGN_IN'});
    return await generalTeacher(env,data,reply);
  }
  if(Object.keys(data).length!==0)return reply(400,{error:'REQUEST'});
  if(!await standardMember(req,env))return reply(401,{error:'SIGN_IN'});
  return await readNativePluginCheckpoint(env,reply);
 }catch{return reply(503,{error:'UNAVAILABLE'});}
}};
