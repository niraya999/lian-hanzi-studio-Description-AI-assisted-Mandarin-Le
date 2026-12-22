const $=id=>document.getElementById(id),ROOT='/api/eduverse-d1/hanzi';
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e;};
const choose=(value,label)=>{const e=make('option',label);e.value=String(value);return e;};
const SKILLS=['vocabulary','reading','listening'],labels={all:'All skills',vocabulary:'Vocabulary',reading:'Reading',listening:'Listening'};
const idGood=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(v);
const levelGood=v=>Number.isInteger(v)&&v>=1&&v<=5;
const attemptGood=v=>typeof v==='string'&&/^hxe-[a-f0-9]{64}$/.test(v);
let access=false,busy=false,student=null,roster=[],catalog=null,attempt=null,cursor=null,position=0,startKey=null,rev=0,bridgeAttempted=false,voice=null,spoken=false,speaking=false,speakSeq=0;
let controller;
function epoch(){controller?.abort();controller=new AbortController();return {n:++rev,signal:controller.signal};}
const current=t=>t.n===rev&&!t.signal.aborted&&!document.hidden;
async function bridge(signal){if(bridgeAttempted)return false;bridgeAttempted=true;try{
 const d=JSON.parse(sessionStorage.getItem('lhs.drive.session.v1')||'null');
 if(!d||typeof d.token!=='string'||d.expires<=Date.now()+30000)return false;
 const r=await fetch('/api/member-session/drive-login',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+d.token},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 const x=r.ok&&await r.json();return x?.authenticated===true&&x.expires>Date.now()/1000;
}catch{return false;}}
async function api(d,signal,allowBridge=true){
 const r=await fetch(ROOT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d),credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(r.status===401&&allowBridge&&await bridge(signal))return api(d,signal,false);
 if(r.status===401)throw Object.assign(Error('Member sign-in required.'),{auth:true});
 if(r.status===403)throw Object.assign(Error('Member or selected student access was denied.'),{auth:true});
 if(!r.ok){const payload=await r.json().catch(()=>null);const code=payload?.error;throw Object.assign(Error(code==='NOT_ENABLED'?'Mock Exam is not enabled yet.':code==='REVISION_CONFLICT'?'Another tab changed this attempt. Reopen it from history.':code==='MATERIAL_UNAVAILABLE'?'This section does not have sufficient verified questions.':code==='INCOMPLETE'?'Answer every question before submitting.':'D1 exam could not be verified.'),{code});}
 const x=await r.json();if(x.storage!=='D1')throw Error('D1 response not verified.');return x;
}
const getScope=()=>[$('level').value,$('mode').value].join(':');
function hasListening(mode){return mode==='all'||mode==='listening';}
function updateVoice(){const v=globalThis.speechSynthesis?.getVoices?.()||[];voice=v.find(x=>/^zh[-_]CN$/i.test(x.lang))||v.find(x=>/^(zh[-_](SG|TW)|cmn([-_]|$)|zh$)/i.test(x.lang))||null; $('voiceStatus').textContent=voice?'Mandarin voice available. Test audio before listening.':'No Mandarin voice detected. Vocabulary and reading remain available; listening requires a Mandarin voice on this device.';control();}
function stopSpeech(){speakSeq++;speaking=false;try{globalThis.speechSynthesis?.cancel();}catch{}}
function playSpeech(text,onComplete,report){if(!voice||!globalThis.SpeechSynthesisUtterance){report('Mandarin audio unavailable. Answer is not marked as listening.');return;}
 stopSpeech();const seq=++speakSeq;const utterance=new SpeechSynthesisUtterance(text);utterance.voice=voice;utterance.lang=voice.lang;utterance.rate=0.88;speaking=true;
 utterance.onend=()=>{if(seq!==speakSeq)return;speaking=false;report('Audio played.');onComplete?.();};
 utterance.onerror=()=>{if(seq!==speakSeq)return;speaking=false;report('Audio could not play. Try again or return to history.');control();};
 try{speechSynthesis.speak(utterance);report('Playing Mandarin audio…');control();}catch{speaking=false;report('Audio could not play.');}
}
function clear(reason='Sign in through LHS using your authorized member account.'){
 rev++;controller?.abort();stopSpeech();access=false;busy=false;student=null;roster=[];catalog=null;attempt=null;cursor=null;startKey=null;spoken=false;
 for(const id of ['student','historyList','question','scoreCard','reviewItems'])$(id).replaceChildren();
 $('setup').hidden=false;$('history').hidden=false;$('taking').hidden=true;$('confirmBox').hidden=true;$('review').hidden=true;$('workspace').hidden=true;$('badge').hidden=true;$('gate').hidden=false;$('gate').replaceChildren(make('h2','Member workspace'),make('p',reason));control();
}
function setStatus(s){$('status').textContent=s;}
function verifyStudent(x){if(!student||x.studentId!==student.studentId||!levelGood(x.currentLevel))throw Error('Student identity not verified.');student.currentLevel=x.currentLevel;$('official').textContent='Official HSK '+x.currentLevel;}
function isSummary(a){return a&&attemptGood(a.id)&&levelGood(a.level)&&['all',...SKILLS].includes(a.mode)&&['IN_PROGRESS','SUBMITTED'].includes(a.status)&&Number.isInteger(a.n)&&a.n===(a.mode==='all'?12:4)&&Number.isInteger(a.answered)&&a.answered>=0&&a.answered<=a.n&&typeof a.startedAt==='string'&&(a.status==='IN_PROGRESS'?a.result===null:validResult(a.result,a.n));}
function validResult(r,n){return r&&r.total===n&&Number.isInteger(r.correct)&&r.correct>=0&&r.correct<=n&&r.percent===Math.round(r.correct*100/n)&&r.skills&&Object.values(r.skills).every(x=>Number.isInteger(x.correct)&&Number.isInteger(x.total)&&x.correct>=0&&x.correct<=x.total&&x.percent===Math.round(x.correct*100/x.total));}
function isAttempt(a){if(!isSummary(a)||!Number.isInteger(a.revision)||a.revision<0||!Array.isArray(a.questions)||!Array.isArray(a.answers)||a.questions.length!==a.n||a.answers.length!==a.n)return false;
 return a.questions.every(q=>idGood(q.id)&&SKILLS.includes(q.skill)&&typeof q.stem==='string'&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(o=>typeof o==='string')&&(q.skill!=='listening'||typeof q.speech==='string')&&(a.status==='SUBMITTED'?Number.isInteger(q.correct)&&q.correct>=0&&q.correct<=3:!Object.hasOwn(q,'correct')))&&a.answers.every(x=>x===null||Number.isInteger(x)&&x>=0&&x<4);
}
function modeReady(){if(!catalog)return false;const level=Number($('level').value),mode=$('mode').value,g=catalog.counts.find(x=>x.level===level);return !!g&&(mode==='all'?SKILLS:[mode]).every(s=>g.skills[s]>=catalog.questionsPerSkill);}
function control(){
 const ok=access&&!busy&&!!student;
 for(const id of ['student','level','mode','refresh','older'])$(id).disabled=!ok||!!attempt;
 $('start').disabled=!ok||!!attempt||!modeReady()||(hasListening($('mode').value)&&!voice);
 $('voiceTest').disabled=!access||busy||!voice;
 $('availability').textContent=catalog?(modeReady()?'Question bank ready':'Insufficient question bank'):'';
 $('leave').disabled=busy;
 $('prev').disabled=busy||!attempt||position===0||attempt.status==='SUBMITTED';
 $('next').disabled=busy||!attempt||position>=attempt.questions.length-1||attempt.status==='SUBMITTED';
 $('submit').disabled=busy||!attempt||attempt.status==='SUBMITTED'||attempt.answers.some(a=>a===null);
 $('confirmSubmit').disabled=busy||$('submit').disabled;
 if(attempt&&attempt.status==='IN_PROGRESS')for(const b of $('question').querySelectorAll('button[data-choice]'))b.disabled=busy||(attempt.questions[position].skill==='listening'&&!spoken&&attempt.answers[position]===null);
 for(const b of $('question').querySelectorAll('.play'))b.disabled=!voice||speaking;
 for(const b of $('historyList').querySelectorAll('button'))b.disabled=busy||!!attempt;
}
function setBusy(value){busy=value;control();}
function showError(e,t,target='status'){if(!current(t))return;if(e.auth){clear(e.message);return;}$(target).textContent=e.message||'D1 response unavailable.';}
function paintHistory(a,more=false){
 if(!more)$('historyList').replaceChildren();
 for(const item of a){const card=make('article',undefined,'exam-card');card.append(make('span',item.status==='SUBMITTED'?'SUBMITTED':'IN PROGRESS','exam-tag'),make('h3','HSK '+item.level+' · '+labels[item.mode]),make('p',new Date(item.startedAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}),'muted small'),make('p',item.result?item.result.percent+'% · '+item.result.correct+'/'+item.result.total+' correct':item.answered+'/'+item.n+' answered'));const b=make('button',item.status==='SUBMITTED'?'View result':'Resume exam');b.type='button';b.addEventListener('click',()=>openAttempt(item.id));card.append(b);$('historyList').append(card);}
 $('historyStatus').textContent=!a.length&&!more?'No exam recorded.':'Saved attempts · private D1';
}
async function history(t,more=false){
 const x=await api({op:'exam-list',studentId:student.studentId,cursor:more?cursor:null},t.signal);if(!current(t))return;verifyStudent(x);
 if(!Array.isArray(x.attempts)||x.attempts.some(a=>!isSummary(a))||!(x.nextCursor===null||attemptGood(x.nextCursor)))throw Error('Exam history not verified.');
 paintHistory(x.attempts,more);cursor=x.nextCursor;$('older').hidden=!cursor;
}
async function loadCatalog(t){
 const x=await api({op:'exam-catalog',studentId:student.studentId},t.signal);if(!current(t))return;
 verifyStudent(x);if(x.kind!=='HSK_DIAGNOSTIC_V1'||x.questionsPerSkill!==4||!Array.isArray(x.counts)||x.counts.length!==5||x.counts.some((g,i)=>g.level!==i+1||SKILLS.some(k=>!Number.isInteger(g.skills?.[k]))))throw Error('Catalog not verified.');catalog=x;await history(t);
}
async function boot(){
 if(busy||document.hidden)return;const t=epoch();setBusy(true);
 try{const d=await api({op:'list'},t.signal);if(!current(t))return;if(!Array.isArray(d.students)||!d.students.length||d.students.some(s=>!idGood(s.studentId)||!levelGood(s.currentLevel)||typeof s.displayName!=='string'))throw Error('No authorized Hanzi learner.');
 roster=d.students;student=roster[0];$('student').replaceChildren(...roster.map(s=>choose(s.studentId,s.displayName)));$('student').value=student.studentId;$('level').value=String(student.currentLevel);access=true;$('gate').hidden=true;$('workspace').hidden=false;$('badge').hidden=false;await loadCatalog(t);if(current(t))setStatus('');
 }catch(e){if(current(t)){if(e.auth||!access)clear(e.message);else setStatus(e.message);}}finally{if(current(t))setBusy(false);}
}
function showAttempt(a){
 attempt=a;$('setup').hidden=true;$('history').hidden=true;$('taking').hidden=false;$('answerStatus').textContent='';$('confirmBox').hidden=true;
 if(a.status==='SUBMITTED'){paintResult();return;}
 $('review').hidden=true;$('question').hidden=false;for(const id of ['prev','next','submit','answered','progress'])$(id).hidden=false;
 position=Math.max(0,a.answers.indexOf(null));paintQuestion();
}
function paintQuestion(reset=true){
 const a=attempt;if(!a||a.status!=='IN_PROGRESS')return;
 if(reset){stopSpeech();spoken=a.answers[position]!==null;}
 $('attemptLabel').textContent='HSK '+a.level+' · '+labels[a.mode];$('position').textContent='Question '+(position+1)+' / '+a.n;
 $('progress').max=a.n;$('progress').value=a.answered;$('answered').textContent=a.answered+' / '+a.n+' answers saved in D1';
 const q=a.questions[position],host=$('question');host.replaceChildren(make('span',labels[q.skill],'exam-tag'),make('h3',q.stem));
 if(q.skill==='listening'){const b=make('button','▶ Play audio','play');b.type='button';b.disabled=!voice||speaking;b.addEventListener('click',()=>playSpeech(q.speech,()=>{spoken=true;control();},s=>{$('answerStatus').textContent=s;}));host.append(b,make('p','Listen to your device’s Mandarin voice. Transcript shown only after submission.','small muted'));}
 const opts=make('div',undefined,'answer-options');q.options.forEach((o,i)=>{const b=make('button',String.fromCharCode(65+i)+'. '+o);b.type='button';b.dataset.choice=String(i);b.setAttribute('aria-pressed',String(a.answers[position]===i));b.addEventListener('click',()=>saveAnswer(q,i));opts.append(b);});host.append(opts);control();
}
function paintResult(){stopSpeech();const a=attempt;$('review').hidden=false;$('question').hidden=true;$('confirmBox').hidden=true;$('attemptLabel').textContent='HSK '+a.level+' · '+labels[a.mode];$('position').textContent='Submitted · D1 confirmed';for(const id of ['prev','next','submit','answered','progress'])$(id).hidden=true;const r=a.result;
 const score=$('scoreCard');score.replaceChildren();const cards=make('div',undefined,'exam-result');
 for(const [label,metric] of [['Total',r],...Object.entries(r.skills).map(([k,v])=>[labels[k],v])]){const c=make('div',undefined,'stat');c.append(make('span',label),make('strong',metric.percent+'%'),make('span',metric.correct+'/'+metric.total+' correct','small'));cards.append(c);}
 score.append(cards,make('p','Diagnostic score only. Official HSK level unchanged.','muted'));const revItems=$('reviewItems');revItems.replaceChildren();
 a.questions.forEach((q,i)=>{const row=make('article',undefined,'exam-review-row');row.append(make('strong',(i+1)+'. '+q.stem),make('p','Your answer: '+q.options[a.answers[i]],a.answers[i]===q.correct?'correct':'incorrect'),make('p','Correct answer: '+q.options[q.correct]));if(q.skill==='listening')row.append(make('p','Transcript: '+q.speech,'muted'));revItems.append(row);});control();}
