import {createHash,randomUUID} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {packageCandidate,pins as previous,verifyD1Attestation} from './lhs-eduverse-staging.mjs';
import {pins as prior,verifyGitInputs,verifyRetained,replaceUiAsset,continuityEntry} from './lhs-continuity-staging.mjs';
import {rewriteBackend,rewriteHtml,rewriteHtmlLegacy,oldClient,pins as oauth} from './lhs-oauth-staging.mjs';
import {instrumentDriveBridge} from './lhs-drive-bridge-diagnostics.mjs';
import {assetEntries} from './lhs-staging-release.mjs';

const previousDiagnostics=Object.freeze({
  version:'e51b0e52-8868-46e4-87a8-7c9e9e5a1ece',
  deployment:'b79f64c6-9ab9-4566-b675-8aa3b3e5e1ce',
  latest:'e51b0e52-8868-46e4-87a8-7c9e9e5a1ece'
});
export const pins=Object.freeze({
  version:'010eaed3-6d4a-4ffd-a28c-91534cc44fd0',
  deployment:'7229948d-d902-48dd-8642-b5c93281d7b3',
  latest:'42fb1658-4533-4c9f-b4dc-f6e46442f999',
  servedRoot:'0fe4c0da45d69e61b778773b4a56c751c81cf5d9903ae94c19a472f08b1ba6fe'
});
export const sessionProvenance=Object.freeze({
  base:'797303f09af2c2a473420dfeae6914afff323564',
  head:'0d1556e33ce2c34f40fb4d91e5574152789b7d6b'
});
const check=(ok,code)=>{if(!ok)throw Error(code);};
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const hash=x=>createHash('sha256').update(x).digest('hex');
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
// Never log URLs, request headers, bodies or provider messages. The phase is
// selected by the caller, so a failed upload can be distinguished from a
// failed read of the newly uploaded version without retrying either operation.
export async function checkedCloudflareRequest(fetcher,url,init,phase,emit=event=>console.error(JSON.stringify(event))){
  check(['active-read','latest-read','version-read','upload-post','uploaded-version-read','deploy-post','rollback-post'].includes(phase),'API_PHASE');
  let response;
  try{response=await fetcher(url,init);}catch{
    emit({stage:'api-failed',phase,status:null});throw Error('API_NETWORK');
  }
  const body=await response.json().catch(()=>null);
  if(!response.ok||!body?.success){
    emit({stage:'api-failed',phase,status:response.status});throw Error('API_'+response.status);
  }
  return body.result;
}
// A successful upload may not yet be readable. Retry only this exact version
// GET on 404; never retry an upload or deployment, or substitute "latest".
export async function readUploadedVersion(id,rollback,read,{sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
  check(uuid(id)&&id!==rollback,'UPLOAD_ID');
  const delays=[1000,2000,4000];
  for(let attempt=0;;attempt++){
    let result;
    try{result=await read(id);}catch(error){
      if(!(error instanceof Error)||error.message!=='API_404'||attempt>=delays.length)throw error;
      await sleep(delays[attempt]);continue;
    }
    check(result?.id===id,'UPLOAD_ID');return result;
  }
}
export function verifyDiagnosticInputs(){
  verifyGitInputs();
  try{
    const changed=git('diff','--name-only',sessionProvenance.base,sessionProvenance.head).toString().trim().split('\n').sort();
    check(ordered(changed)===ordered(['scripts/lhs-oauth-staging.mjs','scripts/lhs-oauth-staging.test.mjs'].sort()),'SESSION_PROVENANCE');
    for(const [path,sha] of [['scripts/lhs-oauth-staging.mjs','fa83ac26db81f34fa18fb10f0fb8b159b57f6a03'],
      ['scripts/lhs-oauth-staging.test.mjs','41d50c28fa4b18512a51eb394cfd5d2e4dde3d3a']])
      check(git('rev-parse',sessionProvenance.head+':'+path).toString().trim()===sha,'SESSION_PROVENANCE');
  }catch{throw Error('SESSION_PROVENANCE');}
}
export function verifyExactModules(version,expected){
  check(Array.isArray(version?.modules)&&version.modules.length===expected.size,'CURRENT_MODULES');
  const names=new Set();
  for(const m of version.modules){
    check(!names.has(m.name)&&expected.has(m.name)&&hash(Buffer.from(m.content_base64||'','base64'))===hash(expected.get(m.name)),'CURRENT_MODULE_HASH');
    names.add(m.name);
  }
}
export function buildDiagnosticBundle(current,baseline,original,ns){
  check(current.id===previousDiagnostics.version,'CURRENT_VERSION');
  // Reconstruct both predecessors from their immutable source and reviewed
  // commits. The live module must match the complete reconstructed bundle.
  const expected=verifyRetained(baseline,original,ns);
  verifyExactModules(current,expected.modules);
  const raw=Buffer.from(original.modules[0].content_base64,'base64');
  const base=packageCandidate(raw,ns);
  const ui=git('show',prior.candidate+':member-session-ui.js');
  check(hash(ui)===prior.newUi,'UI_HASH');
  const reader=git('show',prior.base+':living-book-engine/epub-reader.mjs');
  const source=replaceUiAsset(base.modules.get('stage-s1-entry.js'),hash(reader),ui);
  // The same HTML transform runs on the protected QA shell. Verify its
  // contract while the pinned private bundle is available, before upload.
  const shell=assetEntries(source,hash(reader)).filter(x=>x.path==='/download-qa.html');
  check(shell.length===1,'QA_SHELL');
  subjectStagingHtml(Buffer.from(shell[0].value,'base64').toString('utf8'));
  const bridge=instrumentDriveBridge(rewriteBackend(source.toString('utf8')));
  const modules=new Map(expected.modules);
  modules.set('stage-s1-entry.js',Buffer.from(bridge));
  modules.set('oauth-entry.js',Buffer.from(continuityEntry(ui)));
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {...expected,modules};
}

export function subjectHtmlPostprocess(s){
  const replace=(a,b)=>{
    if(s.split(a).length!==2)throw Error('SUBJECT_CONTRACT');
    s=s.replace(a,()=>b);
  };
  replace("scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false",
    "scope:'https://www.googleapis.com/auth/drive.readonly openid email',include_granted_scopes:false");
  // A cached pre-OIDC token must not be restored after this staging change.
  replace('JSON.stringify({token,expires,upload:syncWrite,clientId:',
    'JSON.stringify({token,expires,upload:syncWrite,subjectVersion:1,clientId:');
  replace('if(!v||v.clientId!==','if(!v||v.subjectVersion!==1||v.clientId!==');
  replace('if(r.error||!r.access_token){failed();return}',
    `if(r.error||!r.access_token||!['openid','https://www.googleapis.com/auth/drive.readonly'].every(s=>(r.scope||'').split(/\\s+/).includes(s))||!['email','https://www.googleapis.com/auth/userinfo.email'].some(s=>(r.scope||'').split(/\\s+/).includes(s))){failed();return}`);
  return s;
}
export function subjectStagingHtml(html){return subjectHtmlPostprocess(rewriteHtml(html));}
export function subjectEntrySource(ui){
  let s=continuityEntry(ui);
  const once=(a,b,c)=>{check(a.split(b).length===2,'SUBJECT_CONTRACT');return a.replace(b,()=>c);};
  s=once(s,'export default {async fetch(req,env,ctx){',subjectHtmlPostprocess.toString()+'\nexport default {async fetch(req,env,ctx){');
  return once(s,'const body=rewriteHtml(new TextDecoder().decode(bytes)),headers=',
    'const body=subjectHtmlPostprocess(rewriteHtml(new TextDecoder().decode(bytes))),headers=');
}

// These are the successful protected deployment's receipts, not a floating
// latest-version selector. A later deployment or upload requires a new review.
export const stableEntryPins=Object.freeze({
  version:'1fe097e3-997f-4cbf-82cd-fc891d6be993',
  deployment:'6d4fbd0b-cfa7-4d40-8e42-bf3b4afd5145',
  latest:'1fe097e3-997f-4cbf-82cd-fc891d6be993'
});

// Runs only inside the generated staging Worker. The existing dashboard
// handler checks the server session, owner binding and session expiry. Its
// success alone is insufficient: the existing protected shell must also pass.
export async function stableOwnerEntry(req,env,ctx,base,namespace,revision){
  const url=new URL(req.url),origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
  if(url.pathname!=='/qa/member-candidate')return null;
  const deny=()=>new Response('Not found',{status:404,headers:{'Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer','X-LHS-Stable-Revision':revision}});
  // A tester may follow the stable link from another site. Permit only a
  // top-level navigation; cross-site fetches and frames remain denied.
  const site=req.headers.get('Sec-Fetch-Site');
  const topLevel=site==='cross-site'&&req.headers.get('Sec-Fetch-Mode')==='navigate'&&
    req.headers.get('Sec-Fetch-Dest')==='document';
  if(req.method!=='GET'||url.origin!==origin||url.search||env.STAGING_ONLY!=='1'||
    env.MEMBER_ORIGIN!==origin||!/^\/__edlqa_[a-f0-9]{32}$/.test(namespace||'')||
    (req.headers.has('Origin')&&req.headers.get('Origin')!==origin)||
    (site!==null&&!['same-origin','none'].includes(site)&&!topLevel))return deny();
  const cookie=req.headers.get('Cookie');
  if(!cookie)return deny();
  try{
    const probe=path=>base.fetch(new Request(origin+path,{method:'GET',headers:{Cookie:cookie}}),env,ctx);
    const dashboard=await probe('/eduverse/');
    if(dashboard.status!==200||!dashboard.headers.get('Content-Type')?.includes('text/html'))return deny();
    const shell=await probe(namespace+'/download-qa.html');
    if(shell.status!==200||!shell.headers.get('Content-Type')?.includes('text/html'))return deny();
    return new Response(null,{status:303,headers:{Location:namespace+'/download-qa.html',
      'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',Vary:'Cookie'}});
  }catch{return deny();}
}

export function stableEntrySource(source,namespace,revision=randomUUID()){
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(namespace||''),'QA_NAMESPACE');
  check(uuid(revision),'STABLE_REVISION');
  const marker='  const r=await base.fetch(req,env,ctx), p=new URL(req.url).pathname;';
  check(source.split(marker).length===2,'STABLE_ENTRY_CONTRACT');
  return source.replace(marker,()=>
    '  const stable=await ('+stableOwnerEntry.toString()+')(req,env,ctx,base,'+JSON.stringify(namespace)+','+JSON.stringify(revision)+');\n'+
    '  if(stable)return stable;\n'+marker);
}

