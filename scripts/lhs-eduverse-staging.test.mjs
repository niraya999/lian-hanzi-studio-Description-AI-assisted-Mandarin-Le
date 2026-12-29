import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {sha,buildOverlay,runtimePaths,qaSupportPaths} from './lhs-navigation-staging.mjs';
import {assetEntries} from './lhs-staging-release.mjs';
import {pins,readinessRevision,waitForCandidate,correctRetainedShell,packageCandidate,runGuarded,validateD1Config} from './lhs-eduverse-staging.mjs';

const db='11111111-1111-4111-8111-111111111111',member='22222222-2222-4222-8222-222222222222';
const uploaded='33333333-3333-4333-8333-333333333333',deployment='44444444-4444-4444-8444-444444444444';
const activeDeployment=pins.deployment,rollbackDeployment='66666666-6666-4666-8666-666666666666';
const readyRevision=readinessRevision('77777777-7777-4777-8777-777777777777');
const ns='/__edlqa_'+'0'.repeat(32),source=Buffer.from('fixture retained source');
const baselineUi=execFileSync('git',['show',pins.candidate+':eduverse/index.html']);
const env={RELEASE_MODE:'preflight',STAGING_DEPLOY_ENABLED:'false',CLOUDFLARE_API_TOKEN:'cfat_fixture',
  STAGING_EDUVERSE_ACTIVE_DEPLOYMENT:activeDeployment,
  CF_ACCOUNT_ID:'a'.repeat(32),STAGING_QA_NAMESPACE:ns,STAGING_OWNER_EMAIL:'martin@installindonesia.org',
  STAGING_EDUVERSE_DB_ID:db,STAGING_EDUVERSE_DB_NAME:'lhs-eduverse-qa',STAGING_PRODUCTION_D1_ID_SHA256:'b'.repeat(64),
  STAGING_MEMBER_D1_ID_SHA256:sha(Buffer.from(member)),
  STAGING_QA_SEED_SHA256:'d702c5d21874ce7f1287459c98a12a7909d31c264ee8db407a63de9ef2b0852d',
  STAGING_QA_ATTESTATION_ID:db,STAGING_QA_ATTESTATION_NAME:'lhs-eduverse-qa',
  STAGING_QA_ATTESTATION_MARKER:'lhs-eduverse-qa-v1'};
const moduleNames=['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js'];
const prepare=()=>({revision:readyRevision,modules:new Map(moduleNames.map(n=>[n,Buffer.from('fixture '+n)])),
  paths:Array.from({length:51},(_,i)=>'/fixture/'+i+'.js')});
const columns={qa_store_identity:['singleton','identity'],students:['student_id','current_grade','display_name'],
  checkpoints:['student_id','checkpoint_id','study_grade','subject','progress_json','saved_at'],
  eduverse_reference:['key','value_json']};
