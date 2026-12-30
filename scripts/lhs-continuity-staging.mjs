import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {assetEntries} from './lhs-staging-release.mjs';
import {packageCandidate,entrySource,verifyD1Attestation,pins as previous} from './lhs-eduverse-staging.mjs';
import {entrySourceOAuth,rewriteBackend,pins as oauth} from './lhs-oauth-staging.mjs';

// This is a new staging-only overlay. Candidate code is read as bytes, never run.
const check=(ok,code)=>{if(!ok)throw Error(code);};
const hash=x=>createHash('sha256').update(x).digest('hex');
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
export function verifyGitInputs(read=git){
  try{
    for(const ref of [pins.base,pins.candidate,'90bf93d3cb1e490b00ad1d284b8dc96bbb25a355'])
      read('cat-file','-e',ref+'^{commit}');
  }catch{throw Error('GIT_INPUT_MISSING');}
}
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const once=(s,a,b)=>{check(s.split(a).length===2,'SOURCE_CONTRACT');return s.replace(a,()=>b);};
export const pins=Object.freeze({...oauth,
  version:'47d98181-0ff2-431c-a733-7907d36f426d',
  deployment:'3431b933-8e27-49ef-a906-09902178a8f3',
  latest:'47d98181-0ff2-431c-a733-7907d36f426d',
  root:'88b87a2ff571be196ba649b790997e39b1771a6fd9914d33d5ea11fca19d32f3',
  rootUi:'21dc0afd90610790ddabcaae93f5990a48eb52aed3d740312bcf46c2f388366d',
  oldUi:'0c8853d19f12cb7bbd7b2b1e0f194d8ca5e4cd0a00955efd5fb6e4f67290e7ec',
  newUi:'378b4fbc036147521a29ada36a56c15cf1c39ee6554349de7858cd982e2dbf5f',
  candidate:'0094f6ffcf107192133ed26197223e231ad32b31',
  base:'9d9cede65ab6722f9709d63a0494a098323bb835'
});
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev',worker='lhs-r6-staging';

export function replaceUiAsset(source,readerHash,ui,oldHash=pins.oldUi){
  const entries=assetEntries(source,readerHash);
  check(entries.length===51&&new Set(entries.map(x=>x.path)).size===51,'ASSET_LAYOUT');
  const matches=entries.filter(x=>x.path.endsWith('/member-session-ui.js'));
  check(matches.length===1&&hash(Buffer.from(matches[0].value,'base64'))===oldHash,'UI_ASSET_HASH');
  const text=once(source.toString('utf8'),JSON.stringify(matches[0].value),JSON.stringify(ui.toString('base64')));
  const out=Buffer.from(text),after=assetEntries(out,readerHash);
  check(after.length===entries.length&&after.every(x=>x.path===matches[0].path||
    entries.find(y=>y.path===x.path)?.value===x.value),'ASSET_PARITY');
  return out;
}

export function continuityEntry(ui,{legacy=false}={}){
  const source=entrySourceOAuth({legacy});
  const injection=`  if(req.method==='GET'&&p==='/member-session-ui.js'&&r.status===200){
    const bytes=await r.arrayBuffer();
    const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(h!==${JSON.stringify(pins.rootUi)})return new Response('Staging configuration unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
    return new Response(${JSON.stringify(ui.toString('utf8'))},{status:200,headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
`;
  return once(source,"  if(req.method!=='GET'||r.status!==200",injection+"  if(req.method!=='GET'||r.status!==200");
}