// Reconstruct and compare every deployed module before changing the entry.
// No upload or deployment is performed by this helper.
export function buildStableEntryBundle(current,old,diagnostic,baseline,original,namespace,stableRevision=randomUUID()){
  check(current?.id===stableEntryPins.version,'CURRENT_VERSION');
  check(uuid(stableRevision),'STABLE_REVISION');
  const expected=buildBundle(old,diagnostic,baseline,original,namespace);
  verifyExactModules(current,expected.modules);
  const modules=overlayStableEntry(expected.modules,namespace,stableRevision);
  verifySyntax(modules);
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {...expected,modules,stableRevision};
}

// Recover only the random revision embedded by the reviewed transform. It is
// never trusted by itself. The reconstructed complete module set is compared
// byte for byte before the uploaded version is reported as verified.
export function extractStableRevision(version,namespace){
  const entry=version?.modules?.filter(m=>m.name==='oauth-entry.js');
  check(entry?.length===1,'STABLE_REVISION');
  const source=Buffer.from(entry[0].content_base64||'','base64').toString('utf8');
  const prefix='  const stable=await ('+stableOwnerEntry.toString()+')(req,env,ctx,base,'+JSON.stringify(namespace)+',';
  const parts=source.split(prefix);check(parts.length===2,'STABLE_REVISION');
  const match=parts[1].match(/^"([a-f0-9-]{36})"\);\n/);
  check(match&&uuid(match[1]),'STABLE_REVISION');return match[1];
}

export function overlayStableEntry(expected,namespace,revision){
  check(expected instanceof Map&&ordered([...expected.keys()].sort())===ordered(
    ['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js','oauth-entry.js'].sort()),'MODULES');
  const modules=new Map(expected);
  modules.set('oauth-entry.js',Buffer.from(stableEntrySource(modules.get('oauth-entry.js').toString('utf8'),namespace,revision)));
  return modules;
}

