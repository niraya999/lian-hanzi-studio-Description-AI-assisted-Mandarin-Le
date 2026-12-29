import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {sha} from './lhs-navigation-staging.mjs';
import {assetEntries} from './lhs-staging-release.mjs';

// Trusted workflow code. Candidate files are read as bytes, never imported or run.
export const pins=Object.freeze({
  candidate:'90bf93d3cb1e490b00ad1d284b8dc96bbb25a355',
  version:'ff587c75-3d5a-4ca0-8635-0ad5a5d7644e',
  latest:'15770977-c664-4b16-95b1-07cb77add2a7',
  deployment:'115637c9-d420-4951-b683-ee9da825748b',
  source:'c3b478e5fe8112ce7f067d165d26e3af7f3da130ea0fce341e57f41ad3eb2d68'
});
const worker='lhs-r6-staging',origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const check=(ok,code)=>{if(!ok)throw Error(code);};
const once=(s,a,b)=>{check(s.split(a).length===2,'MARKER');return s.replace(a,()=>b);};
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
const show=(r,p)=>git('show',r+':'+p);
const uiHashes={
  'index.html':'42b236bb919e20271d68b7c7f0883aea1c36519737a28693f524d8cb94a7ee6c',
  'app.mjs':'824e3b629d6f552cef7903b187c19cab634dcd135be36a1fd5766a933a8387c6',
  'dashboard.css':'08a91449751e94be0af22b61ab1a7d898e63327c70fe7b8c4bd0fd54a5fcab8b'};
const wrapperHash='cd92a8062dd392c68b63bbf4a05e6d05984901081e552636a53690fa078858bc';
const dashboardHash='23fc6ecfbe96ce4e55c7ce89b0330f196b74140f35c8aed846335e06c410ee4f';
const expected=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text',
  'MEMBER_ORIGIN:plain_text','MEMBER_SESSIONS:d1','PILOT_ENABLED:plain_text',
  'PILOT_HOSTED_DOMAIN:plain_text','STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
const bindings=v=>v.bindings??v.resources?.bindings;
const config=v=>v.assets?.config??v.resources?.assets?.config;
const runtime=v=>{const r=v.resources?.script_runtime??v.script_runtime??{};return {
  date:v.compatibility_date??r.compatibility_date,flags:v.compatibility_flags??r.compatibility_flags??[],
  usage:r.usage_model??v.usage_model,placement:v.placement??r.placement??v.resources?.placement,
  cache:v.cache_options??r.cache_options,limits:v.limits??r.limits,
  containers:v.containers??v.resources?.containers??[],exports:v.exports??r.exports};};
const view=b=>b.map(x=>({name:x.name,type:x.type,...(x.type==='plain_text'?{text:x.text}:{}),
  ...(x.type==='d1'?{id:x.database_id??x.id}:{})})).sort((a,b)=>a.name.localeCompare(b.name));
const list=x=>Array.isArray(x)?x:x?.deployments??x?.versions??[];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
export const readinessRevision=nonce=>{
  check(uuid(nonce),'READINESS_CONFIG');
  return 'eduverse-owner-gate-v1-'+nonce;
};
const validRevision=r=>typeof r==='string'&&r.startsWith('eduverse-owner-gate-v1-')&&
  uuid(r.slice('eduverse-owner-gate-v1-'.length));

// Stamp only the readiness response, after the real authorization handler.
// The marker proves which code ran; it never grants access or changes status.
export function entrySource(revision){
  check(validRevision(revision),'READINESS_CONFIG');
  return `import legacy from './stage-s1-entry.js';
import {createStagingEduverse} from './qa-eduverse.js';
import ui from './qa-ui.js';
const app=createStagingEduverse(legacy,{ui});
export default {async fetch(req,env,ctx){
  const response=await app.fetch(req,env,ctx);
  const url=new URL(req.url);
  if(url.pathname==='/eduverse/'&&url.searchParams.size===1&&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(url.searchParams.get('__lhs_ready')||'')){
    const headers=new Headers(response.headers);
    headers.set('X-LHS-QA-Revision',${JSON.stringify(revision)});
    headers.set('Cache-Control','private, no-store');
    return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
  }
  return response;
}};
`;
}

