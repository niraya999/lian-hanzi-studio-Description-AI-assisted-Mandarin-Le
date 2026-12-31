// Separate student enrollment boundary. Existing owner sessions are never treated as student sessions.
const ORIGIN='https://lhs.installindonesia.org', PATH='/api/eduverse-d1/enrollment';
const S='__Host-lhs-eduverse-student', C='__Host-lhs-eduverse-challenge';
const HEX=/^[a-f0-9]{64}$/;
const grade=n=>Number.isInteger(n)&&n>=1&&n<=12;
const nameOk=n=>typeof n==='string'&&n===n.trim()&&n.length>=1&&n.length<=80&&/^[\p{L}\p{M}\p{N} .'-]+$/u.test(n);
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const cookie=(req,n)=>{const a=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(n+'='));const v=a.length===1?a[0].slice(n.length+1):'';return HEX.test(v)?v:'';};
const setCookie=(n,v,ttl)=>n+'='+v+'; Path=/; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Lax';
function result(status,data,cookies=[]){const h=new Headers({'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Content-Type':'application/json'});for(const c of cookies)h.append('Set-Cookie',c);return new Response(JSON.stringify(data),{status,headers:h});}
const enabled=env=>env.EDUVERSE_ENROLLMENT==='1'&&env.EDUVERSE_D1_REAL==='1'&&!!env.EDUVERSE_DB&&/^[a-zA-Z0-9-]+\.apps\.googleusercontent\.com$/.test(env.EDUVERSE_STUDENT_GOOGLE_CLIENT_ID||'');
async function body(req){if(!(req.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json')||!req.body)return null;const reader=req.body.getReader();const decoder=new TextDecoder();let n=0,s='';for(;;){const {done,value}=await reader.read();if(done)break;if((n+=value.byteLength)>8192){await reader.cancel();return null;}s+=decoder.decode(value,{stream:true});}try{const d=JSON.parse(s+decoder.decode());return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch{return null;}}
const keys=(d,k)=>d&&Object.keys(d).sort().join(',')===k.slice().sort().join(',');
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),x=>x.charCodeAt(0));
const json=s=>JSON.parse(new TextDecoder().decode(b64(s)));
export async function verifyStudentGoogle(token,audience,nonce,now=Date.now()/1000,googleFetch=fetch){
 if(typeof token!=='string'||token.length>7000||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))return null;
 try{
 const [h,p,s]=token.split('.'), header=json(h), claims=json(p);
 if(header.alg!=='RS256'||typeof header.kid!=='string'||!['https://accounts.google.com','accounts.google.com'].includes(claims.iss)||claims.aud!==audience||(claims.azp&&claims.azp!==audience)||claims.nonce!==nonce||!HEX.test(nonce)||!Number.isFinite(claims.exp)||claims.exp<=now||!Number.isFinite(claims.iat)||claims.iat>now+30||claims.iat<now-600||!/^\d{1,30}$/.test(claims.sub||'')||claims.email_verified!==true||typeof claims.email!=='string'||claims.email.length>254||!/^\S+@\S+\.\S+$/.test(claims.email))return null;
 const rsp=await googleFetch('https://www.googleapis.com/oauth2/v3/certs',{redirect:'error',signal:AbortSignal.timeout(8000)});if(!rsp.ok)return null;
 const jwk=(await rsp.json()).keys?.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
 if(!jwk)return null;
 const k=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',k,b64(s),new TextEncoder().encode(h+'.'+p)))return null;
 return {sub:claims.sub,email:claims.email.toLowerCase()};
 }catch{return null;}
}
const own=async(db,req,now)=>{const sid=cookie(req,S);if(!sid)return null;return db.prepare('SELECT subject,email FROM eduverse_student_sessions WHERE digest=? AND expires>?').bind(await hash(sid),now).first();};
const record=(db,subject)=>db.prepare('SELECT e.request_id,e.display_name,e.requested_grade,e.status,e.student_id,s.current_grade FROM eduverse_enrollment e LEFT JOIN students s ON e.student_id=s.student_id WHERE e.subject=?').bind(subject).first();
const safeProfile=r=>r?{requestId:r.request_id,displayName:r.display_name,requestedGrade:r.requested_grade,status:r.status,...(r.status==='APPROVED'?{studentId:r.student_id,currentGrade:r.current_grade}:{})}:{status:'NOT_REGISTERED'};
export function instructions(r){
 if(!r||r.status!=='APPROVED'||!/^EDU-[a-f0-9]{32}$/.test(r.student_id)||!grade(r.current_grade))return null;
 return `LIAN EDUVERSE — Student Project Instructions
Derived from verified MASTER INSTRUCTIONS v3.0 D1 (22 December 2026); student-specific enrollment template.

APPROVED ENROLLMENT
Student ID: ${r.student_id}
Official Current Grade: ${r.current_grade} (teacher-controlled; check LHS for updates).
Only the approved learner above is in scope. A copied ID, this text, or a shared ChatGPT email is not authentication. Require a valid, genuinely student-scoped session/permission bound to the same stable Student_ID for all persistence. Missing, PENDING, expired or mismatched identity means NO WRITE; learning may continue without persistence. Never enroll automatically, change the official grade, settings or permissions, disclose other learners, request secrets, or collect unnecessary child data or raw transcripts.

LEARNING & ROUTING
Priorities: child safety > verified curriculum > correct teacher routing > authorized persistence > truthful status. Use age-appropriate Bahasa Indonesia. One active teacher/session.
Advisor verifies learner, study grade, subject, teacher and route. Teacher teaches and assesses. Recorder calls genuinely authorized Save/Resume and verifies results; these are roles, not separate agents.
Study grade can be any 1–12, independent of Current Grade. SD 1–6; SMP 7–9; SMA 10–12. Phases: A 1–2, B 3–4, C 5–6, D 7–9, E 10, F 11–12.
Initial teachers: Kak Lian Xin — Bahasa Indonesia/Bahasa Inggris; Kak Lian Yue — Matematika/Pendidikan Pancasila; Kak Lian Meng (MengEr) — IPAS/PJOK (scientific and safe, never Bu Guru); Kak Lian Zhou (蓮舟) — PAK (assess understanding, never beliefs; never Pak Guru). Other subjects require approval; PAI inactive, never substitute PAK.
Route grade → phase → subject → verified CP → unit → lesson → assessment. Inspect authoritative sources before claiming Indonesian curriculum alignment: official regulation/CP > official guidance > books > verified Classroom > AI adaptation. Inspect KOSP/ATP before related claims. Label source OFFICIAL, CLASSROOM, AI-ADAPTED or UNVERIFIED; if official alignment is not verified, use AI-ADAPTED. Never invent curriculum, citations, evidence, answers, scores or completion.

Commands: Mulai sekolah, Pilih kelas, Lanjutkan pelajaran, Latihan soal, Lihat progres, Jeda belajar, Selesai belajar, Simpan.
Explain, ask one question at a time, wait for the learner's answer, give feedback, hints and retry, then summarize actual evidence. States: NOT_STARTED, IN_PROGRESS, PAUSED, ASSESSMENT_PENDING, COMPLETED, NEEDS_REVIEW. COMPLETED requires evidence, never model-generated answers. PAUSED is saveable; Jeda belajar alone summarizes and waits, not a Save trigger. No background listener.

SAVE / RESUME
Storage is Cloudflare D1; no Sheets or demo writes. The existing private Lian Eduverse Save plugin is owner-gated and NOT proven to authenticate this learner. Copying instructions does not install or authorize it; never call an owner-only plugin using a student ID as authentication.
Only if a genuinely installed authorized student-scoped connector verifies the bound learner and permissions: on explicit Simpan, save once with confirmation='Simpan' (no second routine consent). Inputs: stable studentId, checkpointId, studyGrade 1–12, subject, progress; progress has sessionId, lessonTitle, status, teacher, summary; optional lessonId, curriculumSource, evidence, answered, correct, resumeQuestion. Use factual evidence only, no unnecessary PII or raw transcripts. If result uncertain, read back first; any retry must retain identical checkpointId and body. Claim SAVED_CONFIRMED only on matching confirmed tool output. Do not claim success from a draft, tool call alone or ambiguous response. NO_CHECKPOINT does not prove no prior learning; resume next unanswered when known, retain source dates for migrated history, never invent missing history.
Until a student-scoped connector is verified, use manual fallback ONLY: on Simpan produce an explicitly UNSAVED JSON draft with only schema,studyGrade,subject,lessonTitle,summary,nextStep, using schema eduverse-manual-v1, study grade 1–12 and short plain text without private details. Student reviews and pastes into their signed-in LHS registration page, where DRAFT_SAVED confirms private D1 draft persistence only, not an official checkpoint, exam result or grade change. For manual resume, student copies their own saved draft from LHS into this chat; do not claim automatic resume.

PRINT / ASSESSMENT
Print A4 with Nama/Tanggal, exact teacher questions/options/order, no answers or feedback, no Eduverse branding; separate key only if asked. Score example 9/10=90 only for a verified full assessment, otherwise BELUM DAPAT DIHITUNG. Never invent answers, scores or completion.
`;
}
export async function handleEnrollment(req,env,{verify=verifyStudentGoogle,now=Math.floor(Date.now()/1000)}={}){
 const u=new URL(req.url);if(u.origin!==ORIGIN||u.pathname!==PATH||u.search)return result(404,{error:'NOT_FOUND'});
 if(!enabled(env))return result(404,{error:'NOT_ENABLED'});
 if(req.method!=='POST')return result(405,{error:'METHOD'});
 if(req.headers.get('Origin')!==ORIGIN)return result(403,{error:'ORIGIN'});
 try{
 const d=await body(req);if(!d)return result(400,{error:'REQUEST'});
 const db=env.EDUVERSE_DB;
 if(d.op==='challenge'&&keys(d,['op'])){
 const nonce=random();await db.batch([db.prepare('DELETE FROM eduverse_student_challenges WHERE expires<=?').bind(now),db.prepare('INSERT INTO eduverse_student_challenges(digest,expires) VALUES(?,?)').bind(await hash(nonce),now+300)]);
 return result(200,{nonce,clientId:env.EDUVERSE_STUDENT_GOOGLE_CLIENT_ID},[setCookie(C,nonce,300)]);
 }
 if(d.op==='login'&&keys(d,['op','credential'])){
 const nonce=cookie(req,C);if(!nonce)return result(401,{error:'SIGN_IN'});
 const id=await verify(d.credential,env.EDUVERSE_STUDENT_GOOGLE_CLIENT_ID,nonce,now);if(!id)return result(401,{error:'SIGN_IN'});
 const used=await db.prepare('DELETE FROM eduverse_student_challenges WHERE digest=? AND expires>? RETURNING digest').bind(await hash(nonce),now).first();if(!used)return result(401,{error:'SIGN_IN'});
 const sid=random(), old=cookie(req,S);const stm=[db.prepare('DELETE FROM eduverse_student_sessions WHERE expires<=?').bind(now)];
 if(old)stm.push(db.prepare('DELETE FROM eduverse_student_sessions WHERE digest=?').bind(await hash(old)));
 stm.push(db.prepare('INSERT INTO eduverse_student_sessions(digest,subject,email,expires) VALUES(?,?,?,?)').bind(await hash(sid),id.sub,id.email,now+86400));await db.batch(stm);
 return result(200,{profile:safeProfile(await record(db,id.sub))},[setCookie(S,sid,86400),setCookie(C,'',0)]);
 }
 const student=await own(db,req,now);if(!student)return result(401,{error:'SIGN_IN'});
 if(d.op==='logout'&&keys(d,['op'])){await db.prepare('DELETE FROM eduverse_student_sessions WHERE digest=?').bind(await hash(cookie(req,S))).run();return result(200,{status:'SIGNED_OUT'},[setCookie(S,'',0),setCookie(C,'',0)]);}
 if(d.op==='status'&&keys(d,['op']))return result(200,{profile:safeProfile(await record(db,student.subject))});
 if(d.op==='register'&&keys(d,['op','displayName','requestedGrade'])&&nameOk(d.displayName)&&grade(d.requestedGrade)){
 const rid=random().slice(0,32),sid='EDU-'+random().slice(0,32);
 await db.prepare("INSERT INTO eduverse_enrollment(request_id,subject,email,display_name,requested_grade,status,student_id,created_at) VALUES(?,?,?,?,?,'PENDING',?,?) ON CONFLICT(subject) DO NOTHING").bind(rid,student.subject,student.email,d.displayName,d.requestedGrade,sid,now).run();
 return result(200,{profile:safeProfile(await record(db,student.subject))});
 }
 if(['draft-save','draft-resume'].includes(d.op)){
 const r=await record(db,student.subject);if(!r||r.status!=='APPROVED'||!grade(r.current_grade))return result(403,{error:'APPROVAL_REQUIRED'});
 const clean=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f<>]/.test(v);
 if(d.op==='draft-save'&&keys(d,['op','draft'])&&keys(d.draft,['schema','studyGrade','subject','lessonTitle','summary','nextStep'])){
  const {schema,studyGrade,subject,lessonTitle,summary,nextStep}=d.draft;
  if(schema!=='eduverse-manual-v1'||!grade(studyGrade)||!clean(subject,80)||!clean(lessonTitle,250)||!clean(summary,1600)||!clean(nextStep,500))return result(400,{error:'INVALID_DRAFT'});
  const raw=JSON.stringify({schema,studyGrade,subject,lessonTitle,summary,nextStep}), digest=await hash(raw);
  await db.prepare('INSERT INTO eduverse_student_drafts(student_id,digest,study_grade,subject,draft_json,saved_at) VALUES(?,?,?,?,?,?) ON CONFLICT(student_id,digest) DO NOTHING').bind(r.student_id,digest,studyGrade,subject,raw,now).run();
  const row=await db.prepare('SELECT draft_json,saved_at FROM eduverse_student_drafts WHERE student_id=? AND digest=?').bind(r.student_id,digest).first();
  return row?.draft_json===raw?result(200,{status:'DRAFT_SAVED',storage:'D1',officialCheckpoint:false,draftId:digest,savedAt:row.saved_at}):result(503,{error:'UNVERIFIED'});
 }
 if(d.op==='draft-resume'&&keys(d,['op','studyGrade','subject'])&&grade(d.studyGrade)&&clean(d.subject,80)){
  const row=await db.prepare('SELECT draft_json,saved_at,digest FROM eduverse_student_drafts WHERE student_id=? AND study_grade=? AND subject=? COLLATE NOCASE ORDER BY saved_at DESC,rowid DESC LIMIT 1').bind(r.student_id,d.studyGrade,d.subject).first();
  return result(200,{status:row?'DRAFT_FOUND':'NO_DRAFT',storage:'D1',officialCheckpoint:false,...(row?{draft:JSON.parse(row.draft_json),savedAt:row.saved_at,draftId:row.digest}:{})});
 }
 return result(400,{error:'INVALID_DRAFT'});
 }
 if(d.op==='instructions'&&keys(d,['op'])){const copy=instructions(await record(db,student.subject));return copy?result(200,{instructions:copy,saveConnector:'NOT_CONNECTED'}):result(403,{error:'APPROVAL_REQUIRED'});}
 return result(400,{error:'REQUEST'});
 }catch{return result(503,{error:'UNAVAILABLE'});}
}
// Called exclusively AFTER the existing owner-only standardMember and Origin checks.
export async function enrollmentTeacher(env,d,now=Math.floor(Date.now()/1000)){
 if(!enabled(env))return result(404,{error:'NOT_ENABLED'});
 const db=env.EDUVERSE_DB;
 if(d.op==='enroll-list'&&keys(d,['op'])){
 const q=await db.prepare("SELECT request_id,email,display_name,requested_grade,created_at FROM eduverse_enrollment WHERE status='PENDING' ORDER BY created_at LIMIT 100").all();
 return result(200,{pending:q.results||[]});
 }
 if(d.op==='enroll-approve'&&keys(d,['op','requestId'])&&/^[a-f0-9]{32}$/.test(d.requestId)){
 // D1 batch is atomic. Only the reserved ID of a PENDING request is inserted.
 const q=await db.batch([db.prepare("INSERT INTO students(student_id,display_name,current_grade) SELECT student_id,display_name,requested_grade FROM eduverse_enrollment WHERE request_id=? AND status='PENDING'").bind(d.requestId),db.prepare("UPDATE eduverse_enrollment SET status='APPROVED',decided_at=? WHERE request_id=? AND status='PENDING'").bind(now,d.requestId)]);
 return q.every(x=>x.meta?.changes===1)?result(200,{status:'APPROVED'}):result(409,{error:'ALREADY_DECIDED'});
 }
 if(d.op==='enroll-reject'&&keys(d,['op','requestId'])&&/^[a-f0-9]{32}$/.test(d.requestId)){
 const q=await db.prepare("UPDATE eduverse_enrollment SET status='REJECTED',decided_at=? WHERE request_id=? AND status='PENDING'").bind(now,d.requestId).run();return q.meta?.changes===1?result(200,{status:'REJECTED'}):result(409,{error:'ALREADY_DECIDED'});
 }
 return result(400,{error:'REQUEST'});
}