export function verifyStableDeployment(deployment,latest){
  assertDeploymentState(deployment,stableEntryPins.deployment,stableEntryPins.version);
  assertLatestVersion(latest,stableEntryPins.latest);
}

export async function waitForStableEntry(fetcher,revision,{
  attempts=20,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
}={}){
  check(uuid(revision),'STABLE_REVISION');
  for(let i=0;i<attempts;i++){
    const r=await fetcher(origin+'/qa/member-candidate',{redirect:'manual',cache:'no-store'});
    check(r.status===404&&!r.headers.has('Location'),'STABLE_DENIAL');
    const marker=r.headers.get('X-LHS-Stable-Revision');
    if(marker!==null){check(marker===revision,'STABLE_REVISION');return;}
    if(i+1<attempts)await sleep(1500);
  }
  throw Error('READINESS_TIMEOUT');
}

// Reverse only the reviewed subject transform, then verify the older pinned
// root and reproduce the exact bytes. Unknown or duplicate markers fail closed.
export function reverseSubjectHtml(served){
  const once=(s,a,b)=>{check(s.split(a).length===2,'ROOT_HASH');return s.replace(a,()=>b);};
  let old=once(served,"scope:'https://www.googleapis.com/auth/drive.readonly openid email'",
    "scope:'https://www.googleapis.com/auth/drive.readonly'");
  old=once(old,'JSON.stringify({token,expires,upload:syncWrite,subjectVersion:1,clientId:',
    'JSON.stringify({token,expires,upload:syncWrite,clientId:');
  old=once(old,'if(!v||v.subjectVersion!==1||v.clientId!==','if(!v||v.clientId!==');
  const guarded=`if(r.error||!r.access_token||!['openid','https://www.googleapis.com/auth/drive.readonly'].every(s=>(r.scope||'').split(/\\s+/).includes(s))||!['email','https://www.googleapis.com/auth/userinfo.email'].some(s=>(r.scope||'').split(/\\s+/).includes(s))){failed();return}`;
  old=once(old,guarded,'if(r.error||!r.access_token){failed();return}');
  check(subjectHtmlPostprocess(old)===served,'ROOT_HASH');return old;
}
export function verifyStableRoot(bytes){
  const served=Buffer.from(bytes).toString('utf8'),old=reverseSubjectHtml(served);
  const expected=verifyRoot(old);
  check(hash(served)===expected,'ROOT_HASH');return expected;
}
export function repairInstrumentedBridge(source){
  const start='async function bridgeDriveSession(',end='\n}\n__name(bridgeDriveSession,';
  check(source.split(start).length===2&&source.split(end).length===2,'SUBJECT_CONTRACT');
  const a=source.indexOf(start),z=source.indexOf(end,a);check(z>a,'SUBJECT_CONTRACT');
  const once=(s,x,y)=>{check(s.split(x).length===2,'SUBJECT_CONTRACT');return s.replace(x,()=>y);};
  let b=source.slice(a,z);
  b=once(b,'let info, about;','let info, about, identity;');
  b=once(b,' || !/^[0-9]{1,30}$/.test(info.sub || "")','');
  b=once(b,' else if (!/^[0-9]{1,30}$/.test(info.sub || "")) console.warn("lhs-staging-drive-bridge:SUBJECT_FORMAT");','');
  b=once(b,'!scopes.includes("https://www.googleapis.com/auth/drive.readonly")',
    '!scopes.includes("openid") || !(scopes.includes("email") || scopes.includes("https://www.googleapis.com/auth/userinfo.email")) || !scopes.includes("https://www.googleapis.com/auth/drive.readonly")');
  b=once(b,'\n  } catch {',[
'\n    const u = await googleFetch("https://openidconnect.googleapis.com/v1/userinfo", { method: "GET", headers: { Authorization: "Bearer " + token, "Cache-Control": "no-store" }, redirect: "manual", cf: { cacheTtl: 0 }, signal: AbortSignal.timeout(8000) });',
'    if (!u.ok) return reply(401, { error: "SIGN_IN" });',
'    identity = await u.json();',
'    if (typeof identity.sub !== "string" || !/^[0-9]{1,30}$/.test(identity.sub) || ![true, "true"].includes(identity.email_verified) || identity.email !== about.user.emailAddress || (info.sub !== undefined && info.sub !== identity.sub)) { console.warn("lhs-staging-drive-bridge:SUBJECT"); return reply(403, { error: "NOT_ALLOWED" }); }',
'  } catch {'].join('\n'));
  b=once(b,'bound?.subject !== info.sub','bound?.subject !== identity.sub');
  return source.slice(0,a)+b+source.slice(z);
}
export function verifySyntax(modules){
  for(const [name,bytes] of modules){
    check(/^[a-z0-9-]+[.]js$/.test(name),'MODULE_NAME');
    const p=spawnSync(process.execPath,['--check','--input-type=module'],{input:bytes,timeout:30000,maxBuffer:1024*1024});
    check(p.status===0&&!p.error,'MODULE_SYNTAX');
  }
}
export function buildBundle(current,diagnostic,baseline,original,ns){
  check(current.id===pins.version,'CURRENT_VERSION');
  const priorBundle=buildDiagnosticBundle(diagnostic,baseline,original,ns);
  check(priorBundle.paths.length===51&&new Set(priorBundle.paths).size===51,'QA_PATHS');
  check(ordered([...priorBundle.modules.keys()].sort())===ordered(['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js','oauth-entry.js'].sort()),'MODULES');
  verifyExactModules(current,priorBundle.modules);
  verifySyntax(priorBundle.modules);
  const modules=new Map(priorBundle.modules);
  modules.set('stage-s1-entry.js',Buffer.from(repairInstrumentedBridge(modules.get('stage-s1-entry.js').toString('utf8'))));
  const ui=git('show',prior.candidate+':member-session-ui.js');
  check(hash(ui)===prior.newUi,'UI_HASH');
  modules.set('oauth-entry.js',Buffer.from(subjectEntrySource(ui)));
  verifySyntax(modules);
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {...priorBundle,modules};
}