// Only the exact pre-deploy public response can be treated as stale.
// Every response stamped by the candidate must already deny anonymous access.
export async function waitForCandidate(fetcher,version,baselineHash,{
  sleep=ms=>new Promise(r=>setTimeout(r,ms)),attempts=20,revision
}={}){
  check(uuid(version)&&validRevision(revision)&&/^[a-f0-9]{64}$/.test(baselineHash),'READINESS_CONFIG');
  for(let i=0;i<attempts;i++){
    const r=await fetcher(origin+'/eduverse/?__lhs_ready='+version,{redirect:'manual',cache:'no-store'});
    const marker=r.headers.get('X-LHS-QA-Revision');
    if(marker!==null){
      check(marker===revision,'READINESS_REVISION');
      if(r.status===200){
        console.error(JSON.stringify({stage:'smoke-check',check:'dashboard-denial',control:0,status:r.status}));
        throw Error('ANONYMOUS_DASHBOARD');
      }
      // The exact wrapper returns 401 for a missing owner session. A different
      // denial can indicate an origin/configuration fault rather than readiness.
      check(r.status===401,'READINESS_DENIAL');
      return;
    }
    check(r.status===200&&sha(Buffer.from(await r.arrayBuffer()))===baselineHash,'READINESS_UNVERIFIED');
    if(i+1<attempts)await sleep(1500);
  }
  throw Error('READINESS_TIMEOUT');
}

export function guardRuntimeWrapper(bytes){
  check(sha(bytes)===wrapperHash,'WRAPPER_HASH');
  let guardedWrapper=bytes.toString('utf8');
  const oldRoster=`      const roster=(await db.prepare('SELECT student_id FROM students LIMIT 11').all()).results||[];
      if(!roster.length||roster.length>10||!roster.every(r=>syntheticId(r.student_id))||
        (data.op!=='list'&&!roster.some(r=>r.student_id===data.studentId)))return fail(503,'QA_ROSTER');`;
  const newRoster="      const counts=await db.prepare(\"SELECT COUNT(*) AS total, SUM(CASE WHEN (student_id='QA-SYNTH-A' AND current_grade=4 AND display_name='Synthetic learner A') OR (student_id='QA-SYNTH-B' AND current_grade=5 AND display_name='Synthetic learner B') THEN 1 ELSE 0 END) AS synthetic FROM students\").first();\n      if(counts?.total!==2||counts.synthetic!==2)return fail(503,'QA_ROSTER');\n      const fixtures=await db.prepare(\"SELECT COUNT(*) AS total, SUM(CASE WHEN student_id='QA-SYNTH-A' AND checkpoint_id='QA-CHECKPOINT-1' AND study_grade=4 AND subject='IPAS' AND saved_at='2026-12-01T00:00:00Z' AND progress_json='{\\\"sessionId\\\":\\\"QA-SESSION-1\\\",\\\"lessonTitle\\\":\\\"Synthetic chapter\\\",\\\"status\\\":\\\"PAUSED\\\",\\\"teacher\\\":\\\"Synthetic teacher\\\",\\\"summary\\\":\\\"Synthetic practice\\\"}' THEN 1 ELSE 0 END) AS synthetic FROM checkpoints\").first();\n      const refs=await db.prepare(\"SELECT COUNT(*) AS total, SUM(CASE WHEN key='dashboard-v1' AND value_json='{\\\"schema\\\":1,\\\"curriculum\\\":[{\\\"grade\\\":4,\\\"subject\\\":\\\"IPAS\\\",\\\"chapters\\\":[{\\\"title\\\":\\\"Synthetic chapter\\\",\\\"entries\\\":[]}]}],\\\"audit\\\":{},\\\"mappings\\\":{}}' THEN 1 ELSE 0 END) AS synthetic FROM eduverse_reference\").first();\n      if(fixtures?.total!==1||fixtures.synthetic!==1||refs?.total!==1||refs.synthetic!==1)return fail(503,'QA_FIXTURES');\n      if(data.op!=='list'&&!['QA-SYNTH-A','QA-SYNTH-B'].includes(data.studentId))return fail(503,'QA_ROSTER');";
  guardedWrapper=once(guardedWrapper,oldRoster,newRoster);
  guardedWrapper=once(guardedWrapper,"EDUVERSE_D1_GENERAL:'1',","EDUVERSE_D1_PILOT:'1',EDUVERSE_D1_GENERAL:'1',");
  // The standard member status response does not include an email. Resolve the
  // owner against the same bound session store used by the member Worker.
  const ownerProof=`async function verifiedOwner(req,env,identity){
  if(identity?.authenticated!==true||!Number.isSafeInteger(identity.expires)||
    identity.expires<=Date.now()/1000||(identity.email!==undefined&&identity.email!==owner))return false;
  const cookies=(req.headers.get('Cookie')||'').split(';').map(x=>x.trim())
    .filter(x=>x.startsWith('__Host-lhs-member='));
  if(cookies.length!==1||!/^__Host-lhs-member=[a-f0-9]{64}$/.test(cookies[0])||
    !env.MEMBER_SESSIONS?.prepare)return false;
  try{
    const raw=cookies[0].slice('__Host-lhs-member='.length);
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
    const digest=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    const row=await env.MEMBER_SESSIONS.prepare('SELECT sessions.expires FROM sessions JOIN pilot_identities ON sessions.subject=pilot_identities.subject WHERE sessions.digest=? AND pilot_identities.email=? AND sessions.expires>?')
      .bind(digest,owner,Math.floor(Date.now()/1000)).first();
    return row?.expires===identity.expires;
  }catch{return false;}
}
`;
  guardedWrapper=once(guardedWrapper,'const syntheticId=',ownerProof+'const syntheticId=');
  guardedWrapper=once(guardedWrapper,`if(identity?.authenticated!==true||identity.email!==owner||
      !Number.isSafeInteger(identity.expires)||identity.expires<=Date.now()/1000)return fail(401,'SIGN_IN');`,
    "if(!await verifiedOwner(req,env,identity))return fail(401,'SIGN_IN');");
  return guardedWrapper;
}

