import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {assetEntries} from './lhs-staging-release.mjs';

const worker='lhs-r6-staging';
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
export const candidate='9d9cede65ab6722f9709d63a0494a098323bb835';
export const predecessor='2d6a9c7ebef89eb368ae9bfa77521f56941058f2';
export const base='1f42820a8135fd8319dd1429f537a439c46fb0a5';
export const runtimePaths=['index.html','lhs-eduverse-workspace.js',
  'living-book-engine/epub-reader.mjs','living-book-engine/index.html','member-session-ui.js','sw.js','bcs/deity-gallery.js'];
export const qaSupportPaths=['living-book-engine/epub-download-bootstrap.mjs',
  'living-book-engine/epub-download-header.mjs','living-book-engine/epub-download-manager.mjs',
  'living-book-engine/season1-presentation.mjs'];
const nonRuntime=['.github/workflows/living-book-engine-preview.yml',
  'living-book-engine/tests/epub-eduverse-navigation-browser.mjs',
  'living-book-engine/tests/epub-toolbar-browser.mjs','scripts/music-tab-browser-smoke.cjs',
  'member-session/worker.test.mjs','tests/sw-cache-privacy.test.mjs','tests/sw-pwa-browser.mjs'];
const check=(ok,code)=>{if(!ok)throw Error(code);};
export const sha=b=>createHash('sha256').update(b).digest('hex');
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
const show=(ref,path)=>git('show',ref+':'+path);
export function validateChanges(changed){
  check(ordered([...changed].sort())===ordered([...runtimePaths,...nonRuntime].sort()),'CANDIDATE_DIFF');
}
// The retained QA bundle serves an isolated copy, not the root application.
// Derive the copy's layout from the uniquely pinned reader; never fall back to root.
export function qaLayout(source,oldFiles,expectedSourceHash,namespace,pageHashes=qaPageHashes){
  check(sha(source)===expectedSourceHash,'BASELINE_HASH');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(namespace??''),'QA_NAMESPACE');
  const literal='"'+namespace+'"';
  check(source.toString('utf8').split(literal).length===2,'QA_NAMESPACE_BINDING');
  const reader=oldFiles.get('living-book-engine/epub-reader.mjs');
  check(reader,'OLD_READER');
  const entries=assetEntries(source,sha(reader));
  check(entries.length===47&&new Set(entries.map(x=>x.path)).size===47&&
    entries.every(x=>!x.path.includes('//')&&!x.path.split('/').some(s=>s==='.'||s==='..')),'ASSET_PATHS');
  const anchors=entries.filter(x=>sha(Buffer.from(x.value,'base64'))===sha(reader));
  check(anchors.length===1,'QA_READER');
  const match=/^\/living-book-engine\/([A-Za-z0-9_-]+)\/epub-reader\.mjs$/.exec(anchors[0].path);
  check(match,'QA_LAYOUT');
  const label=match[1],dir='/living-book-engine/'+label;
  // The historical shell and reader use independent aliases. Bind the shell
  // to its pinned bytes instead of assuming its basename equals the reader's.
  const shells=entries.filter(x=>sha(Buffer.from(x.value,'base64'))===pageHashes['index.html']);
  check(shells.length===1&&shells[0].path!=='/index.html'&&/^\/[A-Za-z0-9_-]+\.html$/.test(shells[0].path),'QA_SHELL_LAYOUT');
  const shellKey=shells[0].path;
  const targets=new Map([
    ['index.html',shellKey],
    ['living-book-engine/epub-reader.mjs',dir+'/epub-reader.mjs'],
    ['living-book-engine/index.html',dir+'/index.html']
  ]);
  const map=new Map(entries.map(x=>[x.path,x.value]));
  check([...targets.values()].every(k=>map.has(k)),'QA_LAYOUT');
  // Root-only scripts are not part of the historical QA copy. Reserve new
  // isolated keys, and reject collisions instead of replacing unrelated assets.
  for(const p of ['member-session-ui.js','sw.js','lhs-eduverse-workspace.js','bcs/deity-gallery.js']){
    const key='/'+label+'/'+p;
    check(!map.has(key)&&(p==='bcs/deity-gallery.js'||!map.has('/'+p)),'QA_NEW_PATH_COLLISION');
    targets.set(p,key);
  }
  return {entries,targets,label,shellKey};
}
// These are the source hashes of the retained, previously verified QA shell
// and reader page. A changed active copy must be investigated and re-pinned.
const qaPageHashes={
  'index.html':'d29be22e30150ea58f06667c4c7d556a0ab59fabb26e94b742c19012bc6a60a9',
  'living-book-engine/index.html':'c78a42801c61ca6a0b08f0559f805a5880c7de0af8d31580a2a90a4d7934e62b'
};
function qaExpected(path,oldFiles){
  const bytes=oldFiles.get(path);
  check(bytes,'OLD_FILE');
  return qaPageHashes[path]??sha(bytes);
}
function replaceOnce(text,from,to){
  check(text.split(from).length===2,'QA_TRANSFORM');
  return text.replace(from,to);
}
function qaCandidate(path,bytes,label,namespace,shellKey){
  if(path==='index.html'){
    let s=bytes.toString('utf8');
    // The pinned Worker applies its own shell transformation after authorization.
    // Preserve its exact markers; pre-rewriting them makes it return a guarded 404.
    for(const marker of ['./living-book-engine/?embedded=1',
      './living-book-engine/epub-download-bootstrap.mjs?v=download-3'])
      check(s.split(marker).length===2,'QA_SHELL_MARKER');
    for(const p of ['member-session-ui.js','lhs-eduverse-workspace.js','bcs/deity-gallery.js'])
      s=replaceOnce(s,'./'+p,namespace+'/'+label+'/'+p);
    return Buffer.from(s);
  }
  if(path==='living-book-engine/index.html')
    return Buffer.from(replaceOnce(bytes.toString('utf8'),'href="../"','href="'+namespace+shellKey+'?memberPilot=1#member"'));
  return bytes;
}
export function assetParity(source,oldFiles,expectedSourceHash,namespace,pageHashes=qaPageHashes){
  const {entries,targets}=qaLayout(source,oldFiles,expectedSourceHash,namespace,pageHashes);
  const map=new Map(entries.map(x=>[x.path,x.value]));
  return runtimePaths.map(path=>{
    const actual=map.get(targets.get(path));
    const expected=targets.get(path)&&[...targets.keys()].slice(0,3).includes(path)
      ?pageHashes[path]??qaExpected(path,oldFiles):null;
    return {path,expectedSha256:expected,
      actualSha256:actual===undefined?null:sha(Buffer.from(actual,'base64'))};
  });
}
export function buildOverlay(source,oldFiles,newFiles,expectedSourceHash,namespace,pageHashes=qaPageHashes){
  const {entries,targets,label,shellKey}=qaLayout(source,oldFiles,expectedSourceHash,namespace,pageHashes);
  const reader=oldFiles.get('living-book-engine/epub-reader.mjs');
  const map=Object.fromEntries(entries.map(x=>[x.path,x.value]));
  const original=JSON.stringify(map);
  for(const path of runtimePaths){
    const key=targets.get(path), next=newFiles.get(path);
    check(Buffer.isBuffer(next),'NEW_FILE');
    if(['lhs-eduverse-workspace.js','member-session-ui.js','sw.js','bcs/deity-gallery.js'].includes(path)){
      check(!Object.hasOwn(map,key),'NEW_PATH_COLLISION');
    }else{
      check(Object.hasOwn(map,key)&&
        sha(Buffer.from(map[key],'base64'))===(pageHashes[path]??qaExpected(path,oldFiles)),'OLD_ASSET_MISMATCH');
    }
    map[key]=qaCandidate(path,next,label,namespace,shellKey).toString('base64');
  }
  // The reader imports these relative to its QA directory. Reuse only an
  // exact pinned copy; otherwise add a new isolated copy when the key is absent.
  let addedSupport=0;
  for(const path of qaSupportPaths){
    const key='/living-book-engine/'+label+'/'+path.split('/').at(-1),next=newFiles.get(path);
    check(Buffer.isBuffer(next),'QA_SUPPORT_FILE');
    if(Object.hasOwn(map,key))check(sha(Buffer.from(map[key],'base64'))===sha(next),'QA_SUPPORT_MISMATCH');
    else{map[key]=next.toString('base64');addedSupport++;}
  }
  const reader64=reader.toString('base64'), text=source.toString('utf8');
  const pos=text.indexOf('"'+reader64+'"');
  check(pos>=0&&pos===text.lastIndexOf('"'+reader64+'"'),'MAP_UNIQUE');
  const start=text.lastIndexOf('{',pos),end=text.indexOf('}',pos);
  check(start>=0&&end>pos,'MAP_BOUNDS');
  let prior;try{prior=JSON.parse(text.slice(start,end+1));}catch{throw Error('MAP_PARSE');}
  check(ordered(prior)===ordered(JSON.parse(original)),'MAP_SHAPE');
  const next=Buffer.from(text.slice(0,start)+JSON.stringify(map,null,2)+text.slice(end+1));
  const nextEntries=assetEntries(next,sha(newFiles.get('living-book-engine/epub-reader.mjs')));
  check(nextEntries.length===51+addedSupport,'NEW_PATH_COUNT');
  check(gzipSync(next).length<3*1024*1024,'BUNDLE_SIZE');
  return {source:next,paths:nextEntries.map(x=>x.path),oldPaths:entries.map(x=>x.path)};
}
const binding=v=>v.bindings??v.resources?.bindings;
const config=v=>v.assets?.config??v.resources?.assets?.config;
const runtime=v=>{const r=v.resources?.script_runtime??v.script_runtime??{};return {
  date:v.compatibility_date??r.compatibility_date,flags:v.compatibility_flags??r.compatibility_flags??[],
  usage:r.usage_model??v.usage_model,placement:v.placement??r.placement??v.resources?.placement,
  cache:v.cache_options??r.cache_options,limits:v.limits??r.limits,
  containers:v.containers??v.resources?.containers??[],exports:v.exports??r.exports};};
