const $=id=>document.getElementById(id);
const root='/api/eduverse-d1/teacher';
const qa=new URLSearchParams(location.search).get('qa')==='1';
const dummy='DUMMY-D1-ACCEPTANCE';
let bridgeAttempted=false;
const DRIVE_SESSION_KEY='lhs.drive.session.v1';
async function bridgeFromCurrentTab(signal){
 if(bridgeAttempted)return false;bridgeAttempted=true;
 let v;try{v=JSON.parse(sessionStorage.getItem(DRIVE_SESSION_KEY)||'null');}catch{return false;}
 if(!v||typeof v.token!=='string'||!Number.isFinite(v.expires)||v.expires<=Date.now()+30000)return false;
 try{
  const r=await fetch('/api/member-session/drive-login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+v.token},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal});
  if(!r.ok)return false;
  const data=await r.json();return data.authenticated===true&&Number.isSafeInteger(data.expires)&&data.expires>Date.now()/1000;
 }catch{return false;}
}

let roster=[],selected=null,grade=null,checkpoints=[],epoch=0,busy=false,access=false,request=null;
const defaults=['BAHASA_INDONESIA','BAHASA_INGGRIS','MATEMATIKA','PENDIDIKAN_PANCASILA','IPAS','PJOK','PAK'];
const display={BAHASA_INDONESIA:'Bahasa Indonesia',BAHASA_INGGRIS:'Bahasa Inggris',MATEMATIKA:'Matematika',PENDIDIKAN_PANCASILA:'Pendidikan Pancasila',IPAS:'IPAS',PJOK:'PJOK',PAK:'PAK',IPA:'IPA',IPS:'IPS',INFORMATIKA:'Informatika',FISIKA:'Fisika',KIMIA:'Kimia',BIOLOGI:'Biologi'};
const key=s=>String(s).trim().toUpperCase().replace(/\s+/g,'_');
const goodGrade=g=>Number.isInteger(g)&&g>=1&&g<=12;
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(s);
const opt=(v,t)=>{const o=document.createElement('option');o.value=v;o.textContent=t;return o};
const node=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cls)n.className=cls;return n};
let examEpoch=0,examRequest=null,examData=null,engineListData=null,engineArchiveData=null;
const examName=value=>String(value??'').trim().replace(/\s+/g,' ').toLocaleLowerCase();
const examGrade=value=>goodGrade(Number(value))?String(Number(value)):'unknown';
function examLearner(label,studentId=undefined){
 if(studentId)return 'id:'+studentId;
 const n=examName(label);if(studentId===null)return 'name:'+n;
 const matches=roster.filter(r=>examName(r.displayName)===n);
 return matches.length===1?'id:'+matches[0].studentId:'name:'+n;
}
function examPass(g,label,studentId=undefined){
 const gradeFilter=$('examFilterGrade')?.value||'all',studentFilter=$('examFilterStudent')?.value||'all';
 return (gradeFilter==='all'||gradeFilter===examGrade(g))&&(studentFilter==='all'||studentFilter===examLearner(label,studentId));
}
function legacyReportGrade(r,d){
 if(examGrade(r.studyGrade)!=='unknown')return examGrade(r.studyGrade);
 const matches=d.closedRecords.filter(e=>e.title===r.title&&(e.students||[]).some(st=>examName(st.label)===examName(r.student)));
 const grades=[...new Set(matches.map(e=>examGrade(e.grade)))];
 return grades.length===1?grades[0]:'unknown';
}
function nativeReportScope(p,d){
 const e=d.exams.find(x=>x.id===p.examId),participant=e?.participants.find(x=>x.participantId===p.participantId);
 return {grade:e?.grade,label:participant?.label||p.label,studentId:participant?.studentId};
}
function examFilterOptions(){
 const select=$('examFilterStudent');if(!select)return;
 const previous=select.value||'all',names=new Map();
 const add=(label,id=undefined)=>{if(label){const k=examLearner(label,id);if(!names.has(k))names.set(k,label);}};
 for(const st of roster)if(st.studentId!==dummy)add(st.displayName,st.studentId);
 for(const e of examData?.closedRecords||[])for(const st of e.students||[])add(st.label);
 for(const r of examData?.reports||[])add(r.student);
 for(const e of engineListData?.exams||[])for(const st of e.participants||[])add(st.label,st.studentId);
 for(const p of engineArchiveData?.reports||[]){const x=nativeReportScope(p,engineListData||{exams:[]});add(x.label,x.studentId);}
 select.replaceChildren(opt('all','All students'),...[...names].sort((a,b)=>a[1].localeCompare(b[1])).map(([v,t])=>opt(v,t)));
 select.value=previous==='all'||names.has(previous)?previous:'all';
}
function redrawExamFilters(){
 if(!access)return;
 if(examData)renderExam(examData);
 if(engineListData&&engineArchiveData)renderEngineMonitor(engineListData,engineArchiveData);
}
$('examFilterStudent')?.addEventListener('change',redrawExamFilters);
$('examFilterGrade')?.addEventListener('change',redrawExamFilters);
$('examFilterReset')?.addEventListener('click',()=>{$('examFilterStudent').value='all';$('examFilterGrade').value='all';redrawExamFilters();});
function resetExam(){resetEngine();examEpoch++;examRequest?.abort();examRequest=null;examData=null;if($('examFilterStudent')){$('examFilterStudent').replaceChildren(opt('all','All students'));$('examFilterGrade').value='all';}for(const id of ['examReports','examClosed'])$(id).replaceChildren();$('examSnapshot').textContent='';$('examStatus').textContent='';$('examRefresh').disabled=false;}
function formatExamDate(v){const d=new Date(v);return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(d)+' WIB':'';}
let legacyDetailEpoch=0;
async function showLegacyDetail(r,st,panel,button,view){
 if(!access||qa||document.hidden||view!==legacyDetailEpoch)return;
 const rev=examEpoch;button.disabled=true;button.textContent='Loading history…';
 try{
  const d=await api({op:'exam-detail',id:r.id,participantIndex:st.detailIndex});
  if(rev!==examEpoch||view!==legacyDetailEpoch||!access||document.hidden)return;
  if(d.storage!=='D1'||d.kind!=='HISTORICAL_READ_ONLY'||d.id!==r.id||d.participantIndex!==st.detailIndex||d.label!==st.label||d.submitted!==st.submitted||d.score!==(st.score??null)||!Array.isArray(d.items)||!Array.isArray(d.followUps))throw Error('Historical detail identity mismatch.');
  panel.replaceChildren(node('strong','Historical detail · Read only'),node('p',d.submitted?'Submitted · '+formatExamDate(d.submittedAt):'No submission recorded.','small muted'));
  if(d.parent)panel.append(node('p','Historical '+d.parent.mode+' of: '+d.parent.title,'small'));
  for(const f of d.followUps)panel.append(node('p','Historical '+f.mode+': '+f.title,'small'));
  for(const [i,q] of d.items.entries())panel.append(node('p',(i+1)+'. '+q.prompt),node('p','Answer: '+q.options[q.answer]+' · Key: '+q.options[q.correct]+' · '+(q.isCorrect?'Correct':'Incorrect'),'small'));
  button.textContent='History loaded';button.disabled=true;
 }catch(e){
  if(rev!==examEpoch||view!==legacyDetailEpoch)return;
  if(e.auth)clear(e.message);else{panel.replaceChildren(node('p','Historical detail is unavailable. Existing archive is unchanged.','small muted'));button.disabled=false;button.textContent='View historical detail';}
 }
}