export function verifyRoot(served){
  check(hash(served)===pins.servedRoot,'ROOT_HASH');
  const once=(s,a,b)=>{check(s.split(a).length===2,'ROOT_CONTRACT');return s.replace(a,()=>b);};
  const client=JSON.stringify(oauth.client);
  let raw=once(served,'JSON.stringify({token,expires,upload:syncWrite,clientId:'+client+'})','JSON.stringify({token,expires,upload:syncWrite})');
  raw=once(raw,"if(!v||v.clientId!=="+client+"||typeof v.token!=='string'","if(!v||typeof v.token!=='string'");
  raw=once(once(raw,oauth.client,oldClient),"scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false",
    "scope:'https://www.googleapis.com/auth/drive.readonly'+(!readOnly&&(syncAuth||getPref(uploadPref)==='1')?' '+syncScope:''),include_granted_scopes:true");
  check(hash(raw)===oauth.root&&rewriteHtml(raw)===served,'ROOT_HASH');
  return hash(subjectHtmlPostprocess(served));
}

const bindings=v=>v.bindings??v.resources?.bindings;
const config=v=>v.assets?.config??v.resources?.assets?.config;
function runtime(v){const r=v.resources?.script_runtime??v.script_runtime??{};return {
  date:v.compatibility_date??r.compatibility_date,flags:v.compatibility_flags??r.compatibility_flags??[],
  usage:r.usage_model??v.usage_model,placement:v.placement??r.placement??v.resources?.placement,
  cache:v.cache_options??r.cache_options,limits:v.limits??r.limits,
  containers:v.containers??v.resources?.containers??[],exports:v.exports??r.exports};}
const bindingView=b=>b.map(x=>({name:x.name,type:x.type,...(x.type==='plain_text'?{text:x.text}:{}),
  ...(x.type==='d1'?{id:x.database_id??x.id}:{})})).sort((a,b)=>a.name.localeCompare(b.name));
const list=x=>Array.isArray(x)?x:x?.deployments??x?.versions??[];
const expectedBindings=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text','MEMBER_ORIGIN:plain_text',
  'MEMBER_SESSIONS:d1','EDUVERSE_DB:d1','PILOT_ENABLED:plain_text','PILOT_HOSTED_DOMAIN:plain_text',
  'STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