export function packageCandidate(source,ns,read=show){
  check(sha(source)===pins.source,'CURRENT_SOURCE_HASH');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(ns??''),'QA_NAMESPACE');
  const wrapperBytes=read(pins.candidate,'staging/eduverse-qa/worker.mjs');
  check(sha(wrapperBytes)===wrapperHash,'WRAPPER_HASH');
  const dashboard=read(pins.candidate,'member-session/eduverse-dashboard-worker.mjs');
  check(sha(dashboard)===dashboardHash,'DASHBOARD_HASH');
  const reader=read('9d9cede65ab6722f9709d63a0494a098323bb835','living-book-engine/epub-reader.mjs');
  const corrected=correctRetainedShell(source,sha(reader),ns);
  const ui={};for(const [p,h] of Object.entries(uiHashes)){
    const b=read(pins.candidate,'eduverse/'+p);check(sha(b)===h,'UI_HASH');ui[p]=b.toString('utf8');
  }
  const guardedWrapper=guardRuntimeWrapper(wrapperBytes);
  const wrapper=once(guardedWrapper,
    "import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';","import dashboard from './eduverse-dashboard.js';");
  const revision=readinessRevision(randomUUID());
  const modules=new Map([
    ['qa-entry.js',Buffer.from(entrySource(revision))],
    ['qa-ui.js',Buffer.from('export default '+JSON.stringify(ui)+';\n')],
    ['stage-s1-entry.js',corrected.source],['qa-eduverse.js',Buffer.from(wrapper)],['eduverse-dashboard.js',dashboard]
  ]);
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {modules,paths:corrected.paths,revision};
}

export function correctRetainedShell(source,readerHash,ns){
  check(sha(source)===pins.source,'CURRENT_SOURCE_HASH');
  return correctShellLayout(source,readerHash,ns);
}