function renderExam(d){
 const view=++legacyDetailEpoch;
 $('examReports').replaceChildren();$('examClosed').replaceChildren();
 $('examSnapshot').textContent='Imported closed-exam snapshot · '+formatExamDate(d.snapshotAt)+'. Not a live monitor.';
 const matches=d.closedRecords.map(r=>({...r,students:(r.students||[]).map((st,detailIndex)=>({...st,detailIndex})).filter(st=>examPass(r.grade,st.label))})).filter(r=>r.students.length);
 const closed=node('details');closed.open=($('examFilterStudent')?.value||'all')!=='all'||($('examFilterGrade')?.value||'all')!=='all';closed.append(node('summary','Closed exams ('+matches.length+')'));
 for(const r of matches){const row=node('div',undefined,'exam-record');row.append(node('strong',r.title),node('p',(r.subject||'')+' · Grade '+r.grade+' · '+formatExamDate(r.closesAt),'small muted'));for(const st of r.students||[]){row.append(node('p',st.label+' · '+(st.submitted?'Submitted':'No submission')+(Number.isFinite(st.score)?' · Score '+st.score+'/100':''),'small'));if(r.detailAvailable){const button=node('button','View historical detail'),panel=node('div');button.type='button';button.addEventListener('click',()=>showLegacyDetail(r,st,panel,button,view));row.append(button,panel);}}closed.append(row);}
 $('examClosed').append(closed);
 const reports=d.reports.filter(r=>examPass(legacyReportGrade(r,d),r.student));
 for(const r of [...reports].sort((a,b)=>a.kind===b.kind?(a.kind==='archive'?(b.archivedAt||0)-(a.archivedAt||0):a.id.localeCompare(b.id)):a.kind==='archive'?-1:1)){
  const card=node('article',undefined,'exam-card');card.append(node('span',r.kind==='archive'?'ARCHIVED':'HISTORICAL','exam-tag'),node('h3',r.title));
  if(r.kind==='historical'){card.append(node('p',r.subtitle||''),node('p','Grade '+r.studyGrade+' · '+r.date+' · '+r.questions+' questions','small muted'),node('p','Score '+r.score+'/100','count'),node('p','Regenerated from verified historical evidence','small muted'));}
  else card.append(node('p',r.student+' · '+(legacyReportGrade(r,d)==='unknown'?'Grade unknown':'Grade '+legacyReportGrade(r,d))+' · '+formatExamDate(r.archivedAt),'small muted'),node('p',r.showScore?'With score':'Blank score box','small muted'));
  const button=node('button','Download PDF');button.type='button';button.addEventListener('click',()=>downloadExam(r,button));card.append(button);$('examReports').append(card);
 }
 if(!reports.length)$('examReports').append(node('p','No matching PDF reports.','muted'));
 $('examStatus').textContent=reports.length+' of '+d.reports.length+' verified PDF reports · D1';
}
async function loadExam(){
 if(qa){$('examStatus').textContent='Exam history is unavailable in synthetic QA.';return;}
 if(!access||document.hidden)return;
 const rev=++examEpoch;examRequest?.abort();examRequest=new AbortController();const signal=examRequest.signal;$('examStatus').textContent='Loading D1 exam snapshot…';$('examRefresh').disabled=true;
 try{const d=await api({op:'exam-list'},signal);if(rev!==examEpoch||signal.aborted||!access||document.hidden)return;if(d.storage!=='D1'||!Array.isArray(d.reports)||!Array.isArray(d.closedRecords)||d.liveMonitor!=='LEGACY')throw Error('Exam data not verified.');examData=d;examFilterOptions();renderExam(d);}
 catch(e){if(rev!==examEpoch||signal.aborted)return;if(e.auth)clear(e.message);else{$('examStatus').textContent='Exam snapshot unavailable. Original exam workspace remains available.';}}
 finally{if(rev===examEpoch){examRequest=null;$('examRefresh').disabled=false;}}
}
async function downloadExam(report,button){
 if(!access||qa||document.hidden||!examData?.reports.some(r=>r.id===report.id))return;
 const rev=examEpoch;button.disabled=true;button.textContent='Preparing PDF…';
 try{const d=await api({op:'exam-pdf',reportId:report.id});if(rev!==examEpoch||!access||document.hidden)return;
 if(d.storage!=='D1'||d.reportId!==report.id||d.sha256!==report.sha256||d.filename!==report.filename||typeof d.pdf!=='string'||!/^[-\p{L}\p{N}_]+\.pdf$/u.test(d.filename))throw Error('PDF identity not verified.');
 const bytes=Uint8Array.from(atob(d.pdf),c=>c.charCodeAt(0));const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
 if(digest!==d.sha256||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-'||rev!==examEpoch||!access||document.hidden)throw Error('PDF integrity not verified.');
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=node('a');a.href=url;a.download=d.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);button.textContent='Download PDF';$('examStatus').textContent='Verified PDF ready for download.';
 }catch(e){if(rev===examEpoch){if(e.auth)clear(e.message);else $('examStatus').textContent='PDF unavailable. Use the original exam workspace.';}}finally{if(rev===examEpoch){button.disabled=false;button.textContent='Download PDF';}}
}
$('examRefresh').addEventListener('click',loadExam);

