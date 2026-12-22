const $=id=>document.getElementById(id);
const root='/api/eduverse-d1/hanzi';
const fields=['state','unit','summary','known','review','first','corrected','next'];
const labels={state:'State',unit:'Unit',summary:'Summary',known:'Recognized vocabulary',review:'To review',first:'First attempt',corrected:'After correction',next:'Next session'};
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
const opt=(value,label)=>{const o=make('option',label);o.value=String(value);return o;};
const goodLevel=v=>Number.isInteger(v)&&v>=1&&v<=5;
const goodId=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const goodCheckpoint=(c,id,level)=>c&&/^hzc-[a-f0-9]{64}$/.test(c.checkpointId)&&c.studentId===id&&c.studyLevel===level&&typeof c.date==='string'&&typeof c.savedAt==='string'&&['LEGACY','NATIVE'].includes(c.source)&&fields.every(k=>typeof c.progress?.[k]==='string');
const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;};
let access=false,roster=[],student=null,official=null,study=1,busy=false,rev=0,controller=null,bridgeAttempted=false,cursor=null,attempt=null;
const DRIVE_SESSION_KEY='lhs.drive.session.v1';
async function bridge(signal){
 if(bridgeAttempted)return false;bridgeAttempted=true;let d;
 try{d=JSON.parse(sessionStorage.getItem(DRIVE_SESSION_KEY)||'null');}catch{return false;}
 if(!d||typeof d.token!=='string'||!Number.isFinite(d.expires)||d.expires<=Date.now()+30000)return false;
 try{const r=await fetch('/api/member-session/drive-login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+d.token},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal});if(!r.ok)return false;const j=await r.json();return j.authenticated===true&&Number.isSafeInteger(j.expires)&&j.expires>Date.now()/1000;}catch{return false;}
}
async function api(body,signal,allowBridge=true){
 const r=await fetch(root,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(r.status===401&&allowBridge&&await bridge(signal))return api(body,signal,false);
 if(r.status===401||r.status===403)throw Object.assign(Error('Member sign-in required'),{auth:true});
 if(!r.ok||!/^application\/json\b/i.test(r.headers.get('content-type')||''))throw Error(r.status===409?'Record changed or retry conflict. Refresh and verify.':'D1 response unavailable.');
 const d=await r.json();if(d.storage!=='D1')throw Error('D1 data not verified.');return d;
}
function clearForm(){
 $('date').value=today();$('state').value='IN_PROGRESS';
 for(const k of fields.filter(k=>k!=='state'))$(k).value='';
 $('reviewed').checked=false;attempt=null;$('saveStatus').textContent='';
}
function controls(){
 const selected=access&&!!student;
 for(const k of ['student','currentLevel','studyLevel','saveCheckpoint','refresh','moreHistory'])$(k).disabled=!selected||busy;
 $('refresh').disabled=!access||busy;
 $('saveLevel').disabled=!selected||busy||!goodLevel(Number($('currentLevel').value))||Number($('currentLevel').value)===official;
}
function clear(message='Sign in through LHS using your authorized member account.'){
 rev++;controller?.abort();controller=null;access=false;student=null;official=null;roster=[];study=1;cursor=null;busy=false;
 for(const k of ['student','levels','resume','history'])$(k).replaceChildren();
 for(const k of ['historyStatus','archiveCount','levelStatus'])$(k).textContent='';
 clearForm();$('workspace').hidden=true;$('logout').hidden=true;$('d1Badge').hidden=true;$('gate').hidden=false;
 $('gate').replaceChildren(make('h2','Member access required'),make('p',message));controls();
}
function begin(){controller?.abort();controller=new AbortController();return {n:++rev,signal:controller.signal};}
const valid=t=>t.n===rev&&!t.signal.aborted&&!document.hidden;
function failure(e,t,target){if(!valid(t))return;if(e.auth)clear(e.message);else $(target).textContent=e.message||'D1 response unavailable.';}
function checkInfo(d,id){if(d.studentId!==id||!goodLevel(d.currentLevel))throw Error('Student identity not verified.');}
function cpCard(c,compact=false){
 const card=make(compact?'details':'article');
 card.append(make(compact?'summary':'h3',c.progress.unit+' · '+c.date+' · '+c.progress.state.replaceAll('_',' ')));
 card.append(make('p','HSK '+c.studyLevel+' · '+(c.source==='LEGACY'?'Migrated record':'D1 record'),'muted small'));
 for(const k of fields.filter(k=>!['state','unit'].includes(k)))if(c.progress[k]){card.append(make('strong',labels[k]),make('pre',c.progress[k]));}return card;
}
function paintLevels(info){
 if(!Array.isArray(info.levels)||info.levels.length!==5||info.levels.some((x,i)=>x.level!==i+1||!Number.isInteger(x.count)||x.count<0))throw Error('Level summary not verified.');
 $('levels').replaceChildren(...info.levels.map(x=>{const b=make('button','HSK '+x.level+' · '+x.count+' saved');b.type='button';b.setAttribute('aria-pressed',String(x.level===study));b.addEventListener('click',()=>chooseStudy(x.level));return b;}));
 $('archiveCount').textContent=Number(info.reconciled||0)+' reconciled legacy pending record(s) · '+Number(info.pendingReview||0)+' pending review. Neither adds a second checkpoint.';
}
async function loadPage(id,level,t,more=false){
 const d=await api({op:'history',studentId:id,studyLevel:level,cursor:more?cursor:null},t.signal);
 if(!valid(t))return;
 checkInfo(d,id);if(d.studyLevel!==level||!Array.isArray(d.checkpoints)||d.checkpoints.some(c=>!goodCheckpoint(c,id,level))||!(d.nextCursor===null||/^hzc-[a-f0-9]{64}$/.test(d.nextCursor)))throw Error('Checkpoint data not verified.');
 if(!more)$('history').replaceChildren();$('history').append(...d.checkpoints.map(c=>cpCard(c,true)));cursor=d.nextCursor;$('moreHistory').hidden=cursor===null;
 $('historyStatus').textContent=d.checkpoints.length===0&&!more?'No saved checkpoint for this level.':'Saved checkpoints · HSK '+level+(cursor?' · more available':'');
}
async function loadView(t){
 const id=student,level=study;
 const info=await api({op:'overview',studentId:id},t.signal);
 if(!valid(t))return;
 checkInfo(info,id);official=info.currentLevel;$('currentLevel').value=String(official);$('studyLevel').value=String(level);paintLevels(info);
 const d=await api({op:'resume',studentId:id,studyLevel:level},t.signal);
 if(!valid(t))return;
 checkInfo(d,id);if(d.studyLevel!==level||!(d.checkpoint===null&&d.status==='NO_CHECKPOINT'||goodCheckpoint(d.checkpoint,id,level)&&d.status==='RESUME_CONFIRMED'))throw Error('Resume data not verified.');
 $('resume').replaceChildren(make('h3','Latest checkpoint · HSK '+level),d.checkpoint?cpCard(d.checkpoint):make('p','No saved checkpoint yet.','muted'));
 await loadPage(id,level,t);
}
async function chooseStudy(level){
 if(!access||busy||!goodLevel(level)||level===study)return;
 study=level;clearForm();const t=begin();busy=true;controls();$('resume').replaceChildren();$('history').replaceChildren();$('historyStatus').textContent='Loading…';
 try{await loadView(t);}catch(e){failure(e,t,'historyStatus');}finally{if(valid(t)){busy=false;controls();}}
}
async function refresh(){
 if(document.hidden||busy)return;const t=begin();busy=true;controls();
 try{
 const d=await api({op:'list'},t.signal);
 if(!valid(t))return;
 if(!Array.isArray(d.students)||d.students.some(s=>!goodId(s.studentId)||!goodLevel(s.currentLevel)||typeof s.displayName!=='string'))throw Error('Student roster not verified.');
 roster=d.students;const s=roster.find(x=>x.studentId===student)||roster[0];const same=s?.studentId===student;
 student=s?.studentId??null;official=s?.currentLevel??null;if(!same)study=official??1;
 $('student').replaceChildren(...roster.map(s=>opt(s.studentId,s.displayName)));$('student').value=student??'';
 access=true;$('workspace').hidden=false;$('gate').hidden=true;$('logout').hidden=false;$('d1Badge').hidden=false;
 if(student)await loadView(t);else $('historyStatus').textContent='No active students.';
 }catch(e){if(valid(t))clear(e.message);}finally{if(valid(t)){busy=false;controls();}}
}
$('student').addEventListener('change',async()=>{
 if(!access||busy)return;const s=roster.find(x=>x.studentId===$('student').value);if(!s)return;
 student=s.studentId;official=s.currentLevel;study=official;clearForm();$('resume').replaceChildren();$('history').replaceChildren();$('levels').replaceChildren();
 const t=begin();busy=true;controls();try{await loadView(t);}catch(e){failure(e,t,'historyStatus');}finally{if(valid(t)){busy=false;controls();}}
});
$('currentLevel').addEventListener('change',controls);
$('studyLevel').addEventListener('change',()=>chooseStudy(Number($('studyLevel').value)));
$('saveLevel').addEventListener('click',async()=>{
 if(!access||busy||!student)return;const n=Number($('currentLevel').value);if(!goodLevel(n)||n===official)return;
 const t=begin();busy=true;controls();$('levelStatus').textContent='Saving…';
 try{const d=await api({op:'level',studentId:student,expectedLevel:official,newLevel:n},t.signal);
 if(!valid(t))return;checkInfo(d,student);if(d.currentLevel!==n||d.status!=='LEVEL_CONFIRMED')throw Error('Official level not confirmed.');await loadView(t);if(valid(t))$('levelStatus').textContent='Official HSK '+n+' saved. Earlier history preserved.';
 }catch(e){failure(e,t,'levelStatus');}finally{if(valid(t)){busy=false;controls();}}
});
$('checkpointForm').addEventListener('submit',async ev=>{
 ev.preventDefault();if(!access||busy||!student||!$('reviewed').checked)return;
 const progress=Object.fromEntries(fields.map(k=>[k,$(k).value.trim()]));
 if(!progress.unit||!progress.summary||!$('date').value)return;
 const body={op:'save',studentId:student,studyLevel:study,date:$('date').value,progress,reviewed:true};
 const fingerprint=JSON.stringify(body);
 if(attempt?.fingerprint!==fingerprint)attempt={fingerprint,id:[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('')};
 const t=begin();busy=true;controls();$('saveStatus').textContent='Saving…';
 try{const d=await api({...body,requestId:attempt.id},t.signal);if(!valid(t))return;checkInfo(d,student);if(!['SAVED','ALREADY_SAVED'].includes(d.status)||!goodCheckpoint(d.checkpoint,student,study)||d.checkpoint.date!==body.date||fields.some(k=>d.checkpoint.progress[k]!==progress[k]))throw Error('Save not verified. Review history before retrying.');
 const accepted=d.checkpoint.checkpointId;const readback=await api({op:'checkpoint',studentId:student,checkpointId:accepted},t.signal);if(!valid(t))return;checkInfo(readback,student);if(!goodCheckpoint(readback.checkpoint,student,study)||readback.checkpoint.checkpointId!==accepted||readback.checkpoint.date!==body.date||fields.some(k=>readback.checkpoint.progress[k]!==progress[k]))throw Error('Exact checkpoint readback failed. Refresh before retrying.');await loadView(t);if(!valid(t))return;
 clearForm();$('saveStatus').textContent='Saved in D1 · '+accepted.slice(0,12)+'… · HSK '+study+' (official level '+official+' unchanged).';
 }catch(e){failure(e,t,'saveStatus');}finally{if(valid(t)){busy=false;controls();}}
});
$('moreHistory').addEventListener('click',async()=>{if(!access||busy||!cursor)return;const t=begin();busy=true;controls();try{await loadPage(student,study,t,true);}catch(e){failure(e,t,'historyStatus');}finally{if(valid(t)){busy=false;controls();}}});
$('refresh').addEventListener('click',refresh);
const bc=typeof BroadcastChannel==='function'?new BroadcastChannel('lhs-member-session'):null;
bc?.addEventListener('message',e=>{if(e.data==='logout'){bridgeAttempted=true;clear('Signed out. Return to LHS to sign in.');}});
$('logout').addEventListener('click',async()=>{bridgeAttempted=true;try{sessionStorage.removeItem(DRIVE_SESSION_KEY);localStorage.removeItem('lhs.drive.linked');}catch{}clear('Signing out…');try{const r=await fetch('/api/member-session/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error'});if(!r.ok||(await r.json()).authenticated!==false)throw Error();bc?.postMessage('logout');clear('Signed out. Return to LHS to sign in.');}catch{clear('Sign out not confirmed. Return to LHS and retry.');}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else refresh();});window.addEventListener('pagehide',()=>clear());window.addEventListener('pageshow',e=>{if(e.persisted)refresh();});
setInterval(async()=>{if(!access||busy||document.hidden)return;const n=rev;try{const d=await api({op:'list'});if(n===rev&&!d.students.some(s=>s.studentId===student))clear('Member session changed.');}catch{if(n===rev)clear('Member session could not be verified.');}},15000);
for(const k of ['currentLevel','studyLevel'])$(k).replaceChildren(...[1,2,3,4,5].map(g=>opt(g,'HSK '+g)));
clearForm();refresh();