// Pure layout check also exercised with a public, synthetic CI fixture.
export function correctShellLayout(source,readerHash,ns){
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(ns??''),'QA_NAMESPACE');
  const text=source.toString('utf8');
  const entries=assetEntries(source,readerHash);
  const labels=entries.filter(x=>/^\/living-book-engine\/[A-Za-z0-9_-]+\/epub-reader\.mjs$/.test(x.path));
  check(entries.length===51&&labels.length===1,'CURRENT_LAYOUT');
  const label=labels[0].path.split('/')[2];
  const shell=entries.filter(x=>{
    const h=Buffer.from(x.value,'base64').toString('utf8');
    return h.includes('./living-book-engine/'+label+'/?embedded=1')&&
      h.includes(ns+'/living-book-engine/'+label+'/epub-download-bootstrap.mjs');
  });
  check(shell.length===1,'CURRENT_SHELL');
  let html=Buffer.from(shell[0].value,'base64').toString('utf8');
  html=once(html,'./living-book-engine/'+label+'/?embedded=1','./living-book-engine/?embedded=1');
  html=once(html,ns+'/living-book-engine/'+label+'/epub-download-bootstrap.mjs','./living-book-engine/epub-download-bootstrap.mjs');
  check(shell[0].path==='/download-qa.html','CURRENT_SHELL_PATH');
  const corrected=Buffer.from(once(text,JSON.stringify(shell[0].value),JSON.stringify(Buffer.from(html).toString('base64'))));
  const after=assetEntries(corrected,readerHash);
  check(after.length===entries.length&&after.every(x=>x.path===shell[0].path||
    entries.find(y=>y.path===x.path)?.value===x.value),'ASSET_PARITY');
  return {source:corrected,paths:after.map(x=>x.path)};
}

// The protected environment pins independently dashboard-verified QA identity and seed.
// No direct D1 API access is required or permitted. Runtime checks fail closed.
export function validateD1Config(e){
  const id=e.STAGING_EDUVERSE_DB_ID,name=e.STAGING_EDUVERSE_DB_NAME;
  check(uuid(id)&&/^[a-f0-9]{64}$/.test(e.STAGING_PRODUCTION_D1_ID_SHA256??'')&&
    sha(Buffer.from(id))!==e.STAGING_PRODUCTION_D1_ID_SHA256,'D1_ID');
  check(/^lhs-eduverse-(?:qa|staging)(?:-[a-z0-9-]+)?$/.test(name??''),'D1_NAME');
  return {id,name};
}
export function verifyD1Attestation(e,memberId){
  const {id,name}=validateD1Config(e);
  check(id!==memberId,'D1_SESSION_COLLISION');
  check(e.STAGING_QA_SEED_SHA256==='d702c5d21874ce7f1287459c98a12a7909d31c264ee8db407a63de9ef2b0852d'&&
    e.STAGING_QA_ATTESTATION_ID===id&&e.STAGING_QA_ATTESTATION_NAME===name&&
    e.STAGING_QA_ATTESTATION_MARKER==='lhs-eduverse-qa-v1','D1_ATTESTATION');
  return id;
}

