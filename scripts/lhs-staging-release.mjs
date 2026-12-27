import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const worker='lhs-r6-staging';
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const previous=process.env.STAGING_PREVIOUS_VERSION;
const deployment=process.env.STAGING_PREVIOUS_DEPLOYMENT;
const baselineHash=process.env.STAGING_BASELINE_SHA256;
const oldReaderHash=process.env.STAGING_OLD_READER_SHA256;
const newReaderHash='b187acf6749fcb72f93f6fa5ac86711d99b9da341a44dc321abe37c79f9f2286';
const bundleHash=process.env.STAGING_BUNDLE_SHA256;
const candidate='2d6a9c7ebef89eb368ae9bfa77521f56941058f2';
export const sha=b=>createHash('sha256').update(b).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error(code);};
const ordered=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const binding=v=>v.bindings??v.resources?.bindings;
const config=v=>v.assets?.config??v.resources?.assets?.config;
const runtime=v=>{const r=v.resources?.script_runtime??v.script_runtime??{};return {
  date:v.compatibility_date??r.compatibility_date,flags:v.compatibility_flags??r.compatibility_flags??[],
  usage:r.usage_model??v.usage_model,placement:v.placement??r.placement??v.resources?.placement,
  cache:v.cache_options??r.cache_options,limits:v.limits??r.limits,
  containers:v.containers??v.resources?.containers??[],exports:v.exports??r.exports};};
const list=x=>Array.isArray(x)?x:x?.deployments??x?.versions??[];
const shape=b=>b.map(x=>x.name+':'+x.type).sort();
const expected=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text',
  'MEMBER_ORIGIN:plain_text','MEMBER_SESSIONS:d1','PILOT_ENABLED:plain_text',
  'PILOT_HOSTED_DOMAIN:plain_text','STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
const bindingView=b=>b.map(x=>({name:x.name,type:x.type,
  ...(x.type==='plain_text'?{text:x.text}:{}),
  ...(x.type==='d1'?{id:x.id??x.database_id}:{})})).sort((a,b)=>a.name.localeCompare(b.name));

// Discover embedded asset entries from the pinned module without publishing QA paths.
export function assetEntries(source,readerHash){
  const text=source.toString('utf8'),parts=text.split('"'),matches=[];
  for(let i=0;i+2<parts.length;i++){
    const path=parts[i],value=parts[i+2];
    if(/^\/[A-Za-z0-9_./-]+$/.test(path)&&parts[i+1]===': '&&
      value.length>=4&&/^[A-Za-z0-9+/=]+$/.test(value)&&
      sha(Buffer.from(value,'base64'))===readerHash)matches.push(value);
  }
  check(matches.length===1,'ASSET_MAP');
  const needle='"'+matches[0]+'"',pos=text.indexOf(needle);
  check(pos>=0&&pos===text.lastIndexOf(needle),'ASSET_MAP');
  const start=text.lastIndexOf('{',pos),end=text.indexOf('}',pos);
  check(start>=0&&end>pos,'ASSET_MAP');
  let map;try{map=JSON.parse(text.slice(start,end+1));}catch{throw Error('ASSET_MAP');}
  const entries=Object.entries(map).map(([path,value])=>({path,value}));
  check(entries.every(({path,value})=>/^\/[A-Za-z0-9_./-]+$/.test(path)&&
    typeof value==='string'&&/^[A-Za-z0-9+/=]+$/.test(value)),'ASSET_MAP');
  return entries;
}

export function overlay(source,reader){
  check(sha(source)===baselineHash,'BASELINE_HASH');
  check(sha(reader)===newReaderHash,'READER_HASH');
  const text=source.toString('utf8');
  const matches=assetEntries(source,oldReaderHash).filter(({value})=>sha(Buffer.from(value,'base64'))===oldReaderHash)
    .map(({value})=>value);
  check(matches.length===1,'OLD_READER_HASH');
  const old=matches[0];
  check(text.split(old).length===2,'READER_UNIQUE');
  const next=Buffer.from(text.replace(old,reader.toString('base64')));
  check(sha(next)===bundleHash&&gzipSync(next).length<3*1024*1024,'BUNDLE_HASH_SIZE');
  return next;
}

function candidateReader(){
  const git=(...args)=>execFileSync('git',args,{maxBuffer:8*1024*1024,stdio:['ignore','pipe','pipe']});
  check(git('rev-parse',candidate+'^{commit}').toString().trim()===candidate,'CANDIDATE_COMMIT');
  return git('show',candidate+':living-book-engine/epub-reader.mjs');
}

