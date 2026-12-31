import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pins,sessionProvenance,verifyDiagnosticInputs,verifyExactModules,run,smokeFailureReason,assertDeploymentState,assertLatestVersion,verifyReleaseAuthorization,checkedCloudflareRequest,readUploadedVersion} from './lhs-oauth-diagnostics-staging.mjs';
import {entrySourceOAuth} from './lhs-oauth-staging.mjs';
import {extractStableRevision,inspectUploaded} from './lhs-oauth-diagnostics-staging.mjs';

test('inspection extracts only the exact reviewed stable transform revision',()=>{
  const ns='/__edlqa_'+'a'.repeat(32),rev='11111111-1111-1111-1111-111111111111';
  const source=stableEntrySource('  const r=await base.fetch(req,env,ctx), p=new URL(req.url).pathname;',ns,rev);
  const wrap=s=>({modules:[{name:'oauth-entry.js',content_base64:Buffer.from(s).toString('base64')}]});
  assert.equal(extractStableRevision(wrap(source),ns),rev);
  assert.throws(()=>extractStableRevision(wrap(source),'/__edlqa_'+'b'.repeat(32)),/STABLE_REVISION/);
  assert.throws(()=>extractStableRevision(wrap(source+source),ns),/STABLE_REVISION/);
  assert.throws(()=>extractStableRevision({modules:[]},ns),/STABLE_REVISION/);
});

test('upload inspection is main-only, protected, opt-in and GET-only on drift',async()=>{
  const repo='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le',sha='a'.repeat(40);
  const env={RELEASE_MODE:'inspect-upload',STABLE_ENTRY:'true',STAGING_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_DEPLOY_ENABLED:'false',GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',
    GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:repo+'/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main',
    GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha,
    CLOUDFLARE_API_TOKEN:'cfat_synthetic',CF_ACCOUNT_ID:'a'.repeat(32),
    STAGING_QA_NAMESPACE:'/__edlqa_'+'b'.repeat(32),STAGING_OWNER_EMAIL:'martin@installindonesia.org'};
  assert.equal(verifyReleaseAuthorization(env),'inspect-upload');
  for(const patch of [{STABLE_ENTRY:'false'},{GITHUB_REF:'refs/heads/other'},{GITHUB_EVENT_NAME:'pull_request'},
    {GITHUB_RUN_ATTEMPT:'2'},{STAGING_DEPLOY_ENABLED:'true'},{STAGING_OAUTH_RUN_CONFIRMATION:'wrong'}]){
    let calls=0;await assert.rejects(inspectUploaded({...env,...patch},async()=>{calls++;}),/STABLE_MODE|RUN_CONTEXT|DEPLOY_FLAG|RUN_CONFIRMATION/);
    assert.equal(calls,0);
  }
  const calls=[];
  await assert.rejects(inspectUploaded(env,async(url,init)=>{
    calls.push({url,method:init.method,redirect:init.redirect});
    return Response.json({success:true,result:url.endsWith('/deployments')?[{id:stableEntryPins.deployment,
      versions:[{version_id:stableEntryPins.version,percentage:100}]}]:[{id:'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'}]});
  }),/LATEST_DRIFT/);
  assert.equal(calls.length,2);assert.ok(calls.every(c=>c.method==='GET'&&c.redirect==='error'&&
    c.url.startsWith('https://api.cloudflare.com/client/v4/accounts/')&&c.url.includes('/lhs-r6-staging/')));
  const workflow=readFileSync(new URL('../.github/workflows/lhs-oauth-diagnostics-staging.yml',import.meta.url),'utf8');
  assert.match(workflow,/options: \[preflight, inspect-upload, deploy, activate-verified, lifecycle-preflight, lifecycle-inspect, lifecycle-deploy, lifecycle-recover\]/);
  assert.match(workflow,/default: preflight/);assert.match(workflow,/environment: lhs-staging/);
});

test('only the exact uploaded version GET is retried on 404, with bounded delays',async()=>{
  const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',delays=[],reads=[];
  const read=async v=>{reads.push(v);if(reads.length<3)throw Error('API_404');return {id:v};};
  assert.deepEqual(await readUploadedVersion(id,pins.version,read,{sleep:async ms=>delays.push(ms)}),{id});
  assert.deepEqual(reads,[id,id,id]);assert.deepEqual(delays,[1000,2000]);
  let calls=0;const waits=[];
  await assert.rejects(readUploadedVersion(id,pins.version,async()=>{calls++;throw Error('API_404');},
    {sleep:async ms=>waits.push(ms)}),/API_404/);
  assert.equal(calls,4);assert.deepEqual(waits,[1000,2000,4000]);
  for(const failure of ['API_401','API_NETWORK']){
    calls=0;await assert.rejects(readUploadedVersion(id,pins.version,async()=>{calls++;throw Error(failure);},
      {sleep:async()=>assert.fail('unexpected retry')}),new RegExp(failure));assert.equal(calls,1);
  }
  await assert.rejects(readUploadedVersion(id,pins.version,async()=>({id:pins.version}),
    {sleep:async()=>assert.fail('unexpected retry')}),/UPLOAD_ID/);
  for(const bad of ['latest','invalid',pins.version])
    await assert.rejects(readUploadedVersion(bad,pins.version,async()=>assert.fail('unexpected read')),/UPLOAD_ID/);
});

