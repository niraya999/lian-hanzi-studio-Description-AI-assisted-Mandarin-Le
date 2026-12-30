import {createHash, randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';
import {packageCandidate, entrySource, pins as previous, verifyD1Attestation} from './lhs-eduverse-staging.mjs';

export const pins=Object.freeze({
  version:'8525b00f-9258-43a7-869e-9a88fde2de34',
  deployment:'9fe3f13a-f00e-49f7-8485-34f587449d44',
  latest:'8525b00f-9258-43a7-869e-9a88fde2de34',
  root:'a976bc387b3b387ff20f31d1ea5e09ce3fa85ba0811d785dd5080b92a5177cdc',
  client:'1046870067785-7r8qo5mhi4i2ptog84e90sridomvgnrd.apps.googleusercontent.com'
});
export const oldClient='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com';
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev', worker='lhs-r6-staging';
const hash=x=>createHash('sha256').update(x).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error(code);};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x);
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
function once(s,a,b){check(s.split(a).length===2,'SOURCE_CONTRACT');return s.replace(a,()=>b);}
const oldScope="scope:'https://www.googleapis.com/auth/drive.readonly'+(!readOnly&&(syncAuth||getPref(uploadPref)==='1')?' '+syncScope:''),include_granted_scopes:true";
const newScope="scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false";

export function rewriteHtml(html){
  check(html.includes('initTokenClient'),'FRONTEND_CONTRACT');
  let out=once(once(html,oldClient,pins.client),oldScope,newScope);
  // A tab's sessionStorage survives a Worker update. Never restore a Drive
  // token issued to the old client under the new staging client.
  const client=JSON.stringify(pins.client);
  out=once(out,'JSON.stringify({token,expires,upload:syncWrite})',
    'JSON.stringify({token,expires,upload:syncWrite,clientId:'+client+'})');
  return once(out,"if(!v||typeof v.token!=='string'",
    "if(!v||v.clientId!=="+client+"||typeof v.token!=='string'");
}
// Reconstruct the already-deployed predecessor byte for byte during preflight.
export function rewriteHtmlLegacy(html){
  check(html.includes('initTokenClient'),'FRONTEND_CONTRACT');
  return once(once(html,oldClient,pins.client),oldScope,newScope);
}
export function rewriteBackend(source){
  // The retained Worker is compiled JavaScript, not member-session/worker.mjs.
  // Only accept the pinned compiled bridge shape. The enclosing module is
  // independently hash-verified before this transformation in verifyModuleSet.
  const start='async function bridgeDriveSession(',end='\n}\n__name(bridgeDriveSession,';
  check(source.split(start).length===2&&source.split(end).length===2,'BACKEND_CONTRACT');
  const a=source.indexOf(start),z=source.indexOf(end,a);
  check(z>a,'BACKEND_CONTRACT');
  const bridge=source.slice(a,z+2);
  const orderedChecks=['tokeninfo','info.aud !== LHS_DRIVE_CLIENT','info.azp !== LHS_DRIVE_CLIENT',
    'info.email &&','drive/v3/about','allowedEmail(env, about','const bound =',
    'if (bound?.subject !== info.sub)','const existing = cookie(req, SID)',
    'if (old) return','const ttl = Math.min'];
  let pos=-1;
  for(const marker of orderedChecks){const n=bridge.indexOf(marker);check(n>pos,'BACKEND_CONTRACT');pos=n;}
  const broad='!scopes.some((scope) => scope === "https://www.googleapis.com/auth/drive.readonly" || scope === "https://www.googleapis.com/auth/drive")';
  const narrow='(!scopes.includes("https://www.googleapis.com/auth/drive.readonly") || scopes.some((scope) => !["https://www.googleapis.com/auth/drive.readonly", "https://www.googleapis.com/auth/userinfo.email", "openid", "email"].includes(scope)))';
  const updated=once(bridge,broad,narrow);
  const declaration='var LHS_DRIVE_CLIENT = "'+oldClient+'";';
  const out=once(source,bridge,updated);
  return once(out,declaration,'var LHS_DRIVE_CLIENT = "'+pins.client+'";');
}