// Preserve the complete existing bridge. Add diagnostic denials only for a
// Google-verified subject already bound to the single attested staging owner.
export function bridgeDiagnostics(source){
  const start='async function bridgeDriveSession(',end='\n}\n__name(bridgeDriveSession,';
  check(source.split(start).length===2&&source.split(end).length===2,'BRIDGE_CONTRACT');
  const a=source.indexOf(start),z=source.indexOf(end,a),bridge=source.slice(a,z);
  const anchor='if (info.aud !== LHS_DRIVE_CLIENT';
  check(z>a&&bridge.includes('const scopes =')&&bridge.includes('if (bound?.subject !== info.sub)')&&
    bridge.indexOf('const scopes =')<bridge.indexOf(anchor),'BRIDGE_CONTRACT');
  const diagnostic=`const diagnosticOwner = await db.prepare("SELECT subject FROM pilot_identities WHERE email=?").bind(String(env.STAGING_TEST_EMAILS).trim().toLowerCase()).first();
    if (typeof diagnosticOwner?.subject === "string" && /^[0-9]{1,30}$/.test(info.sub || "") && diagnosticOwner.subject === info.sub && Number.isSafeInteger(exp) && exp > s + 30 && exp <= s + 3700) {
      if (info.aud !== LHS_DRIVE_CLIENT || info.azp !== LHS_DRIVE_CLIENT) return reply(403, { error: "NOT_ALLOWED", reason: "CLIENT" });
      if (!scopes.includes("https://www.googleapis.com/auth/drive.readonly") || scopes.some((scope) => !["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/userinfo.email", "openid", "email"].includes(scope))) return reply(403, { error: "NOT_ALLOWED", reason: "SCOPE" });
    }
    `;
  return once(source,bridge,once(bridge,anchor,diagnostic+anchor));
}