test('upload and version-read failures identify only the fixed phase and status',async()=>{
  for(const phase of ['upload-post','uploaded-version-read','active-read','latest-read','deploy-post','rollback-post']){
    const events=[];
    await assert.rejects(checkedCloudflareRequest(async()=>Response.json({success:false,errors:[{message:'private provider detail'}]},{status:404}),
      'https://example.test/private',{},phase,e=>events.push(e)),/API_404/);
    assert.deepEqual(events,[{stage:'api-failed',phase,status:404}]);
  }
  const events=[];
  await assert.rejects(checkedCloudflareRequest(async()=>{throw Error('private network detail');},'unused',{},'upload-post',e=>events.push(e)),/API_NETWORK/);
  assert.deepEqual(events,[{stage:'api-failed',phase:'upload-post',status:null}]);
  await assert.rejects(checkedCloudflareRequest(async()=>{throw Error('must not run');},'unused',{},'untrusted-phase'),/API_PHASE/);
  assert.deepEqual(await checkedCloudflareRequest(async()=>Response.json({success:true,result:{id:'fixture'}}),'unused',{},'upload-post'),{id:'fixture'});
});

test('rollback pins distinguish active deployment from latest uploaded version',()=>{
  assert.equal(pins.version,'010eaed3-6d4a-4ffd-a28c-91534cc44fd0');
  assert.equal(pins.deployment,'7229948d-d902-48dd-8642-b5c93281d7b3');
  assert.equal(pins.latest,'42fb1658-4533-4c9f-b4dc-f6e46442f999');
  const d={id:pins.deployment,versions:[{version_id:pins.version,percentage:100}]};
  assert.doesNotThrow(()=>assertDeploymentState(d,pins.deployment,pins.version));
  assert.doesNotThrow(()=>assertLatestVersion({id:pins.latest},pins.latest));
  for(const v of [null,{id:pins.version},{id:'unknown'}])
    assert.throws(()=>assertLatestVersion(v,pins.latest),/LATEST_DRIFT/);
  for(const bad of [{...d,id:'e926106d-dadf-4d0b-be24-810adaf4fbe9'},
    {...d,versions:[{version_id:pins.latest,percentage:100}]},
    {...d,versions:[{version_id:pins.version,percentage:99}]},
    {...d,versions:[...d.versions,{version_id:pins.latest,percentage:0}]},null])
    assert.throws(()=>assertDeploymentState(bad,pins.deployment,pins.version),/ACTIVE_DRIFT/);
});

test('smoke diagnostics expose only fixed guard categories',()=>{
  for(const code of ['ACTIVE_DRIFT','ROOT_STATUS','ROOT_UNVERIFIED','READINESS_TIMEOUT',
    'QA_GATE','DASHBOARD_GATE','CONTROL','ROOT_CHANGED','CONTROL_CHANGED'])
    assert.equal(smokeFailureReason(Error(code)),code);
  for(const error of [Error('provider response with private data'),Error('API_401'),null,{},'QA_GATE'])
    assert.equal(smokeFailureReason(error),'UNEXPECTED');
});