// The original application still decides authorization before any QA HTML is rewritten.
export function entrySourceOAuth({legacy=false}={}){
  return [
    "import base from './qa-entry.js';",
    'const oldClient='+JSON.stringify(oldClient)+',newClient='+JSON.stringify(pins.client)+';',
    'const oldScope='+JSON.stringify(oldScope)+',newScope='+JSON.stringify(newScope)+';',
    'const check='+check.toString()+';',
    'const once='+once.toString()+';',
    'const rewriteHtml='+(legacy?rewriteHtmlLegacy:rewriteHtml).toString().replace(/pins\.client/g,'newClient').replace('function rewriteHtmlLegacy','function rewriteHtml')+';',
    "export default {async fetch(req,env,ctx){",
    "  if(env.GOOGLE_CLIENT_ID!==newClient)return new Response('Staging configuration unavailable',{status:503,headers:{'Cache-Control':'no-store'}});",
    "  const r=await base.fetch(req,env,ctx), p=new URL(req.url).pathname;",
    "  if(req.method!=='GET'||r.status!==200||!(p==='/'||/^[/]__edlqa_[a-f0-9]{32}[/]download-qa[.]html$/.test(p)))return r;",
    "  try{",
    "    if(!r.headers.get('Content-Type')?.includes('text/html'))throw Error('TYPE');",
    "    const bytes=await r.arrayBuffer();",
    "    if(p==='/'){const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(h!=="+JSON.stringify(pins.root)+")throw Error('ROOT');}",
    "    const body=rewriteHtml(new TextDecoder().decode(bytes)),headers=new Headers(r.headers);",
    "    for(const k of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(k);",
    "    headers.set('Cache-Control','private, no-store');",
    "    return new Response(body,{status:r.status,headers});",
    "  }catch{return new Response('Staging configuration unavailable',{status:503,headers:{'Cache-Control':'no-store'}});}",
    "}};"
  ].join('\n');
}
export function verifyModuleSet(version,expected){
  const names=['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js'].sort();
  check(Array.isArray(version.modules)&&version.modules.length===names.length,'MODULES');
  const mods=new Map(version.modules.map(m=>[m.name,Buffer.from(m.content_base64||'','base64')]));
  check(ordered([...mods.keys()].sort())===ordered(names),'MODULES');
  const entry=mods.get('qa-entry.js').toString('utf8');
  const revision=entry.match(/headers\.set\('X-LHS-QA-Revision',"(eduverse-owner-gate-v1-[a-f0-9-]{36})"\)/)?.[1];
  check(uuid(revision?.slice('eduverse-owner-gate-v1-'.length))&&entry===entrySource(revision),'ENTRY_SOURCE');
  for(const [name,bytes] of expected.modules)if(name!=='qa-entry.js')check(hash(mods.get(name))===hash(bytes),'MODULE_SOURCE');
  const updated=rewriteBackend(mods.get('stage-s1-entry.js').toString('utf8'));
  mods.set('stage-s1-entry.js',Buffer.from(updated));
  mods.set('oauth-entry.js',Buffer.from(entrySourceOAuth()));
  check(gzipSync(Buffer.concat([...mods.values()])).length<3*1024*1024,'BUNDLE_SIZE');
  return {modules:mods,paths:expected.paths,revision};
}
export function verifyModules(version,original,ns){
  return verifyModuleSet(version,packageCandidate(original,ns));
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
  check(val('GOOGLE_CLIENT_ID')===oldClient&&val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&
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
  const bundle=verifyModules(current,source,e.STAGING_QA_NAMESPACE);
  const get=async p=>fetcher(origin+p,{redirect:'manual',cache:'no-store'});
  const controls=async()=>{const out={};for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js']){
    const r=await get(p);check(r.status===200,'CONTROL');out[p]=hash(Buffer.from(await r.arrayBuffer()));}return out;};
  const deny=async()=>{for(const p of bundle.paths){const r=await get(e.STAGING_QA_NAMESPACE+p);check(r.status===404,'QA_GATE');}
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){const r=await get(p);check([401,403,404].includes(r.status),'DASHBOARD_GATE');}};
  const before=await controls();check(before['/']===pins.root,'ROOT_HASH');await deny();
  const root=await get('/');check(root.status===200,'ROOT_STATUS');
  const html=await root.text();check(hash(html)===pins.root,'ROOT_HASH');
  const newRootHash=hash(rewriteHtml(html));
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
      const r=await get('/'),h=hash(Buffer.from(await r.arrayBuffer()));
      check(r.status===200,'ROOT_STATUS');
      if(h===newRootHash){ready=true;break;}
      check(h===pins.root,'ROOT_UNVERIFIED');
      if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');await deny();
    const after=await controls();check(after['/']===newRootHash,'ROOT_CHANGED');after['/']=pins.root;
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