function fixture(fault={}){
  let active=pins.version,latest=pins.latest,dep=activeDeployment,parts=null,post=false,stale=fault.stale??0;
  const calls=[],bs=[{name:'ASSETS',type:'assets'},{name:'GOOGLE_CLIENT_ID',type:'plain_text',text:'fixture'},
    {name:'LIMIT_SALT',type:'secret_text'},{name:'MEMBER_ORIGIN',type:'plain_text',text:'https://lhs-r6-staging.mrtnhasen.workers.dev'},
    {name:'MEMBER_SESSIONS',type:'d1',database_id:member},{name:'PILOT_ENABLED',type:'plain_text',text:'1'},
    {name:'PILOT_HOSTED_DOMAIN',type:'plain_text',text:'installindonesia.org'},{name:'STAGING_ONLY',type:'plain_text',text:'1'},
    {name:'STAGING_TEST_EMAILS',type:'plain_text',text:'martin@installindonesia.org'}];
  const cfg={base_path:'/',html_handling:'auto-trailing-slash',not_found_handling:'none',run_worker_first:true};
  const reply=result=>Response.json({success:true,result});
  const fetcher=async(url,init={})=>{
    const u=new URL(url),method=init.method??'GET';calls.push({path:u.pathname,method});
    if(u.hostname!=='api.cloudflare.com'){
      if(u.pathname.startsWith(ns+'/'))return new Response(null,{status:fault.guard?200:404});
      if(u.pathname.startsWith('/eduverse/')){
        if(!post||u.search&&stale-->0)return new Response(baselineUi);
        if(u.search)return new Response(null,{status:fault.public?200:401,
          headers:{'X-LHS-QA-Revision':readyRevision}});
        return new Response(null,{status:fault.public?200:401});
      }
      if(fault.status&&post&&u.pathname==='/health')return new Response(null,{status:503});
      return new Response(fault.control&&post?'changed':'root');
    }
    const p=u.pathname;
    if(p.includes('/d1/'))throw Error('DIRECT_D1_FORBIDDEN');
    if(p.endsWith('/deployments')){
      if(method==='POST'){const id=JSON.parse(init.body).versions[0].version_id;active=id;dep=id===pins.version?rollbackDeployment:deployment;post=id!==pins.version;return reply({id:dep});}
      return reply([{id:fault.active&&post?'unexpected-deployment':dep,versions:[{version_id:active,percentage:100}]}]);
    }
    if(p.endsWith('/versions'))return reply([{id:latest}]);
    if(p.endsWith('/versions/'+pins.version))return reply({id:pins.version,modules:[{content_base64:source.toString('base64')}],
      bindings:fault.binding?[...bs,{name:'EXTRA',type:'plain_text'}]:bs,assets:{config:cfg},compatibility_date:'2026-01-01'});
    if(p.endsWith('/versions')&&method==='POST')throw Error('unexpected');
    if(p.endsWith('/versions')===false&&p.includes('/versions/'+uploaded))return reply({id:uploaded,
      modules:parts.map(([name,bytes])=>({name,content_base64:bytes.toString('base64')})),
      bindings:[...bs,{name:'EDUVERSE_DB',type:'d1',database_id:db}],assets:{config:cfg},compatibility_date:'2026-01-01'});
    throw Error('unexpected fixture request');
  };
  // Upload endpoint is distinguished from the read-only version listing.
  const transport=async(url,init={})=>{
    if(url.includes('/scripts/lhs-r6-staging/versions?')&&init.method==='POST'){
      calls.push({path:'upload',method:'POST'});parts=[];
      for(const [name,blob] of init.body.entries())if(name!=='metadata')parts.push([name,Buffer.from(await blob.arrayBuffer())]);
      const meta=JSON.parse(await init.body.get('metadata').text());
      assert.equal(meta.keep_assets,true);assert.equal(meta.main_module,'qa-entry.js');
      assert.equal(meta.bindings.find(b=>b.name==='EDUVERSE_DB').database_id,db);
      assert.ok(url.endsWith('bindings_inherit=strict'));latest=uploaded;return reply({id:uploaded});
    }
    return fetcher(url,init);
  };
  return {calls,transport};
}
const run=(e,f)=>runGuarded(e,f.transport,{prepare,sourceHash:sha(source),readinessOptions:{sleep:async()=>{}}});
test('preflight is read-only and exact pins fail closed',async()=>{
  const f=fixture();const r=await run(env,f);assert.equal(r.stage,'preflight-pass');
  assert.ok(f.calls.every(c=>c.method==='GET'&&!c.path.includes('/d1/')));
  assert.throws(()=>validateD1Config({...env,STAGING_PRODUCTION_D1_ID_SHA256:sha(Buffer.from(db))}),/D1_ID/);
  await assert.rejects(run({...env,STAGING_MEMBER_D1_ID_SHA256:'c'.repeat(64)},fixture()),/MEMBER_D1/);
  for(const [changes,reason] of [[{STAGING_QA_ATTESTATION_ID:member},'D1_ATTESTATION'],
    [{STAGING_QA_ATTESTATION_NAME:'wrong'},'D1_ATTESTATION'],[{STAGING_QA_SEED_SHA256:'0'.repeat(64)},'D1_ATTESTATION'],
    [{STAGING_QA_ATTESTATION_MARKER:'wrong'},'D1_ATTESTATION']]){
    const bad=fixture();await assert.rejects(run({...env,...changes},bad),new RegExp(reason));
    assert.ok(!bad.calls.some(c=>c.path==='upload'));
  }
  for(const [fault,reason] of [[{binding:true},'BINDINGS'],[{guard:true},'ANONYMOUS_GATE']]){
    const bad=fixture(fault);await assert.rejects(run(env,bad),new RegExp(reason));
    assert.ok(!bad.calls.some(c=>c.path==='upload'));
  }
  await assert.rejects(run({...env,RELEASE_MODE:'deploy'},fixture()),/DEPLOY_FLAG/);
  await assert.rejects(run({...env,STAGING_EDUVERSE_ACTIVE_DEPLOYMENT:''},fixture()),/ACTIVE_DEPLOYMENT_PIN/);
});
test('rollback baseline separates active deployment, source version and latest upload',async()=>{
  assert.equal(pins.latest,'15770977-c664-4b16-95b1-07cb77add2a7');
  assert.equal(pins.deployment,'115637c9-d420-4951-b683-ee9da825748b');
  assert.notEqual(activeDeployment,pins.version);assert.notEqual(pins.latest,pins.version);
  for(const [fault,reason] of [['deployment','ACTIVE_DRIFT'],['latest','LATEST_DRIFT']]){
    const f=fixture(),transport=async(url,init={})=>{
      const p=new URL(url).pathname;
      if(fault==='deployment'&&p.endsWith('/deployments'))return Response.json({success:true,result:[
        {id:'77777777-7777-4777-8777-777777777777',versions:[{version_id:pins.version,percentage:100}]}]});
      if(fault==='latest'&&p.endsWith('/versions'))return Response.json({success:true,result:[{id:pins.version}]});
      return f.transport(url,init);
    };
    await assert.rejects(run(env,{transport}),new RegExp(reason));
    assert.ok(!f.calls.some(c=>c.path==='upload'));
  }
});
test('simulated single upload, strict inheritance, deploy and rollback on failed smoke',async()=>{
  const e={...env,RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'true'};
  const ok=fixture();assert.equal((await run(e,ok)).stage,'smoke-pass');
  assert.equal(ok.calls.filter(c=>c.path==='upload').length,1);
  const bad=fixture({public:true});await assert.rejects(run(e,bad),/SMOKE_FAILED_RECONCILE/);
  assert.equal(bad.calls.filter(c=>c.path.endsWith('/deployments')&&c.method==='POST').length,2);
});