async function main(){
  const mode=process.env.RELEASE_MODE??'preflight';
  const token=process.env.CLOUDFLARE_API_TOKEN;
  const account=process.env.CF_ACCOUNT_ID,ns=process.env.STAGING_QA_NAMESPACE,owner=process.env.STAGING_OWNER_EMAIL;
  check(['preflight','deploy'].includes(mode),'MODE');
  check(mode!=='deploy'||process.env.STAGING_DEPLOY_ENABLED==='true','DEPLOY_DISABLED');
  check(/^cfat_/.test(token??'')&&/^[a-f0-9]{32}$/.test(account??''),'AUTH_CONFIG');
  check(/^\/__edlqa_[a-f0-9]{32}$/.test(ns??'')&&typeof owner==='string'&&owner.includes('@'),'STAGING_CONFIG');
  check([previous,deployment].every(x=>/^[0-9a-f-]{36}$/.test(x??''))&&
    [baselineHash,oldReaderHash,bundleHash].every(x=>/^[0-9a-f]{64}$/.test(x??'')),'LOCK_CONFIG');
  const api=async(path,init={})=>{
    const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/workers'+path,{
      ...init,headers:{...init.headers,Authorization:'Bearer '+token}});
    const body=await res.json().catch(()=>null);
    check(res.ok&&body?.success,'API_'+res.status);
    return body.result;
  };
  const active=async()=>list(await api('/scripts/'+worker+'/deployments'))[0];
  const latest=async()=>list(await api('/workers/'+worker+'/versions'))[0];
  const version=async id=>api('/workers/'+worker+'/versions/'+id+'?include=modules');
  const deploy=async id=>api('/scripts/'+worker+'/deployments',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({
      strategy:'percentage',versions:[{version_id:id,percentage:100}]})});
  const d=await active(),l=await latest();
  check(d?.id===deployment&&d.versions?.length===1&&d.versions[0].version_id===previous&&d.versions[0].percentage===100,'ACTIVE_DRIFT');
  check(l?.id===previous,'LATEST_DRIFT');
  const v=await version(previous);
  check(v.id===previous&&v.modules?.length===1,'VERSION_SHAPE');
  const source=Buffer.from(v.modules[0].content_base64,'base64');
  const bundle=overlay(source,candidateReader());
  const bs=binding(v),cfg=config(v),rt=runtime(v);
  check(Array.isArray(bs)&&ordered(shape(bs))===ordered(expected),'BINDINGS');
  const val=n=>bs.find(x=>x.name===n)?.text;
  check(val('STAGING_ONLY')==='1'&&val('PILOT_ENABLED')==='1'&&val('MEMBER_ORIGIN')===origin&&
    String(val('STAGING_TEST_EMAILS')).toLowerCase().includes(owner),'STAGING_ONLY');
  check(cfg?.base_path==='/'&&cfg?.html_handling==='auto-trailing-slash'&&cfg?.not_found_handling==='none'&&cfg?.run_worker_first===true,'ASSETS_CONFIG');
  check(/^\d{4}-\d{2}-\d{2}$/.test(rt.date??'')&&(!rt.usage||rt.usage==='standard')&&
    (!rt.limits||Object.keys(rt.limits).length===0)&&rt.containers.length===0&&
    (!rt.exports||Object.keys(rt.exports).every(k=>k==='default')),'RUNTIME');
  const paths=[...new Set(assetEntries(source,oldReaderHash).map(({path})=>path))];
  check(paths.length===47&&new Set(paths).size===47,'ASSET_PATHS');
  async function controls(){
    const result={};
    for(const p of ['/','/health','/writing/writing.css','/icon.svg','/sw.js']){
      const r=await fetch(origin+p,{redirect:'manual',cache:'no-store'});
      check(r.status===200,'CONTROL');result[p]=sha(Buffer.from(await r.arrayBuffer()));
    }
    for(const p of paths){
      const r=await fetch(origin+ns+p,{redirect:'manual',cache:'no-store'});
      check(r.status===404,'ANONYMOUS_GATE');
    }
    return result;
  }
  const before=await controls();
  if(mode==='preflight'){console.log(JSON.stringify({stage:'preflight-pass',paths:47,rollback:previous}));return;}
  const meta={main_module:'stage-s1-entry.js',keep_assets:true,compatibility_date:rt.date,
    compatibility_flags:rt.flags,...(rt.placement?{placement:rt.placement}:{}),
    ...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name}),
    annotations:{'workers/message':'Guarded EPUB multi-spine staging','workers/tag':'epub-font-multispine-qa'}};
  const form=new FormData();
  form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  form.set('stage-s1-entry.js',new Blob([bundle],{type:'application/javascript+module'}),'stage-s1-entry.js');
  check((await active()).id===deployment&&(await latest()).id===previous,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'upload-intent',rollback:previous}));
  const upload=await api('/scripts/'+worker+'/versions?bindings_inherit=strict',{method:'POST',body:form});
  const id=upload?.id;
  check(/^[0-9a-f-]{36}$/.test(id??'')&&id!==previous,'UPLOAD_ID');
  console.log(JSON.stringify({stage:'uploaded',version:id,rollback:previous}));
  const next=await version(id);
  check(next.modules?.length===1&&sha(Buffer.from(next.modules[0].content_base64,'base64'))===bundleHash,'UPLOAD_SOURCE');
  check(ordered(bindingView(binding(next)))===ordered(bindingView(bs))&&
    ordered(config(next))===ordered(cfg)&&ordered(runtime(next))===ordered(rt),'UPLOAD_CONFIG');
  check((await active()).id===deployment&&(await latest()).id===id,'CONCURRENT_CHANGE');
  console.log(JSON.stringify({stage:'deploy-intent',version:id,rollback:previous}));
  const result=await deploy(id);
  console.log(JSON.stringify({stage:'deployed',version:id,deployment:result?.id,rollback:previous}));
  try{
    const current=await active();
    check(current.versions?.length===1&&current.versions[0].version_id===id&&current.versions[0].percentage===100,'DEPLOY_VERIFY');
    check(ordered(before)===ordered(await controls()),'CONTROL_CHANGED');
    console.log(JSON.stringify({stage:'smoke-pass',version:id,paths:47}));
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
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(e=>{console.error(JSON.stringify({stage:'blocked',reason:/^[A-Z0-9_]+$/.test(e.message)?e.message:'RECONCILIATION_REQUIRED'}));process.exitCode=1;});
}
