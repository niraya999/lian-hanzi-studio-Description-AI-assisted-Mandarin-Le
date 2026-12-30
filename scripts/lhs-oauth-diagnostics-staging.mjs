import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {gzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {packageCandidate,pins as previous,verifyD1Attestation} from './lhs-eduverse-staging.mjs';
import {pins as prior,verifyGitInputs,verifyRetained,replaceUiAsset,continuityEntry} from './lhs-continuity-staging.mjs';
import {rewriteBackend,rewriteHtml,rewriteHtmlLegacy,oldClient,pins as oauth} from './lhs-oauth-staging.mjs';
import {instrumentDriveBridge} from './lhs-drive-bridge-diagnostics.mjs';
import {assetEntries} from './lhs-staging-release.mjs';

export const pins=Object.freeze({
  version:'e51b0e52-8868-46e4-87a8-7c9e9e5a1ece',
  deployment:'b79f64c6-9ab9-4566-b675-8aa3b3e5e1ce',
  latest:'e51b0e52-8868-46e4-87a8-7c9e9e5a1ece'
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
export function buildBundle(current,baseline,original,ns){
  check(current.id===pins.version,'CURRENT_VERSION');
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
  rewriteHtml(Buffer.from(shell[0].value,'base64').toString('utf8'));
  const bridge=instrumentDriveBridge(rewriteBackend(source.toString('utf8')));
  const modules=new Map(expected.modules);
  modules.set('stage-s1-entry.js',Buffer.from(bridge));
  modules.set('oauth-entry.js',Buffer.from(continuityEntry(ui)));
  check(gzipSync(Buffer.concat([...modules.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {...expected,modules};
}

export function verifyRoot(served){
  const oldScope="scope:'https://www.googleapis.com/auth/drive.readonly'+(!readOnly&&(syncAuth||getPref(uploadPref)==='1')?' '+syncScope:''),include_granted_scopes:true";
  const newScope="scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false";
  const once=(s,a,b)=>{check(s.split(a).length===2,'ROOT_CONTRACT');return s.replace(a,()=>b);};
  const raw=once(once(served,oauth.client,oldClient),newScope,oldScope);
  check(hash(raw)===oauth.root&&rewriteHtmlLegacy(raw)===served,'ROOT_HASH');
  return hash(rewriteHtml(raw));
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
export async function run(e,fetcher=fetch){
  const mode=e.RELEASE_MODE??'preflight';
  check(['preflight','deploy'].includes(mode),'MODE');
  check(e.STAGING_DEPLOY_ENABLED==='false'&&(mode==='deploy'?e.STAGING_OAUTH_DEPLOY_ENABLED==='true':
    (e.STAGING_OAUTH_DEPLOY_ENABLED??'false')==='false'),'DEPLOY_FLAG');
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
  verifyDiagnosticInputs();
  const api=async(path,init={})=>{
    const r=await fetcher('https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+path,
      {...init,redirect:'error',headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}});
    const j=await r.json().catch(()=>null);check(r.ok&&j?.success,'API_'+r.status);return j.result;
  };
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  const active=async()=>list(await api(script+'/deployments'))[0],latest=async()=>list(await api(versions))[0];
  const version=async id=>api(versions+'/'+id+'?include=modules');
  const assertActive=(d,id,vid)=>check(d?.id===id&&d.versions?.length===1&&
    d.versions[0].version_id===vid&&d.versions[0].percentage===100,'ACTIVE_DRIFT');
  assertActive(await active(),pins.deployment,pins.version);
  check((await latest())?.id===pins.latest,'LATEST_DRIFT');
  const current=await version(pins.version),baseline=await version(prior.version),original=await version(previous.version);
  const bundle=buildBundle(current,baseline,original,e.STAGING_QA_NAMESPACE);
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
  const get=async p=>fetcher(origin+p,{redirect:'manual',cache:'no-store'});
  const controls=async()=>{const out={};for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await get(p);check(r.status===200,'CONTROL');out[p]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const p of bundle.paths){const r=await get(e.STAGING_QA_NAMESPACE+p);check(r.status===404,'QA_GATE');}
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){const r=await get(p);check([401,403,404].includes(r.status),'DASHBOARD_GATE');}};
  const before=await controls(),root=await get('/');check(root.status===200,'ROOT_STATUS');
  const newRootHash=verifyRoot(await root.text());
  check(before['/member-session-ui.js']===prior.newUi,'ROOT_UI');await deny();
  if(mode==='preflight')return {stage:'preflight-pass',rollback:pins.version,modules:bundle.modules.size,paths:bundle.paths.length};
  const meta={main_module:'oauth-entry.js',keep_assets:true,compatibility_date:rt.date,compatibility_flags:rt.flags,
    ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name})};
  const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  for(const [name,bytes] of bundle.modules)form.set(name,new Blob([bytes],{type:'application/javascript+module'}),name);
  assertActive(await active(),pins.deployment,pins.version);check((await latest())?.id===pins.latest,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'upload-intent',rollback:pins.version}));
  const upload=await api(script+'/versions?bindings_inherit=strict',{method:'POST',body:form});
  const id=upload?.id;check(uuid(id)&&id!==pins.version,'UPLOAD_ID');
  const next=await version(id);
  verifyExactModules(next,bundle.modules);
  check(ordered(bindingView(bindings(next)))===ordered(bindingView(bs))&&ordered(config(next))===ordered(cfg)&&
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
      const r=await get('/'),h=hash(Buffer.from(await r.arrayBuffer()));check(r.status===200,'ROOT_STATUS');
      if(h===newRootHash){ready=true;break;}
      check(h===before['/'],'ROOT_UNVERIFIED');if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');await deny();
    const after=await controls();check(after['/']===newRootHash,'ROOT_CHANGED');after['/']=before['/'];
    check(ordered(after)===ordered(before),'CONTROL_CHANGED');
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
