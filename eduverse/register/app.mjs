const $=id=>document.getElementById(id);
const api='/api/eduverse-d1/enrollment', teacherApi='/api/eduverse-d1/teacher';
async function post(path,data){const r=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store',redirect:'error'});const j=await r.json();if(!r.ok)throw Error(j.error||'UNAVAILABLE');return j;}
const msg=s=>$('status').textContent=s;
const visible=(ids)=>['signIn','register','profile','refresh','logout','copy','teacher'].forEach(k=>$(k).hidden=!ids.includes(k));
function gradeOptions(){for(let n=1;n<=12;n++){const o=document.createElement('option');o.value=String(n);o.textContent='Grade '+n;$('grade').append(o);}}
async function show(p){visible(['profile','refresh','logout',...(p.status==='NOT_REGISTERED'?['register']:[])]);$('profile').textContent=p.displayName?p.displayName+' · '+p.status+(p.currentGrade?' · Current Grade '+p.currentGrade:''):'';
msg(p.status==='NOT_REGISTERED'?'Complete the registration form.':p.status==='PENDING'?'Waiting for teacher approval.':p.status==='APPROVED'?'Registration approved.':'Registration rejected. Contact your teacher.');
$('instructions').value='';
if(p.status==='APPROVED'){const d=await post(api,{op:'instructions'});$('instructions').value=d.instructions;$('copy').hidden=false;}}
async function signIn(){const c=await post(api,{op:'challenge'});visible(['signIn']);msg('Sign in with Google.');
const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;
script.onload=()=>{google.accounts.id.initialize({client_id:c.clientId,nonce:c.nonce,callback:async v=>{try{await show((await post(api,{op:'login',credential:v.credential})).profile);}catch{msg('Sign-in failed. Refresh and try again.');}}});google.accounts.id.renderButton($('google'),{theme:'outline',size:'large'});};script.onerror=()=>msg('Google sign-in is unavailable.');document.head.append(script);}
async function refresh(){try{await show((await post(api,{op:'status'})).profile);}catch(e){if(e.message==='SIGN_IN')await signIn();else throw e;}}
async function run(f){try{await f();}catch(e){msg(e.message==='NOT_ENABLED'?'Student enrollment is not enabled yet.':'Unable to complete request. Try again or contact your teacher.');}}
$('register').addEventListener('submit',e=>{e.preventDefault();run(async()=>show((await post(api,{op:'register',displayName:$('name').value.trim(),requestedGrade:Number($('grade').value)})).profile));});
$('refresh').onclick=()=>run(refresh);$('logout').onclick=()=>run(async()=>{await post(api,{op:'logout'});location.reload();});
$('copyButton').onclick=()=>run(async()=>{await navigator.clipboard.writeText($('instructions').value);msg('Instructions copied. Paste them into Project settings.');});
async function review(){visible(['teacher']);const d=await post(teacherApi,{op:'enroll-list'});$('pending').replaceChildren();for(const p of d.pending){const card=document.createElement('article'), label=document.createElement('p');label.textContent=p.display_name+' · '+p.email+' · Grade '+p.requested_grade;card.append(label);for(const [op,title] of [['enroll-approve','Approve'],['enroll-reject','Reject']]){const button=document.createElement('button');button.textContent=title;button.onclick=()=>run(async()=>{if(!confirm(title+' this registration?'))return;await post(teacherApi,{op,requestId:p.request_id});await review();});card.append(button);} $('pending').append(card);}msg(d.pending.length+' pending registrations.');}
gradeOptions();if(new URLSearchParams(location.search).get('teacher')==='1'){$('title').textContent='Teacher · Student registration review';$('teacherRefresh').onclick=()=>run(review);run(review);}else run(refresh);