test('readiness accepts only exact stale bytes followed by the stamped denial',async t=>{
  const previous=readinessRevision('88888888-8888-4888-8888-888888888888');
  assert.notEqual(previous,readyRevision);
  assert.throws(()=>readinessRevision('not-a-uuid'),/READINESS_CONFIG/);
  const response=(status,body='',marker)=>new Response(body,{status,
    headers:marker===undefined?{}:{'X-LHS-QA-Revision':marker}});
  const runReady=async responses=>{
    let calls=0,waits=0;
    const promise=waitForCandidate(async()=>{calls++;return responses.shift()??response(200,baselineUi);},
      uploaded,sha(baselineUi),{revision:readyRevision,attempts:3,sleep:async()=>{waits++;}});
    return {promise,counts:()=>({calls,waits})};
  };
  const ok=await runReady([response(200,baselineUi),response(200,baselineUi),response(401,'',readyRevision)]);
  await ok.promise;assert.deepEqual(ok.counts(),{calls:3,waits:2});
  for(const [responses,reason] of [
    [[response(200,'unexpected')],'READINESS_UNVERIFIED'],
    [[response(401,'','wrong')],'READINESS_REVISION'],
    [[response(401,'',previous)],'READINESS_REVISION'],
    [[response(200,'',readyRevision)],'ANONYMOUS_DASHBOARD'],
    [[response(403,'',readyRevision)],'READINESS_DENIAL'],
    [[response(404,'',readyRevision)],'READINESS_DENIAL'],
    [[response(401)],'READINESS_UNVERIFIED']
  ]){
    const bad=await runReady(responses);await assert.rejects(bad.promise,new RegExp(reason));
    assert.deepEqual(bad.counts(),{calls:1,waits:0});
  }
  const timeout=await runReady([]);await assert.rejects(timeout.promise,/READINESS_TIMEOUT/);
  assert.deepEqual(timeout.counts(),{calls:3,waits:2});
  const f=fixture({stale:2});
  assert.equal((await run({...env,RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'true'},f)).stage,'smoke-pass');
  const timedOut=fixture({stale:100});
  await assert.rejects(run({...env,RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'true'},timedOut),/SMOKE_FAILED_RECONCILE/);
  assert.equal(timedOut.calls.filter(c=>c.path.endsWith('/deployments')&&c.method==='POST').length,2);
});
test('smoke failures identify the guard without exposing private data and roll back once',async t=>{
  const e={...env,RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'true'};
  const messages=[];t.mock.method(console,'error',s=>messages.push(JSON.parse(s)));
  for(const [fault,reason,detail] of [[{active:true},'ACTIVE_DRIFT'],[{control:true},'CONTROL_CHANGED', 'public-hash'],
    [{status:true},'CONTROL','public-status'],[{public:true},'ANONYMOUS_DASHBOARD','dashboard-denial']]){
    messages.length=0;const f=fixture(fault);
    await assert.rejects(run(e,f),/SMOKE_FAILED_RECONCILE/);
    assert.ok(messages.some(m=>m.stage==='smoke-failed'&&m.reason===reason));
    if(detail)assert.ok(messages.some(m=>m.stage==='smoke-check'&&m.check===detail));
    assert.ok(!JSON.stringify(messages).includes(ns));
    assert.equal(f.calls.filter(c=>c.path.endsWith('/deployments')&&c.method==='POST').length,2);
  }
});
test('candidate package uses pinned bytes, not candidate execution',()=>{
  const read=(r,p)=>execFileSync('git',['show',r+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  assert.throws(()=>packageCandidate(source,ns,read),/CURRENT_SOURCE_HASH/);
  assert.throws(()=>correctRetainedShell(source,sha(source),ns),/CURRENT_SOURCE_HASH/);
  assert.throws(()=>packageCandidate(source,'bad',read),/CURRENT_SOURCE_HASH/);
});
test('reconstruct retained source and verify shell-only correction',
  {skip:!process.env.LHS_RETAINED_WORKER_MODULE},()=>{
    const original=readFileSync(process.env.LHS_RETAINED_WORKER_MODULE);
    assert.equal(sha(original),'e7cba4719acd001f1219bac70c8f9e94170208fe3ee3377bfaaf6993d0317687');
    const match=original.toString().match(/"(\/__edlqa_[a-f0-9]{32})"/);assert.ok(match);
    const namespace=match[1],read=(r,p)=>execFileSync('git',['show',r+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
    const old=new Map(),next=new Map();
    for(const p of runtimePaths){if(p!=='lhs-eduverse-workspace.js')old.set(p,read('2d6a9c7ebef89eb368ae9bfa77521f56941058f2',p));
      next.set(p,read('9d9cede65ab6722f9709d63a0494a098323bb835',p));}
    for(const p of qaSupportPaths)next.set(p,read('9d9cede65ab6722f9709d63a0494a098323bb835',p));
    // Trusted main reproduces the previously uploaded, pre-rewritten shell.
    const retained=buildOverlay(original,old,next,sha(original),namespace).source;
    const readerHash=sha(next.get('living-book-engine/epub-reader.mjs'));
    assert.equal(sha(retained),pins.source);
    const corrected=correctRetainedShell(retained,readerHash,namespace);
    const shell=assetEntries(corrected.source,readerHash).find(x=>x.path==='/download-qa.html');
    assert.ok(Buffer.from(shell.value,'base64').toString().includes('./living-book-engine/?embedded=1'));
    const pkg=packageCandidate(retained,namespace,read);assert.equal(pkg.modules.size,5);
    assert.equal(sha(pkg.modules.get('stage-s1-entry.js')),sha(corrected.source));
    assert.throws(()=>correctRetainedShell(retained,readerHash,'/__edlqa_'+'1'.repeat(32)),/CURRENT_SHELL/);
  });
