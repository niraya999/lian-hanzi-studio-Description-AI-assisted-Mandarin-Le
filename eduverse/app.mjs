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
function notify(t,cls=''){ $('gradeStatus').textContent=t;$('gradeStatus').className='status '+cls; }
function clear(message='Sign in through LHS with your authorized member account.'){
 ++epoch;request?.abort();request=null;access=false;busy=false;roster=[];selected=null;grade=null;checkpoints=[];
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
 $('currentGrade').value=String(grade);if(!keepStudy)$('studyGrade').value='all';showProgress();return true;}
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
 access=true;$('workspace').hidden=false;$('gate').hidden=true;$('logout').hidden=false;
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
 grade=readback.currentGrade;checkpoints=readback.checkpoints;$('currentGrade').value=String(grade);showProgress();notify('Saved · Current Grade '+grade+' · Previous history preserved.','ok');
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
