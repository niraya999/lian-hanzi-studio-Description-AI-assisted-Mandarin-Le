import {sha,palmPin,baselinePin,mime,safePath} from './lhs-palm-static-plan.mjs';
import {assertDeploymentState,assertLatestVersion,verifyExactModules,verifyLifecycleConfiguration,verifyStableRoot,readUploadedVersion} from './lhs-oauth-diagnostics-staging.mjs';
import {assetEntries} from './lhs-staging-release.mjs';
import {pins as prior} from './lhs-continuity-staging.mjs';
import {execFileSync} from 'node:child_process';
import path from 'node:path';

const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const workflow='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le/.github/workflows/lhs-palm-static-staging.yml@refs/heads/main';
const check=(ok,code)=>{if(!ok)throw Error(code);};
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const list=x=>Array.isArray(x)?x:x?.versions??x?.deployments??[];
export function authorize(e){
  check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
    e.GITHUB_REPOSITORY==='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le'&&
    e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_WORKFLOW_REF===workflow&&
    /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')&&e.GITHUB_WORKFLOW_SHA===e.GITHUB_SHA&&
    /^[1-9][0-9]*$/.test(e.GITHUB_RUN_ID??'')&&e.GITHUB_RUN_ATTEMPT==='1'&&
    e.STAGING_PALM_AUTHORIZED_RUN_ID===e.GITHUB_RUN_ID,'RUN_AUTHORIZATION');
  check(e.STAGING_DEPLOY_ENABLED==='false'&&e.STAGING_OAUTH_DEPLOY_ENABLED==='false'&&
    e.STAGING_PALM_DEPLOY_ENABLED==='false'&&e.STAGING_PALM_CONFIRMATION===palmPin,'DEPLOY_FLAG');
  check(/^cfat_/.test(e.CLOUDFLARE_API_TOKEN??'')&&/^[a-f0-9]{32}$/.test(e.CF_ACCOUNT_ID??'')&&
    hex(e.STAGING_PALM_ACCOUNT_SHA256)&&sha(e.CF_ACCOUNT_ID)===e.STAGING_PALM_ACCOUNT_SHA256&&
    hex(e.STAGING_PALM_MODULE_SHA256)&&hex(e.STAGING_PALM_MANIFEST_SHA256)&&hex(e.STAGING_PALM_OUTPUT_SHA256)&&
    /^\/__edlqa_[a-f0-9]{32}$/.test(e.STAGING_QA_NAMESPACE??'')&&
    e.STAGING_OWNER_EMAIL==='martin@installindonesia.org','STAGING_CONFIG');
}
export function moduleDigest(modules){
  return sha(JSON.stringify([...modules].map(([n,b])=>[n,sha(b)]).sort(([a],[b])=>a.localeCompare(b))));
}
// The API supplies hash buckets. Never upload an unrequested file, repeat a
// POST, or pass the account token to the asset upload endpoint.
export async function uploadAssets(plan,register,upload){
  const session=await register(plan.manifest);
  check(typeof session?.jwt==='string'&&session.jwt.length>0&&Array.isArray(session.buckets),'ASSET_SESSION');
  const seen=new Set();
  for(const bucket of session.buckets){
    check(Array.isArray(bucket)&&bucket.length>0,'ASSET_BUCKET');
    for(const h of bucket){check(typeof h==='string'&&plan.byHash.has(h)&&!seen.has(h),'ASSET_BUCKET');seen.add(h);}
  }
  let jwt=session.jwt;
  for(let i=0;i<session.buckets.length;i++){
    const reply=await upload(session.buckets[i],session.jwt,plan);
    if(i===session.buckets.length-1){check(typeof reply?.jwt==='string'&&reply.jwt.length>0,'ASSET_COMPLETION');jwt=reply.jwt;}
    else check(!reply?.jwt,'ASSET_COMPLETION');
  }
  return jwt;
}
export function assetForm(bucket,plan){
  const form=new FormData();
  for(const h of bucket){
    check(plan.byHash.has(h)&&plan.uploadIndex[h],'ASSET_BUCKET');
    form.set(h,new Blob([plan.byHash.get(h).toString('base64')],{type:plan.uploadIndex[h].contentType}),h);
  }
  return form;
}
// Called only from a separately reviewed, protected main workflow. This module
// has no CLI entry point. A complete independently pinned baseline is required.
// Never repeat an uncertain POST. Roll back only the deployment returned by
// this run if it is still serving the exact candidate.
export async function activateChecked({id,active,latest,deploy,smoke,paths}){
  check(uuid(id)&&id!==baselinePin.version,'UPLOAD_ID');
  assertDeploymentState(await active(),baselinePin.deployment,baselinePin.version);
  assertLatestVersion(await latest(),id);
  let result;
  try{result=await deploy(id);}catch{throw Error('DEPLOY_RECONCILE');}
  try{
    check(uuid(result?.id),'DEPLOY_ID');
    assertDeploymentState(await active(),result.id,id);
    await smoke();
    assertDeploymentState(await active(),result.id,id);assertLatestVersion(await latest(),id);
    return {stage:'smoke-pass',version:id,deployment:result.id,rollback:baselinePin.version,paths};
  }catch{
    const d=await active();
    if(d?.id===result?.id&&d?.versions?.length===1&&d.versions[0].version_id===id&&d.versions[0].percentage===100){
      assertLatestVersion(await latest(),id);
      try{
        const back=await deploy(baselinePin.version);
        assertDeploymentState(await active(),back?.id,baselinePin.version);
      }catch{throw Error('ROLLBACK_RECONCILE');}
    }
    throw Error('SMOKE_FAILED_RECONCILE');
  }
}