// Never emit arbitrary exception messages from fetch, provider or runtime errors.
export function smokeFailureReason(error){
  const allowed=new Set(['ACTIVE_DRIFT','ROOT_STATUS','ROOT_UNVERIFIED','READINESS_TIMEOUT',
    'QA_GATE','DASHBOARD_GATE','CONTROL','ROOT_CHANGED','CONTROL_CHANGED','STABLE_DENIAL','STABLE_REVISION']);
  return allowed.has(error?.message)?error.message:'UNEXPECTED';
}
export function assertDeploymentState(d,id,vid){
  check(d?.id===id&&d.versions?.length===1&&d.versions[0].version_id===vid&&
    d.versions[0].percentage===100,'ACTIVE_DRIFT');
}
export function assertLatestVersion(v,id){check(v?.id===id,'LATEST_DRIFT');}
// The protected lhs-staging job supplies the per-dispatch confirmation. Global
// flags stay off, including while a run waits for its required reviewer.
export const activationPins=Object.freeze({
  version:'e7b18d8a-dcc4-4ee4-a7d5-03ca34b74b44',
  digest:'e7475ba58a44e2ba441befc6be79c513eb8d745cfbdc350235ff2899d3e7910b'
});
export function verifyReleaseAuthorization(e){
  const mode=e.RELEASE_MODE??'preflight';
  check(['preflight','inspect-upload','deploy','activate-verified'].includes(mode),'MODE');
  check(e.STAGING_DEPLOY_ENABLED==='false'&&e.STAGING_OAUTH_DEPLOY_ENABLED==='false','DEPLOY_FLAG');
  const confirmation=e.STAGING_OAUTH_RUN_CONFIRMATION??'';
  if(mode==='preflight'){check(confirmation==='','RUN_CONFIRMATION');return mode;}
  check(mode==='deploy'?confirmation==='0094f6ffcf107192133ed26197223e231ad32b31':
    mode==='activate-verified'?confirmation===activationPins.version:confirmation==='','RUN_CONFIRMATION');
  check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
    e.GITHUB_REPOSITORY==='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le'&&
    e.GITHUB_REF==='refs/heads/main'&&
    e.GITHUB_WORKFLOW_REF==='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main'&&
    /^[1-9][0-9]*$/.test(e.GITHUB_RUN_ID??'')&&e.GITHUB_RUN_ATTEMPT==='1'&&
    /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')&&e.GITHUB_WORKFLOW_SHA===e.GITHUB_SHA,'RUN_CONTEXT');
  if(mode==='inspect-upload'||mode==='activate-verified')check(e.STABLE_ENTRY==='true','STABLE_MODE');
  if(mode==='inspect-upload')return mode;
  check(e.STAGING_OAUTH_AUTHORIZED_RUN_ID===e.GITHUB_RUN_ID,'RUN_AUTHORIZATION');
  return mode;
}
function verifyStagingConfiguration(current,e){
  const bs=bindings(current),cfg=config(current),rt=runtime(current);
  check(Array.isArray(bs)&&ordered(bs.map(b=>b.name+':'+b.type).sort())===ordered(expectedBindings),'BINDINGS');
  const val=n=>bs.find(b=>b.name===n)?.text;
  check(val('GOOGLE_CLIENT_ID')===oauth.client&&val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&
    val('PILOT_HOSTED_DOMAIN')==='installindonesia.org'&&val('MEMBER_ORIGIN')===origin&&
    ordered(String(val('STAGING_TEST_EMAILS')).toLowerCase().split(/[\s,;]+/).filter(Boolean))===ordered([e.STAGING_OWNER_EMAIL]),'STAGING_ONLY');
  check(cfg?.base_path==='/'&&cfg?.html_handling==='auto-trailing-slash'&&cfg?.not_found_handling==='none'&&cfg?.run_worker_first===true,'ASSETS_CONFIG');
  check(/^\d{4}-\d{2}-\d{2}$/.test(rt.date??'')&&(!rt.usage||rt.usage==='standard')&&
    (!rt.limits||Object.keys(rt.limits).length===0)&&rt.containers.length===0&&
    (!rt.exports||Object.keys(rt.exports).every(k=>k==='default')),'RUNTIME');
  const member=bs.find(b=>b.name==='MEMBER_SESSIONS'),memberId=member?.database_id??member?.id;
  check(uuid(memberId)&&hash(memberId)===e.STAGING_MEMBER_D1_ID_SHA256,'MEMBER_D1');
  const db=verifyD1Attestation(e,memberId),edu=bs.find(b=>b.name==='EDUVERSE_DB');
  check((edu?.database_id??edu?.id)===db,'EDU_D1');
  return {bs,cfg,rt};
}
// Inspection is deliberately separate from the deploy path. Its transport
// permits only GETs to the three staging metadata endpoints below.
export async function inspectUploaded(e,fetcher=fetch){
  check(verifyReleaseAuthorization(e)==='inspect-upload','MODE');
  const verified=await verifyExistingUpload(e,fetcher);
  return {stage:'inspect-pass',version:verified.version,activeVersion:stableEntryPins.version,
    activeDeployment:stableEntryPins.deployment,moduleDigest:verified.digest,modules:verified.bundle.modules.size};
}
export function assertActivationDigest(digest){check(digest===activationPins.digest,'UPLOAD_DIGEST');}
// Shared GET-only verification. Activation requires the exact full receipt and
// digest; the prefix used by inspection cannot authorize activation.
async function verifyExistingUpload(e,fetcher){
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  verifyDiagnosticInputs();
  const base='https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID;
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  const get=async(path,phase)=>{
    check(path===script+'/deployments'||path===versions||
      (path.startsWith(versions+'/')&&path.endsWith('?include=modules')&&
        uuid(path.slice(versions.length+1,-'?include=modules'.length))),'INSPECT_PATH');
    return checkedCloudflareRequest(fetcher,base+path,{method:'GET',redirect:'error',
      headers:{Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}},phase);
  };
  const active=async()=>list(await get(script+'/deployments','active-read'))[0];
  const latest=async()=>list(await get(versions,'latest-read'))[0];
  const version=async id=>{check(uuid(id),'UPLOAD_ID');return get(versions+'/'+id+'?include=modules','version-read');};
  assertDeploymentState(await active(),stableEntryPins.deployment,stableEntryPins.version);
  const receipt=await latest();
  // The observed prefix is only a locator. Full byte/config verification is
  // mandatory before reporting the full ID as a verified candidate.
  check(uuid(receipt?.id)&&receipt.id.startsWith('e7b18d8a')&&receipt.id!==stableEntryPins.version,'LATEST_DRIFT');
  if(e.RELEASE_MODE==='activate-verified')assertLatestVersion(receipt,activationPins.version);
  const current=await version(stableEntryPins.version),candidate=await version(receipt.id);
  check(candidate?.id===receipt.id,'UPLOAD_ID');
  const revision=extractStableRevision(candidate,e.STAGING_QA_NAMESPACE);
  const bundle=buildStableEntryBundle(current,await version(pins.version),await version(previousDiagnostics.version),
    await version(prior.version),await version(previous.version),e.STAGING_QA_NAMESPACE,revision);
  verifyExactModules(candidate,bundle.modules);
  const {bs,cfg,rt}=verifyStagingConfiguration(current,e);
  check(ordered(bindingView(bindings(candidate)))===ordered(bindingView(bs))&&
    ordered(config(candidate))===ordered(cfg)&&ordered(runtime(candidate))===ordered(rt),'UPLOAD_CONFIG');
  assertDeploymentState(await active(),stableEntryPins.deployment,stableEntryPins.version);
  assertLatestVersion(await latest(),receipt.id);
  const digest=hash(ordered([...bundle.modules].map(([name,bytes])=>[name,hash(bytes)]).sort(([a],[b])=>a.localeCompare(b))));
  if(e.RELEASE_MODE==='activate-verified')assertActivationDigest(digest);
  return {version:receipt.id,digest,bundle};
}