export async function runGuarded(e,fetcher=fetch,{prepare=packageCandidate,sourceHash=pins.source,readinessOptions}={}){
  const mode=e.RELEASE_MODE??'preflight';
  check(['preflight','deploy'].includes(mode),'MODE');
  check(mode==='deploy'?e.STAGING_DEPLOY_ENABLED==='true':e.STAGING_DEPLOY_ENABLED==='false','DEPLOY_FLAG');
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  const activeDeployment=e.STAGING_EDUVERSE_ACTIVE_DEPLOYMENT;
  check(activeDeployment===pins.deployment,'ACTIVE_DEPLOYMENT_PIN');
  validateD1Config(e);
  const api=async(path,init={})=>{
    const res=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+path,
      {...init,headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}});
    const body=await res.json().catch(()=>null);
    check(res.ok&&body?.success,'API_'+res.status);return body.result;
  };
  const wp='/workers',sp=wp+'/scripts/'+worker;
  // The version API and deployment API use different legacy path prefixes.
  const active=async()=>list(await api(sp+'/deployments'))[0];
  const latest=async()=>list(await api(wp+'/workers/'+worker+'/versions'))[0];
  const version=async id=>api(wp+'/workers/'+worker+'/versions/'+id+'?include=modules');
  const deploy=async id=>api(sp+'/deployments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({strategy:'percentage',versions:[{version_id:id,percentage:100}]})});
  const assertActive=(d,id,versionId)=>check(d?.id===id&&d.versions?.length===1&&
    d.versions[0].version_id===versionId&&d.versions[0].percentage===100,'ACTIVE_DRIFT');
  const initial=await active();assertActive(initial,activeDeployment,pins.version);
  check((await latest())?.id===pins.latest,'LATEST_DRIFT');
  const v=await version(pins.version);
  check(v.id===pins.version&&v.modules?.length===1,'VERSION_SHAPE');
  const source=Buffer.from(v.modules[0].content_base64,'base64');
  check(sha(source)===sourceHash,'CURRENT_SOURCE_HASH');
  const bs=bindings(v),cfg=config(v),rt=runtime(v);
  check(Array.isArray(bs)&&ordered(bs.map(b=>b.name+':'+b.type).sort())===ordered(expected),'BINDINGS');
  const val=n=>bs.find(b=>b.name===n)?.text;
  check(val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&val('MEMBER_ORIGIN')===origin&&
    String(val('STAGING_TEST_EMAILS')).toLowerCase().split(/[\s,;]+/).includes(e.STAGING_OWNER_EMAIL),'STAGING_ONLY');
  check(cfg?.base_path==='/'&&cfg?.html_handling==='auto-trailing-slash'&&cfg?.not_found_handling==='none'&&
    cfg?.run_worker_first===true,'ASSETS_CONFIG');
  check(/^\d{4}-\d{2}-\d{2}$/.test(rt.date??'')&&(!rt.usage||rt.usage==='standard')&&
    (!rt.limits||Object.keys(rt.limits).length===0)&&rt.containers.length===0&&
    (!rt.exports||Object.keys(rt.exports).every(k=>k==='default')),'RUNTIME');
  const member=bs.find(b=>b.name==='MEMBER_SESSIONS');
  const memberId=member?.database_id??member?.id;
  check(uuid(memberId)&&/^[a-f0-9]{64}$/.test(e.STAGING_MEMBER_D1_ID_SHA256??'')&&
    sha(Buffer.from(memberId))===e.STAGING_MEMBER_D1_ID_SHA256,'MEMBER_D1');
  const db=verifyD1Attestation(e,member.database_id??member.id);
  const bundle=prepare(source,e.STAGING_QA_NAMESPACE);
  check(validRevision(bundle.revision),'READINESS_CONFIG');
  check(bundle.modules instanceof Map&&ordered([...bundle.modules.keys()].sort())===ordered(
    ['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js'].sort()),'MODULES');
  check(bundle.paths.length>=51&&bundle.paths.length<=55&&new Set(bundle.paths).size===bundle.paths.length&&
    bundle.paths.every(p=>/^\/[A-Za-z0-9_./-]+$/.test(p)&&!p.includes('..')&&!p.includes('//')),'ASSET_PATHS');
  async function controls(post=false){
    const hashes={};
    for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js']){
      const r=await fetcher(origin+p,{redirect:'manual',cache:'no-store'});
      if(post&&r.status!==200)console.error(JSON.stringify({stage:'smoke-check',check:'public-status',control:Object.keys(hashes).length,status:r.status}));
      check(r.status===200,'CONTROL');hashes[p]=sha(Buffer.from(await r.arrayBuffer()));
    }
    for(const p of bundle.paths){
      const r=await fetcher(origin+e.STAGING_QA_NAMESPACE+p,{redirect:'manual',cache:'no-store'});
      check(r.status===404,'ANONYMOUS_GATE');
    }
    if(post)for(const [index,p] of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css'].entries()){
      const r=await fetcher(origin+p,{redirect:'manual',cache:'no-store'});
      if(![401,403,404].includes(r.status))console.error(JSON.stringify({stage:'smoke-check',check:'dashboard-denial',control:index,status:r.status}));
      check([401,403,404].includes(r.status),'ANONYMOUS_DASHBOARD');
    }
    return hashes;
  }
  const before=await controls();
  // The rollback version currently serves this public shell. Pin its exact
  // bytes before upload so an unknown response cannot be mistaken for skew.
  const oldDashboard=await fetcher(origin+'/eduverse/',{redirect:'manual',cache:'no-store'});
  const oldDashboardHash=sha(Buffer.from(await oldDashboard.arrayBuffer()));
  check(oldDashboard.status===200&&!oldDashboard.headers.has('X-LHS-QA-Revision')&&
    oldDashboardHash===uiHashes['index.html'],'READINESS_BASELINE');
  const summary={stage:'preflight-pass',candidate:pins.candidate,rollback:pins.version,paths:bundle.paths.length,
    modules:bundle.modules.size,d1:'dashboard-attested-runtime-check-required'};
  if(mode==='preflight')return summary;
  const meta={main_module:'qa-entry.js',keep_assets:true,compatibility_date:rt.date,compatibility_flags:rt.flags,
    ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),
    ...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:[...bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name}),
      {type:'d1',name:'EDUVERSE_DB',database_id:db}],
    annotations:{'workers/message':'Isolated Eduverse QA','workers/commit_sha':pins.candidate}};
  const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  for(const [name,bytes] of bundle.modules)form.set(name,new Blob([bytes],{type:'application/javascript+module'}),name);
  assertActive(await active(),activeDeployment,pins.version);
  check((await latest())?.id===pins.latest,'CONCURRENT_CHANGE');
  // An ambiguous write must be reconciled manually. Never retry a POST.
  console.log(JSON.stringify({stage:'upload-intent',rollback:pins.version}));
  const upload=await api(sp+'/versions?bindings_inherit=strict',{method:'POST',body:form});
  const id=upload?.id;check(uuid(id)&&id!==pins.version,'UPLOAD_ID');
  const next=await version(id);
  check(next.modules?.length===bundle.modules.size&&new Set(next.modules.map(m=>m.name)).size===bundle.modules.size&&
    next.modules.every(m=>bundle.modules.has(m.name)&&typeof m.content_base64==='string'&&
    sha(Buffer.from(m.content_base64,'base64'))===sha(bundle.modules.get(m.name))),'UPLOAD_SOURCE');
  const newBindings=bindings(next);
  check(Array.isArray(newBindings)&&ordered(view(newBindings.filter(b=>b.name!=='EDUVERSE_DB')))===ordered(view(bs))&&
    newBindings.filter(b=>b.name==='EDUVERSE_DB').length===1&&
    newBindings.find(b=>b.name==='EDUVERSE_DB').type==='d1'&&
    (newBindings.find(b=>b.name==='EDUVERSE_DB').database_id??newBindings.find(b=>b.name==='EDUVERSE_DB').id)===db,'UPLOAD_BINDINGS');
  check(ordered(config(next))===ordered(cfg)&&ordered(runtime(next))===ordered(rt),'UPLOAD_CONFIG');
  assertActive(await active(),activeDeployment,pins.version);
  check((await latest())?.id===id,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'deploy-intent',version:id,rollback:pins.version}));
  const result=await deploy(id);
  try{
    const current=await active();assertActive(current,result?.id,id);
    await waitForCandidate(fetcher,id,oldDashboardHash,{...readinessOptions,revision:bundle.revision});
    const after=await controls(true);
    const changed=Object.keys(before).findIndex(p=>before[p]!==after[p]);
    if(changed!==-1)console.error(JSON.stringify({stage:'smoke-check',check:'public-hash',control:changed}));
    check(ordered(before)===ordered(after),'CONTROL_CHANGED');
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:pins.version,paths:bundle.paths.length};
  }catch(error){
    // Preserve the failing guard's code without exposing API bodies, paths or secrets.
    const allowed=new Set(['ACTIVE_DRIFT','CONTROL','ANONYMOUS_GATE','ANONYMOUS_DASHBOARD','CONTROL_CHANGED',
      'READINESS_REVISION','READINESS_DENIAL','READINESS_UNVERIFIED','READINESS_TIMEOUT','READINESS_CONFIG']);
    console.error(JSON.stringify({stage:'smoke-failed',reason:allowed.has(error?.message)?error.message:'SMOKE_TRANSPORT'}));
    const current=await active();
    if(current.versions?.length===1&&current.versions[0].version_id===id&&current.versions[0].percentage===100){
      const rollback=await deploy(pins.version);
      const back=await active();check(uuid(rollback?.id)&&back.id===rollback.id&&
        back.versions?.length===1&&back.versions[0].version_id===pins.version&&
        back.versions[0].percentage===100,'ROLLBACK_UNVERIFIED');
      console.log(JSON.stringify({stage:'rolled-back',version:pins.version,deployment:back.id}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  runGuarded(process.env).then(r=>console.log(JSON.stringify(r))).catch(e=>{
    console.error(JSON.stringify({stage:'blocked',reason:/^[A-Z0-9_]+$/.test(e.message)?e.message:'RECONCILIATION_REQUIRED'}));
    process.exitCode=1;
  });
