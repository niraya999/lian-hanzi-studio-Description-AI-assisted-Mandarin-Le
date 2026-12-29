import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pins,oldClient,rewriteHtml,rewriteBackend,entrySourceOAuth,verifyModuleSet,run} from './lhs-oauth-staging.mjs';
import {entrySource} from './lhs-eduverse-staging.mjs';
import {compiledBridgeFixture,bridgeFromCompiled} from './lhs-oauth-compiled-fixture.mjs';

const html='<script>initTokenClient({client_id:\''+oldClient+'\',scope:\'https://www.googleapis.com/auth/drive.readonly\'+(!readOnly&&(syncAuth||getPref(uploadPref)===\'1\')?\' \'+syncScope:\'\'),include_granted_scopes:true})</script>';
test('frontend pins the staging client and read-only scope exactly once',()=>{
  const s=rewriteHtml(html);
  assert.ok(s.includes(pins.client)&&!s.includes(oldClient));
  assert.match(s,/include_granted_scopes:false/);
  assert.ok(!s.includes('syncScope'));
  assert.throws(()=>rewriteHtml(html+html));
  assert.throws(()=>rewriteHtml(html.replace('initTokenClient','other')));
});
test('compiled retained-shape bridge preserves subject and narrows scope',()=>{
  const src=compiledBridgeFixture(oldClient);
  const out=rewriteBackend(src);
  assert.ok(out.includes('var LHS_DRIVE_CLIENT = "'+pins.client+'";'));
  assert.match(out,/info\.aud !== LHS_DRIVE_CLIENT \|\| info\.azp !== LHS_DRIVE_CLIENT/);
  assert.match(out,/bound\?\.subject !== info\.sub/);
  assert.match(out,/!scopes\.includes/);
  const bridge=bridgeFromCompiled(out);
  assert.ok(bridge.indexOf('bound?.subject !== info.sub')<bridge.indexOf('const existing ='));
  const check=spawnSync(process.execPath,['--check','--input-type=module'],{input:out,encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  for(const marker of ['LHS_DRIVE_CLIENT','info.aud !==','bound?.subject !== info.sub','const existing =','drive/v3/about'])
    assert.throws(()=>rewriteBackend(src.replace(marker,'BROKEN')));
  assert.throws(()=>rewriteBackend(src+src));
  assert.throws(()=>rewriteBackend(readFileSync(new URL('../member-session/worker.mjs',import.meta.url),'utf8')),/BACKEND_CONTRACT/);
});
test('generated entry parses and preserves denied routes',async()=>{
  const source=entrySourceOAuth();
  const check=spawnSync(process.execPath,['--check','--input-type=module'],{input:source,encoding:'utf8'});
  assert.equal(check.status,0,check.stderr);
  globalThis.__lhsTestBase={fetch:async req=>{const ok=req.url.includes('download-qa')||new URL(req.url).pathname==='/';return new Response(ok?html:'denied',{status:ok?200:404,headers:{'Content-Type':'text/html'}});}};
  try{
    const code=source.replace("import base from './qa-entry.js';","const base=globalThis.__lhsTestBase;");
    const {default:app}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
    const env={GOOGLE_CLIENT_ID:pins.client},request=p=>new Request('https://example.test'+p);
    assert.equal((await app.fetch(request('/other'),env)).status,404);
    assert.equal((await app.fetch(request('/'),{GOOGLE_CLIENT_ID:oldClient})).status,503);
    const qa=await app.fetch(request('/__edlqa_'+'a'.repeat(32)+'/download-qa.html'),env);
    assert.equal(qa.status,200);assert.match(qa.headers.get('cache-control'),/no-store/);
    assert.ok((await qa.text()).includes(pins.client));
    const root=await app.fetch(request('/'),env);assert.equal(root.status,503); // unknown root hash
  }finally{delete globalThis.__lhsTestBase;}
});
test('disabled flags and absent credentials stop before any network call',async()=>{
  let calls=0;const fetcher=async()=>{calls++;throw Error('unexpected');};
  await assert.rejects(run({RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/DEPLOY_FLAG/);
  await assert.rejects(run({RELEASE_MODE:'preflight',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/AUTH_CONFIG/);
  assert.equal(calls,0);
});
test('all five baseline modules must match before the staging overlay is built',()=>{
  const revision='eduverse-owner-gate-v1-11111111-1111-4111-8111-111111111111';
  const source=Buffer.from(compiledBridgeFixture(oldClient));
  const expected={modules:new Map([
    ['qa-entry.js',Buffer.from('unused')],['qa-ui.js',Buffer.from('ui')],
    ['stage-s1-entry.js',source],['qa-eduverse.js',Buffer.from('wrapper')],
    ['eduverse-dashboard.js',Buffer.from('dashboard')]
  ]),paths:['/index.html']};
  const modules=[...expected.modules].map(([name,b])=>({name,content_base64:
    (name==='qa-entry.js'?Buffer.from(entrySource(revision)):b).toString('base64')}));
  const out=verifyModuleSet({modules},expected);
  assert.equal(out.modules.size,6);
  assert.ok(out.modules.get('stage-s1-entry.js').toString().includes(pins.client));
  for(const name of ['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js']){
    const changed=modules.map(m=>m.name===name?{...m,content_base64:Buffer.from('changed').toString('base64')}:m);
    assert.throws(()=>verifyModuleSet({modules:changed},expected));
  }
  assert.throws(()=>verifyModuleSet({modules:modules.slice(1)},expected));
});