let dashboardData=null,curriculumData=[],dashboardEpoch=0,desiredDashboardGrade=null;
const cleanDashboard=()=>{dashboardEpoch++;dashboardData=null;curriculumData=[];for(const id of ['coverageCards','unmatched','radarProgress','radarOverview','overviewStats','curChapters','curSubject'])$(id).replaceChildren();for(const id of ['learnerLabel','academicLabel','dashboardStatus','curStatus'])$(id).textContent='';$('tabs').hidden=true;$('d1Badge').hidden=true;};
function activateTab(id){
 if(id==='tab-exam'&&access){loadExam();loadEngine();}
 for(const b of document.querySelectorAll('#tabs [role=tab]')){const yes=b.id===id;b.setAttribute('aria-selected',String(yes));b.tabIndex=yes?0:-1;$(b.getAttribute('aria-controls')).hidden=!yes;}
}
for(const b of document.querySelectorAll('#tabs [role=tab]')){b.addEventListener('click',()=>activateTab(b.id));b.addEventListener('keydown',e=>{const all=[...document.querySelectorAll('#tabs [role=tab]')],i=all.indexOf(b);const next={ArrowLeft:(i+all.length-1)%all.length,ArrowRight:(i+1)%all.length,Home:0,End:all.length-1}[e.key];if(next!==undefined){e.preventDefault();activateTab(all[next].id);all[next].focus();}});}
const summaryText='No verified chapter match does not mean no learning.';
const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&['drive.google.com','repositori.kemendikdasmen.go.id','static.sc.cloudapp.web.id'].includes(u.hostname)?u.href:null;}catch{return null;}};
function renderRadar(target,d){
 const host=$(target);host.replaceChildren();if(!d)return;
 host.append(node('p',d.radar.reviewed+' / '+d.radar.saved+' dated saved sessions reviewed · '+d.radar.bySubject.length+' subjects with evidence','muted'));
 const wrap=node('div',undefined,'radar-layout'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 300 280');svg.setAttribute('role','img');svg.setAttribute('aria-label','Learning evidence radar. Missing metrics are not plotted.');
 const point=(i,v)=>{const a=(i/5)*2*Math.PI-Math.PI/2;return [150+Math.cos(a)*105*v,140+Math.sin(a)*105*v]};
 const line=(a,b,stroke,dash)=>{const x=document.createElementNS(svg.namespaceURI,'line');x.setAttribute('x1',a[0]);x.setAttribute('y1',a[1]);x.setAttribute('x2',b[0]);x.setAttribute('y2',b[1]);x.setAttribute('stroke',stroke);if(dash)x.setAttribute('stroke-dasharray','5 6');svg.append(x);};
 for(let t=.25;t<=1;t+=.25){const poly=document.createElementNS(svg.namespaceURI,'polygon');poly.setAttribute('points',Array.from({length:5},(_,i)=>point(i,t).join(',')).join(' '));poly.setAttribute('fill','none');poly.setAttribute('stroke','#496579');svg.append(poly);}
 d.radar.axes.forEach((a,i)=>{line([150,140],point(i,1),'#668497',a.percent===null);const p=point(i,1.16),label=document.createElementNS(svg.namespaceURI,'text');label.textContent=String(i+1);label.setAttribute('x',p[0]);label.setAttribute('y',p[1]+4);label.setAttribute('text-anchor','middle');label.setAttribute('fill','#d5eff6');svg.append(label);if(a.percent!==null){const q=point(i,a.percent/100),nxt=d.radar.axes[(i+1)%5];if(nxt.percent!==null)line(q,point((i+1)%5,nxt.percent/100),'#8ee5cb');const c=document.createElementNS(svg.namespaceURI,'circle');c.setAttribute('cx',q[0]);c.setAttribute('cy',q[1]);c.setAttribute('r',4);c.setAttribute('fill','#8ee5cb');svg.append(c);}});
 const right=node('div',undefined,'radar-axes');d.radar.axes.forEach((a,i)=>{const row=node('div',undefined,'radar-axis');row.append(node('span',(i+1)+'. '+a.title),node('strong',a.percent===null?'Not enough evidence':a.numerator+'/'+a.denominator+' · '+a.percent+'%',a.percent===null?'muted':'count'));right.append(row);});
 wrap.append(svg,right);host.append(wrap,node('p','Dashed axis: not enough evidence.','small muted'));const detail=node('details');detail.append(node('summary','Evidence by subject'));for(const a of d.radar.bySubject)detail.append(node('p',a.subject+' · '+a.n+' reviewed sessions','small muted'));host.append(detail);
}
function renderDashboard(){
 const d=dashboardData;if(!d)return;
 const name=roster.find(s=>s.studentId===selected)?.displayName||'';
 $('learnerLabel').textContent=name;$('academicLabel').textContent='Grade '+d.studyGrade+' · Jul '+d.year+' – Jun '+(d.year+1)+' · '+d.groups.reduce((n,g)=>n+g.covered,0)+' indexed chapters with activity';
 $('coverageCards').replaceChildren();
 const sorted=[...d.groups].sort((a,b)=>b.covered-a.covered||a.subject.localeCompare(b.subject,'en'));
 for(const g of sorted){
  const card=node('details',undefined,'subject'),summ=node('summary'),info=node('div'),pct=node('div',undefined,'pct');
  info.append(node('strong',g.subject==='Mathematics'?'Math':g.subject),node('p',g.chapters.length?g.covered+' of '+g.chapters.length+' chapters with activity':'Chapter not indexed yet','small muted'));
  if(g.questionCount)info.append(node('div',g.questionCount+' Questions Saved','small count'));
  info.append(node('div',g.examCount?'▧ Exam Recorded ('+g.examCount+')':'▧ No exam recorded','small muted'));
  pct.append(node('span',g.percent===null?'—':g.percent+'%'));if(g.percent!==null){const bar=node('progress');bar.max=100;bar.value=g.percent;bar.setAttribute('aria-label',g.subject+' chapter coverage');pct.append(bar);}
  summ.append(info,pct);card.append(summ);
  for(const ch of g.chapters){const r=node('div',undefined,'details-row');r.append(node('strong',ch.title),node('p',ch.sessions.length?ch.sessions.length+' saved session(s)':'No verified saved activity','small muted'));for(const s of ch.sessions)r.append(node('p',s.title+' · '+s.date+(s.mappedQuestions?' · '+s.mappedQuestions+' mapped questions':''),'small'));card.append(r);}
  $('coverageCards').append(card);
 }
 $('unmatched').replaceChildren();if(d.unmatched.length){const un=node('details');un.append(node('summary',d.unmatched.length+' saved record(s) without a verified chapter link'),node('p',summaryText,'small muted'));for(const x of d.unmatched)un.append(node('p',x.subject+' · '+x.title+' · '+x.date));$('unmatched').append(un);}
 renderRadar('radarProgress',d);renderRadar('radarOverview',d);
 $('overviewStats').replaceChildren();for(const [k,n] of [['Tracked sessions',d.stats.sessions],['Learners',1],['Subjects',d.stats.subjects],['Saved records',d.stats.records]]){const s=node('div',undefined,'stat');s.append(node('strong',n),node('span',k));$('overviewStats').append(s);}
}
function renderCurriculum(resetSubject=false){
 const g=Number($('curGrade').value),items=curriculumData.filter(x=>x.grade===g),prev=$('curSubject').value;
 $('curSubject').replaceChildren(...items.map(x=>opt(x.subject,x.subject)));
 if(!resetSubject&&items.some(x=>x.subject===prev))$('curSubject').value=prev;else if(items.some(x=>x.subject==='Science & Social Studies (IPAS)'))$('curSubject').value='Science & Social Studies (IPAS)';
 const s=items.find(x=>x.subject===$('curSubject').value);$('curChapters').replaceChildren();$('curStatus').textContent=s?s.subject+' · '+s.chapters.length+' chapters':'Curriculum index unavailable.';
 if(!s?.chapters.length){$('curChapters').append(node('p','Chapter not indexed yet.','muted'));return;}
 for(const c of s.chapters){const det=node('details',undefined,'chapter');det.append(node('summary',c.title+' · '+c.release),node('p','Official source: '+(c.verified?'Verified':'Not verified')+' · Teaching material: '+(c.release==='Indexed'?'Indexed only':c.release),'small muted'));for(const [title,value] of [['Topics',c.topics],['Learning objective',c.objective],['Printed page',c.page],['Textbook',c.book]])if(value)det.append(node('p',title+': '+value));if(c.entries?.length){const list=node('ul');for(const e of c.entries)list.append(node('li',e.label+' · '+e.status));det.append(list);}const url=safeLink(c.source);if(url){const a=node('a','Open source ↗');a.href=url;a.target='_blank';a.rel='noopener';det.append(a);}$('curChapters').append(det);}
}
async function loadDashboard(id,studyGrade,rev,signal){
 const token=++dashboardEpoch;$('dashboardStatus').textContent='Loading D1 curriculum progress…';
 try{
 const d=await api({op:'dashboard',studentId:id,studyGrade},signal);
 if(token!==dashboardEpoch||rev!==epoch||signal?.aborted||document.hidden)return;
 if(d.studentId!==id||d.currentGrade!==grade||d.dashboard?.studyGrade!==studyGrade||!Array.isArray(d.dashboard.groups)||!Array.isArray(d.curriculum)||!Array.isArray(d.dashboard.radar?.axes))throw Error('Dashboard data not verified.');
 dashboardData=d.dashboard;curriculumData=d.curriculum;desiredDashboardGrade=studyGrade;$('dashboardGrade').value=String(studyGrade);$('dashboardStatus').textContent='';renderDashboard();renderCurriculum();
 }catch(e){if(token!==dashboardEpoch||rev!==epoch||signal?.aborted)return;if(e.auth){clear(e.message);return;}dashboardData=null;curriculumData=[];for(const k of ['coverageCards','unmatched','radarProgress','radarOverview','overviewStats','curChapters','curSubject'])$(k).replaceChildren();$('dashboardStatus').textContent='D1 dashboard is unavailable. Saved checkpoint history remains available.';$('curStatus').textContent='Curriculum reference unavailable.';}
}
for(let i=1;i<=12;i++){ $('dashboardGrade').append(opt(i,'Grade '+i));$('curGrade').append(opt(i,'Grade '+i));}
$('dashboardGrade').addEventListener('change',()=>{if(access&&!busy&&selected)loadDashboard(selected,Number($('dashboardGrade').value),epoch);});
$('curGrade').addEventListener('change',()=>renderCurriculum(true));$('curSubject').addEventListener('change',()=>renderCurriculum());
for(const [id,chart] of [['cardsView',false],['chartView',true]])$(id).addEventListener('click',()=>{$('coverageCards').classList.toggle('chart',chart);$('cardsView').setAttribute('aria-pressed',String(!chart));$('chartView').setAttribute('aria-pressed',String(chart));});
$('radarJump').addEventListener('click',()=>$('learning-radar').scrollIntoView({behavior:'smooth'}));

function notify(t,cls=''){ $('gradeStatus').textContent=t;$('gradeStatus').className='status '+cls; }
function clear(message='Sign in through LHS with your authorized member account.'){
 ++epoch;request?.abort();request=null;cleanDashboard();resetExam();access=false;busy=false;roster=[];selected=null;grade=null;checkpoints=[];
 $('workspace').hidden=true;$('logout').hidden=true;$('gate').hidden=false;
 $('gate').replaceChildren(node('h2','Member access required'),node('p',message));
 $('student').replaceChildren();$('subjects').replaceChildren();$('progressCount').textContent='';notify('');
 $('currentGrade').value='';$('saveGrade').disabled=true;
}
function controls(){ $('saveGrade').disabled=!access||busy||!selected||!goodGrade(Number($('currentGrade').value))||Number($('currentGrade').value)===grade;$('currentGrade').disabled=!access||busy;$('student').disabled=!access||busy;$('refresh').disabled=!access||busy;}
async function api(data,signal,allowBridge=true){
 const r=await fetch(root,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(r.status===401&&allowBridge&&await bridgeFromCurrentTab(signal))return api(data,signal,false);
 if(r.status===401||r.status===403)throw Object.assign(Error('Member sign-in required'),{auth:true});
 if(!r.ok||!/^application\/json\b/i.test(r.headers.get('content-type')||''))throw Error(r.status===409?'Grade changed elsewhere. Refresh and try again.':'D1 temporarily unavailable.');
 const d=await r.json();if(d.storage!=='D1'&&d.status!=='GRADE_CONFIRMED')throw Error('D1 response not verified.');return d;
}
function showProgress(){
 const g=$('studyGrade').value;const rows=checkpoints.filter(c=>g==='all'||c.studyGrade===Number(g));
 $('progressCount').textContent=rows.length+' saved checkpoint'+(rows.length===1?'':'s')+' · '+(g==='all'?'all study grades':'study grade '+g);
 const subjects=[...new Set([...defaults,...rows.map(c=>key(c.subject))])];
 $('subjects').replaceChildren();
 for(const s of subjects){const items=rows.filter(c=>key(c.subject)===s),card=node('article',undefined,'card');card.append(node('h3',display[s]||s.replace(/_/g,' ')),node('p',items.length+' checkpoint'+(items.length===1?'':'s'),'count'));
 if(!items.length)card.append(node('p','No saved learning record.','small muted'));
 else{const latest=items[0];card.append(node('p',latest.progress.lessonTitle,'small'),node('p','Grade '+latest.studyGrade+' · '+latest.progress.status.replaceAll('_',' ')+' · '+(latest.sourceDate||latest.savedAt||'').slice(0,10),'small muted'));
 const details=node('details');details.append(node('summary','History'));const list=node('ul',undefined,'history small');
 for(const c of items){const li=node('li');li.append(node('strong',c.progress.lessonTitle),node('p','Grade '+c.studyGrade+' · '+c.progress.status.replaceAll('_',' ')+' · '+(c.sourceDate||c.savedAt||'').slice(0,10),'muted'),node('p',c.progress.summary));if(Number.isInteger(c.progress.resumeQuestion))li.append(node('p','Resume at question '+c.progress.resumeQuestion,'muted'));list.append(li);}
 details.append(list);card.append(details);}
 $('subjects').append(card);}
}
function verifyGet(d,id){if(d.storage!=='D1'||d.studentId!==id||!goodGrade(d.currentGrade)||!Array.isArray(d.checkpoints)||d.checkpoints.some(c=>!validId(c.checkpointId)||!goodGrade(c.studyGrade)||typeof c.subject!=='string'||!c.progress||typeof c.progress.lessonTitle!=='string'||typeof c.progress.status!=='string'||typeof c.progress.summary!=='string'||c.currentGrade!==d.currentGrade))throw Error('D1 data verification failed.');return d;}
async function loadStudent(id,rev,signal,keepStudy=false){const d=verifyGet(await api({op:'get',studentId:id},signal),id);if(rev!==epoch||signal?.aborted||document.hidden)return false;selected=id;grade=d.currentGrade;checkpoints=d.checkpoints;
 $('currentGrade').value=String(grade);if(!keepStudy){$('studyGrade').value='all';desiredDashboardGrade=grade;$('curGrade').value=String(grade);}showProgress();await loadDashboard(id,desiredDashboardGrade??grade,rev,signal);return rev===epoch&&!signal?.aborted;}
async function refresh({keepStudy=false}={}){
 const existing=selected;const rev=++epoch;request?.abort();request=new AbortController();const signal=request.signal;busy=true;controls();
 try{
 const d=qa?{storage:'D1',students:[{studentId:dummy,displayName:'QA Dummy (synthetic)',currentGrade:5}]}:await api({op:'list'},signal);
 if(rev!==epoch||document.hidden||signal.aborted)return;
 if(!Array.isArray(d.students)||d.students.some(s=>!validId(s.studentId)||!goodGrade(s.currentGrade)||typeof s.displayName!=='string'))throw Error('Invalid roster.');
 if(!d.students.length){clear('No authorized students registered in D1.');return;}
 roster=d.students;const id=roster.some(s=>s.studentId===existing)?existing:roster[0].studentId;
 if(!await loadStudent(id,rev,signal,keepStudy))return;
 $('student').replaceChildren(...roster.map(s=>opt(s.studentId,s.displayName)));$('student').value=id;
 access=true;$('workspace').hidden=false;$('gate').hidden=true;$('logout').hidden=false;$('tabs').hidden=false;$('d1Badge').hidden=false;
 $('d1Badge').textContent=qa?'Synthetic QA · D1':'D1 connected';if(qa)$('studentsTitle').textContent='Students · QA only';
 }catch(e){if(rev!==epoch||signal.aborted)return;clear(e.auth?'Sign in via LHS to access Students and Progress.':e.message);}
 finally{if(rev===epoch){busy=false;request=null;controls();}}
}
async function chooseStudent(){const id=$('student').value;if(!access||!roster.some(s=>s.studentId===id))return;const rev=++epoch;request?.abort();request=new AbortController();const signal=request.signal;busy=true;controls();notify('');
 try{if(!await loadStudent(id,rev,signal))return;}catch(e){if(rev===epoch&&!signal.aborted)clear(e.message);}finally{if(rev===epoch){busy=false;request=null;controls();}}}
async function saveGrade(){
 const next=Number($('currentGrade').value),id=selected,previous=grade;
 if(!access||busy||!id||!goodGrade(next)||next===previous)return;
 const before=checkpoints.map(c=>c.checkpointId),rev=++epoch;request?.abort();request=new AbortController();const signal=request.signal;busy=true;controls();notify('Saving Current Grade…');
 try{const result=await api({op:'grade',studentId:id,expectedGrade:previous,newGrade:next},signal);
 if(rev!==epoch||signal.aborted||document.hidden)return;
 if(result.status!=='GRADE_CONFIRMED'||result.studentId!==id||result.currentGrade!==next)throw Error('Grade change not confirmed.');
 const readback=verifyGet(await api({op:'get',studentId:id},signal),id);
 if(rev!==epoch||signal.aborted||document.hidden)return;
 if(readback.currentGrade!==next||!before.every(cp=>readback.checkpoints.some(c=>c.checkpointId===cp)))throw Error('Grade or history readback did not match.');
 grade=readback.currentGrade;checkpoints=readback.checkpoints;$('currentGrade').value=String(grade);showProgress();desiredDashboardGrade=grade;$('curGrade').value=String(grade);await loadDashboard(id,grade,rev,signal);if(rev!==epoch)return;notify('Saved · Current Grade '+grade+' · Previous history preserved.','ok');
 }catch(e){if(rev!==epoch||signal.aborted)return;if(e.auth)clear(e.message);else{notify(e.message+' Confirm by refreshing.', 'error');$('currentGrade').value=String(grade);}}
 finally{if(rev===epoch){busy=false;request=null;controls();}}
}
for(let g=1;g<=12;g++){$('currentGrade').append(opt(g,'Grade '+g));$('studyGrade').append(opt(g,'Grade '+g));}
$('student').addEventListener('change',chooseStudent);$('currentGrade').addEventListener('change',controls);$('studyGrade').addEventListener('change',showProgress);$('saveGrade').addEventListener('click',saveGrade);$('refresh').addEventListener('click',()=>refresh({keepStudy:true}));
const bc=typeof BroadcastChannel==='function'?new BroadcastChannel('lhs-member-session'):null;bc?.addEventListener('message',e=>{if(e.data==='logout')clear('Signed out. Return to LHS to sign in.');});
$('logout').addEventListener('click',async()=>{bridgeAttempted=true;try{sessionStorage.removeItem(DRIVE_SESSION_KEY);localStorage.removeItem('lhs.drive.linked');}catch{}clear('Signing out…');try{const r=await fetch('/api/member-session/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error'});const d=await r.json();if(!r.ok||d.authenticated!==false)throw Error('Sign out not confirmed.');bc?.postMessage('logout');clear('Signed out. Return to LHS to sign in.');}catch(e){clear('Sign out not confirmed. Return to LHS and retry.');}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else refresh();});window.addEventListener('pagehide',()=>clear());window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
// Revalidate on focus but do not discard an open grade selection or ongoing request. Never persist data.
window.addEventListener('focus',()=>{if(!access&&!busy&&!document.hidden)refresh();});
setInterval(async()=>{if(document.hidden||!access||busy)return;const rev=epoch;try{const d=await api({op:'get',studentId:selected});if(rev===epoch)verifyGet(d,selected);}catch{if(rev===epoch)clear('Member session could not be verified. Refresh after signing in.');}},15000);
let engineRev=0,engineAbort=null,engineCatalog=[],engineDraft=[],engineBusy=false,engineRequestId=null,engineForm=null;
const engineToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function resetEngine(){engineListData=null;engineArchiveData=null;engineRev++;engineAbort?.abort();engineAbort=null;engineCatalog=[];engineDraft=[];engineRequestId=null;engineForm=null;engineBusy=false;for(const id of ['nativeExamBuilder','nativeExamMonitor','nativeExamPdfs','nativeExamDelivery'])$(id)?.replaceChildren();if($('nativeExamStatus'))$('nativeExamStatus').textContent='';if($('nativeExam'))$('nativeExam').hidden=true;}
async function engineApi(d,signal,bridge=true){
 const r=await fetch(root,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(r.status===401&&bridge&&await bridgeFromCurrentTab(signal))return engineApi(d,signal,false);
 const value=await r.json().catch(()=>({}));if(r.status===401||r.status===403)throw Object.assign(Error('Member sign-in required'),{auth:true});
 if(!r.ok||value.storage!=='D1')throw Error(value.error||'D1 request failed');return value;
}
function engineStatus(text){if($('nativeExamStatus'))$('nativeExamStatus').textContent=text;}
function engineActive(rev){return rev===engineRev&&access&&!document.hidden;}
function engineButton(text,fn){const b=node('button',text);b.type='button';b.addEventListener('click',fn);return b;}
function engineLabel(text,control){const label=node('label',text);label.append(control);return label;}
function engineInput(type='text',max=100){const n=node('input');n.type=type;if(type==='text')n.maxLength=max;return n;}
function engineDate(delta=0){return new Date(Date.now()+delta+7*3600000).toISOString().slice(0,16);}
function engineWib(v){return Date.parse(v+':00+07:00');}
function engineScope(){return engineForm?{grade:Number(engineForm.grade.value),subject:engineForm.subject.value,chapterIds:[...engineForm.chapters.querySelectorAll('input:checked')].map(x=>x.value)}:null;}
function engineClearDraft(){engineDraft=[];engineRequestId=null;if(engineForm){engineForm.review.checked=false;engineForm.questions.replaceChildren();}}
function engineDrawChapters(){
 engineClearDraft();const f=engineForm;f.chapters.replaceChildren();const rows=engineCatalog.filter(x=>x.grade===Number(f.grade.value)&&x.subject===f.subject.value);
 for(const c of rows){const check=engineInput('checkbox');check.value=c.id;check.addEventListener('change',engineClearDraft);f.chapters.append(engineLabel(c.title+' · '+c.available+' bank questions',check));}
 if(!rows.length)f.chapters.append(node('p','No indexed chapter yet.','muted'));
}
function engineDrawSubjects(){const f=engineForm;f.subject.replaceChildren(opt('','Select subject'),...[...new Set(engineCatalog.filter(x=>x.grade===Number(f.grade.value)).map(x=>x.subject))].sort().map(x=>opt(x,x)));engineDrawChapters();}
function engineDrawDraft(){
 const f=engineForm;f.questions.replaceChildren();f.review.checked=false;const scope=engineScope();
 engineDraft.forEach((q,i)=>{
  const card=node('article',undefined,'exam-card'),chapter=node('select');
  chapter.append(...scope.chapterIds.map(id=>opt(id,engineCatalog.find(c=>c.id===id)?.title||id)));chapter.value=q.chapterId;
  const prompt=node('textarea');prompt.maxLength=380;prompt.value=q.prompt;
  const inputs=q.options.map((v,j)=>{const inp=engineInput('text',120);inp.value=v;return inp;});
  const correct=node('select');correct.append(...['A','B','C','D'].map((x,j)=>opt(String(j),x)));correct.value=String(q.correct);
  const edit=()=>{q.chapterId=chapter.value;q.prompt=prompt.value.trim();q.options=inputs.map(x=>x.value.trim());q.correct=Number(correct.value);f.review.checked=false;engineRequestId=null;};
  for(const el of [chapter,prompt,...inputs,correct]){el.addEventListener('input',edit);el.addEventListener('change',edit);}
  card.append(node('h3','Question '+(i+1)),engineLabel('Chapter',chapter),engineLabel('Question',prompt),...inputs.map((x,j)=>engineLabel(String.fromCharCode(65+j),x)),engineLabel('Answer key',correct),engineButton('Remove question',()=>{engineDraft.splice(i,1);engineRequestId=null;engineDrawDraft();}));f.questions.append(card);
 });
}
async function engineTask(fn,button){if(engineBusy||!access||document.hidden||qa)return;const rev=engineRev;engineBusy=true;if(button)button.disabled=true;try{await fn(rev);}catch(e){if(engineActive(rev)){if(e.auth)clear(e.message);else engineStatus('Not completed: '+e.message);}}finally{if(engineActive(rev)){engineBusy=false;if(button)button.disabled=false;}}}
async function engineGenerate(rev){const scope=engineScope();if(!scope.chapterIds.length)throw Error('Select chapter(s) first');const r=await engineApi({op:'engine-generate',...scope,count:Number(engineForm.count.value)},engineAbort?.signal);if(!engineActive(rev))return;engineDraft=r.questions;engineRequestId=null;engineDrawDraft();engineStatus('Draft ready. Review every question and answer key before publishing.');}
function engineDeliveries(d){const host=$('nativeExamDelivery');host.replaceChildren();if(!d.deliveries?.length){host.append(node('p','Already published. Codes are not stored in plaintext. Reissue codes only if necessary.'));return;}
 host.append(node('h3','Student access codes · shown once'),node('p','Copy only to the intended participant. No Google account needed.','small muted'));
 const link=node('a','Open student exam');link.href='/eduverse/exam/?id='+encodeURIComponent(d.id);link.target='_blank';link.rel='noopener';host.append(link);
 for(const p of d.deliveries)host.append(node('p',p.label+' · '+p.code,'exam-code'));
}
async function enginePublish(rev){
 const f=engineForm,scope=engineScope();if(!f.review.checked||!scope.chapterIds.length||!engineDraft.length)throw Error('Review the draft and select chapters');
 const list=[...f.participants.querySelectorAll('input:checked')].map(x=>({studentId:x.value,label:roster.find(s=>s.studentId===x.value)?.displayName||''}));
 for(const n of f.other.value.split('\n').map(s=>s.trim()).filter(Boolean))list.push({studentId:null,label:n});
 const payload={op:'engine-publish',requestId:engineRequestId||(engineRequestId=engineToken()),title:f.title.value.trim(),...scope,questions:engineDraft,participants:list,opensAt:engineWib(f.starts.value),closesAt:engineWib(f.ends.value),reviewed:true};
 if(!list.length||!payload.title||!Number.isFinite(payload.opensAt)||!Number.isFinite(payload.closesAt))throw Error('Title, participants and dates are required');
 if(!window.confirm('Publish this reviewed exam for '+list.length+' participant(s)?'))return;
 const r=await engineApi(payload,engineAbort?.signal);if(!engineActive(rev))return;engineClearDraft();engineDeliveries(r);engineStatus(r.status==='PUBLISHED'?'Published in D1. Copy participant codes now.':'Already published.');await engineRefreshMonitor(rev);
}
function engineBuildForm(){
 const host=$('nativeExamBuilder');host.replaceChildren();
 const grade=node('select'),subject=node('select'),chapters=node('div',undefined,'engine-checklist'),count=engineInput('number'),title=engineInput(),starts=engineInput('datetime-local'),ends=engineInput('datetime-local'),participants=node('div',undefined,'engine-checklist'),other=node('textarea'),questions=node('div',undefined,'engine-questions'),review=engineInput('checkbox');
 for(let i=1;i<=12;i++)grade.append(opt(String(i),'Grade '+i));grade.value=String(gradeForEngine());count.min='1';count.max='25';count.value='6';starts.value=engineDate();ends.value=engineDate(86400000);other.placeholder='Optional: one participant label per line';other.maxLength=1800;
 for(const st of roster){if(st.studentId===dummy)continue;const ch=engineInput('checkbox');ch.value=st.studentId;participants.append(engineLabel(st.displayName,ch));}
 engineForm={grade,subject,chapters,count,title,starts,ends,participants,other,questions,review};grade.addEventListener('change',engineDrawSubjects);subject.addEventListener('change',engineDrawChapters);
 for(const el of [title,starts,ends,participants,other])el.addEventListener('input',()=>{engineRequestId=null;});
 const gen=engineButton('Generate questions',()=>engineTask(engineGenerate,gen)),add=engineButton('Add question',()=>{const scope=engineScope();if(!scope.chapterIds.length)return engineStatus('Select a chapter first.');if(engineDraft.length>=25)return engineStatus('Maximum 25 questions.');engineDraft.push({chapterId:scope.chapterIds[0],prompt:'',options:['','','',''],correct:0});engineRequestId=null;engineDrawDraft();});
 const publish=engineButton('Publish reviewed exam',()=>engineTask(enginePublish,publish));
 const details=node('details');details.append(node('summary','＋ Create exam'),node('h3','1. Exam scope'),engineLabel('Grade',grade),engineLabel('Subject',subject),node('h4','Chapters'),chapters,engineLabel('Question count',count),gen,add,node('h3','2. Review draft'),questions,engineLabel('I reviewed the questions and answer keys',review),node('h3','3. Publish'),engineLabel('Title',title),engineLabel('Starts (WIB)',starts),engineLabel('Ends (WIB)',ends),node('h4','Participants'),participants,engineLabel('Other participant labels',other),publish);
 host.append(details);engineDrawSubjects();
}
function gradeForEngine(){return goodGrade(grade)?grade:4;}
async function engineDownload(d,rev){const bytes=Uint8Array.from(atob(d.pdf),c=>c.charCodeAt(0)),digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');if(!engineActive(rev))return;if(digest!==d.sha256||!/^Exam-[a-f0-9]{32}\.pdf$/.test(d.filename)||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('PDF integrity failed');const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),a=node('a');a.href=url;a.download=d.filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
async function engineRefreshMonitor(rev){
 const [d,archive]=await Promise.all([engineApi({op:'engine-list'},engineAbort?.signal),engineApi({op:'engine-pdf-list'},engineAbort?.signal)]);if(!engineActive(rev))return;
 engineListData=d;engineArchiveData=archive;examFilterOptions();redrawExamFilters();
}
function renderEngineMonitor(d,archive){
 const host=$('nativeExamMonitor');host.replaceChildren(node('h3','Live exams · D1'));
 const exams=d.exams.map(e=>({...e,allParticipants:e.participants.length,participants:e.participants.filter(p=>examPass(e.grade,p.label,p.studentId))})).filter(e=>e.participants.length);
 host.append(node('p',exams.length+' of '+d.exams.length+' exams','small muted'));
 if(!exams.length)host.append(node('p',d.exams.length?'No matching exams.':'No exams created in D1 yet.','muted'));
 for(const e of exams){const row=node('article',undefined,'exam-card');row.append(node('h3',e.title),node('p','Grade '+e.grade+' · '+e.subject+' · '+e.status+' · '+e.total+' questions','small muted'),node('p',formatExamDate(e.opensAt)+' – '+formatExamDate(e.closesAt),'small muted'));
 if(e.participants.length!==e.allParticipants)row.append(node('p',e.participants.length+' of '+e.allParticipants+' participants shown','small muted'));
 if(e.status!=='closed'){const close=engineButton('Close exam',()=>engineTask(async v=>{if(!window.confirm('Close '+e.title+' for all '+e.allParticipants+' participants? New submissions will be stopped.'))return;await engineApi({op:'engine-close',id:e.id});if(engineActive(v))await engineRefreshMonitor(v);},close));row.append(close);}
 for(const p of e.participants){const item=node('div',undefined,'exam-record');item.append(node('p',p.label+(p.submittedAt?' · Score '+p.score:' · Not submitted')));
 if(p.submittedAt){
  const compare=engineButton('Compare answers',()=>engineTask(async v=>{const x=await engineApi({op:'engine-compare',id:e.id,participantId:p.participantId});if(!engineActive(v))return;const panel=node('details');panel.open=true;panel.append(node('summary','Comparison · '+p.label));for(const q of x.items)panel.append(node('p',q.prompt+' · Answer: '+q.options[q.answer]+' · Key: '+q.options[q.correct]+(q.isCorrect?' (Correct)':' (Incorrect)')));item.append(panel);compare.disabled=true;},compare));item.append(compare);
  for(const showScore of [true,false]){const b=engineButton(showScore?'PDF · score':'PDF · blank',()=>engineTask(async v=>{const x=await engineApi({op:'engine-pdf',id:e.id,participantId:p.participantId,showScore});await engineDownload(x,v);if(engineActive(v))await engineRefreshMonitor(v);},b));item.append(b);}
 }else if(e.status!=='closed'){const b=engineButton('Reissue access code',()=>engineTask(async v=>{if(!window.confirm('Replace the old, unsubmitted access code for '+p.label+'?'))return;const x=await engineApi({op:'engine-reissue',id:e.id,participantId:p.participantId});if(engineActive(v))engineDeliveries({id:e.id,deliveries:[x]});},b));item.append(b);}
 if(e.status==='closed'&&!e.parentId){const mode=p.submittedAt?'remedial':'makeup';const b=engineButton('Offer '+mode,()=>engineTask(async v=>{const start=window.prompt('Start (WIB, YYYY-MM-DDTHH:mm)',engineDate()),end=start&&window.prompt('End (WIB, YYYY-MM-DDTHH:mm)',engineDate(86400000));if(!start||!end)return;if(!window.confirm('Publish '+mode+' for '+p.label+'?'))return;const r=await engineApi({op:'engine-followup',id:e.id,participantId:p.participantId,requestId:engineToken(),opensAt:engineWib(start),closesAt:engineWib(end),mode});if(engineActive(v)){engineDeliveries(r);await engineRefreshMonitor(v);}},b));item.append(b);}row.append(item);
 }host.append(row);}
 const pdfs=$('nativeExamPdfs');pdfs.replaceChildren(node('h3','New archived PDFs · D1'));const reports=archive.reports.filter(p=>{const x=nativeReportScope(p,d);return examPass(x.grade,x.label,x.studentId);});if(!reports.length)pdfs.append(node('p',archive.reports.length?'No matching native exam PDFs.':'No native exam PDFs archived yet.','small muted'));for(const p of reports){const div=node('div',undefined,'exam-record');const b=engineButton('Download PDF',()=>engineTask(async v=>engineDownload(await engineApi({op:'engine-pdf-read',reportId:p.reportId}),v),b));const scope=nativeReportScope(p,d),g=examGrade(scope.grade);div.append(node('p',p.title+' · '+p.label+' · '+(g==='unknown'?'Grade unknown':'Grade '+g)+' · '+(p.showScore?'With score':'Blank score box')),b);pdfs.append(div);}
}
async function loadEngine(){
 if(qa||!access||document.hidden||!$('nativeExam'))return;
 if(engineForm){await engineTask(engineRefreshMonitor);return;}
 const rev=++engineRev;engineAbort?.abort();engineAbort=new AbortController();try{const r=await engineApi({op:'engine-catalog'},engineAbort.signal);if(!engineActive(rev))return;engineCatalog=r.chapters;$('nativeExam').hidden=false;engineBuildForm();await engineRefreshMonitor(rev);engineStatus('D1 Exam Engine connected');}
 catch(e){if(!engineActive(rev))return;if(e.auth)clear(e.message);else{engineStatus('Native Exam Engine unavailable. Existing Exam remains available.');}}
}

$('nativeExamRefresh')?.addEventListener('click',loadEngine);
refresh();

