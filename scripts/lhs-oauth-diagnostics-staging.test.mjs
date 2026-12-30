import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pins,sessionProvenance,verifyDiagnosticInputs,verifyExactModules,run} from './lhs-oauth-diagnostics-staging.mjs';
import {entrySourceOAuth} from './lhs-oauth-staging.mjs';

test('pinned session fix provenance and legacy entry are reproducible',()=>{
  verifyDiagnosticInputs();
  const old=execFileSync('git',['show',sessionProvenance.base+':scripts/lhs-oauth-staging.mjs'],{encoding:'utf8'});
  const start=old.indexOf('export function rewriteHtml(html){');
  const end=old.indexOf('\nexport function rewriteBackend',start);
  assert.ok(start>=0&&end>start);
  const fn=old.slice(start,end).trim().replace('export function','function');
  assert.ok(entrySourceOAuth({legacy:true}).includes(fn.replace(/pins\.client/g,'newClient')));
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
  await assert.rejects(run({RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/DEPLOY_FLAG/);
  await assert.rejects(run({RELEASE_MODE:'preflight',STAGING_DEPLOY_ENABLED:'false',STAGING_OAUTH_DEPLOY_ENABLED:'false'},fetcher),/AUTH_CONFIG/);
  assert.equal(calls,0);
  assert.equal(pins.version,pins.latest);
});