async function publishStagingInternal(e,plan,fetcher){
  authorize(e);
  check(plan?.receipt?.candidate===palmPin&&plan.receipt.baselineVersion===baselinePin.version&&
    plan.receipt.baselineDeployment===baselinePin.deployment&&
    sha(JSON.stringify(plan.receipt))===e.STAGING_PALM_OUTPUT_SHA256&&
    plan.sourceManifestSha256===e.STAGING_PALM_MANIFEST_SHA256,'PLAN_PIN');
  // Recheck every byte and transport entry immediately before any request.
  for(const [p,r] of Object.entries(plan.receipt.files)){
    safePath(p);
    const b=plan.files.get(p),m=plan.manifest[p];
    check(Buffer.isBuffer(b)&&b.length===r.size&&sha(b)===r.sha256&&m&&m.size===b.length&&
      m.hash===sha(Buffer.concat([b,Buffer.from(path.posix.extname(p).toLowerCase())])).slice(0,32)&&
      plan.byHash.get(m.hash)?.equals(b)&&plan.uploadIndex[m.hash]?.contentType===mime(p),'PLAN_BYTES');
  }
  const hashes=new Set(Object.values(plan.manifest).map(v=>v.hash));
  check(plan.files.size===Object.keys(plan.receipt.files).length&&plan.byHash.size===hashes.size&&
    Object.keys(plan.uploadIndex).length===hashes.size&&Object.keys(plan.manifest).length===plan.files.size&&sha(plan.headers)===plan.receipt.headersSha256&&
    (plan.redirects?sha(plan.redirects):null)===plan.receipt.redirectsSha256,'PLAN_BYTES');
  const base='https://api.cloudflare.com/client/v4/accounts/'+e.CF_ACCOUNT_ID;
  const script='/workers/scripts/lhs-r6-staging',versions='/workers/workers/lhs-r6-staging/versions';
  async function api(path,method='GET',body,token=e.CLOUDFLARE_API_TOKEN){
    const r=await fetcher(base+path,{method,body,redirect:'error',headers:{Authorization:'Bearer '+token,
      ...(typeof body==='string'?{'Content-Type':'application/json'}:{})}});
    const j=await r.json().catch(()=>null);check(r.ok&&j?.success,'API_'+r.status);return j.result;
  }
  const active=async()=>list(await api(script+'/deployments'))[0];
  const latest=async()=>list(await api(versions))[0];
  const version=async id=>{check(uuid(id),'VERSION_ID');return api(versions+'/'+id+'?include=modules');};
  const assertCurrent=async()=>{assertDeploymentState(await active(),baselinePin.deployment,baselinePin.version);
    assertLatestVersion(await latest(),baselinePin.version);};
  await assertCurrent();
  const current=await version(baselinePin.version);
  check(current.id===baselinePin.version&&Array.isArray(current.modules)&&current.modules.length===6,'MODULES');
  const modules=new Map(current.modules.map(m=>[m.name,Buffer.from(m.content_base64||'','base64')]));
  const names=['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js','oauth-entry.js'];
  check(modules.size===6&&names.every(n=>modules.get(n)?.length)&&moduleDigest(modules)===e.STAGING_PALM_MODULE_SHA256,'MODULE_DIGEST');
  const {bs,cfg,rt}=verifyLifecycleConfiguration(current,current,e);
  const get=path=>fetcher(origin+path,{redirect:'manual',cache:'no-store'});
  const root=await get('/');check(root.status===200,'ROOT_STATUS');
  const rootBytes=Buffer.from(await root.arrayBuffer());verifyStableRoot(rootBytes);
  check(sha(rootBytes)===baselinePin.servedRoot,'ROOT_PIN');
  const reader=execFileSync('git',['show',prior.base+':living-book-engine/epub-reader.mjs']);
  const paths=assetEntries(modules.get('stage-s1-entry.js'),sha(reader)).map(x=>x.path);
  check(paths.length===51&&new Set(paths).size===51,'QA_PATHS');
  async function deny(){
    for(const p of paths){const r=await get(e.STAGING_QA_NAMESPACE+p);check(r.status===404&&!r.headers.has('Location'),'QA_GATE');}
    const stable=await get('/qa/member-candidate');check(stable.status===404&&!stable.headers.has('Location'),'STABLE_DENIAL');
    for(const p of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){
      const r=await get(p);check([401,403,404].includes(r.status)&&!r.headers.has('Location'),'DASHBOARD_GATE');}
  }
  async function controls(){const result={};for(const p of ['/health','/writing/writing.css','/icon.svg','/sw.js','/member-session-ui.js']){
    const r=await get(p);check(r.status===200,'CONTROL');result[p]=sha(Buffer.from(await r.arrayBuffer()));}return JSON.stringify(result);}
  const before=await controls();await deny();await assertCurrent();
  const jwt=await uploadAssets(plan,
    manifest=>api(script+'/assets-upload-session','POST',JSON.stringify({manifest})),
    (bucket,token,p)=>api('/workers/assets/upload?base64=true','POST',assetForm(bucket,p),token));
  await assertCurrent();
  const meta={main_module:'oauth-entry.js',assets:{jwt,config:cfg},compatibility_date:rt.date,compatibility_flags:rt.flags,
    ...(rt.placement?{placement:rt.placement}:{}),...(rt.usage?{usage_model:rt.usage}:{}),...(rt.cache?{cache_options:rt.cache}:{}),
    bindings:bs.map(b=>b.type==='assets'?{type:'assets',name:b.name}:{type:'inherit',name:b.name})};
  const form=new FormData();form.set('metadata',new Blob([JSON.stringify(meta)],{type:'application/json'}));
  for(const [n,b] of modules)form.set(n,new Blob([b],{type:'application/javascript+module'}),n);
  form.set('_headers',new Blob([plan.headers],{type:'text/plain'}),'_headers');
  if(plan.redirects)form.set('_redirects',new Blob([plan.redirects],{type:'text/plain'}),'_redirects');
  const uploaded=await api(script+'/versions?bindings_inherit=strict','POST',form);
  const id=uploaded?.id;check(uuid(id)&&id!==baselinePin.version,'UPLOAD_ID');
  const next=await readUploadedVersion(id,baselinePin.version,version);check(next.id===id,'UPLOAD_ID');
  for(const m of next.modules??[]){
    if(m.name==='_headers')check(Buffer.from(m.content_base64||'','base64').equals(plan.headers),'UPLOAD_HEADERS');
    if(m.name==='_redirects')check(plan.redirects&&Buffer.from(m.content_base64||'','base64').equals(plan.redirects),'UPLOAD_HEADERS');
  }
  const code={...next,modules:next.modules?.filter(m=>!['_headers','_redirects'].includes(m.name))};
  verifyExactModules(code,modules);verifyLifecycleConfiguration(current,next,e);
  assertDeploymentState(await active(),baselinePin.deployment,baselinePin.version);assertLatestVersion(await latest(),id);
  const deploy=vid=>api(script+'/deployments','POST',JSON.stringify({strategy:'percentage',versions:[{version_id:vid,percentage:100}]}));
  return activateChecked({id,active,latest,deploy,smoke:async()=>{
    // A stale response is tolerated only if it is the exact pinned old root.
    let ready=false;
    for(let i=0;i<20;i++){
      const r=await get('/palm-atlas/launch.js?v=1'),h=sha(Buffer.from(await r.arrayBuffer()));
      check(r.status===200,'ROOT_STATUS');
      if(h===plan.receipt.files['/palm-atlas/launch.js'].sha256){ready=true;break;}
      check(h===plan.receipt.previousLaunchSha256,'LAUNCH_DRIFT');
      if(i<19)await new Promise(resolve=>setTimeout(resolve,1500));
    }
    check(ready,'READINESS_TIMEOUT');
    const root=await get('/');check(root.status===200&&sha(Buffer.from(await root.arrayBuffer()))===baselinePin.servedRoot,'ROOT_CHANGED');
    await deny();check(await controls()===before,'CONTROL_CHANGED');
    for(const [p,r] of Object.entries(plan.receipt.files).filter(([p])=>p.startsWith('/palm-atlas/'))){
      const response=await get(p==='/palm-atlas/index.html'?'/palm-atlas/':p);
      check(response.status===200&&sha(Buffer.from(await response.arrayBuffer()))===r.sha256,'PALM_ASSET');
      if(p.startsWith('/palm-atlas/vendor/'))check(response.headers.get('Access-Control-Allow-Origin')==='*','PALM_CORS');
      const type=response.headers.get('Content-Type')??'';
      check(type.split(';')[0]===r.contentType.split(';')[0]||
        (r.contentType.startsWith('application/javascript')&&type.startsWith('text/javascript')),'PALM_MIME');
    }

  },paths:paths.length});
}


export async function publishStaging(e,plan,fetcher=fetch){
  try{return await publishStagingInternal(e,plan,fetcher);}
  catch(error){throw Error(error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'STAGING_RECONCILE');}
}
