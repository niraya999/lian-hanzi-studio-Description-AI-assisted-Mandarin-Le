import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pins,replaceUiAsset,continuityEntry,bridgeDiagnostics,verifyCurrentModules,verifyGitInputs,run} from './lhs-continuity-staging.mjs';
import {readFileSync} from 'node:fs';
import {rewriteBackend,oldClient,entrySourceOAuth} from './lhs-oauth-staging.mjs';
import {entrySource,readinessRevision} from './lhs-eduverse-staging.mjs';
import {compiledBridgeFixture} from './lhs-oauth-compiled-fixture.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const show=(ref,path)=>execFileSync('git',['show',ref+':'+path]);
test('deployment fetch includes every pinned git input and missing commits fail closed',()=>{
  const workflow=readFileSync('.github/workflows/lhs-continuity-staging.yml','utf8');
  const fetchStep=workflow.split('- name: Fetch pinned candidate data')[1]?.split('- name: Guard isolated staging')[0];
  assert.ok(fetchStep);
  for(const ref of [pins.base,pins.candidate,'90bf93d3cb1e490b00ad1d284b8dc96bbb25a355'])assert.ok(fetchStep.includes(ref));
  assert.throws(()=>verifyGitInputs(()=>{throw Error('missing');}),/GIT_INPUT_MISSING/);
  assert.doesNotThrow(()=>verifyGitInputs());
});
const old=show(pins.base,'member-session-ui.js'),ui=show(pins.candidate,'member-session-ui.js');
test('candidate and old UI are exactly pinned',()=>{
  assert.equal(sha(old),pins.oldUi);assert.equal(sha(ui),pins.newUi);
});
test('only the uniquely pinned UI asset changes',()=>{
  const reader=Buffer.from('synthetic reader'),map={'/reader.mjs':reader.toString('base64'),
    '/nested/member-session-ui.js':old.toString('base64')};
  for(let i=0;i<49;i++)map['/fixture/'+i+'.js']=Buffer.from('fixture '+i).toString('base64');
  const source=Buffer.from('const assets = '+JSON.stringify(map,null,1)+';');
  const changed=replaceUiAsset(source,sha(reader),ui);
  assert.ok(changed.toString().includes(ui.toString('base64')));
  assert.throws(()=>replaceUiAsset(source,sha(reader),ui,'0'.repeat(64)),/UI_ASSET_HASH/);
  assert.throws(()=>replaceUiAsset(source,'0'.repeat(64),ui),/ASSET_MAP/);
});
test('root UI override requires exact original bytes and preserves denied responses',async()=>{
  const previousUi=show('990e40a6a26a80c2a0310e3f5593b48680232e77','member-session-ui.js');
  assert.equal(sha(previousUi),pins.rootUi);
  const code=continuityEntry(ui).replace("import base from './qa-entry.js';","const base=globalThis.__continuityBase;");
  globalThis.__continuityBase={fetch:async req=>new Response(new URL(req.url).pathname==='/member-session-ui.js'?previousUi:'denied',
    {status:new URL(req.url).pathname==='/member-session-ui.js'?200:404})};
  try{
    const {default:entry}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    const env={GOOGLE_CLIENT_ID:pins.client},req=p=>new Request('https://example.test'+p);
    const r=await entry.fetch(req('/member-session-ui.js'),env,{});
    assert.equal(sha(Buffer.from(await r.arrayBuffer())),pins.newUi);
    assert.equal((await entry.fetch(req('/other'),env,{})).status,404);
    globalThis.__continuityBase.fetch=async()=>new Response('changed');
    assert.equal((await entry.fetch(req('/member-session-ui.js'),env,{})).status,503);
    assert.equal((await entry.fetch(req('/member-session-ui.js'),{},{})).status,503);
  }finally{delete globalThis.__continuityBase;}
});
test('compiled bridge diagnostics preserve denial guards',()=>{
  const oldSource=rewriteBackend(compiledBridgeFixture(oldClient));
  const patched=bridgeDiagnostics(oldSource);
  assert.ok(patched.includes('reason: "CLIENT"')&&patched.includes('reason: "SCOPE"'));
  assert.ok(patched.includes('if (bound?.subject !== info.sub)'));
  assert.throws(()=>bridgeDiagnostics(oldSource.replace('const scopes =','const changed =')),/BRIDGE_CONTRACT/);
});
test('compiled bridge returns only fixed reasons and still rejects other subjects and broad scopes',async()=>{
  const code=bridgeDiagnostics(rewriteBackend(compiledBridgeFixture(oldClient)));
  const reply=(status,body)=>({status,body});
  const bridge=new Function('reply','allowedEmail','cookie','digest','random','setCookie','SID','__name',
    code+';return bridgeDriveSession')(reply,(_,email)=>email==='owner@example.com',()=>null,
      async()=> 'digest',()=> 'synthetic',()=>'', 'sid',()=>{});
  const db={prepare:()=>({bind:()=>({first:async()=>({subject:'1234'}),run:async()=>({})})})};
  const env={PILOT_ENABLED:'1',STAGING_TEST_EMAILS:'owner@example.com',PILOT_HOSTED_DOMAIN:'example.com'};
  const good={aud:pins.client,azp:pins.client,sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly',exp:1100};
  const call=info=>bridge(new Request('https://example.test',{headers:{Authorization:'Bearer synthetic-token-for-fixture'}}),
    {},env,db,1000,async url=>url.includes('tokeninfo')?Response.json(info):Response.json({user:{emailAddress:'owner@example.com'}}));
  assert.equal((await call(good)).status,200);
  assert.equal((await call({...good,aud:'other'})).body.reason,'CLIENT');
  assert.equal((await call({...good,scope:'https://www.googleapis.com/auth/drive'})).body.reason,'SCOPE');
  const wrong=await call({...good,sub:'9999',aud:'other'});
  assert.equal(wrong.status,403);assert.equal(wrong.body.reason,undefined);
  const expired=await call({...good,exp:1001,aud:'other'});
  assert.equal(expired.status,403);assert.equal(expired.body.reason,undefined);
  const missing=await call({...good,sub:undefined,aud:'other'});
  assert.equal(missing.status,403);assert.equal(missing.body.reason,undefined);
});
test('all retained modules must match before the overlay is prepared',()=>{
  const revision=readinessRevision('00000000-0000-4000-8000-000000000001');
  const expected={modules:new Map([
    ['qa-entry.js',Buffer.from(entrySource(revision))],
    ['qa-ui.js',Buffer.from('synthetic ui')],
    ['stage-s1-entry.js',Buffer.from(compiledBridgeFixture(oldClient))],
    ['qa-eduverse.js',Buffer.from('synthetic wrapper')],
    ['eduverse-dashboard.js',Buffer.from('synthetic dashboard')]
  ])};
  const actual=new Map(expected.modules);
  actual.set('stage-s1-entry.js',Buffer.from(rewriteBackend(actual.get('stage-s1-entry.js').toString())));
  actual.set('oauth-entry.js',Buffer.from(entrySourceOAuth({legacy:true})));
  const version=()=>({id:pins.version,modules:[...actual].map(([name,b])=>({name,content_base64:b.toString('base64')}))});
  assert.equal(verifyCurrentModules(version(),expected).rev,revision);
  for(const name of actual.keys()){
    const old=actual.get(name);actual.set(name,Buffer.from('tampered'));
    assert.throws(()=>verifyCurrentModules(version(),expected));actual.set(name,old);
  }
});
test('disabled flags stop before network',async()=>{
  let calls=0;
  await assert.rejects(run({RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},
    async()=>{calls++;throw Error('network');}),/DEPLOY_FLAG/);
  assert.equal(calls,0);
});

test('candidate changes only the reviewed seven paths',()=>{
  const names=execFileSync('git',['diff','--name-only',pins.base,pins.candidate],{encoding:'utf8'}).trim().split('\n').sort();
  assert.deepEqual(names,['docs/lhs-member-continuity-20261230.md','member-session-ui.js','member-session/continuity-browser.mjs','member-session/continuity.test.mjs','member-session/worker.mjs','member-session/worker.test.mjs','scripts/music-tab-browser-smoke.cjs'].sort());
});
