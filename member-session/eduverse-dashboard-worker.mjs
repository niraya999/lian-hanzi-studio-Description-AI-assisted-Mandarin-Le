import {handleEnrollment,enrollmentTeacher} from './eduverse-enrollment.mjs';
// Native D1 exams. Only the teacher route can access answer keys, scores or archive PDF.
// Student route accepts a high-entropy one-time capability code for a single participant.
const eeId=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const eeText=(v,n)=>typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=n&&!/[\u0000-\u001f<>]/.test(v);
const eeKey=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v);
const eeGrade=v=>Number.isInteger(v)&&v>=1&&v<=12;
const eeRandom=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const eeDigest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const eeCodeHash=(id,code)=>eeDigest('eduverse-exam-code-v1:'+id+':'+code);
const eeKeys=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===[...ks].sort().join(',');
const eeRows=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results||[];
const eeOne=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const eeRun=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const eeState=(e,now)=>e.closed_at!==null||e.closes_at<=now?'closed':e.opens_at>now?'scheduled':'open';
const eeDates=(a,b,now)=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&b>now&&b>a&&b-a<=90*86400000&&a>=now-86400000;
const eeEnabled=env=>env.EDUVERSE_EXAM_ENGINE==='1'&&env.EDUVERSE_D1_REAL==='1'&&typeof env.EDUVERSE_DB?.prepare==='function';
const eeError=(reply,status,error)=>reply(status,{error});
const eeResult=p=>p.result_json===null?null:JSON.parse(p.result_json);
const eeExam=(db,id)=>eeOne(db,'SELECT * FROM exams WHERE exam_id=?',id);
const eeParticipants=(db,id)=>eeRows(db,'SELECT participant_id,display_label,student_id,result_json,submitted_at FROM exam_participants WHERE exam_id=? ORDER BY participant_id',id);
const eeSafeParticipant=p=>({participantId:p.participant_id,label:p.display_label,studentId:p.student_id,submittedAt:p.submitted_at,score:eeResult(p)?.score??null});
const eeSafeExam=(e,now)=>({id:e.exam_id,title:e.title,grade:e.grade,subject:e.subject,chapterIds:JSON.parse(e.chapters_json),total:JSON.parse(e.questions_json).length,opensAt:e.opens_at,closesAt:e.closes_at,status:eeState(e,now),parentId:e.parent_id,followupMode:e.followup_mode});
const eeShuffle=a=>{const r=[...a];for(let i=r.length-1;i>0;i--){let v;const b=new Uint32Array(1),max=Math.floor(2**32/(i+1))*(i+1);do{crypto.getRandomValues(b);v=b[0];}while(v>=max);const j=v%(i+1);[r[i],r[j]]=[r[j],r[i]];}return r};
function eeQuestion(q,ids){return eeKeys(q,['chapterId','prompt','options','correct'])&&ids.includes(q.chapterId)&&eeText(q.prompt,380)&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(x=>eeText(x,120))&&new Set(q.options.map(x=>x.toLocaleLowerCase())).size===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4?{chapterId:q.chapterId,prompt:q.prompt,options:[...q.options],correct:q.correct}:null;}
async function eeScope(db,grade,subject,ids){
 if(!eeGrade(grade)||!eeText(subject,80)||!Array.isArray(ids)||ids.length<1||ids.length>25||!ids.every(eeKey)||new Set(ids).size!==ids.length)return null;
 const rows=await eeRows(db,'SELECT chapter_id,title,pool_json,source_digest FROM exam_chapters WHERE grade=? AND subject=? ORDER BY chapter_id',grade,subject);
 const map=new Map(rows.map(x=>[x.chapter_id,x]));return ids.every(id=>map.has(id))?ids.map(id=>map.get(id)):null;
}
async function eeCreate(db,d,now,reply,parent=null){
 // Publish only after an explicit reviewed true and a unique client request ID.
 if(!eeId(d.requestId)||!eeText(d.title,100)||!eeDates(d.opensAt,d.closesAt,now)||d.reviewed!==true)return eeError(reply,400,'INVALID_EXAM');
 const scope=await eeScope(db,d.grade,d.subject,d.chapterIds);
 if(!scope||!Array.isArray(d.questions)||d.questions.length<scope.length||d.questions.length>25)return eeError(reply,400,'INVALID_SCOPE');
 const qs=d.questions.map(q=>eeQuestion(q,d.chapterIds));if(qs.some(x=>!x)||new Set(qs.map(q=>q.prompt.toLocaleLowerCase())).size!==qs.length||d.chapterIds.some(id=>!qs.some(q=>q.chapterId===id)))return eeError(reply,400,'INVALID_QUESTIONS');
 if(!Array.isArray(d.participants)||d.participants.length<1||d.participants.length>30)return eeError(reply,400,'INVALID_PARTICIPANTS');
 const people=[];
 for(const p of d.participants){
  if(!eeKeys(p,['label','studentId'])||!eeText(p.label,60)||!(p.studentId===null||typeof p.studentId==='string'&&p.studentId.length<=128))return eeError(reply,400,'INVALID_PARTICIPANTS');
  if(p.studentId!==null){const student=await eeOne(db,'SELECT student_id,display_name FROM students WHERE student_id=?',p.studentId);if(!student||student.student_id==='DUMMY-D1-ACCEPTANCE'||student.display_name!==p.label)return eeError(reply,400,'INVALID_STUDENT');}
  people.push(p);
 }
 if(new Set(people.map(p=>p.label.toLocaleLowerCase())).size!==people.length||new Set(people.filter(p=>p.studentId).map(p=>p.studentId)).size!==people.filter(p=>p.studentId).length)return eeError(reply,400,'DUPLICATE_PARTICIPANT');
 const requestHash=await eeDigest(JSON.stringify({title:d.title,grade:d.grade,subject:d.subject,chapterIds:d.chapterIds,questions:qs,participants:people,opensAt:d.opensAt,closesAt:d.closesAt,parent}));
 const existing=await eeOne(db,'SELECT exam_id,request_hash FROM exams WHERE request_id=?',d.requestId);
 if(existing)return existing.request_hash===requestHash?reply(200,{storage:'D1',id:existing.exam_id,status:'ALREADY_PUBLISHED',deliveries:[],note:'Codes are shown only when created. Reissue an unsubmitted code if needed.'}):eeError(reply,409,'REQUEST_CONFLICT');
 const id=eeRandom(),deliveries=people.map(p=>({participantId:eeRandom(),label:p.label,studentId:p.studentId,code:eeRandom()}));
 const stmts=[db.prepare('INSERT INTO exams(exam_id,request_id,request_hash,title,grade,subject,chapters_json,questions_json,created_at,opens_at,closes_at,parent_id,followup_mode,parent_participant_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,d.requestId,requestHash,d.title,d.grade,d.subject,JSON.stringify(d.chapterIds),JSON.stringify(qs),now,d.opensAt,d.closesAt,parent?.id??null,parent?.mode??null,parent?.participantId??null)];
 for(const p of deliveries)stmts.push(db.prepare('INSERT INTO exam_participants(exam_id,participant_id,display_label,student_id,code_hash) VALUES(?,?,?,?,?)').bind(id,p.participantId,p.label,p.studentId,await eeCodeHash(id,p.code)));
 try{await db.batch(stmts);}catch{const row=await eeOne(db,'SELECT exam_id,request_hash FROM exams WHERE request_id=?',d.requestId);return row&&row.request_hash===requestHash?reply(200,{storage:'D1',id:row.exam_id,status:'ALREADY_PUBLISHED',deliveries:[]}):eeError(reply,409,'PUBLISH_CONFLICT');}
 const saved=await eeExam(db,id),parts=await eeParticipants(db,id);
 if(!saved||saved.request_hash!==requestHash||parts.length!==deliveries.length)return eeError(reply,503,'PUBLISH_UNVERIFIED');
 return reply(201,{storage:'D1',status:'PUBLISHED',id,title:d.title,opensAt:d.opensAt,closesAt:d.closesAt,deliveries:deliveries.map(({participantId,label,code})=>({participantId,label,code}))});
}
async function eeTeacher(env,d,reply,now=Date.now()){
 if(!eeEnabled(env))return eeError(reply,404,'EXAM_ENGINE_DISABLED');
 const db=env.EDUVERSE_DB;
 if(d.op==='engine-catalog'&&eeKeys(d,['op'])){
  const rows=await eeRows(db,'SELECT chapter_id,grade,subject,title,json_array_length(pool_json) AS pool_count FROM exam_chapters ORDER BY grade,subject,chapter_id');
  return reply(200,{storage:'D1',chapters:rows.map(r=>({id:r.chapter_id,grade:r.grade,subject:r.subject,title:r.title,available:r.pool_count}))});
 }
 if(d.op==='engine-generate'&&eeKeys(d,['op','grade','subject','chapterIds','count'])){
  const scope=await eeScope(db,d.grade,d.subject,d.chapterIds);if(!scope||!Number.isInteger(d.count)||d.count<scope.length||d.count>25)return eeError(reply,400,'INVALID_SCOPE');
  const pools=[];
  for(const r of scope){if(await eeDigest(r.pool_json)!==r.source_digest)return eeError(reply,503,'BANK_INTEGRITY');const a=JSON.parse(r.pool_json).map(q=>eeQuestion(q,[r.chapter_id]));if(a.some(x=>!x))return eeError(reply,503,'BANK_INTEGRITY');if(!a.length)return eeError(reply,400,'MATERIAL_UNAVAILABLE');pools.push(eeShuffle(a));}
  if(pools.reduce((n,p)=>n+p.length,0)<d.count)return eeError(reply,400,'INSUFFICIENT_QUESTIONS');
  const result=[],seen=new Set();while(result.length<d.count&&pools.some(p=>p.length))for(const p of pools){if(!p.length||result.length>=d.count)continue;const q=p.pop();if(seen.has(q.prompt.toLowerCase()))continue;seen.add(q.prompt.toLowerCase());const idx=eeShuffle([0,1,2,3]);result.push({...q,options:idx.map(i=>q.options[i]),correct:idx.indexOf(q.correct)});}
  if(result.length!==d.count||d.chapterIds.some(id=>!result.some(q=>q.chapterId===id)))return eeError(reply,400,'INSUFFICIENT_QUESTIONS');
  return reply(200,{storage:'D1',status:'DRAFT_REVIEW_REQUIRED',questions:eeShuffle(result)});
 }
 if(d.op==='engine-publish'&&eeKeys(d,['op','requestId','title','grade','subject','chapterIds','questions','participants','opensAt','closesAt','reviewed']))return eeCreate(db,d,now,reply);
 if(d.op==='engine-pdf-list'&&eeKeys(d,['op'])){const rows=await eeRows(db,'SELECT f.report_id,f.exam_id,f.participant_id,f.show_score,f.created_at,f.sha256,e.title,p.display_label FROM exam_pdfs f JOIN exams e ON e.exam_id=f.exam_id JOIN exam_participants p ON p.exam_id=f.exam_id AND p.participant_id=f.participant_id ORDER BY f.created_at DESC LIMIT 100');return reply(200,{storage:'D1',reports:rows.map(eePdfInfo)});}
 if(d.op==='engine-pdf-read'&&eeKeys(d,['op','reportId'])&&eeId(d.reportId))return eePdfReply(await eeOne(db,eePdfSelect+' WHERE f.report_id=?',d.reportId),reply);
 if(d.op==='engine-list'&&eeKeys(d,['op'])){
  const es=await eeRows(db,'SELECT * FROM exams ORDER BY created_at DESC,exam_id DESC LIMIT 100');
  // One participant scan, capped with fail-closed pagination threshold; avoid 100 D1 subrequests.
  const part=await eeRows(db,'SELECT exam_id,participant_id,display_label,student_id,result_json,submitted_at FROM exam_participants WHERE exam_id IN (SELECT exam_id FROM exams ORDER BY created_at DESC,exam_id DESC LIMIT 100) LIMIT 3001');
  if(part.length>3000)return eeError(reply,503,'EXAM_LIST_LIMIT');
  return reply(200,{storage:'D1',exams:es.map(e=>({...eeSafeExam(e,now),participants:part.filter(p=>p.exam_id===e.exam_id).map(eeSafeParticipant)}))});
 }
 if(!eeId(d.id))return eeError(reply,400,'INVALID_EXAM_ID');
 const exam=await eeExam(db,d.id);if(!exam)return eeError(reply,404,'EXAM_NOT_FOUND');
 if(d.op==='engine-close'&&eeKeys(d,['op','id'])){await eeRun(db,'UPDATE exams SET closed_at=COALESCE(closed_at,?) WHERE exam_id=?',now,d.id);return reply(200,{storage:'D1',status:'CLOSED'});}
 if(!eeId(d.participantId))return eeError(reply,400,'INVALID_PARTICIPANT_ID');
 const p=await eeOne(db,'SELECT * FROM exam_participants WHERE exam_id=? AND participant_id=?',d.id,d.participantId);if(!p)return eeError(reply,404,'PARTICIPANT_NOT_FOUND');
 if(d.op==='engine-reissue'&&eeKeys(d,['op','id','participantId'])){
  if(p.result_json!==null||eeState(exam,now)==='closed')return eeError(reply,409,'CODE_REISSUE_NOT_ALLOWED');const code=eeRandom();
  const r=await eeRun(db,'UPDATE exam_participants SET code_hash=? WHERE exam_id=? AND participant_id=? AND result_json IS NULL AND code_hash=? AND EXISTS(SELECT 1 FROM exams WHERE exam_id=? AND closed_at IS NULL AND closes_at>?)',await eeCodeHash(d.id,code),d.id,d.participantId,p.code_hash,d.id,now);
  return r.meta?.changes===1?reply(200,{storage:'D1',status:'CODE_REISSUED',id:d.id,participantId:d.participantId,label:p.display_label,code}):eeError(reply,409,'CODE_CONFLICT');
 }
 if(d.op==='engine-pdf'&&eeKeys(d,['op','id','participantId','showScore']))return eeArchivePdf(db,exam,p,d,now,reply);
 if(d.op==='engine-compare'&&eeKeys(d,['op','id','participantId'])){
  const result=eeResult(p);if(!result)return eeError(reply,409,'NOT_SUBMITTED');
  const qs=JSON.parse(exam.questions_json);return reply(200,{storage:'D1',exam:eeSafeExam(exam,now),participant:eeSafeParticipant(p),receipt:result.receipt,items:qs.map((q,i)=>({...q,answer:result.answers[i],isCorrect:q.correct===result.answers[i]}))});
 }
 if(d.op==='engine-followup'&&eeKeys(d,['op','id','participantId','requestId','opensAt','closesAt','mode'])){
  if(exam.parent_id||eeState(exam,now)!=='closed'||d.mode!==(p.result_json?'remedial':'makeup'))return eeError(reply,409,'FOLLOWUP_NOT_ALLOWED');
  const existing=await eeOne(db,'SELECT exam_id FROM exams WHERE parent_id=? AND parent_participant_id=?',d.id,d.participantId);
  if(existing)return reply(200,{storage:'D1',id:existing.exam_id,status:'FOLLOWUP_EXISTS',deliveries:[]});
  return eeCreate(db,{requestId:d.requestId,title:((d.mode==='remedial'?'Remedial: ':'Makeup: ')+exam.title).slice(0,100),grade:exam.grade,subject:exam.subject,chapterIds:JSON.parse(exam.chapters_json),questions:JSON.parse(exam.questions_json),participants:[{label:p.display_label,studentId:p.student_id}],opensAt:d.opensAt,closesAt:d.closesAt,reviewed:true},now,reply,{id:d.id,mode:d.mode,participantId:d.participantId});
 }
 return eeError(reply,400,'INVALID_REQUEST');
}
async function eeStudent(env,d,reply,now=Date.now()){
 if(!eeEnabled(env))return eeError(reply,404,'EXAM_ENGINE_DISABLED');
 if(!eeId(d.id)||!eeId(d.code)||!['open','submit'].includes(d.op)||!eeKeys(d,d.op==='open'?['op','id','code']:['op','id','code','answers']))return eeError(reply,401,'INVALID_CODE');
 const db=env.EDUVERSE_DB,hash=await eeCodeHash(d.id,d.code);
 // Single matching participant; neither keys nor any other participant returned.
 const p=await eeOne(db,'SELECT participant_id,display_label,result_json,submitted_at FROM exam_participants WHERE exam_id=? AND code_hash=?',d.id,hash);
 if(!p)return eeError(reply,401,'INVALID_CODE');
 const saved=eeResult(p);if(saved)return reply(200,{submitted:true,receipt:saved.receipt});
 const e=await eeExam(db,d.id);if(!e||eeState(e,now)!=='open')return eeError(reply,409,'EXAM_NOT_OPEN');
 const qs=JSON.parse(e.questions_json);
 if(d.op==='open')return reply(200,{submitted:false,title:e.title,student:p.display_label,closesAt:e.closes_at,questions:qs.map(({prompt,options})=>({prompt,options}))});
 if(!Array.isArray(d.answers)||d.answers.length!==qs.length||d.answers.some(x=>!Number.isInteger(x)||x<0||x>3))return eeError(reply,400,'ANSWER_ALL_QUESTIONS');
 const correct=qs.reduce((n,q,i)=>n+(q.correct===d.answers[i]?1:0),0),result={answers:d.answers,score:Math.round(correct*100/qs.length),receipt:eeRandom().slice(0,16).toUpperCase()};
 await eeRun(db,'UPDATE exam_participants SET result_json=?,submitted_at=? WHERE exam_id=? AND participant_id=? AND code_hash=? AND result_json IS NULL AND EXISTS(SELECT 1 FROM exams WHERE exam_id=? AND opens_at<=? AND closes_at>? AND closed_at IS NULL)',JSON.stringify(result),now,d.id,p.participant_id,hash,d.id,now,now);
 const after=await eeOne(db,'SELECT result_json FROM exam_participants WHERE exam_id=? AND participant_id=? AND code_hash=?',d.id,p.participant_id,hash);
 const verified=after?.result_json?eeResult(after):null;
 return verified?reply(200,{submitted:true,receipt:verified.receipt}):eeError(reply,409,'EXAM_NOT_OPEN');
}

// Small PDF writer, no external service. Text rendered with standard PDF fonts.
// Keep exam content private and verify archive bytes before downloading.
function eePdfText(s){
 const clean=String(s).replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–−]/g,'-').replace(/—/g,' - ').replace(/…/g,'...').replace(/×/g,'x').replace(/÷/g,'/').replace(/≤/g,'<=').replace(/≥/g,'>=').replace(/²/g,'^2').replace(/³/g,'^3').replace(/°/g,' deg').replace(/√/g,'sqrt ').replace(/ρ/g,'rho').replace(/α/g,'alpha').replace(/β/g,'beta').replace(/λ/g,'lambda').replace(/ω/g,'omega').replace(/μ/g,'micro ');
 if(!/^[\x20-\x7E\xA0-\xFF\n\r\t]*$/.test(clean))throw Error('PDF font coverage unavailable');
 return clean.replace(/[()\\]/g,m=>'\\'+m).replace(/[\xA0-\xFF]/g,m=>'\\'+m.charCodeAt(0).toString(8).padStart(3,'0')).replace(/[\r\n\t]/g,' ');
}
function eeWrap(s,max){let words=String(s).split(/\s+/),line='',out=[];for(let w of words){while(w.length>max){if(line){out.push(line);line='';}out.push(w.slice(0,max));w=w.slice(max);}if(line.length+w.length+1>max){out.push(line);line='';}line+=(line?' ':'')+w;}if(line)out.push(line);return out;}
function eeMakePdf(e,p,showScore){
 const qs=JSON.parse(e.questions_json),r=JSON.parse(p.result_json),pages=[],W=595,H=842;let cmds=[],y=780;
 const line=(s,x=42,size=11,font='F1')=>{cmds.push('BT /'+font+' '+size+' Tf 1 0 0 1 '+x+' '+y+' Tm ('+eePdfText(s)+') Tj ET');y-=size+6;};
 const rect=(x,b,w,h)=>cmds.push('0.8 w '+x+' '+b+' '+w+' '+h+' re S');
 const start=()=>{cmds=[];y=790;line(e.title,42,16,'F2');line('Grade '+e.grade+' | '+e.subject,42,11);line('Name: '+p.display_label,42,11);line('Date: '+new Date(p.submitted_at).toISOString().slice(0,10),42,11);if(pages.length===0){rect(445,705,104,64);if(showScore){const old=y;y=728;line(r.score,463,38,'F3');y=old;}else{const old=y;y=750;line('Score',453,10);y=old;}y=685;}};
 const finish=()=>{cmds.push('BT /F1 9 Tf 1 0 0 1 520 25 Tm ('+(pages.length+1)+') Tj ET');pages.push(cmds.join('\n'));};
 start();
 qs.forEach((q,i)=>{const pLines=eeWrap((i+1)+'. '+q.prompt,79),opts=q.options.map((o,j)=>eeWrap((r.answers[i]===j?'[X] ':'[ ] ')+String.fromCharCode(65+j)+'. '+o,74)),need=(pLines.length*17+opts.reduce((s,a)=>s+a.length*17,0)+16);if(y-need<55){finish();start();}pLines.forEach(l=>line(l,42,11,'F2'));opts.forEach(a=>a.forEach(l=>line(l,62,11)));y-=10;});
 finish();
 // Answer key and score calculation on a separate last page.
 cmds=[];y=790;line('Answer key and calculation',42,18,'F2');line('Teacher reference | '+e.title,42,11);line('No.   Answer   Key   Correct?',42,12,'F2');qs.forEach((q,i)=>line(String(i+1).padEnd(5)+' '+String.fromCharCode(65+r.answers[i])+'            '+String.fromCharCode(65+q.correct)+'        '+(r.answers[i]===q.correct?'Yes':'No'),42,10));const correct=qs.filter((q,i)=>q.correct===r.answers[i]).length;line('Correct answers: '+correct+' / '+qs.length,42,12,'F2');line('Score formula: correct / total x 100',42,11);if(showScore)line('Score: '+r.score,42,14,'F3');else line('Score: __________________',42,12);finish();
 const objs=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>'];
 const encoder=new TextEncoder(),kids=[];for(const page of pages){const pageId=objs.length,streamId=pageId+1;kids.push(pageId+' 0 R');objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents '+streamId+' 0 R >>');objs.push('<< /Length '+encoder.encode(page).length+' >>\nstream\n'+page+'\nendstream');}
 objs[2]='<< /Type /Pages /Kids ['+kids.join(' ')+'] /Count '+kids.length+' >>';
 let pdf='%PDF-1.4\n';const offsets=[0];for(let i=1;i<objs.length;i++){offsets.push(encoder.encode(pdf).length);pdf+=i+' 0 obj\n'+objs[i]+'\nendobj\n';}const xref=encoder.encode(pdf).length;pdf+='xref\n0 '+objs.length+'\n0000000000 65535 f \n';for(let i=1;i<offsets.length;i++)pdf+=String(offsets[i]).padStart(10,'0')+' 00000 n \n';pdf+='trailer\n<< /Size '+objs.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';return encoder.encode(pdf);
}
const eeBytesHash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const eePdfInfo=r=>({reportId:r.report_id,examId:r.exam_id,participantId:r.participant_id,showScore:Boolean(r.show_score),createdAt:r.created_at,sha256:r.sha256,filename:'Exam-'+r.report_id+'.pdf',title:r.title,label:r.display_label});
async function eePdfReply(r,reply){if(!r)return eeError(reply,404,'PDF_NOT_FOUND');const b=Uint8Array.from(atob(r.pdf_b64),c=>c.charCodeAt(0));if(new TextDecoder().decode(b.slice(0,5))!=='%PDF-'||await eeBytesHash(b)!==r.sha256)return eeError(reply,503,'PDF_INTEGRITY');return reply(200,{storage:'D1',...eePdfInfo(r),pdf:r.pdf_b64});}
const eePdfSelect='SELECT f.*,e.title,p.display_label FROM exam_pdfs f JOIN exams e ON e.exam_id=f.exam_id JOIN exam_participants p ON p.exam_id=f.exam_id AND p.participant_id=f.participant_id';
async function eeArchivePdf(db,e,p,d,now,reply){
 if(typeof d.showScore!=='boolean'||!p.result_json)return eeError(reply,400,'PDF_NOT_AVAILABLE');
 let r=await eeOne(db,eePdfSelect+' WHERE f.exam_id=? AND f.participant_id=? AND f.show_score=?',d.id,d.participantId,Number(d.showScore));if(r)return eePdfReply(r,reply);
 let bytes;try{bytes=eeMakePdf(e,p,d.showScore);}catch{return eeError(reply,400,'PDF_FONT_UNSUPPORTED');}
 const hash=await eeBytesHash(bytes),reportId=eeRandom(),base64=btoa(String.fromCharCode(...bytes));
 await eeRun(db,'INSERT INTO exam_pdfs(report_id,exam_id,participant_id,show_score,created_at,sha256,pdf_b64) VALUES(?,?,?,?,?,?,?) ON CONFLICT(exam_id,participant_id,show_score) DO NOTHING',reportId,d.id,d.participantId,Number(d.showScore),now,hash,base64);
 r=await eeOne(db,eePdfSelect+' WHERE f.exam_id=? AND f.participant_id=? AND f.show_score=?',d.id,d.participantId,Number(d.showScore));return eePdfReply(r,reply);
}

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
// Historical detail is supplemental; legacy access secrets are deliberately excluded.
const LD_ID=/^[a-f0-9]{24}$/;
const ldText=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
const ldDate=v=>Number.isSafeInteger(v)&&v>0;
const ldIndex=(v,n)=>Number.isInteger(v)&&v>=0&&v<n;
function ldRecord(r,archive){
 if(!gKeys(r,['id','title','grade','subject','chapters','questions','createdAt','opensAt','closesAt','closed','parentExamId','followUpMode','students'])||!LD_ID.test(r.id)||!ldText(r.title,500)||!grade(r.grade)||!ldText(r.subject,500)||!ldDate(r.createdAt)||!ldDate(r.opensAt)||!ldDate(r.closesAt)||r.opensAt>=r.closesAt||typeof r.closed!=='boolean'||(!r.closed&&r.closesAt>Date.now()))return false;
 const a=archive.find(x=>x.id===r.id);
 if(!a||['title','grade','subject','opensAt','closesAt','closed'].some(k=>String(a[k])!==String(r[k])))return false;
 if(!Array.isArray(r.chapters)||!r.chapters.length||r.chapters.length>100||!r.chapters.every(c=>gKeys(c,['id','grade','subject','number','title'])&&['id','grade','subject','number','title'].every(k=>ldText(c[k],500)))||new Set(r.chapters.map(c=>c.id)).size!==r.chapters.length)return false;
 if(!Array.isArray(r.questions)||!r.questions.length||r.questions.length>200||!r.questions.every(q=>gKeys(q,['chapterId','prompt','options','correct'])&&r.chapters.some(c=>c.id===q.chapterId)&&ldText(q.prompt,10000)&&Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=10&&q.options.every(o=>ldText(o,5000))&&ldIndex(q.correct,q.options.length)))return false;
 if(r.parentExamId===null?r.followUpMode!==null:!LD_ID.test(r.parentExamId)||r.parentExamId===r.id||!['remedial','makeup'].includes(r.followUpMode))return false;
 if(!Array.isArray(r.students)||r.students.length!==(a.students||[]).length)return false;
 return r.students.every((s,i)=>{
  if(!gKeys(s,['label','result'])||!ldText(s.label,500)||s.label!==a.students[i].label||Boolean(s.result)!==Boolean(a.students[i].submitted))return false;
  if(s.result===null)return a.students[i].score==null;
  const t=s.result;if(!gKeys(t,['answers','score','submittedAt','receipt'])||!ldDate(t.submittedAt)||!ldText(t.receipt,128)||!Array.isArray(t.answers)||t.answers.length!==r.questions.length||!t.answers.every((n,j)=>ldIndex(n,r.questions[j].options.length)))return false;
  return t.score===a.students[i].score&&Number.isInteger(t.score)&&t.score===Math.round(100*t.answers.filter((n,j)=>n===r.questions[j].correct).length/r.questions.length);
 });
}
async function ldRead(db,ref){
 const row=await db.prepare("SELECT value_json FROM eduverse_reference WHERE key=?").bind('exam-detail-v1').first();
 if(!row)return null;
 try{
  const d=JSON.parse(row.value_json);
  if(!gKeys(d,['schema','sourceUpdatedAt','records'])||d.schema!==1||!Number.isFinite(Date.parse(d.sourceUpdatedAt))||!Array.isArray(d.records)||d.records.length!==ref.closedRecords.length||d.records.length>100||new Set(d.records.map(r=>r.id)).size!==d.records.length||!d.records.every(r=>ldRecord(r,ref.closedRecords)))return null;
  if(!d.records.every(r=>r.parentExamId===null||d.records.some(p=>p.id===r.parentExamId&&p.parentExamId===null&&r.students.every(s=>p.students.some(t=>t.label===s.label)))))return null;
  return d;
 }catch{return null;}
}
function ldCompare(d,id,index,reply){
 const r=d.records.find(x=>x.id===id);if(!r||!ldIndex(index,r.students.length))return reply(404,{error:'DETAIL_NOT_FOUND'});
 const s=r.students[index],t=s.result,p=d.records.find(x=>x.id===r.parentExamId&&x.students.some(y=>y.label===s.label));
 const child=d.records.filter(x=>x.parentExamId===id&&x.students.some(y=>y.label===s.label));
 return reply(200,{storage:'D1',kind:'HISTORICAL_READ_ONLY',id,participantIndex:index,label:s.label,questionCount:r.questions.length,submitted:Boolean(t),score:t?.score??null,submittedAt:t?.submittedAt??null,items:t?r.questions.map((q,i)=>({chapterId:q.chapterId,prompt:q.prompt,options:q.options,answer:t.answers[i],correct:q.correct,isCorrect:t.answers[i]===q.correct})):[],parent:p?{id:p.id,title:p.title,mode:r.followUpMode}:null,followUps:child.map(x=>({id:x.id,title:x.title,mode:x.followUpMode}))});
}

async function examTeacher(env,data,reply){
 const db=env.EDUVERSE_DB;if(!gStatus(env)||env.EDUVERSE_D1_REAL!=='1')return reply(404,{error:'NOT_ENABLED'});
 const ref=await getExamReference(db);if(!ref)return reply(503,{error:'EXAM_REFERENCE_UNAVAILABLE'});
 if(data.op==='exam-list'&&gKeys(data,['op'])){
  const detail=await ldRead(db,ref);
  const reports=[];for(const r of ref.reports){
   if(!EXAM_REPORT_ID.test(r.id)||!['archive','historical'].includes(r.kind))continue;
   if(r.kind==='historical'&&!await examHistoricalProof(db,r))continue;
   reports.push(safeExamReport(r));
  }
  return reply(200,{storage:'D1',snapshotAt:ref.snapshotAt,closedRecords:ref.closedRecords.map(r=>({id:r.id,title:r.title,grade:r.grade,subject:r.subject,opensAt:r.opensAt,closesAt:r.closesAt,closed:Boolean(r.closed),detailAvailable:Boolean(detail?.records.some(x=>x.id===r.id)),students:(r.students||[]).map(s=>({label:s.label,submitted:Boolean(s.submitted),score:s.score??null}))})),reports,liveMonitor:'LEGACY'});
 }
 if(data.op==='exam-detail'&&gKeys(data,['op','id','participantIndex'])&&LD_ID.test(data.id)&&Number.isInteger(data.participantIndex)){
  const detail=await ldRead(db,ref);if(!detail)return reply(503,{error:'DETAIL_UNAVAILABLE'});return ldCompare(detail,data.id,data.participantIndex,reply);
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
async function safeBody(req,maxBytes=8192){
  if(!(req.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')||!req.body)return null;
  const reader=req.body.getReader();let size=0,text='';const dec=new TextDecoder();
  for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return null;}text+=dec.decode(value,{stream:true});}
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
 if(data?.op==='exam-list'||data?.op==='exam-pdf'||data?.op==='exam-detail')return examTeacher(env,data,reply);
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
  if(eeEnabled(env)){
   const year=Number(today.slice(0,4))-(today.slice(5,7)<'07'?1:0), start=Date.parse(year+'-07-01T00:00:00+07:00'), end=Date.parse(today+'T00:00:00+07:00')+86400000;
   const counts=await eeRows(db,'SELECT e.subject, count(*) AS total FROM exams e JOIN exam_participants p ON p.exam_id=e.exam_id WHERE p.student_id=? AND e.grade=? AND p.submitted_at>=? AND p.submitted_at<? AND p.result_json IS NOT NULL GROUP BY e.subject',data.studentId,data.studyGrade,start,end);
   for(const row of counts){const g=view.groups.find(x=>subjectLabel(x.subject)===subjectLabel(row.subject));if(g)g.examCount+=Number(row.total);}
  }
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
 if(new URL(req.url).pathname==='/api/eduverse-d1/enrollment')return handleEnrollment(req,env);
 if(['/api/eduverse-d1/hanzi','/api/eduverse-d1/hanzi-lesson'].includes(new URL(req.url).pathname))return handleHanzi(req,env);
 const url=new URL(req.url);
 if(url.origin!==LHS||url.search||!['/api/eduverse-d1/progress','/api/eduverse-d1/save','/api/eduverse-d1/lesson','/api/eduverse-d1/teacher','/api/eduverse-d1/exam-student'].includes(url.pathname))return reply(404,{error:'NOT_FOUND'});
 if(req.method!=='POST')return reply(405,{error:'METHOD'});
 if(!nativeD1Enabled(env))return reply(404,{error:'NOT_ENABLED'});
 try{
  const teacherRoute=url.pathname.endsWith('/teacher');
  if(teacherRoute){
    if(req.headers.get('Origin')!==LHS)return reply(403,{error:'ORIGIN'});
    if(!await standardMember(req,env))return reply(401,{error:'SIGN_IN'});
  }
  const data=await safeBody(req,teacherRoute?65536:8192);
  if(!data)return reply(400,{error:'REQUEST'});
  if(url.pathname.endsWith('/save'))return await saveNativeEduverseDummy(env,data,reply);
  if(url.pathname.endsWith('/lesson'))return await generalLesson(env,data,reply,NATIVE_D1_PUBLIC_KEY);
  if(req.headers.get('Origin')!==LHS)return reply(403,{error:'ORIGIN'});
  if(url.pathname.endsWith('/exam-student'))return await eeStudent(env,data,reply);
  if(teacherRoute){
    if(typeof data.op==='string'&&data.op.startsWith('enroll-'))return await enrollmentTeacher(env,data);
    if(typeof data.op==='string'&&data.op.startsWith('engine-'))return await eeTeacher(env,data,reply);
    return await generalTeacher(env,data,reply);
  }
  if(Object.keys(data).length!==0)return reply(400,{error:'REQUEST'});
  if(!await standardMember(req,env))return reply(401,{error:'SIGN_IN'});
  return await readNativePluginCheckpoint(env,reply);
 }catch{return reply(503,{error:'UNAVAILABLE'});}
}};

// Hanzi owner-only API; deliberately separate from school-grade tables.
// Generic code: no student IDs, private data or OAuth secrets.
const H_ORIGIN='https://lhs.installindonesia.org';
const H_PATH='/api/eduverse-d1/hanzi';
const hEnabled=env=>env.EDUVERSE_HANZI==='1'&&env.EDUVERSE_D1_REAL==='1'&&typeof env.EDUVERSE_DB?.prepare==='function';
const hReply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
const hErr=(status,error)=>hReply(status,{error});
const hOk=(status,data)=>hReply(status,{storage:'D1',...data});
const hLevel=v=>Number.isInteger(v)&&v>=1&&v<=5;
const hId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const hCpId=v=>typeof v==='string'&&/^hzc-[a-f0-9]{64}$/.test(v);
const hRequest=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const hKeys=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===[...keys].sort().join(',');
const hText=(v,max,min=0)=>typeof v==='string'&&v===v.trim()&&v.length>=min&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
const hDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const hStates=new Set(['NOT_STARTED','IN_PROGRESS','PAUSED','ASSESSMENT_PENDING','COMPLETED','NEEDS_REVIEW']);
const hFields=['state','unit','summary','known','review','first','corrected','next'];
const hSha=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const hOne=(db,s,...a)=>db.prepare(s).bind(...a).first();
const hRows=async(db,s,...a)=>(await db.prepare(s).bind(...a).all()).results||[];
const hRun=(db,s,...a)=>db.prepare(s).bind(...a).run();
async function hOwner(req,env){
 const matches=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-lhs-member='));
 if(matches.length!==1||!/^__Host-lhs-member=[a-f0-9]{64}$/.test(matches[0])||!env.LHS_SESSION)return false;
 const r=await env.LHS_SESSION.fetch(new Request(H_ORIGIN+'/api/member-session',{method:'POST',headers:{Origin:H_ORIGIN,'Content-Type':'application/json',Cookie:matches[0]},body:'{}'}));
 if(!r.ok)return false;
 const d=await r.json();
 return d.authenticated===true&&Number.isSafeInteger(d.expires)&&d.expires>Date.now()/1000;
}
async function hBody(req,max=32768){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body)return null;
 const reader=req.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let n=0,t='';
 try{for(;;){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();return null;}t+=dec.decode(value,{stream:true});}const d=JSON.parse(t+dec.decode());return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch{return null;}
}
function hProgress(p){
 if(!hKeys(p,hFields)||!hStates.has(p.state)||!hText(p.unit,200,1)||!hText(p.summary,4000,1)||!['known','review','next'].every(k=>hText(p[k],2000))||!['first','corrected'].every(k=>hText(p[k],500)))return null;
 return Object.fromEntries(hFields.map(k=>[k,p[k]]));
}
const hStudent=db=>id=>hOne(db,'SELECT student_id,display_name,current_level,active FROM hanzi_students WHERE student_id=? AND active=1',id);
function hStudentView(s){if(!s||!hId(s.student_id)||!hText(s.display_name,80,1)||!hLevel(s.current_level))throw Error('invalid student');return {studentId:s.student_id,displayName:s.display_name,currentLevel:s.current_level};}
function hOutput(r){
 const progress=hProgress(JSON.parse(r.progress_json));
 if(!progress||!hCpId(r.checkpoint_id)||!hId(r.student_id)||!hLevel(r.study_level)||!hDate(r.lesson_date)||!Number.isFinite(Date.parse(r.saved_at))||!['LEGACY','NATIVE'].includes(r.source_kind))throw Error('integrity');
 return {checkpointId:r.checkpoint_id,studentId:r.student_id,studyLevel:r.study_level,date:r.lesson_date,savedAt:r.saved_at,source:r.source_kind,progress};
}
const hSelect='SELECT checkpoint_id,student_id,study_level,lesson_date,saved_at,progress_json,source_kind FROM hanzi_checkpoints';
async function hProcess(env,d){
 const db=env.EDUVERSE_DB;
 if(d.op==='list'&&hKeys(d,['op'])){
  const rs=await hRows(db,'SELECT student_id,display_name,current_level,active FROM hanzi_students WHERE active=1 ORDER BY display_name,student_id LIMIT 101');
  if(rs.length>100)return hErr(503,'ROSTER_LIMIT');
  return hOk(200,{students:rs.map(hStudentView)});
 }
 if(!hId(d.studentId))return hErr(400,'INVALID_STUDENT');
 const st=await hStudent(db)(d.studentId);
 if(!st)return hErr(403,'STUDENT_NOT_AUTHORIZED');
 const sv=hStudentView(st);
 if(typeof d.op==='string'&&d.op.startsWith('exam-'))return hxProcess(env,d,sv);
 if(d.op==='overview'&&hKeys(d,['op','studentId'])){
  const counts=await hRows(db,'SELECT study_level,count(*) AS total FROM hanzi_checkpoints WHERE student_id=? GROUP BY study_level ORDER BY study_level',d.studentId);
  const pending=await hRows(db,'SELECT disposition,count(*) AS total FROM hanzi_pending_archive WHERE student_id=? GROUP BY disposition',d.studentId);
  return hOk(200,{...sv,levels:[1,2,3,4,5].map(level=>({level,count:Number(counts.find(r=>r.study_level===level)?.total||0)})),reconciled:Number(pending.find(r=>r.disposition==='ALREADY_SAVED')?.total||0),pendingReview:Number(pending.find(r=>r.disposition==='PENDING_REVIEW')?.total||0)});
 }
 if(d.op==='level'&&hKeys(d,['op','studentId','expectedLevel','newLevel'])&&hLevel(d.expectedLevel)&&hLevel(d.newLevel)){
  if(sv.currentLevel!==d.expectedLevel)return hErr(409,'LEVEL_CONFLICT');
  if(d.expectedLevel!==d.newLevel){
    const r=await hRun(db,'UPDATE hanzi_students SET current_level=? WHERE student_id=? AND active=1 AND current_level=?',d.newLevel,d.studentId,d.expectedLevel);
    if(r.meta?.changes!==1)return hErr(409,'LEVEL_CONFLICT');
  }
  const after=await hStudent(db)(d.studentId);
  if(after?.current_level!==d.newLevel)return hErr(503,'LEVEL_UNVERIFIED');
  return hOk(200,{status:'LEVEL_CONFIRMED',...hStudentView(after)});
 }
 if(d.op==='checkpoint'&&hKeys(d,['op','studentId','checkpointId'])&&hCpId(d.checkpointId)){
  const row=await hOne(db,hSelect+' WHERE student_id=? AND checkpoint_id=?',d.studentId,d.checkpointId);
  return row?hOk(200,{...sv,checkpoint:hOutput(row)}):hErr(404,'CHECKPOINT_NOT_FOUND');
 }
 if(d.op==='resume'&&hKeys(d,['op','studentId','studyLevel'])&&hLevel(d.studyLevel)){
  const row=await hOne(db,hSelect+' WHERE student_id=? AND study_level=? ORDER BY lesson_date DESC,saved_at DESC,checkpoint_id DESC LIMIT 1',d.studentId,d.studyLevel);
  return hOk(200,{...sv,studyLevel:d.studyLevel,status:row?'RESUME_CONFIRMED':'NO_CHECKPOINT',checkpoint:row?hOutput(row):null});
 }
 if(d.op==='history'&&hKeys(d,['op','studentId','studyLevel','cursor'])&&hLevel(d.studyLevel)&&(d.cursor===null||hCpId(d.cursor))){
  let rows;
  if(d.cursor===null)rows=await hRows(db,hSelect+' WHERE student_id=? AND study_level=? ORDER BY lesson_date DESC,saved_at DESC,checkpoint_id DESC LIMIT 101',d.studentId,d.studyLevel);
  else{
    const cursor=await hOne(db,hSelect+' WHERE student_id=? AND study_level=? AND checkpoint_id=?',d.studentId,d.studyLevel,d.cursor);
    if(!cursor)return hErr(400,'INVALID_CURSOR');
    rows=await hRows(db,hSelect+' WHERE student_id=? AND study_level=? AND (lesson_date,saved_at,checkpoint_id)<(?,?,?) ORDER BY lesson_date DESC,saved_at DESC,checkpoint_id DESC LIMIT 101',d.studentId,d.studyLevel,cursor.lesson_date,cursor.saved_at,cursor.checkpoint_id);
  }
  const page=rows.slice(0,100).map(hOutput);
  return hOk(200,{...sv,studyLevel:d.studyLevel,checkpoints:page,nextCursor:rows.length>100?page.at(-1).checkpointId:null});
 }
 if(d.op==='save'&&hKeys(d,['op','studentId','requestId','studyLevel','date','progress','reviewed'])&&hRequest(d.requestId)&&hLevel(d.studyLevel)&&hDate(d.date)&&d.reviewed===true){
  const p=hProgress(d.progress);if(!p)return hErr(400,'INVALID_PROGRESS');
  const payload=JSON.stringify(p),id='hzc-'+await hSha('hanzi-native-v1:'+d.studentId+':'+d.requestId);
  const now=new Date().toISOString();
  const ins=await hRun(db,"INSERT INTO hanzi_checkpoints(checkpoint_id,student_id,study_level,lesson_date,progress_json,saved_at,source_kind,source_key) VALUES(?,?,?,?,?,?,'NATIVE',?) ON CONFLICT(student_id,source_kind,source_key) DO NOTHING",id,d.studentId,d.studyLevel,d.date,payload,now,d.requestId);
  const row=await hOne(db,hSelect+' WHERE student_id=? AND checkpoint_id=? AND source_kind=\'NATIVE\'',d.studentId,id);
  if(!row)return hErr(503,'SAVE_UNVERIFIED');
  if(row.study_level!==d.studyLevel||row.lesson_date!==d.date||row.progress_json!==payload)return hErr(409,'REQUEST_CONFLICT');
  const after=await hStudent(db)(d.studentId);if(!after)return hErr(403,'STUDENT_NOT_AUTHORIZED');
  const changed=ins.meta?.changes===1;
  return hOk(changed?201:200,{...hStudentView(after),status:changed?'SAVED':'ALREADY_SAVED',checkpoint:hOutput(row)});
 }
 return hErr(400,'INVALID_REQUEST');
}

// Separate signed capability for private ChatGPT Hanzi plugin; owner teacher cookie route remains unchanged.
const H_PLUGIN_PATH='/api/eduverse-d1/hanzi-lesson';
const H_PLUGIN_DOMAIN='lhs.eduverse.hanzi.v1';
const H_WINDOW=120000;
const hPluginEnabled=env=>hEnabled(env)&&env.EDUVERSE_HANZI_PLUGIN==='1'&&typeof env.EDUVERSE_HANZI_PLUGIN_PUBLIC_KEY==='string'&&env.EDUVERSE_HANZI_PLUGIN_PUBLIC_KEY.length<300;
async function hVerifyPlugin(env,d,now){
 if(!hKeys(d,['timestamp','nonce','payload','signature'])||!Number.isSafeInteger(d.timestamp)||Math.abs(now-d.timestamp)>H_WINDOW||!hRequest(d.nonce)||typeof d.payload!=='string'||d.payload.length>16000||typeof d.signature!=='string'||!/^[A-Za-z0-9+/]{86}==$/.test(d.signature))return null;
 try{
  const raw=Uint8Array.from(atob(env.EDUVERSE_HANZI_PLUGIN_PUBLIC_KEY),c=>c.charCodeAt(0));
  const k=await crypto.subtle.importKey('spki',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const signed=new TextEncoder().encode(H_PLUGIN_DOMAIN+'|'+d.timestamp+'|'+d.nonce+'|'+d.payload);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},k,Uint8Array.from(atob(d.signature),c=>c.charCodeAt(0)),signed))return null;
  const p=JSON.parse(d.payload);
  return p&&typeof p==='object'&&!Array.isArray(p)?p:null;
 }catch{return null;}
}
async function hPlugin(req,env){
 if(!hPluginEnabled(env))return hErr(404,'NOT_ENABLED');
 const now=Date.now(),d=await hBody(req,65536),p=await hVerifyPlugin(env,d,now);
 if(!p)return hErr(401,'UNAUTHORIZED');
 // Explicit Hanzi subject and valid HSK-level required. This route cannot change official level.
 if(p.subject!=='HANZI'||!hId(p.studentId)||!hLevel(p.studyLevel))return hErr(400,'INVALID_SCOPE');
 let op,expectedId=null;
 if(p.op==='save'&&hKeys(p,['op','studentId','studyLevel','subject','checkpointId','date','progress','confirmation'])&&hId(p.checkpointId)&&p.confirmation==='Simpan'&&hDate(p.date)&&hProgress(p.progress)){
  const requestId=(await hSha('hanzi-plugin-save-v1:'+p.studentId+':'+p.checkpointId)).slice(0,32);
  expectedId='hzc-'+await hSha('hanzi-native-v1:'+p.studentId+':'+requestId);
  op={op:'save',studentId:p.studentId,studyLevel:p.studyLevel,date:p.date,requestId,progress:p.progress,reviewed:true};
 }else if(p.op==='resume'&&hKeys(p,['op','studentId','studyLevel','subject'])){
  op={op:'resume',studentId:p.studentId,studyLevel:p.studyLevel};
 }else return hErr(400,'INVALID_REQUEST');
 // One-time nonce consumed atomically; a legitimate retry generates a new nonce but reuses checkpointId.
 // Expired nonces can be removed only after their signed timestamp is no longer valid.
 const db=env.EDUVERSE_DB;
 await hRun(db,'DELETE FROM hanzi_plugin_nonces WHERE expires_at<?',now);
 const consumed=await hRun(db,'INSERT INTO hanzi_plugin_nonces(nonce,expires_at) VALUES(?,?) ON CONFLICT(nonce) DO NOTHING',d.nonce,d.timestamp+H_WINDOW);
 if(consumed.meta?.changes!==1)return hErr(409,'REPLAY');
 const r=await hProcess(env,op),result=await r.json();
 if(!r.ok)return hErr(r.status,result.error||'UNAVAILABLE');
 if(!hLevel(result.currentLevel)||result.studentId!==p.studentId)return hErr(503,'UNVERIFIED');
 if(p.op==='save'){
  if(!['SAVED','ALREADY_SAVED'].includes(result.status)||result.checkpoint?.checkpointId!==expectedId||result.checkpoint?.studyLevel!==p.studyLevel)return hErr(503,'UNVERIFIED');
  return hOk(200,{status:'SAVED_CONFIRMED',studentId:p.studentId,subject:'HANZI',studyLevel:p.studyLevel,currentLevel:result.currentLevel,checkpoint:result.checkpoint});
 }
 if(!(result.status==='NO_CHECKPOINT'&&result.checkpoint===null||result.status==='RESUME_CONFIRMED'&&result.checkpoint?.studyLevel===p.studyLevel))return hErr(503,'UNVERIFIED');
 return hOk(200,{status:result.status,studentId:p.studentId,subject:'HANZI',studyLevel:p.studyLevel,currentLevel:result.currentLevel,checkpoint:result.checkpoint});
}


