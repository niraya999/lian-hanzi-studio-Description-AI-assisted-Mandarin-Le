import test from 'node:test';
import assert from 'node:assert/strict';
import {authorize,uploadAssets,assetForm,publishStaging,moduleDigest} from './lhs-palm-static-publish.mjs';
import {sha,palmPin} from './lhs-palm-static-plan.mjs';

function env(){
  const account='a'.repeat(32),repo='niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le';
  return {GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:repo,
    GITHUB_REF:'refs/heads/main',GITHUB_SHA:'b'.repeat(40),GITHUB_WORKFLOW_SHA:'b'.repeat(40),
    GITHUB_WORKFLOW_REF:repo+'/.github/workflows/lhs-palm-static-staging.yml@refs/heads/main',
    GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1',STAGING_PALM_AUTHORIZED_RUN_ID:'123',
    STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false',STAGING_PALM_DEPLOY_ENABLED:'false',
    STAGING_PALM_CONFIRMATION:palmPin,CLOUDFLARE_API_TOKEN:'cfat_synthetic',CF_ACCOUNT_ID:account,
    STAGING_PALM_ACCOUNT_SHA256:sha(account),STAGING_PALM_MODULE_SHA256:'c'.repeat(64),
    STAGING_PALM_MANIFEST_SHA256:'d'.repeat(64),STAGING_PALM_OUTPUT_SHA256:'e'.repeat(64),
    STAGING_QA_NAMESPACE:'/__edlqa_'+'0'.repeat(32),STAGING_OWNER_EMAIL:'martin@installindonesia.org'};
}
test('authorization is main, first attempt, exact run and staging-only, flags off',()=>{
  const e=env();assert.doesNotThrow(()=>authorize(e));
  for(const changes of [{GITHUB_REF:'refs/pull/1/merge'},{GITHUB_RUN_ATTEMPT:'2'},
    {STAGING_PALM_AUTHORIZED_RUN_ID:'0'},{STAGING_DEPLOY_ENABLED:'true'},
    {STAGING_PALM_CONFIRMATION:'wrong'},{CF_ACCOUNT_ID:'b'.repeat(32)},
    {STAGING_PALM_MODULE_SHA256:''},{GITHUB_WORKFLOW_REF:'other'}])
    assert.throws(()=>authorize({...e,...changes}));
});
test('bad plan cannot reach the network',async()=>{
  let calls=0;
  await assert.rejects(publishStaging(env(),{},()=>{calls++;}),/PLAN_PIN/);
  assert.equal(calls,0);
});
test('only requested unique asset hashes are uploaded and completion is mandatory',async()=>{
  const p={manifest:{'/a':{hash:'a',size:1}},byHash:new Map([['a',Buffer.from('x')]]),
    uploadIndex:{a:{path:'/a',contentType:'text/plain'}}};
  const calls=[];
  const jwt=await uploadAssets(p,async m=>{assert.deepEqual(m,p.manifest);return {jwt:'initial',buckets:[['a']]};},
    async (bucket,token)=>{calls.push([bucket,token]);return {jwt:'complete'};});
  assert.equal(jwt,'complete');assert.deepEqual(calls,[[['a'],'initial']]);
  assert.equal(await uploadAssets(p,async()=>({jwt:'complete',buckets:[]}),()=>assert.fail()),'complete');
  for(const buckets of [[['unknown']],[['a'],['a']],[[]]]){
    let n=0;await assert.rejects(uploadAssets(p,async()=>({jwt:'initial',buckets}),async()=>{n++;}),/ASSET_BUCKET/);
    assert.equal(n,0);
  }
  await assert.rejects(uploadAssets(p,async()=>({jwt:'initial',buckets:[['a']]}),async()=>({})),/ASSET_COMPLETION/);
});
test('multipart assets contain base64 and explicit MIME; module digest is order independent',async()=>{
  const p={byHash:new Map([['abc',Buffer.from([0,255])]]),uploadIndex:{abc:{contentType:'application/wasm'}}};
  const f=assetForm(['abc'],p),part=f.get('abc');
  assert.equal(part.type,'application/wasm');assert.equal(await part.text(),'AP8=');
  assert.throws(()=>assetForm(['other'],p),/ASSET_BUCKET/);
  assert.equal(moduleDigest(new Map([['a',Buffer.from('1')],['b',Buffer.from('2')]])),
    moduleDigest(new Map([['b',Buffer.from('2')],['a',Buffer.from('1')]])));
});


test('activation rolls back only its own exact deployment and never retries a POST',async()=>{
  const {activateChecked}=await import('./lhs-palm-static-publish.mjs');
  const {baselinePin}=await import('./lhs-palm-static-plan.mjs');
  const id='11111111-1111-1111-1111-111111111111',newDeploy='22222222-2222-2222-2222-222222222222',
    backDeploy='33333333-3333-3333-3333-333333333333';
  const state=(deployment,version)=>({id:deployment,versions:[{version_id:version,percentage:100}]});
  let current=state(baselinePin.deployment,baselinePin.version),calls=[];
  const deploy=async v=>{calls.push(v);const dep=v===id?newDeploy:backDeploy;current=state(dep,v);return {id:dep};};
  const args={id,active:async()=>current,latest:async()=>({id}),deploy,paths:51};
  const ok=await activateChecked({...args,smoke:async()=>{}});
  assert.equal(ok.version,id);assert.deepEqual(calls,[id]);
  current=state(baselinePin.deployment,baselinePin.version);calls=[];
  await assert.rejects(activateChecked({...args,smoke:async()=>{throw Error('bad');}}),/SMOKE_FAILED_RECONCILE/);
  assert.deepEqual(calls,[id,baselinePin.version]);
  current=state(baselinePin.deployment,baselinePin.version);calls=[];
  await assert.rejects(activateChecked({...args,smoke:async()=>{current=state(backDeploy,id);throw Error('drift');}}),/SMOKE_FAILED_RECONCILE/);
  assert.deepEqual(calls,[id]);
  current=state(baselinePin.deployment,baselinePin.version);calls=[];
  await assert.rejects(activateChecked({...args,deploy:async v=>{calls.push(v);throw Error('network');},smoke:async()=>{}}),/DEPLOY_RECONCILE/);
  assert.deepEqual(calls,[id]);
});
