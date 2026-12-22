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
let examEpoch=0,examRequest=null,examData=null;
function resetExam(){examEpoch++;examRequest?.abort();examRequest=null;examData=null;for(const id of ['examReports','examClosed'])$(id).replaceChildren();$('examSnapshot').textContent='';$('examStatus').textContent='';$('examRefresh').disabled=false;}
function formatExamDate(v){const d=new Date(v);return Number.isFinite(d.valueOf())?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(d)+' WIB':'';}
function renderExam(d){
 $('examReports').replaceChildren();$('examClosed').replaceChildren();
 $('examSnapshot').textContent='Imported closed-exam snapshot · '+formatExamDate(d.snapshotAt)+'. Not a live monitor.';
 const closed=node('details');closed.append(node('summary','Closed exams ('+d.closedRecords.length+')'));
 for(const r of d.closedRecords){const row=node('div',undefined,'exam-record');row.append(node('strong',r.title),node('p',(r.subject||'')+' · Grade '+r.grade+' · '+formatExamDate(r.closesAt),'small muted'));for(const st of r.students||[])row.append(node('p',st.label+' · '+(st.submitted?'Submitted':'No submission')+(Number.isFinite(st.score)?' · Score '+st.score+'/100':''),'small'));closed.append(row);}
 $('examClosed').append(closed);
 for(const r of [...d.reports].sort((a,b)=>a.kind===b.kind?(a.kind==='archive'?(b.archivedAt||0)-(a.archivedAt||0):a.id.localeCompare(b.id)):a.kind==='archive'?-1:1)){
  const card=node('article',undefined,'exam-card');card.append(node('span',r.kind==='archive'?'ARCHIVED':'HISTORICAL','exam-tag'),node('h3',r.title));
  if(r.kind==='historical'){card.append(node('p',r.subtitle||''),node('p','Grade '+r.studyGrade+' · '+r.date+' · '+r.questions+' questions','small muted'),node('p','Score '+r.score+'/100','count'),node('p','Regenerated from verified historical evidence','small muted'));}
  else card.append(node('p',r.student+' · '+formatExamDate(r.archivedAt),'small muted'),node('p',r.showScore?'With score':'Blank score box','small muted'));
  const button=node('button','Download PDF');button.type='button';button.addEventListener('click',()=>downloadExam(r,button));card.append(button);$('examReports').append(card);
 }
 $('examStatus').textContent=d.reports.length+' verified PDF reports · D1';
}
async function loadExam(){
 if(qa){$('examStatus').textContent='Exam history is unavailable in synthetic QA.';return;}
 if(!access||document.hidden)return;
 const rev=++examEpoch;examRequest?.abort();examRequest=new AbortController();const signal=examRequest.signal;$('examStatus').textContent='Loading D1 exam snapshot…';$('examRefresh').disabled=true;
 try{const d=await api({op:'exam-list'},signal);if(rev!==examEpoch||signal.aborted||!access||document.hidden)return;if(d.storage!=='D1'||!Array.isArray(d.reports)||!Array.isArray(d.closedRecords)||d.liveMonitor!=='LEGACY')throw Error('Exam data not verified.');examData=d;renderExam(d);}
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
 if(id==='tab-exam'&&access)loadExam();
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
refresh();