export async function handleHanzi(req,env){
 const url=new URL(req.url);
 if(url.origin!==H_ORIGIN||![H_PATH,H_PLUGIN_PATH].includes(url.pathname)||url.search)return hErr(404,'NOT_FOUND');
 if(req.method!=='POST')return hErr(405,'METHOD');
 if(url.pathname===H_PLUGIN_PATH){try{return await hPlugin(req,env);}catch{return hErr(503,'UNAVAILABLE');}}
 if(!hEnabled(env))return hErr(404,'NOT_ENABLED');
 if(req.headers.get('Origin')!==H_ORIGIN)return hErr(403,'ORIGIN');
 try{if(!await hOwner(req,env))return hErr(401,'SIGN_IN');const d=await hBody(req);return d?await hProcess(env,d):hErr(400,'REQUEST');}
 catch{return hErr(503,'UNAVAILABLE');}
}



// Hanzi diagnostic mock exam v1, independent of school exams and ordinary study checkpoints.
// Only owner-cookie route hProcess can dispatch this module; signed progress plugin cannot.
const HX_SKILLS=['vocabulary','reading','listening'];
const hxMode=v=>v==='all'||HX_SKILLS.includes(v);
const hxScope=mode=>mode==='all'?HX_SKILLS:[mode];
const hxAttemptId=v=>typeof v==='string'&&/^hxe-[a-f0-9]{64}$/.test(v);
const hxSelect='SELECT attempt_id,student_id,request_id,level,mode,status,started_at,updated_at,submitted_at,revision,questions_json,answers_json,result_json FROM hanzi_exam_attempts';
const hxGet=(db,student,id)=>hOne(db,hxSelect+' WHERE student_id=? AND attempt_id=?',student,id);
function hxShuffled(items){
 const a=[...items];
 for(let i=a.length-1;i>0;i--){const n=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[n]]=[a[n],a[i]];}
 return a;
}
function hxQuestion(r){
 if(!r||!hId(r.question_id)||!hLevel(r.level)||!HX_SKILLS.includes(r.skill))throw Error('BANK_INTEGRITY');
 const p=JSON.parse(r.question_json);
 if(!hKeys(p,r.skill==='listening'?['stem','options','correct','speech']:['stem','options','correct'])||!hText(p.stem,700,1)||!Array.isArray(p.options)||p.options.length!==4||!p.options.every(x=>hText(x,300,1))||new Set(p.options).size!==4||!Number.isInteger(p.correct)||p.correct<0||p.correct>3||(r.skill==='listening'&&!hText(p.speech,1200,1)))throw Error('BANK_INTEGRITY');
 const shuffled=hxShuffled(p.options.map((x,i)=>({x,correct:i===p.correct})));
 return {id:r.question_id,skill:r.skill,stem:p.stem,options:shuffled.map(x=>x.x),correct:shuffled.findIndex(x=>x.correct),...(r.skill==='listening'?{speech:p.speech}:{})};
}
function hxScore(qs,ans){
 const skills={};
 for(let i=0;i<qs.length;i++){
  const skill=qs[i].skill,x=skills[skill]??={correct:0,total:0};x.total++;if(ans[i]===qs[i].correct)x.correct++;
 }
 for(const x of Object.values(skills))x.percent=Math.round(x.correct*100/x.total);
 const correct=qs.reduce((n,q,i)=>n+(ans[i]===q.correct?1:0),0);
 return {correct,total:qs.length,percent:Math.round(correct*100/qs.length),skills};
}
function hxParse(r){
 const qs=JSON.parse(r.questions_json),answers=JSON.parse(r.answers_json);
 if(!Array.isArray(qs)||qs.length!==(r.mode==='all'?12:4)||!Array.isArray(answers)||answers.length!==qs.length||!answers.every(x=>x===null||Number.isInteger(x)&&x>=0&&x<=3)||!hxMode(r.mode)||!hLevel(r.level)||!Number.isInteger(r.revision)||!hxAttemptId(r.attempt_id)||!['IN_PROGRESS','SUBMITTED'].includes(r.status)||!qs.every(q=>hId(q.id)&&HX_SKILLS.includes(q.skill)&&typeof q.stem==='string'&&Array.isArray(q.options)&&q.options.length===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<=3)||new Set(qs.map(q=>q.id)).size!==qs.length)throw Error('ATTEMPT_INTEGRITY');
 const submitted=r.status==='SUBMITTED';
 if(submitted&&(answers.some(x=>x===null)||!r.result_json||JSON.stringify(hxScore(qs,answers))!==r.result_json))throw Error('SCORE_INTEGRITY');
 return {qs,answers,submitted,result:submitted?hxScore(qs,answers):null};
}
function hxSummary(r){
 const {qs,answers,result}=hxParse(r);
 return {id:r.attempt_id,level:r.level,mode:r.mode,status:r.status,startedAt:r.started_at,updatedAt:r.updated_at,submittedAt:r.submitted_at,n:qs.length,answered:answers.filter(a=>a!==null).length,result};
}
function hxView(r){
 const {qs,answers,submitted,result}=hxParse(r);
 return {...hxSummary(r),revision:r.revision,answers,result,questions:qs.map(q=>({id:q.id,skill:q.skill,stem:q.stem,options:q.options,...(q.skill==='listening'?{speech:q.speech}:{}),...(submitted?{correct:q.correct}:{})}))};
}
async function hxProcess(env,d,sv){
 if(env.EDUVERSE_HANZI_EXAM!=='1')return hErr(404,'NOT_ENABLED');
 const db=env.EDUVERSE_DB,student=sv.studentId;
 const answer=(r,status=200)=>hOk(status,{...sv,attempt:hxView(r)});
 if(d.op==='exam-catalog'&&hKeys(d,['op','studentId'])){
  const counts=await hRows(db,'SELECT level,skill,count(*) AS total FROM hanzi_exam_questions WHERE active=1 GROUP BY level,skill');
  return hOk(200,{...sv,kind:'HSK_DIAGNOSTIC_V1',counts:[1,2,3,4,5].map(level=>({level,skills:Object.fromEntries(HX_SKILLS.map(skill=>[skill,Number(counts.find(r=>r.level===level&&r.skill===skill)?.total||0)]))})),questionsPerSkill:4});
 }
 if(d.op==='exam-list'&&hKeys(d,['op','studentId','cursor'])&&(d.cursor===null||hxAttemptId(d.cursor))){
  let rows;
  if(d.cursor===null)rows=await hRows(db,hxSelect+' WHERE student_id=? ORDER BY started_at DESC,attempt_id DESC LIMIT 51',student);
  else{const c=await hxGet(db,student,d.cursor);if(!c)return hErr(400,'INVALID_CURSOR');rows=await hRows(db,hxSelect+' WHERE student_id=? AND (started_at,attempt_id)<(?,?) ORDER BY started_at DESC,attempt_id DESC LIMIT 51',student,c.started_at,c.attempt_id);}
  const page=rows.slice(0,50);return hOk(200,{...sv,attempts:page.map(hxSummary),nextCursor:rows.length>50?page.at(-1).attempt_id:null});
 }
 if(d.op==='exam-start'&&hKeys(d,['op','studentId','level','mode','requestId'])&&hLevel(d.level)&&hxMode(d.mode)&&hRequest(d.requestId)){
  const id='hxe-'+await hSha('hanzi-exam-v1:'+student+':'+d.requestId);
  let row=await hxGet(db,student,id);
  if(row){if(row.level!==d.level||row.mode!==d.mode)return hErr(409,'REQUEST_CONFLICT');return answer(row);}
  const qs=[];
  for(const skill of hxScope(d.mode)){
   const pool=await hRows(db,'SELECT question_id,level,skill,question_json FROM hanzi_exam_questions WHERE level=? AND skill=? AND active=1 ORDER BY question_id LIMIT 1001',d.level,skill);
   if(pool.length<4||pool.length>1000)return hErr(503,'MATERIAL_UNAVAILABLE');
   qs.push(...hxShuffled(pool).slice(0,4).map(hxQuestion));
  }
  const now=new Date().toISOString();
  const ins=await hRun(db,"INSERT INTO hanzi_exam_attempts(attempt_id,student_id,request_id,level,mode,status,started_at,updated_at,revision,questions_json,answers_json) VALUES(?,?,?,?,?,'IN_PROGRESS',?,?,0,?,?) ON CONFLICT(student_id,request_id) DO NOTHING",id,student,d.requestId,d.level,d.mode,now,now,JSON.stringify(qs),JSON.stringify(qs.map(()=>null)));
  row=await hxGet(db,student,id);if(!row||row.level!==d.level||row.mode!==d.mode)return hErr(409,'REQUEST_CONFLICT');
  return answer(row,ins.meta?.changes===1?201:200);
 }
 if(d.op==='exam-detail'&&hKeys(d,['op','studentId','attemptId'])&&hxAttemptId(d.attemptId)){
  const row=await hxGet(db,student,d.attemptId);return row?answer(row):hErr(404,'EXAM_NOT_FOUND');
 }
 if(d.op==='exam-answer'&&hKeys(d,['op','studentId','attemptId','revision','questionId','choice'])&&hxAttemptId(d.attemptId)&&Number.isInteger(d.revision)&&d.revision>=0&&hId(d.questionId)&&Number.isInteger(d.choice)&&d.choice>=0&&d.choice<4){
  const row=await hxGet(db,student,d.attemptId);if(!row)return hErr(404,'EXAM_NOT_FOUND');
  const {qs,answers,submitted}=hxParse(row);if(submitted)return hErr(409,'ALREADY_SUBMITTED');
  const i=qs.findIndex(q=>q.id===d.questionId);if(i<0)return hErr(400,'INVALID_QUESTION');
  // Safe identical retry; other stale browser tabs cannot replace a saved answer.
  if(row.revision!==d.revision){if(answers[i]===d.choice)return answer(row);return hErr(409,'REVISION_CONFLICT');}
  if(answers[i]===d.choice)return answer(row);
  answers[i]=d.choice;
  const upd=await hRun(db,"UPDATE hanzi_exam_attempts SET answers_json=?,updated_at=?,revision=revision+1 WHERE student_id=? AND attempt_id=? AND revision=? AND status='IN_PROGRESS'",JSON.stringify(answers),new Date().toISOString(),student,row.attempt_id,row.revision);
  if(upd.meta?.changes!==1)return hErr(409,'REVISION_CONFLICT');
  const after=await hxGet(db,student,row.attempt_id);if(!after||after.revision!==row.revision+1||after.answers_json!==JSON.stringify(answers))return hErr(503,'ANSWER_UNVERIFIED');
  return answer(after);
 }
 if(d.op==='exam-submit'&&hKeys(d,['op','studentId','attemptId','revision','submit'])&&hxAttemptId(d.attemptId)&&Number.isInteger(d.revision)&&d.revision>=0&&d.submit===true){
  const row=await hxGet(db,student,d.attemptId);if(!row)return hErr(404,'EXAM_NOT_FOUND');
  const {qs,answers,submitted}=hxParse(row);
  if(submitted)return answer(row);
  if(row.revision!==d.revision)return hErr(409,'REVISION_CONFLICT');
  if(answers.some(a=>a===null))return hErr(400,'INCOMPLETE');
  const result=JSON.stringify(hxScore(qs,answers)),now=new Date().toISOString();
  const upd=await hRun(db,"UPDATE hanzi_exam_attempts SET status='SUBMITTED',result_json=?,submitted_at=?,updated_at=?,revision=revision+1 WHERE student_id=? AND attempt_id=? AND revision=? AND status='IN_PROGRESS'",result,now,now,student,row.attempt_id,row.revision);
  if(upd.meta?.changes!==1){const after=await hxGet(db,student,row.attempt_id);return after?.status==='SUBMITTED'&&after.result_json===result?answer(after):hErr(409,'REVISION_CONFLICT');}
  const after=await hxGet(db,student,row.attempt_id);if(!after||after.status!=='SUBMITTED'||after.result_json!==result)return hErr(503,'SUBMISSION_UNVERIFIED');
  return answer(after);
 }
 return hErr(400,'INVALID_EXAM_REQUEST');
}