export function verifyCurrentModules(current,expected){
  const names=['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js','oauth-entry.js'].sort();
  check(current.id===pins.version&&Array.isArray(current.modules)&&
    ordered(current.modules.map(x=>x.name).sort())===ordered(names),'CURRENT_MODULES');
  const mods=new Map(current.modules.map(m=>[m.name,Buffer.from(m.content_base64,'base64')]));
  const entry=mods.get('qa-entry.js').toString('utf8');
  const rev=entry.match(/headers\.set\('X-LHS-QA-Revision',"(eduverse-owner-gate-v1-[a-f0-9-]{36})"\)/)?.[1];
  check(rev&&entry===entrySource(rev),'CURRENT_ENTRY');
  check(mods.get('oauth-entry.js').toString('utf8')===entrySourceOAuth({legacy:true}),'CURRENT_OAUTH');
  for(const [name,bytes] of expected.modules){
    if(name==='qa-entry.js')continue;
    const want=name==='stage-s1-entry.js'?Buffer.from(rewriteBackend(bytes.toString('utf8'))):bytes;
    check(hash(mods.get(name))===hash(want),'CURRENT_MODULE_HASH');
  }
  return {mods,rev};
}
export function verifyRetained(current,original,ns){
  check(original.id===previous.version&&original.modules?.length===1,'ORIGINAL_VERSION');
  const raw=Buffer.from(original.modules[0].content_base64,'base64');
  check(hash(raw)===previous.source,'ORIGINAL_HASH');
  const expected=packageCandidate(raw,ns),{mods,rev}=verifyCurrentModules(current,expected);
  const changed=git('diff','--name-only',pins.base,pins.candidate).toString('utf8').trim().split('\n').sort();
  check(ordered(changed)===ordered(['docs/lhs-member-continuity-20261230.md','member-session-ui.js',
    'member-session/continuity-browser.mjs','member-session/continuity.test.mjs',
    'member-session/worker.mjs','member-session/worker.test.mjs','scripts/music-tab-browser-smoke.cjs'].sort()),'CANDIDATE_DIFF');
  check(git('rev-parse',pins.candidate+'^{commit}').toString().trim()===pins.candidate,'CANDIDATE_SHA');
  const ui=git('show',pins.candidate+':member-session-ui.js');
  check(hash(ui)===pins.newUi,'CANDIDATE_UI_HASH');
  const reader=git('show',pins.base+':living-book-engine/epub-reader.mjs');
  const patched=replaceUiAsset(mods.get('stage-s1-entry.js'),hash(reader),ui);
  mods.set('stage-s1-entry.js',Buffer.from(bridgeDiagnostics(patched.toString('utf8'))));
  mods.set('oauth-entry.js',Buffer.from(continuityEntry(ui,{legacy:true})));
  check(gzipSync(Buffer.concat([...mods.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {modules:mods,paths:expected.paths,revision:rev};
}

const bindingView=b=>b.map(x=>({name:x.name,type:x.type,...(x.type==='plain_text'?{text:x.text}:{}),
  ...(x.type==='d1'?{id:x.database_id??x.id}:{})})).sort((a,b)=>a.name.localeCompare(b.name));
const expectedBindings=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text','MEMBER_ORIGIN:plain_text',
  'MEMBER_SESSIONS:d1','EDUVERSE_DB:d1','PILOT_ENABLED:plain_text','PILOT_HOSTED_DOMAIN:plain_text',
  'STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
const bindings=v=>v.bindings??v.resources?.bindings;
const config=v=>v.assets?.config??v.resources?.assets?.config;
function runtime(v){const r=v.resources?.script_runtime??v.script_runtime??{};return {
  date:v.compatibility_date??r.compatibility_date,flags:v.compatibility_flags??r.compatibility_flags??[],
  usage:r.usage_model??v.usage_model,placement:v.placement??r.placement??v.resources?.placement,
  cache:v.cache_options??r.cache_options,limits:v.limits??r.limits,
  containers:v.containers??v.resources?.containers??[],exports:v.exports??r.exports};}
const list=x=>Array.isArray(x)?x:x?.deployments??x?.versions??[];

export async function run(e,fetcher=fetch){
  const mode=e.RELEASE_MODE??'preflight';
  check(['preflight','deploy'].includes(mode),'MODE');
  check(e.STAGING_DEPLOY_ENABLED==='false'&&
    (mode==='deploy'?e.STAGING_OAUTH_DEPLOY_ENABLED==='true':(e.STAGING_OAUTH_DEPLOY_ENABLED??'false')==='false'),'DEPLOY_FLAG');
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  verifyGitInputs();
  const api=async(path,init={})=>{
    const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+path,
      {...init,redirect:'error',headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}});
    const j=await r.json().catch(()=>null);check(r.ok&&j?.success,'API_'+r.status);return j.result;
  };
  const script='/workers/scripts/'+worker, versions='/workers/workers/'+worker+'/versions';
  const active=async()=>list(await api(script+'/deployments'))[0];
  const latest=async()=>list(await api(versions))[0];
  const version=async id=>api(versions+'/'+id+'?include=modules');
  const assertActive=(d,id,vid)=>check(d?.id===id&&d.versions?.length===1&&
    d.versions[0].version_id===vid&&d.versions[0].percentage===100,'ACTIVE_DRIFT');
  assertActive(await active(),pins.deployment,pins.version);
  check((await latest())?.id===pins.latest,'LATEST_DRIFT');
  const current=await version(pins.version),original=await version(previous.version);
  check(current.id===pins.version&&original.id===previous.version&&original.modules?.length===1,'VERSION_SHAPE');
  const source=Buffer.from(original.modules[0].content_base64,'base64');
  check(hash(source)===previous.source,'SOURCE_HASH');
  const bs=bindings(current),cfg=config(current),rt=runtime(current);
  check(Array.isArray(bs)&&ordered(bs.map(b=>b.name+':'+b.type).sort())===ordered(expectedBindings),'BINDINGS');
  const val=n=>bs.find(b=>b.name===n)?.text;
  check(val('GOOGLE_CLIENT_ID')===pins.client&&val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&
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
  const bundle=verifyRetained(current,original,e.STAGING_QA_NAMESPACE);
  const get=async p=>fetcher(origin+p,{redirect:'manual',cache:'no-store'});
  const controls=async()=>{const out={};for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await get(p);check(r.status===200,'CONTROL');out[p]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const p of bundle.paths){const r=await get(e.STAGING_QA_NAMESPACE+p);check(r.status===404,'QA_GATE');}
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){const r=await get(p);check([401,403,404].includes(r.status),'DASHBOARD_GATE');}};
  const before=await controls();check(before['/']===pins.root&&before['/member-session-ui.js']===pins.rootUi,'ROOT_HASH');await deny();
  const root=await get('/');check(root.status===200,'ROOT_STATUS');
  const html=await root.text();check(hash(html)===pins.root,'ROOT_HASH');
  const newRootHash=hash(html);
  const summary={stage:'preflight-pass',rollback:pins.version,modules:bundle.modules.size,paths:bundle.paths.length};
  if(mode==='preflight')return summary;
  const meta={main_module:'oauth-entry.js',keep_assets:true,compatibility_date:rt.date,compatibility_flags:rt.flags,
    ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.name==='GOOGLE_CLIENT_ID'?{type:'plain_text',name:b.name,text:pins.client}:
      b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name})};
  const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  for(const [name,bytes] of bundle.modules)form.set(name,new Blob([bytes],{type:'application/javascript+module'}),name);
  assertActive(await active(),pins.deployment,pins.version);check((await latest())?.id===pins.latest,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'upload-intent',rollback:pins.version}));
  const upload=await api(script+'/versions?bindings_inherit=strict',{method:'POST',body:form});
  const id=upload?.id;check(uuid(id)&&id!==pins.version,'UPLOAD_ID');
  const next=await version(id),nb=bindings(next);
  check(next.modules?.length===bundle.modules.size&&new Set(next.modules.map(m=>m.name)).size===bundle.modules.size&&
    next.modules.every(m=>bundle.modules.has(m.name)&&hash(Buffer.from(m.content_base64,'base64'))===hash(bundle.modules.get(m.name))),'UPLOAD_SOURCE');
  const want=bindingView(bs).map(b=>b.name==='GOOGLE_CLIENT_ID'?{...b,text:pins.client}:b);
  check(ordered(bindingView(nb))===ordered(want)&&ordered(config(next))===ordered(cfg)&&
    ordered(runtime(next))===ordered(rt),'UPLOAD_CONFIG');
  assertActive(await active(),pins.deployment,pins.version);check((await latest())?.id===id,'CONCURRENT_CHANGE');
  const deploy=async vid=>api(script+'/deployments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({strategy:'percentage',versions:[{version_id:vid,percentage:100}]})});
  console.log(JSON.stringify({stage:'deploy-intent',version:id,rollback:pins.version}));
  const result=await deploy(id);
  try{
    assertActive(await active(),result?.id,id);
    let ready=false;
    for(let i=0;i<20;i++){
      const r=await get('/member-session-ui.js'),h=hash(Buffer.from(await r.arrayBuffer()));
      check(r.status===200,'ROOT_STATUS');
      if(h===pins.newUi){ready=true;break;}
      check(h===pins.rootUi,'UI_UNVERIFIED');
      if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');await deny();
    const after=await controls();check(after['/']===newRootHash&&after['/member-session-ui.js']===pins.newUi,'CONTROL_CHANGED');after['/member-session-ui.js']=pins.rootUi;
    check(ordered(before)===ordered(after),'CONTROL_CHANGED');
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:pins.version,paths:bundle.paths.length};
  }catch{
    const d=await active();
    if(d?.versions?.length===1&&d.versions[0].version_id===id&&d.versions[0].percentage===100){
      const back=await deploy(pins.version);assertActive(await active(),back?.id,pins.version);
      console.log(JSON.stringify({stage:'rolled-back',version:pins.version,deployment:back.id}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  run(process.env).then(x=>console.log(JSON.stringify(x))).catch(e=>{
    console.error(JSON.stringify({stage:'blocked',reason:/^[A-Z0-9_]+$/.test(e.message)?e.message:'RECONCILIATION_REQUIRED'}));process.exitCode=1;
  });