test('pinned session fix provenance and legacy entry are reproducible',()=>{
  verifyDiagnosticInputs();
  const old=execFileSync('git',['show',sessionProvenance.base+':scripts/lhs-oauth-staging.mjs'],{encoding:'utf8'});
  const start=old.indexOf('export function rewriteHtml(html){');
  const end=old.indexOf('\nexport function rewriteBackend',start);
  assert.ok(start>=0&&end>start);
  const fn=old.slice(start,end).trim().replace('export function','function');
  assert.ok(entrySourceOAuth({legacy:true}).replace(/\r\n/g,'\n').includes(fn.replace(/pins\.client/g,'newClient').replace(/\r\n/g,'\n')));
  assert.ok(entrySourceOAuth().includes('v.clientId!=='));
});
test('complete module parity rejects missing, duplicate and altered modules',()=>{
  const expected=new Map([['one.js',Buffer.from('one')],['two.js',Buffer.from('two')]]);
  const modules=[...expected].map(([name,b])=>({name,content_base64:b.toString('base64')}));
  verifyExactModules({modules},expected);
  for(const bad of [modules.slice(1),[modules[0],modules[0]],
    [modules[0],{name:'two.js',content_base64:Buffer.from('other').toString('base64')}]]){
    assert.throws(()=>verifyExactModules({modules:bad},expected),/CURRENT_MODULE/);
  }
});
test('flags and missing credentials stop before any network access',async()=>{
  let calls=0;const fetcher=async()=>{calls++;throw Error('network');};
  await assert.rejects(run({RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/RUN_CONFIRMATION/);
  await assert.rejects(run({RELEASE_MODE:'preflight',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/AUTH_CONFIG/);
  assert.equal(calls,0);
  assert.notEqual(pins.version,pins.latest);
});

test('per-run authorization requires exact candidate, trusted first dispatch and disabled global flags',()=>{
  const repo='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le';
  const sha='a'.repeat(40);
  const e={RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_RUN_CONFIRMATION:'0094f6ffcf107192133ed26197223e231ad32b31',GITHUB_ACTIONS:'true',
    GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:repo,GITHUB_REF:'refs/heads/main',
    GITHUB_WORKFLOW_REF:repo+'/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main',
    GITHUB_RUN_ID:'123',STAGING_OAUTH_AUTHORIZED_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha};
  assert.equal(verifyReleaseAuthorization(e),'deploy');
  assert.equal(verifyReleaseAuthorization({RELEASE_MODE:'preflight',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'}),'preflight');
  for(const patch of [{STAGING_DEPLOY_ENABLED:'true'},{STAGING_OAUTH_DEPLOY_ENABLED:'true'},
    {STAGING_OAUTH_DEPLOY_ENABLED:undefined},{STAGING_OAUTH_RUN_CONFIRMATION:''},
    {STAGING_OAUTH_RUN_CONFIRMATION:'wrong'},{GITHUB_ACTIONS:'false'}, {GITHUB_EVENT_NAME:'pull_request'},
    {GITHUB_REPOSITORY:'other/repo'},{GITHUB_REF:'refs/heads/other'},{GITHUB_WORKFLOW_REF:'other'},
    {GITHUB_RUN_ID:''},{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_SHA:'invalid'},{GITHUB_WORKFLOW_SHA:'b'.repeat(40)},
    {STAGING_OAUTH_AUTHORIZED_RUN_ID:''},{STAGING_OAUTH_AUTHORIZED_RUN_ID:'124'}])
    assert.throws(()=>verifyReleaseAuthorization({...e,...patch}),/DEPLOY_FLAG|RUN_CONFIRMATION|RUN_CONTEXT|RUN_AUTHORIZATION/);
  assert.throws(()=>verifyReleaseAuthorization({...e,RELEASE_MODE:'preflight'}),/RUN_CONFIRMATION/);
});

test('workflow retains protected main-only staging and forwards confirmation as data',()=>{
  const y=readFileSync(new URL('../.github/workflows/lhs-oauth-diagnostics-staging.yml',import.meta.url),'utf8');
  assert.match(y,/if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'/);
  assert.match(y,/environment: lhs-staging/);
  assert.match(y,/STAGING_OAUTH_RUN_CONFIRMATION: \$\{\{ inputs\.deploy_confirmation \}\}/);
  assert.match(y,/STAGING_OAUTH_AUTHORIZED_RUN_ID: \$\{\{ vars\.STAGING_OAUTH_AUTHORIZED_RUN_ID \}\}/);
  assert.match(y,/default: ''/);
});

import {repairInstrumentedBridge,subjectStagingHtml,subjectEntrySource,verifySyntax,verifyRoot} from './lhs-oauth-diagnostics-staging.mjs';
import {compiledBridgeFixture,bridgeFromCompiled} from './lhs-oauth-compiled-fixture.mjs';
import {rewriteBackend,oldClient,pins as oauth} from './lhs-oauth-staging.mjs';
import {instrumentDriveBridge} from './lhs-drive-bridge-diagnostics.mjs';
import {stableEntryPins,stableEntrySource,stableOwnerEntry,verifyStableDeployment,waitForStableEntry,
  overlayStableEntry,reverseSubjectHtml,subjectHtmlPostprocess,verifyStableRoot} from './lhs-oauth-diagnostics-staging.mjs';
import {entrySource,guardRuntimeWrapper,readinessRevision} from './lhs-eduverse-staging.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

test('stable QA entry pins the serving deployment and latest upload separately',()=>{
  const d={id:stableEntryPins.deployment,versions:[{version_id:stableEntryPins.version,percentage:100}]};
  verifyStableDeployment(d,{id:stableEntryPins.latest});
  assert.throws(()=>verifyStableDeployment({...d,id:'other'},{id:stableEntryPins.latest}),/ACTIVE_DRIFT/);
  assert.throws(()=>verifyStableDeployment(d,{id:'other'}),/LATEST_DRIFT/);
});

test('stable overlay changes only the generated entry and rejects incomplete bundles',()=>{
  const ns='/__edlqa_'+'a'.repeat(32),rev='11111111-1111-1111-1111-111111111111';
  const names=['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js'];
  const original=new Map(names.map(n=>[n,Buffer.from('export default {};')]));
  original.set('oauth-entry.js',Buffer.from(subjectEntrySource(Buffer.from('fixture'))));
  const next=overlayStableEntry(original,ns,rev);
  for(const n of names)assert.deepEqual(next.get(n),original.get(n));
  assert.notDeepEqual(next.get('oauth-entry.js'),original.get('oauth-entry.js'));
  assert.throws(()=>overlayStableEntry(new Map(),ns,rev),/MODULES/);
  assert.throws(()=>stableEntrySource(original.get('oauth-entry.js').toString(),'bad',rev),/QA_NAMESPACE/);
  assert.throws(()=>stableEntrySource(original.get('oauth-entry.js').toString(),ns,'bad'),/STABLE_REVISION/);
});

test('stable readiness requires the exact new revision and anonymous denial',async()=>{
  const rev='11111111-1111-1111-1111-111111111111';
  const reply=(status,marker)=>new Response(null,{status,headers:marker?{'X-LHS-Stable-Revision':marker}:{}});
  let calls=0;
  await waitForStableEntry(async()=>reply(404,++calls===2?rev:null),rev,{attempts:3,sleep:async()=>{}});
  assert.equal(calls,2);
  await assert.rejects(waitForStableEntry(async()=>reply(200,rev),rev),/STABLE_DENIAL/);
  await assert.rejects(waitForStableEntry(async()=>reply(404,'wrong'),rev),/STABLE_REVISION/);
  await assert.rejects(waitForStableEntry(async()=>reply(404),rev,{attempts:2,sleep:async()=>{}}),/READINESS_TIMEOUT/);
});

test('stable root reversal round-trips only the exact reviewed transform',()=>{
  const old="scope:'https://www.googleapis.com/auth/drive.readonly',include_granted_scopes:false "+
    "JSON.stringify({token,expires,upload:syncWrite,clientId: if(!v||v.clientId!== "+
    'if(r.error||!r.access_token){failed();return}';
  const next=subjectHtmlPostprocess(old);
  assert.equal(reverseSubjectHtml(next),old);
  assert.throws(()=>reverseSubjectHtml(next+next),/ROOT_HASH/);
  assert.throws(()=>verifyStableRoot(Buffer.from(next)),/ROOT_HASH/);
});

test('stable QA entry uses the actual staging owner guard and protected shell',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'lhs-qa-entry-'));
  const put=(p,s)=>writeFileSync(join(dir,p),s);
  const ns='/__edlqa_'+'a'.repeat(32),origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
  const key='b'.repeat(64),expires=Math.floor(Date.now()/1000)+3600;
  const digest=createHash('sha256').update(key).digest('hex');
  try{
    put('package.json','{"type":"module"}');
    put('qa-entry.js',entrySource(readinessRevision('11111111-1111-1111-1111-111111111111')));
    const wrapper=execFileSync('git',['show','90bf93d3cb1e490b00ad1d284b8dc96bbb25a355:staging/eduverse-qa/worker.mjs']);
    put('qa-eduverse.js',guardRuntimeWrapper(wrapper).replace(
      "import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';","import dashboard from './dashboard.js';"));
    put('dashboard.js','export default {fetch(){throw Error("unexpected")}}');
    put('qa-ui.js','export default {"index.html":"dashboard"};');
    const shellHtml="initTokenClient scope:'https://www.googleapis.com/auth/drive.readonly'+(!readOnly&&(syncAuth||getPref(uploadPref)==='1')?' '+syncScope:''),include_granted_scopes:true "+
      oldClient+" JSON.stringify({token,expires,upload:syncWrite}) if(!v||typeof v.token!=='string') "+
      "if(r.error||!r.access_token){failed();return}";
    put('stage-s1-entry.js',`export default {async fetch(req,env){
      const p=new URL(req.url).pathname,c=req.headers.get('Cookie');
      if(p==='/api/member-session')return Response.json({authenticated:c==='__Host-lhs-member=${key}'&&!env.SESSION_REVOKED,expires:env.EXPIRED?1:${expires}});
      if(p===${JSON.stringify(ns+'/download-qa.html')}&&c==='__Host-lhs-member=${key}'&&!env.SHELL_DENIED)
        return new Response(${JSON.stringify(shellHtml)},{headers:{'Content-Type':'text/html'}});
      return new Response('Not found',{status:404});
    }};`);
    put('oauth-entry.js',stableEntrySource(subjectEntrySource(Buffer.from('')),ns));
    const {default:worker}=await import(pathToFileURL(join(dir,'oauth-entry.js')).href);
    const env={STAGING_ONLY:'1',MEMBER_ORIGIN:origin,GOOGLE_CLIENT_ID:oauth.client,
      MEMBER_SESSIONS:{prepare:()=>({bind:(hash,email,now)=>({first:async()=>
        hash===digest&&email==='martin@installindonesia.org'&&now<expires?{expires}:null})})}};
    const cookie='__Host-lhs-member='+key;
    const call=(headers={},e=env,method='GET',path='/qa/member-candidate')=>worker.fetch(new Request(origin+path,{method,headers}),e,{});
    const ok=await call({Cookie:cookie,'Sec-Fetch-Site':'same-origin'});
    assert.equal(ok.status,303);assert.equal(ok.headers.get('Location'),ns+'/download-qa.html');
    assert.match(ok.headers.get('Cache-Control'),/no-store/);assert.equal(ok.headers.get('Referrer-Policy'),'no-referrer');
    const linked=await call({Cookie:cookie,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'document'});
    assert.equal(linked.status,303);
    for(const r of [await call(),await call({Cookie:'__Host-lhs-member='+'c'.repeat(64)}),
      await call({Cookie:cookie+'; '+cookie}),await call({Cookie:cookie,'Sec-Fetch-Site':'cross-site'}),
      await call({Cookie:cookie,'Sec-Fetch-Site':'cross-site','Sec-Fetch-Mode':'navigate','Sec-Fetch-Dest':'iframe'}),
      await call({Cookie:cookie,Origin:'https://example.com'}),await call({Cookie:cookie}, {...env,STAGING_ONLY:'0'}),
      await call({Cookie:cookie},{...env,SESSION_REVOKED:true}),await call({Cookie:cookie},{...env,EXPIRED:true}),
      await call({Cookie:cookie},{...env,MEMBER_ORIGIN:'https://example.com'}),
      await call({Cookie:cookie},{...env,MEMBER_SESSIONS:{prepare:()=>({bind:()=>({first:async()=>null})})}}),
      await call({Cookie:cookie},{...env,SHELL_DENIED:true}),await call({Cookie:cookie},env,'POST'),
      await call({Cookie:cookie},env,'GET','/qa/member-candidate?next=other')]){
      assert.equal(r.status,404);assert.equal(r.headers.get('Location'),null);
      assert.equal((await r.text()).includes(ns),false);
    }
    const wrongHost=await worker.fetch(new Request('https://example.com/qa/member-candidate',{headers:{Cookie:cookie}}),env,{});
    assert.equal(wrongHost.status,404);assert.equal(wrongHost.headers.get('Location'),null);
    const shell=await call({Cookie:cookie},env,'GET',ns+'/download-qa.html');
    assert.equal(shell.status,200);assert.ok((await shell.text()).includes('drive.readonly openid email'));
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('stable dispatch stays behind trusted main and per-run authorization',async()=>{
  const y=readFileSync(new URL('../.github/workflows/lhs-oauth-diagnostics-staging.yml',import.meta.url),'utf8');
  assert.match(y,/stable_entry:\s*\n[\s\S]*?default: false/);
  assert.match(y,/STABLE_ENTRY: \$\{\{ inputs\.stable_entry && 'true' \|\| 'false' \}\}/);
  assert.match(y,/environment: lhs-staging/);
  assert.match(y,/STAGING_OAUTH_AUTHORIZED_RUN_ID: \$\{\{ vars\.STAGING_OAUTH_AUTHORIZED_RUN_ID \}\}/);
  let calls=0;
  await assert.rejects(run({RELEASE_MODE:'deploy',STABLE_ENTRY:'true',STAGING_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_DEPLOY_ENABLED:'false'},async()=>{calls++;}),/RUN_CONFIRMATION/);
  await assert.rejects(run({RELEASE_MODE:'preflight',STABLE_ENTRY:'anything',STAGING_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_DEPLOY_ENABLED:'false'},async()=>{calls++;}),/STABLE_MODE/);
  assert.equal(calls,0);
});

test('stable preflight rejects changed serving deployment or latest upload before reading modules',async()=>{
  const env={RELEASE_MODE:'preflight',STABLE_ENTRY:'true',STAGING_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_DEPLOY_ENABLED:'false',CLOUDFLARE_API_TOKEN:'cfat_synthetic',CF_ACCOUNT_ID:'a'.repeat(32),
    STAGING_QA_NAMESPACE:'/__edlqa_'+'b'.repeat(32),STAGING_OWNER_EMAIL:'martin@installindonesia.org'};
  for(const drift of ['active','latest']){
    const calls=[];
    const fetcher=async(url,init)=>{
      calls.push({url,method:init.method??'GET'});
      const active=url.endsWith('/deployments');
      const result=active?[{id:drift==='active'?'wrong':stableEntryPins.deployment,
        versions:[{version_id:stableEntryPins.version,percentage:100}]}]:[{id:'wrong'}];
      return Response.json({success:true,result});
    };
    await assert.rejects(run(env,fetcher),drift==='active'?/ACTIVE_DRIFT/:/LATEST_DRIFT/);
    assert.equal(calls.length,drift==='active'?1:2);
    assert.ok(calls.every(c=>c.method==='GET'&&c.url.includes('/lhs-r6-staging/')));
  }
});

const subjectFixture=()=>repairInstrumentedBridge(instrumentDriveBridge(rewriteBackend(compiledBridgeFixture(oldClient))));
const validScope='https://www.googleapis.com/auth/drive.readonly openid email';
async function subjectExercise(options={}){
  const writes=[],calls=[],events=[];
  const bridge=new Function('reply','allowedEmail','cookie','digest','random','setCookie','SID','__name','LHS_DRIVE_CLIENT','console',
    bridgeFromCompiled(subjectFixture())+';return bridgeDriveSession')(
    (status,body)=>({status,body}),(_,v)=>v==='owner@example.com',()=>null,async()=> 'digest',()=> 'session',
    ()=>'','sid',()=>{},oauth.client,{warn:x=>events.push(x)});
  const db={prepare:sql=>({bind:()=>({first:async()=>options.bound===null?null:{subject:options.bound||'1234'},
    run:async()=>writes.push(sql)})})};
  const google=async(url,init)=>{
    const kind=url.includes('tokeninfo')?'token':url.includes('/about')?'about':'userinfo';
    calls.push(kind);
    if(kind!=='token')assert.equal(init.headers.Authorization,'Bearer synthetic-fixture-token');
    if(options.throwAt===kind)throw Error('synthetic');
    if(options.failAt===kind)return new Response('',{status:401});
    return Response.json(kind==='token'?{aud:oauth.client,azp:oauth.client,scope:validScope,exp:1100,...options.info}:
      kind==='about'?{user:{emailAddress:options.aboutEmail||'owner@example.com'}}:
      {sub:'1234',email:'owner@example.com',email_verified:true,...options.identity});
  };
  const req=new Request('https://example.test',{headers:options.noBearer?{}:{Authorization:'Bearer synthetic-fixture-token'}});
  const result=await bridge(req,{}, {PILOT_ENABLED:options.disabled?'0':'1',STAGING_TEST_EMAILS:'owner@example.com',
    PILOT_HOSTED_DOMAIN:'example.com'},db,1000,google);
  return {result,writes,calls,events};
}

test('same-token UserInfo supplies the existing enrolled subject',async()=>{
  const r=await subjectExercise();
  assert.equal(r.result.status,200);assert.equal(r.writes.length,1);
  assert.deepEqual(r.calls,['token','about','userinfo']);
  assert.equal((await subjectExercise({info:{sub:'1234'}})).result.status,200);
});

test('subject candidate rejects invalid claims, credentials and enrollment without writes',async()=>{
  const cases=[
    [{identity:{sub:undefined}},403],[{identity:{sub:'bad'}},403],[{identity:{sub:1234}},403],
    [{identity:{sub:'9999'}},403],[{info:{sub:'9999'}},403],[{info:{sub:'bad'}},403],
    [{identity:{email:'other@example.com'}},403],[{identity:{email_verified:false}},403],
    [{aboutEmail:'other@example.com'},403],[{info:{email:'other@example.com',email_verified:true}},403],
    [{info:{aud:'wrong'}},403],[{info:{azp:'wrong'}},403],[{info:{exp:1001}},403],[{info:{exp:5000}},403],
    [{info:{scope:'https://www.googleapis.com/auth/drive openid email'}},403],
    [{info:{scope:'https://www.googleapis.com/auth/drive.readonly'}},403],
    [{info:{scope:'https://www.googleapis.com/auth/drive.readonly openid'}},403],
    [{info:{scope:validScope+' extra'}},403],[{bound:null},403],[{bound:'9999'},403],
    [{noBearer:true},401],[{disabled:true},403],
    ...['token','about','userinfo'].flatMap(kind=>[[{failAt:kind},401],[{throwAt:kind},503]])
  ];
  for(const [input,status] of cases){
    const r=await subjectExercise(input);assert.equal(r.result.status,status,JSON.stringify(input));
    assert.equal(r.writes.length,0);
    assert.ok(r.events.every(x=>/^lhs-staging-drive-bridge:(CLIENT|EXPIRY|SCOPE|ACCOUNT|SUBJECT)$/.test(x)));
  }
});

test('subject wrapper preserves denial, invalidates old cache and parses complete modules',async()=>{
  const fixture="initTokenClient scope:'https://www.googleapis.com/auth/drive.readonly'+(!readOnly&&(syncAuth||getPref(uploadPref)==='1')?' '+syncScope:''),include_granted_scopes:true "+
    oldClient+" JSON.stringify({token,expires,upload:syncWrite}) if(!v||typeof v.token!=='string') "+
    "if(r.error||!r.access_token){failed();return}";
  const html=subjectStagingHtml(fixture);
  assert.ok(html.includes('drive.readonly openid email')&&html.includes('subjectVersion:1')&&html.includes('v.subjectVersion!==1'));
  const source=subjectEntrySource(Buffer.from('synthetic UI'));
  verifySyntax(new Map([['oauth-entry.js',Buffer.from(source)],['stage-s1-entry.js',Buffer.from(subjectFixture())]]));
  assert.throws(()=>verifySyntax(new Map([['bad.js',Buffer.from('const =')]])),/MODULE_SYNTAX/);
  const url='data:text/javascript;base64,'+Buffer.from(source.replace("import base from './qa-entry.js';","const base=globalThis.__subjectTestBase;")).toString('base64');
  let authorized=false;
  globalThis.__subjectTestBase={fetch:async()=>authorized?new Response(fixture,{headers:{'Content-Type':'text/html'}}):new Response('',{status:404})};
  try{
    const {default:worker}=await import(url);
    const req=new Request('https://example.test/__edlqa_'+'a'.repeat(32)+'/download-qa.html');
    assert.equal((await worker.fetch(req,{GOOGLE_CLIENT_ID:oauth.client},{})).status,404);
    authorized=true;
    const r=await worker.fetch(req,{GOOGLE_CLIENT_ID:oauth.client},{});
    assert.equal(r.status,200);assert.ok((await r.text()).includes('drive.readonly openid email'));
    assert.equal((await worker.fetch(req,{GOOGLE_CLIENT_ID:'wrong'},{})).status,503);
  }finally{delete globalThis.__subjectTestBase;}
});
test('unrecognized source and public root fail closed',()=>{
  assert.throws(()=>repairInstrumentedBridge('unknown'),/SUBJECT_CONTRACT/);
  assert.throws(()=>verifyRoot('unknown'),/ROOT_HASH/);
});

import {activationPins,assertActivationDigest,activateVerified} from './lhs-oauth-diagnostics-staging.mjs';
test('existing-version activation requires exact per-run authorization and stable entry',async()=>{
  const repo='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le',sha='a'.repeat(40);
  const env={RELEASE_MODE:'activate-verified',STABLE_ENTRY:'true',STAGING_DEPLOY_ENABLED:'false',
    STAGING_OAUTH_DEPLOY_ENABLED:'false',STAGING_OAUTH_RUN_CONFIRMATION:activationPins.version,
    STAGING_OAUTH_AUTHORIZED_RUN_ID:'123',GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',
    GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:repo,
    GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:repo+'/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main',
    GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha,CLOUDFLARE_API_TOKEN:'cfat_synthetic',CF_ACCOUNT_ID:'a'.repeat(32),
    STAGING_QA_NAMESPACE:'/__edlqa_'+'b'.repeat(32),STAGING_OWNER_EMAIL:'martin@installindonesia.org'};
  assert.equal(verifyReleaseAuthorization(env),'activate-verified');
  for(const patch of [{STAGING_OAUTH_AUTHORIZED_RUN_ID:'0'},{GITHUB_RUN_ATTEMPT:'2'},
    {STAGING_OAUTH_RUN_CONFIRMATION:activationPins.version.slice(0,8)},{STABLE_ENTRY:'false'},
    {STAGING_OAUTH_DEPLOY_ENABLED:'true'},{GITHUB_REF:'refs/heads/other'}]){
    let calls=0;
    await assert.rejects(activateVerified({...env,...patch},async()=>{calls++;}),
      /RUN_AUTHORIZATION|RUN_CONTEXT|RUN_CONFIRMATION|STABLE_MODE|DEPLOY_FLAG/);
    assert.equal(calls,0);
  }
  assert.doesNotThrow(()=>assertActivationDigest(activationPins.digest));
  assert.throws(()=>assertActivationDigest('0'.repeat(64)),/UPLOAD_DIGEST/);
  for(const drift of ['active','latest']){
    const calls=[];
    await assert.rejects(activateVerified(env,async(url,init)=>{
      calls.push({url,method:init.method});
      const result=url.endsWith('/deployments')?[{id:drift==='active'?'wrong':stableEntryPins.deployment,
        versions:[{version_id:stableEntryPins.version,percentage:100}]}]:[{id:activationPins.version.slice(0,-1)+'0'}];
      return Response.json({success:true,result});
    }),drift==='active'?/ACTIVE_DRIFT/:/LATEST_DRIFT/);
    assert.equal(calls.length,drift==='active'?1:2);
    assert.ok(calls.every(c=>c.method==='GET'&&c.url.includes('/lhs-r6-staging/')));
  }
  const source=readFileSync(new URL('./lhs-oauth-diagnostics-staging.mjs',import.meta.url),'utf8');
  const activation=source.slice(source.indexOf('export async function activateVerified('),source.indexOf('export async function run('));
  assert.ok(activation.includes("api(script+'/deployments',{method:'POST'"));
  assert.doesNotMatch(activation,/versions?bindings_inherit|method:'POST'.*versions/);
  assert.match(activation,/waitForStableEntry/);assert.match(activation,/rollback-post/);
});

import {candidate,baseline,registration,candidateInputs,transformShell,authorization,transition,runLifecycle} from './lhs-oauth-diagnostics-staging.mjs';
{
const sha=b=>createHash('sha256').update(b).digest('hex');
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const repo='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le';
const commit='a'.repeat(40);
const env={STABLE_ENTRY:'true',GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:repo,
  GITHUB_REF:'refs/heads/main',GITHUB_WORKFLOW_REF:repo+'/.github/workflows/lhs-oauth-diagnostics-staging.yml@refs/heads/main',
  GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:commit,GITHUB_WORKFLOW_SHA:commit,
  STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false',STAGING_OAUTH_AUTHORIZED_RUN_ID:'123'};
const active={id:baseline.deployment,versions:[{version_id:baseline.version,percentage:100}]};
const latest={id:baseline.latest};

test('exact reviewed candidate changes only the worker registration block',()=>{
  const input=candidateInputs();
  assert.notEqual(input.old,input.next);assert.match(input.old,/location\.reload\(\)/);
  assert.doesNotMatch(input.next,/location\.reload/);
  assert.throws(()=>registration('no script'),/SHELL_CONTRACT/);
  assert.throws(()=>candidateInputs(()=>Buffer.from('unexpected')),/CANDIDATE_DIFF/);
});
test('only the protected shell changes; other 50 assets remain byte-identical',()=>{
  const input=candidateInputs(),reader=Buffer.from('synthetic reader'),readerHash=sha(reader);
  const html='<html><script>'+input.old+'</script></html>';
  const assets={'/reader.mjs':reader.toString('base64'),'/download-qa.html':Buffer.from(html).toString('base64')};
  for(let i=0;i<49;i++)assets['/fixture/'+i+'.js']=Buffer.from('fixture '+i).toString('base64');
  const source=Buffer.from('const assets = '+JSON.stringify(assets,null,1)+';');
  const output=transformShell(source,{...input,readerHash}).toString();
  const map=JSON.parse(output.slice(output.indexOf('{'),output.lastIndexOf('}')+1));
  for(const [path,value] of Object.entries(assets)){
    if(path==='/download-qa.html')assert.equal(Buffer.from(map[path],'base64').toString(),'<html><script>'+input.next+'</script></html>');
    else assert.equal(map[path],value);
  }
  assert.throws(()=>transformShell(source,{...input,readerHash:'0'.repeat(64)}),/ASSET_MAP/);
  assert.throws(()=>transformShell(source,{...input,readerHash,old:'wrong'}),/SHELL_CONTRACT/);
  delete assets['/fixture/0.js'];
  assert.throws(()=>transformShell(Buffer.from('const assets = '+JSON.stringify(assets,null,1)+';'),
    {...input,readerHash}),/QA_PATHS/);
});
test('run authorization is protected, first-attempt, scoped and fails before any network call',async()=>{
  assert.equal(authorization({...env,RELEASE_MODE:'preflight'}),'preflight');
  assert.equal(authorization({...env,RELEASE_MODE:'deploy',CONFIRMATION:candidate.head}),'deploy');
  assert.equal(authorization({...env,RELEASE_MODE:'inspect',RECOVERY_VERSION:id}),'inspect');
  for(const patch of [{STAGING_DEPLOY_ENABLED:'true'},{STAGING_OAUTH_DEPLOY_ENABLED:'true'},
    {STAGING_OAUTH_AUTHORIZED_RUN_ID:'0'},{GITHUB_RUN_ATTEMPT:'2'},{GITHUB_REF:'refs/heads/other'},
    {GITHUB_WORKFLOW_REF:'wrong'},{CONFIRMATION:'wrong'},{RECOVERY_VERSION:baseline.version}]){
    let calls=0;
    await assert.rejects(runLifecycle({...env,RELEASE_MODE:'deploy',CONFIRMATION:candidate.head,...patch},
      async()=>{calls++;}),/DEPLOY_FLAG|RUN_CONTEXT|RUN_CONFIRMATION|RECOVERY_ID/);
    assert.equal(calls,0);
  }
});
test('exact active and latest receipts are required; recovery never uploads again',()=>{
  assert.equal(transition('deploy',active,latest),'upload');
  assert.equal(transition('preflight',active,latest),'preflight');
  assert.equal(transition('inspect',active,{id},id),'inspect');
  assert.equal(transition('recover',active,{id},id),'activate');
  const already={id:'new-deployment',versions:[{version_id:id,percentage:100}]};
  assert.equal(transition('recover',already,{id},id),'already-active');
  assert.throws(()=>transition('deploy',{...active,id:'other'},latest),/ACTIVE_DRIFT/);
  assert.throws(()=>transition('deploy',active,{id}),/LATEST_DRIFT/);
  assert.throws(()=>transition('recover',active,{id:'other'},id),/LATEST_DRIFT/);
  assert.throws(()=>transition('recover',{...active,id:'other'},{id},id),/ACTIVE_DRIFT/);
  assert.throws(()=>transition('recover',active,latest,baseline.version),/RECOVERY_ID/);
});

test('reviewed shell transformation also preserves the actual pinned HTML rewrite',()=>{
  const input=candidateInputs();
  const html=execFileSync('git',['show',candidate.base+':index.html']).toString('utf8');
  const rewritten=subjectStagingHtml(html);
  assert.equal(registration(rewritten),input.old);
  assert.equal(registration(rewritten.replace(input.old,()=>input.next)),input.next);
});
test('deployment and recovery stop on drift before any write',async()=>{
  for(const mode of ['deploy','recover']){
    const calls=[];
    const e={...env,RELEASE_MODE:mode,CONFIRMATION:candidate.head,
      RECOVERY_VERSION:mode==='recover'?id:'',CLOUDFLARE_API_TOKEN:'cfat_synthetic',
      CF_ACCOUNT_ID:'a'.repeat(32),STAGING_QA_NAMESPACE:'/__edlqa_'+'b'.repeat(32),
      STAGING_OWNER_EMAIL:'martin@installindonesia.org'};
    await assert.rejects(runLifecycle(e,async(url,init)=>{
      calls.push({url,method:init.method});
      return Response.json({success:true,result:url.endsWith('/deployments')?
        [{...active,id:'wrong'}]:[mode==='recover'?{id}:latest]});
    }),/ACTIVE_DRIFT/);
    assert.ok(calls.length>=1&&calls.every(c=>c.method==='GET'&&c.url.includes('/lhs-r6-staging/')));
  }
});
}