async function start(){
 if(!access||busy||attempt||!modeReady())return;const level=Number($('level').value),mode=$('mode').value;if(hasListening(mode)&&!voice){setStatus('Mandarin audio unavailable. Select Vocabulary or Reading.');return;}
 const scope=getScope();if(startKey?.scope!==scope)startKey={scope,id:[...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('')};const t=epoch();setBusy(true);setStatus('Preparing exam…');
 try{const x=await api({op:'exam-start',studentId:student.studentId,level,mode,requestId:startKey.id},t.signal);if(!current(t))return;verifyStudent(x);if(!isAttempt(x.attempt)||x.attempt.level!==level||x.attempt.mode!==mode)throw Error('New exam not verified.');startKey=null;setStatus('');showAttempt(x.attempt);
 }catch(e){showError(e,t);}finally{if(current(t))setBusy(false);}
}
async function openAttempt(id){
 if(!access||busy||attempt)return;const t=epoch();setBusy(true);
 try{const x=await api({op:'exam-detail',studentId:student.studentId,attemptId:id},t.signal);if(!current(t))return;verifyStudent(x);if(!isAttempt(x.attempt)||x.attempt.id!==id)throw Error('Exam not verified.');showAttempt(x.attempt);}catch(e){showError(e,t,'historyStatus');}finally{if(current(t))setBusy(false);}
}
async function saveAnswer(q,choice){
 if(!access||busy||!attempt||attempt.status!=='IN_PROGRESS'||attempt.questions[position].id!==q.id||(q.skill==='listening'&&!spoken&&attempt.answers[position]===null))return;const id=attempt.id,t=epoch();setBusy(true);$('answerStatus').textContent='Saving answer…';
 try{const x=await api({op:'exam-answer',studentId:student.studentId,attemptId:id,revision:attempt.revision,questionId:q.id,choice},t.signal);if(!current(t))return;verifyStudent(x);if(!isAttempt(x.attempt)||x.attempt.id!==id||x.attempt.status!=='IN_PROGRESS'||x.attempt.answers[position]!==choice)throw Error('Answer readback did not match.');attempt=x.attempt;paintQuestion(false);$('answerStatus').textContent='Answer saved in D1.';
 }catch(e){showError(e,t,'answerStatus');}finally{if(current(t))setBusy(false);}
}
async function submit(){
 if(!access||busy||!attempt||attempt.status!=='IN_PROGRESS'||attempt.answers.some(a=>a===null)||$('confirmBox').hidden)return;const t=epoch(),id=attempt.id;setBusy(true);$('answerStatus').textContent='Scoring and saving…';
 try{const x=await api({op:'exam-submit',studentId:student.studentId,attemptId:id,revision:attempt.revision,submit:true},t.signal);if(!current(t))return;verifyStudent(x);if(!isAttempt(x.attempt)||x.attempt.id!==id||x.attempt.status!=='SUBMITTED')throw Error('Submission not confirmed.');const check=await api({op:'exam-detail',studentId:student.studentId,attemptId:id},t.signal);if(!current(t))return;verifyStudent(check);if(!isAttempt(check.attempt)||check.attempt.id!==id||JSON.stringify(check.attempt.result)!==JSON.stringify(x.attempt.result))throw Error('Result readback did not match.');attempt=check.attempt;$('answerStatus').textContent='Score saved and verified in D1.';paintResult();
 }catch(e){showError(e,t,'answerStatus');}finally{if(current(t))setBusy(false);}
}
async function leave(){
 if(!access||busy)return;stopSpeech();attempt=null;position=0;spoken=false;$('taking').hidden=true;$('setup').hidden=false;$('history').hidden=false;$('question').replaceChildren();$('reviewItems').replaceChildren();$('scoreCard').replaceChildren();const t=epoch();setBusy(true);try{await history(t);}catch(e){showError(e,t,'historyStatus');}finally{if(current(t))setBusy(false);}
}
$('student').addEventListener('change',async()=>{if(!access||busy||attempt)return;const s=roster.find(x=>x.studentId===$('student').value);if(!s)return;student=s;startKey=null;catalog=null;$('level').value=String(s.currentLevel);$('historyList').replaceChildren();$('historyStatus').textContent='Loading…';const t=epoch();setBusy(true);try{await loadCatalog(t);if(current(t))setStatus('');}catch(e){showError(e,t);}finally{if(current(t))setBusy(false);}});
for(const id of ['level','mode'])$(id).addEventListener('change',()=>{startKey=null;control();});
$('start').addEventListener('click',start);$('voiceTest').addEventListener('click',()=>playSpeech('你好，这是普通话听力测试。',null,v=>{$('voiceStatus').textContent=v;}));
$('refresh').addEventListener('click',async()=>{if(!access||busy||attempt)return;const t=epoch();setBusy(true);try{await loadCatalog(t);}catch(e){showError(e,t);}finally{if(current(t))setBusy(false);}});
$('older').addEventListener('click',async()=>{if(!access||busy||attempt||!cursor)return;const t=epoch();setBusy(true);try{await history(t,true);}catch(e){showError(e,t,'historyStatus');}finally{if(current(t))setBusy(false);}});
$('prev').addEventListener('click',()=>{if(!busy&&position>0){position--;$('confirmBox').hidden=true;paintQuestion();}});$('next').addEventListener('click',()=>{if(!busy&&attempt&&position<attempt.n-1){position++;$('confirmBox').hidden=true;paintQuestion();}});
$('submit').addEventListener('click',()=>{if(!$('submit').disabled)$('confirmBox').hidden=false;});$('cancelSubmit').addEventListener('click',()=>{$('confirmBox').hidden=true;});$('confirmSubmit').addEventListener('click',submit);$('leave').addEventListener('click',leave);
$('level').replaceChildren(...[1,2,3,4,5].map(i=>choose(i,'HSK '+i)));
globalThis.speechSynthesis?.addEventListener?.('voiceschanged',updateVoice);
const bc=typeof BroadcastChannel==='function'?new BroadcastChannel('lhs-member-session'):null;
bc?.addEventListener('message',e=>{if(e.data==='logout'){bridgeAttempted=true;clear('Signed out. Return to LHS.');}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else boot();});window.addEventListener('pagehide',()=>clear());window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
setInterval(async()=>{if(!access||busy||document.hidden||!student)return;const n=rev;try{const r=await api({op:'list'});if(n===rev&&!r.students.some(s=>s.studentId===student.studentId))clear('Member session changed.');}catch{if(n===rev)clear('Member access could not be verified.');}},15000);
updateVoice();boot();