const expected=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text',
  'MEMBER_ORIGIN:plain_text','MEMBER_SESSIONS:d1','PILOT_ENABLED:plain_text',
  'PILOT_HOSTED_DOMAIN:plain_text','STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
const view=b=>b.map(x=>({name:x.name,type:x.type,...(x.type==='plain_text'?{text:x.text}:{}),
  ...(x.type==='d1'?{id:x.id??x.database_id}:{})})).sort((a,b)=>a.name.localeCompare(b.name));
const list=x=>Array.isArray(x)?x:x?.deployments??x?.versions??[];
async function main(){
  const e=process.env, mode=e.RELEASE_MODE??'preflight', previous=e.STAGING_PREVIOUS_VERSION;
  const deployment=e.STAGING_PREVIOUS_DEPLOYMENT, ns=e.STAGING_QA_NAMESPACE, owner=e.STAGING_OWNER_EMAIL;
  check(['preflight','deploy','audit-assets'].includes(mode),'MODE');
  check(mode!=='audit-assets'||e.STAGING_DEPLOY_ENABLED==='false','AUDIT_DEPLOY_ENABLED');
  check(mode!=='deploy'||e.STAGING_DEPLOY_ENABLED==='true','DEPLOY_DISABLED');
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(ns??'')&&typeof owner==='string'&&owner.includes('@'),'STAGING_CONFIG');
  check([previous,deployment].every(x=>/^[0-9a-f-]{36}$/.test(x??''))&&
    /^[0-9a-f]{64}$/.test(e.STAGING_BASELINE_SHA256??''),'LOCK_CONFIG');
  check(git('rev-parse',candidate+'^{commit}').toString().trim()===candidate&&
    git('rev-parse',predecessor+'^{commit}').toString().trim()===predecessor,'CANDIDATE_COMMIT');
  validateChanges(git('diff','--name-only',base,candidate).toString().trim().split(/\r?\n/));
  const oldFiles=new Map(),newFiles=new Map();
  for(const p of runtimePaths){
    if(p!=='lhs-eduverse-workspace.js')oldFiles.set(p,show(predecessor,p));
    newFiles.set(p,show(candidate,p));
  }
  for(const p of qaSupportPaths)newFiles.set(p,show(candidate,p));
  const api=async(path,init={})=>{
    const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID+'/workers'+path,
      {...init,headers:{...init.headers,Authorization:'Bearer '+e.CLOUDFLARE_API_TOKEN}});
    const b=await r.json().catch(()=>null);check(r.ok&&b?.success,'API_'+r.status);return b.result;
  };
  const active=async()=>list(await api('/scripts/'+worker+'/deployments'))[0];
  const latest=async()=>list(await api('/workers/'+worker+'/versions'))[0];
  const version=async id=>api('/workers/'+worker+'/versions/'+id+'?include=modules');
  const deploy=async id=>api('/scripts/'+worker+'/deployments',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({
      strategy:'percentage',versions:[{version_id:id,percentage:100}]})});
  const d=await active(),l=await latest();
  check(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===previous&&
    d.versions[0].percentage===100&&l?.id===previous,'ACTIVE_DRIFT');
  const v=await version(previous);
  check(v.id===previous&&v.modules?.length===1,'VERSION_SHAPE');
  const source=Buffer.from(v.modules[0].content_base64,'base64');
  if(mode==='audit-assets'){
    const files=assetParity(source,oldFiles,e.STAGING_BASELINE_SHA256,ns);
    console.log(JSON.stringify({files}));
    return;
  }
  const bundle=buildOverlay(source,oldFiles,newFiles,e.STAGING_BASELINE_SHA256,ns);
  const bs=binding(v),cfg=config(v),rt=runtime(v);
  check(Array.isArray(bs)&&ordered(bs.map(x=>x.name+':'+x.type).sort())===ordered(expected),'BINDINGS');
  const val=n=>bs.find(x=>x.name===n)?.text;
  check(val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&val('MEMBER_ORIGIN')===origin&&
    typeof owner==='string'&&/^[^\s@]+@[^\s@]+$/.test(owner)&&
    String(val('STAGING_TEST_EMAILS')).toLowerCase().split(/[\s,;]+/).includes(owner.toLowerCase()),'STAGING_ONLY');
  check(cfg?.base_path==='/'&&cfg?.html_handling==='auto-trailing-slash'&&
    cfg?.not_found_handling==='none'&&cfg?.run_worker_first===true,'ASSETS_CONFIG');
  check(/^\d{4}-\d{2}-\d{2}$/.test(rt.date??'')&&(!rt.usage||rt.usage==='standard')&&
    (!rt.limits||Object.keys(rt.limits).length===0)&&rt.containers.length===0&&
    (!rt.exports||Object.keys(rt.exports).every(k=>k==='default')),'RUNTIME');
  async function controls(){
    const hashes={};
    for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js']){
      const r=await fetch(origin+p,{redirect:'manual',cache:'no-store'});
      check(r.status===200,'CONTROL');hashes[p]=sha(Buffer.from(await r.arrayBuffer()));
    }
    for(const p of [...runtimePaths.map(p=>'/'+p),'/lhs-eduverse-workspace.js/','/lhs-eduverse-workspace.js.map']){
      const r=await fetch(origin+p,{redirect:'manual',cache:'no-store'});
      if(p.startsWith('/lhs-eduverse-workspace.js'))check(r.status===404,'PUBLIC_NEW_PATH');
      hashes[p]=r.status+':'+sha(Buffer.from(await r.arrayBuffer()));
    }
    for(const p of [ ...bundle.paths, '/lhs-eduverse-workspace.js/', '/lhs-eduverse-workspace.js.map' ]){
      const r=await fetch(origin+ns+p,{redirect:'manual',cache:'no-store'});
      check(r.status===404,'ANONYMOUS_GATE');
    }
    return hashes;
  }
  const before=await controls();
  if(mode==='preflight'){
    console.log(JSON.stringify({stage:'preflight-pass',paths:bundle.paths.length,rollback:previous,candidate}));return;
  }
  const meta={main_module:'stage-s1-entry.js',keep_assets:true,compatibility_date:rt.date,
    compatibility_flags:rt.flags,...(rt.placement?{placement:rt.placement}:{}),
    ...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name}),
    annotations:{'workers/message':'Isolated LHS navigation staging'}};
  const form=new FormData();
  form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  form.set('stage-s1-entry.js',new Blob([bundle.source],{type:'application/javascript+module'}),'stage-s1-entry.js');
  check((await active()).id===deployment&&(await latest()).id===previous,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'preflight-pass',paths:bundle.paths.length,rollback:previous,candidate}));
  console.log(JSON.stringify({stage:'upload-intent',rollback:previous}));
  const upload=await api('/scripts/'+worker+'/versions?bindings_inherit=strict',{method:'POST',body:form});
  const id=upload?.id;check(/^[0-9a-f-]{36}$/.test(id??'')&&id!==previous,'UPLOAD_ID');
  const next=await version(id);
  check(next.modules?.length===1&&sha(Buffer.from(next.modules[0].content_base64,'base64'))===sha(bundle.source),'UPLOAD_SOURCE');
  check(ordered(view(binding(next)))===ordered(view(bs))&&ordered(config(next))===ordered(cfg)&&
    ordered(runtime(next))===ordered(rt),'UPLOAD_CONFIG');
  check((await active()).id===deployment&&(await latest()).id===id,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'deploy-intent',version:id,rollback:previous}));
  const result=await deploy(id);
  console.log(JSON.stringify({stage:'deployed',version:id,deployment:result?.id,rollback:previous}));
  try{
    const current=await active();
    check(current.versions?.length===1&&current.versions[0].version_id===id&&current.versions[0].percentage===100,'DEPLOY_VERIFY');
    check(ordered(before)===ordered(await controls()),'CONTROL_CHANGED');
    console.log(JSON.stringify({stage:'smoke-pass',version:id,paths:bundle.paths.length}));
  }catch{
    const current=await active();
    if(current.versions?.length===1&&current.versions[0].version_id===id&&current.versions[0].percentage===100){
      await deploy(previous);
      const back=await active();
      check(back.versions?.length===1&&back.versions[0].version_id===previous&&back.versions[0].percentage===100,'ROLLBACK_UNVERIFIED');
      console.log(JSON.stringify({stage:'rolled-back',version:previous}));
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(e=>{console.error(JSON.stringify({stage:'blocked',reason:/^[A-Z0-9_]+$/.test(e.message)?e.message:'RECONCILIATION_REQUIRED'}));process.exitCode=1;});