// No version upload is reachable from this path. Provider POSTs below target
// only the staging deployments endpoint, for the pinned candidate or rollback.
export async function activateVerified(e,fetcher=fetch){
  check(verifyReleaseAuthorization(e)==='activate-verified','MODE');
  const {version:id,bundle}=await verifyExistingUpload(e,fetcher);
  check(id===activationPins.version,'UPLOAD_ID');
  const base='https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID;
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  const api=async(path,init={},phase='version-read')=>checkedCloudflareRequest(fetcher,base+path,
    {...init,redirect:'error',headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}},phase);
  const active=async()=>list(await api(script+'/deployments',{},'active-read'))[0];
  const latest=async()=>list(await api(versions,{},'latest-read'))[0];
  const get=async path=>fetcher(origin+path,{redirect:'manual',cache:'no-store'});
  const controls=async()=>{const out={};for(const path of ['/','/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await get(path);check(r.status===200,'CONTROL');out[path]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const path of bundle.paths){const r=await get(e.STAGING_QA_NAMESPACE+path);check(r.status===404,'QA_GATE');}
    for(const path of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){
      const r=await get(path);check([401,403,404].includes(r.status),'DASHBOARD_GATE');}
    const stable=await get('/qa/member-candidate');check(stable.status===404&&!stable.headers.has('Location'),'STABLE_DENIAL');};
  const before=await controls(),root=await get('/');check(root.status===200,'ROOT_STATUS');
  const expectedRoot=verifyStableRoot(await root.arrayBuffer());
  check(before['/member-session-ui.js']===prior.newUi,'ROOT_UI');await deny();
  assertDeploymentState(await active(),stableEntryPins.deployment,stableEntryPins.version);
  assertLatestVersion(await latest(),id);
  const deploy=async(vid,phase)=>api(script+'/deployments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({strategy:'percentage',versions:[{version_id:vid,percentage:100}]})},phase);
  console.log(JSON.stringify({stage:'activation-intent',version:id,rollback:stableEntryPins.version}));
  const result=await deploy(id,'deploy-post');
  try{
    assertDeploymentState(await active(),result?.id,id);
    await waitForStableEntry(fetcher,bundle.stableRevision);
    let ready=false;
    for(let i=0;i<20;i++){
      const r=await get('/'),h=hash(Buffer.from(await r.arrayBuffer()));check(r.status===200,'ROOT_STATUS');
      if(h===expectedRoot){ready=true;break;}
      check(h===before['/'],'ROOT_UNVERIFIED');if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');await deny();
    const after=await controls();check(after['/']===expectedRoot,'ROOT_CHANGED');after['/']=before['/'];
    check(ordered(after)===ordered(before),'CONTROL_CHANGED');
    assertDeploymentState(await active(),result?.id,id);assertLatestVersion(await latest(),id);
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:stableEntryPins.version,paths:bundle.paths.length};
  }catch(error){
    console.error(JSON.stringify({stage:'smoke-failed',reason:smokeFailureReason(error)}));
    const d=await active();
    if(d?.id===result?.id&&d.versions?.length===1&&d.versions[0].version_id===id&&d.versions[0].percentage===100){
      const back=await deploy(stableEntryPins.version,'rollback-post');
      assertDeploymentState(await active(),back?.id,stableEntryPins.version);
      console.log(JSON.stringify({stage:'rolled-back',version:stableEntryPins.version,deployment:back.id}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}
export async function run(e,fetcher=fetch){
  const mode=verifyReleaseAuthorization(e);
  if(mode==='inspect-upload')return inspectUploaded(e,fetcher);
  if(mode==='activate-verified')return activateVerified(e,fetcher);
  check(e.STABLE_ENTRY===undefined||['true','false'].includes(e.STABLE_ENTRY),'STABLE_MODE');
  const stable=e.STABLE_ENTRY==='true',p=stable?stableEntryPins:pins;
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  verifyDiagnosticInputs();
  const api=async(path,init={},phase='version-read')=>checkedCloudflareRequest(fetcher,
    'https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+path,
    {...init,redirect:'error',headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}},phase);
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  const active=async()=>list(await api(script+'/deployments',{},'active-read'))[0],latest=async()=>list(await api(versions,{},'latest-read'))[0];
  const version=async (id,phase='version-read')=>api(versions+'/'+id+'?include=modules',{},phase);
  const assertActive=assertDeploymentState;
  assertActive(await active(),p.deployment,p.version);
  assertLatestVersion(await latest(),p.latest);
  const current=await version(p.version),diagnostic=await version(previousDiagnostics.version),baseline=await version(prior.version),original=await version(previous.version);
  const bundle=stable
    ?buildStableEntryBundle(current,await version(pins.version),diagnostic,baseline,original,e.STAGING_QA_NAMESPACE)
    :buildBundle(current,diagnostic,baseline,original,e.STAGING_QA_NAMESPACE);
  const {bs,cfg,rt}=verifyStagingConfiguration(current,e);
  const get=async p=>fetcher(origin+p,{redirect:'manual',cache:'no-store'});
  const controls=async()=>{const out={};for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await get(p);check(r.status===200,'CONTROL');out[p]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const p of bundle.paths){const r=await get(e.STAGING_QA_NAMESPACE+p);check(r.status===404,'QA_GATE');}
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){const r=await get(p);check([401,403,404].includes(r.status),'DASHBOARD_GATE');}};
  const before=await controls(),root=await get('/');check(root.status===200,'ROOT_STATUS');
  const rootBytes=await root.arrayBuffer();
  const newRootHash=stable?verifyStableRoot(rootBytes):verifyRoot(Buffer.from(rootBytes).toString('utf8'));
  if(stable){const r=await get('/qa/member-candidate');check(r.status===404&&!r.headers.has('Location'),'STABLE_DENIAL');}
  check(before['/member-session-ui.js']===prior.newUi,'ROOT_UI');await deny();
  if(mode==='preflight')return {stage:'preflight-pass',rollback:p.version,modules:bundle.modules.size,paths:bundle.paths.length};
  const meta={main_module:'oauth-entry.js',keep_assets:true,compatibility_date:rt.date,compatibility_flags:rt.flags,
    ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name})};
  const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  for(const [name,bytes] of bundle.modules)form.set(name,new Blob([bytes],{type:'application/javascript+module'}),name);
  assertActive(await active(),p.deployment,p.version);check((await latest())?.id===p.latest,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'upload-intent',rollback:p.version}));
  const upload=await api(script+'/versions?bindings_inherit=strict',{method:'POST',body:form},'upload-post');
  const id=upload?.id;check(uuid(id)&&id!==p.version,'UPLOAD_ID');
  console.log(JSON.stringify({stage:'upload-accepted',version:id}));
  const next=await readUploadedVersion(id,p.version,vid=>version(vid,'uploaded-version-read'));
  verifyExactModules(next,bundle.modules);
  check(ordered(bindingView(bindings(next)))===ordered(bindingView(bs))&&ordered(config(next))===ordered(cfg)&&
    ordered(runtime(next))===ordered(rt),'UPLOAD_CONFIG');
  assertActive(await active(),p.deployment,p.version);check((await latest())?.id===id,'CONCURRENT_CHANGE');
  const deploy=async (vid,phase='deploy-post')=>api(script+'/deployments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({strategy:'percentage',versions:[{version_id:vid,percentage:100}]})},phase);
  console.log(JSON.stringify({stage:'deploy-intent',version:id,rollback:p.version}));
  const result=await deploy(id);
  try{
    assertActive(await active(),result?.id,id);
    if(stable)await waitForStableEntry(fetcher,bundle.stableRevision);
    let ready=false;
    for(let i=0;i<20;i++){
      const r=await get('/'),h=hash(Buffer.from(await r.arrayBuffer()));check(r.status===200,'ROOT_STATUS');
      if(h===newRootHash){ready=true;break;}
      check(h===before['/'],'ROOT_UNVERIFIED');if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');await deny();
    const after=await controls();check(after['/']===newRootHash,'ROOT_CHANGED');after['/']=before['/'];
    check(ordered(after)===ordered(before),'CONTROL_CHANGED');
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:p.version,paths:bundle.paths.length};
  }catch(error){
    console.error(JSON.stringify({stage:'smoke-failed',reason:smokeFailureReason(error)}));
    const d=await active();
    if(d?.versions?.length===1&&d.versions[0].version_id===id&&d.versions[0].percentage===100){
      const back=await deploy(p.version,'rollback-post');assertActive(await active(),back?.id,p.version);
      console.log(JSON.stringify({stage:'rolled-back',version:p.version,deployment:back.id}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}


// Compare the reconstructed candidate to the exact active staging configuration.
export function verifyLifecycleConfiguration(current,other,e){
  const {bs,cfg,rt}=verifyStagingConfiguration(current,e);
  check(ordered(bindingView(bindings(other)))===ordered(bindingView(bs))&&
    ordered(config(other))===ordered(cfg)&&ordered(runtime(other))===ordered(rt),'UPLOAD_CONFIG');
  return {bs,cfg,rt};
}

// Guarded lifecycle overlay for the reviewed, protected QA shell only.
export const candidate=Object.freeze({
  base:'0094f6ffcf107192133ed26197223e231ad32b31',
  head:'86640c439f32e8e029fa9d24b638d4da747ae3ab',
  index:'258b45f7c550bbad706b0777ae9975c594771ad9',
  test:'2b72806e10dd7cea90d87108880e1b8d121ffc84'
});
export const baseline=Object.freeze({
  version:activationPins.version,deployment:'a3fea0c3-f10f-4325-b6ca-d115af5dfc5b',
  latest:activationPins.version
});
const oldDiagnostic='e51b0e52-8868-46e4-87a8-7c9e9e5a1ece';
const workflow='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main';
const once=(s,a,b)=>{check(s.split(a).length===2,'SHELL_CONTRACT');return s.replace(a,()=>b);};

export function registration(html){
  const start=html.indexOf("if('serviceWorker'in navigator)"),end=html.indexOf('</script>',start);
  check(start>=0&&end>start&&html.indexOf("if('serviceWorker'in navigator)",start+1)<0,'SHELL_CONTRACT');
  return html.slice(start,end);
}
export function candidateInputs(read=git){
  const changed=read('diff','--name-only',candidate.base,candidate.head).toString().trim().split('\n').sort();
  check(JSON.stringify(changed)===JSON.stringify(['index.html','tests/epub-download-manager.test.mjs']),'CANDIDATE_DIFF');
  for(const [path,id] of [['index.html',candidate.index],['tests/epub-download-manager.test.mjs',candidate.test]])
    check(read('rev-parse',candidate.head+':'+path).toString().trim()===id,'CANDIDATE_BLOB');
  const before=read('show',candidate.base+':index.html').toString('utf8');
  const after=read('show',candidate.head+':index.html').toString('utf8');
  const old=registration(before),next=registration(after);
  check(old!==next&&once(before,old,next)===after&&old.includes('location.reload()')&&
    !next.includes('location.reload')&&next.includes("register('./sw.js'"),'CANDIDATE_CONTRACT');
  return {old,next,readerHash:hash(read('show',prior.base+':living-book-engine/epub-reader.mjs'))};
}

// Replace only the uniquely identified protected HTML asset. All other bytes,
// including the public worker, remain identical to the verified baseline.
export function transformShell(source,{old,next,readerHash}){
  const entries=assetEntries(source,readerHash);
  check(entries.length===51&&new Set(entries.map(x=>x.path)).size===51,'QA_PATHS');
  const shell=entries.filter(x=>x.path==='/download-qa.html');
  check(shell.length===1,'QA_SHELL');
  const html=Buffer.from(shell[0].value,'base64').toString('utf8');
  check(registration(html)===old,'SHELL_CONTRACT');
  const replacement=Buffer.from(once(html,old,next)).toString('base64');
  const output=Buffer.from(once(source.toString('utf8'),JSON.stringify(shell[0].value),JSON.stringify(replacement)));
  const after=assetEntries(output,readerHash);
  check(after.length===entries.length&&after.every(x=>x.path==='/download-qa.html'?
    x.value===replacement:entries.find(y=>y.path===x.path)?.value===x.value),'ASSET_PARITY');
  return output;
}
export function lifecycleBundle(current,versions,namespace,input){
  check(current.id===baseline.version,'CURRENT_VERSION');
  const revision=extractStableRevision(current,namespace);
  const expected=buildStableEntryBundle(versions.stable,versions.old,versions.diagnostic,
    versions.baseline,versions.original,namespace,revision);
  verifyExactModules(current,expected.modules);
  const digest=hash(JSON.stringify([...expected.modules].map(([n,b])=>[n,hash(b)]).sort(([a],[b])=>a.localeCompare(b))));
  check(digest===activationPins.digest,'BASELINE_DIGEST');
  const modules=new Map(expected.modules);
  modules.set('stage-s1-entry.js',transformShell(modules.get('stage-s1-entry.js'),input));
  verifySyntax(modules);
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {...expected,modules,revision};
}
export function authorization(e){
  const mode=e.RELEASE_MODE??'preflight',id=e.RECOVERY_VERSION??'';
  check(['preflight','inspect','deploy','recover'].includes(mode),'MODE');
  check(e.STABLE_ENTRY==='true','STABLE_MODE');
  check(e.STAGING_DEPLOY_ENABLED==='false'&&e.STAGING_OAUTH_DEPLOY_ENABLED==='false','DEPLOY_FLAG');
  check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
    e.GITHUB_REPOSITORY==='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le'&&
    e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_WORKFLOW_REF===workflow&&
    /^[1-9][0-9]*$/.test(e.GITHUB_RUN_ID??'')&&e.GITHUB_RUN_ATTEMPT==='1'&&
    /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')&&e.GITHUB_WORKFLOW_SHA===e.GITHUB_SHA&&
    e.STAGING_OAUTH_AUTHORIZED_RUN_ID===e.GITHUB_RUN_ID,'RUN_CONTEXT');
  check((mode==='deploy'||mode==='recover')?e.CONFIRMATION===candidate.head:!e.CONFIRMATION,'RUN_CONFIRMATION');
  check((mode==='inspect'||mode==='recover')?uuid(id)&&id!==baseline.version:!id,'RECOVERY_ID');
  return mode;
}
// A lost upload response never causes a second upload. Recovery requires an
// explicit full version ID and exact byte/config verification before activation.
export function transition(mode,active,latest,requested){
  if(mode==='preflight'||mode==='deploy'){
    assertDeploymentState(active,baseline.deployment,baseline.version);
    assertLatestVersion(latest,baseline.latest);
    return mode==='deploy'?'upload':'preflight';
  }
  check(uuid(requested)&&requested!==baseline.version,'RECOVERY_ID');
  assertLatestVersion(latest,requested);
  if(active?.versions?.length===1&&active.versions[0].version_id===requested&&active.versions[0].percentage===100)
    return 'already-active';
  assertDeploymentState(active,baseline.deployment,baseline.version);
  return mode==='inspect'?'inspect':'activate';
}

export async function runLifecycle(e,fetcher=fetch){
  const mode=authorization(e);
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  const input=candidateInputs();
  const base='https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID;
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  const api=(path,init,phase)=>checkedCloudflareRequest(fetcher,base+path,{...init,redirect:'error',
    headers:{...init?.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}},phase);
  const get=(path,phase)=>api(path,{method:'GET'},phase);
  const active=async()=>{const r=await get(script+'/deployments','active-read');return (Array.isArray(r)?r:r?.deployments??[])[0];};
  const latest=async()=>{const r=await get(versions,'latest-read');return (Array.isArray(r)?r:r?.versions??[])[0];};
  const version=async id=>{check(uuid(id),'VERSION_ID');return get(versions+'/'+id+'?include=modules','version-read');};
  const initial=await active(),last=await latest();
  const plan=transition(mode,initial,last,e.RECOVERY_VERSION);
  const current=await version(baseline.version);
  const versionsData={stable:await version(stableEntryPins.version),old:await version(pins.version),
    diagnostic:await version(oldDiagnostic),baseline:await version(prior.version),original:await version(previous.version)};
  const bundle=lifecycleBundle(current,versionsData,e.STAGING_QA_NAMESPACE,input);
  const {bs,cfg,rt}=verifyLifecycleConfiguration(current,versionsData.stable,e);
  const controls=async()=>{const out={};for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await fetcher(origin+p,{redirect:'manual',cache:'no-store'});check(r.status===200,'CONTROL');
    out[p]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const p of bundle.paths){const r=await fetcher(origin+e.STAGING_QA_NAMESPACE+p,{redirect:'manual',cache:'no-store'});
    check(r.status===404&&!r.headers.has('Location'),'QA_GATE');}
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){
      const r=await fetcher(origin+p,{redirect:'manual',cache:'no-store'});check([401,403,404].includes(r.status),'DASHBOARD_GATE');}
    await waitForStableEntry(fetcher,bundle.revision);};
  const before=await controls(),root=await fetcher(origin+'/',{redirect:'manual',cache:'no-store'});check(root.status===200,'ROOT_STATUS');verifyStableRoot(await root.arrayBuffer());
  check(before['/member-session-ui.js']===prior.newUi,'ROOT_UI');
  await deny();
  if(mode==='preflight')return {stage:'preflight-pass',version:baseline.version,paths:bundle.paths.length};
  let id=e.RECOVERY_VERSION;
  if(plan==='upload'){
    assertDeploymentState(await active(),baseline.deployment,baseline.version);assertLatestVersion(await latest(),baseline.latest);
    const meta={main_module:'oauth-entry.js',keep_assets:true,compatibility_date:rt.date,compatibility_flags:rt.flags,
      ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
      bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name})};
    const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
    for(const [name,bytes] of bundle.modules)form.set(name,new Blob([bytes],{type:'application/javascript+module'}),name);
    console.log(JSON.stringify({stage:'upload-intent',rollback:baseline.version}));
    const upload=await api(script+'/versions?bindings_inherit=strict',{method:'POST',body:form},'upload-post');
    id=upload?.id;check(uuid(id)&&id!==baseline.version,'UPLOAD_ID');
    console.log(JSON.stringify({stage:'upload-accepted',version:id}));
  }
  check(uuid(id),'UPLOAD_ID');
  const uploaded=await readUploadedVersion(id,baseline.version,v=>get(versions+'/'+v+'?include=modules','uploaded-version-read'));
  verifyExactModules(uploaded,bundle.modules);verifyLifecycleConfiguration(current,uploaded,e);
  if(mode==='inspect')return {stage:'inspect-pass',version:id,modules:bundle.modules.size};
  if(plan==='already-active'){
    await deny();return {stage:'already-active',version:id,deployment:initial.id,paths:bundle.paths.length};
  }
  assertDeploymentState(await active(),baseline.deployment,baseline.version);assertLatestVersion(await latest(),id);
  const deploy=vid=>api(script+'/deployments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({strategy:'percentage',versions:[{version_id:vid,percentage:100}]})},
    vid===baseline.version?'rollback-post':'deploy-post');
  console.log(JSON.stringify({stage:'activation-intent',version:id,rollback:baseline.version}));
  const result=await deploy(id);
  try{
    assertDeploymentState(await active(),result?.id,id);assertLatestVersion(await latest(),id);
    await deny();
    check(JSON.stringify(await controls())===JSON.stringify(before),'CONTROL_CHANGED');
    assertDeploymentState(await active(),result.id,id);
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:baseline.version,paths:bundle.paths.length};
  }catch{
    const d=await active();
    if(d?.id===result?.id&&d.versions?.length===1&&d.versions[0].version_id===id&&d.versions[0].percentage===100){
      assertLatestVersion(await latest(),id);
      const back=await deploy(baseline.version);assertDeploymentState(await active(),back?.id,baseline.version);
      console.error(JSON.stringify({stage:'rolled-back',version:baseline.version,deployment:back.id}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const e=process.env,mode=e.RELEASE_MODE??'';
  (mode.startsWith('lifecycle-')
    ?runLifecycle({...e,RELEASE_MODE:mode.slice('lifecycle-'.length),CONFIRMATION:e.STAGING_OAUTH_RUN_CONFIRMATION})
    :run(e)).then(x=>console.log(JSON.stringify(x))).catch(error=>{
      console.error(JSON.stringify({stage:'blocked',reason:/^[A-Z0-9_]+$/.test(error.message)?error.message:'RECONCILIATION_REQUIRED'}));process.exitCode=1;
    });
}
