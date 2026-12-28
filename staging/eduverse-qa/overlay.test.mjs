import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {prepareOverlay,verifyCurrentSnapshot,packageModules,pins,runtimePaths,qaSupportPaths} from './overlay.mjs';
import {sha,predecessor,candidate} from '../../scripts/lhs-navigation-staging.mjs';

test('staging drift and unexpected bindings fail closed',()=>{
  assert.throws(()=>verifyCurrentSnapshot({active:'other',latest:pins.version,deployment:pins.deployment}),/STAGE_DRIFT/);
  assert.throws(()=>verifyCurrentSnapshot({active:pins.version,latest:pins.version,deployment:pins.deployment,
    source:Buffer.from('wrong'),bindings:[]}),/CURRENT_SOURCE_HASH/);
});
test('isolated module package retains shared handler and rejects unexpected imports',()=>{
  const wrapper=readFileSync(new URL('./worker.mjs',import.meta.url),'utf8');
  const dashboard=readFileSync(new URL('../../member-session/eduverse-dashboard-worker.mjs',import.meta.url),'utf8');
  const source=Buffer.from('export default {};');
  const ui=Object.fromEntries(['index.html','app.mjs','dashboard.css'].map(p=>[p,
    execFileSync('git',['show',candidate+':eduverse/'+p])]));
  const {modules,hashes}=packageModules(source,wrapper,dashboard,ui);
  assert.deepEqual([...modules.keys()],['qa-entry.js','qa-ui.js','stage-s1-entry.js','qa-eduverse.js','eduverse-dashboard.js']);
  assert.equal(hashes['stage-s1-entry.js'],sha(source));
  assert.equal(hashes['eduverse-dashboard.js'],sha(Buffer.from(dashboard)));
  assert.ok(modules.get('qa-eduverse.js').toString().includes("from './eduverse-dashboard.js'"));
  assert.throws(()=>packageModules(source,wrapper,'import x from \'x\'; export default x;',ui),/DASHBOARD_MODULE/);
  assert.throws(()=>packageModules(source,wrapper+'\n'+wrapper,dashboard,ui),/OVERLAY_MARKER/);
  assert.throws(()=>packageModules(source,wrapper,dashboard,{...ui,'app.mjs':Buffer.from('wrong')}),/UI_HASH/);
});
test('reconstruct exact previous deployment and correct only its shell',
  {skip:!process.env.LHS_RETAINED_WORKER_MODULE},()=>{
  const source=readFileSync(process.env.LHS_RETAINED_WORKER_MODULE);
  assert.ok(sha(source)===pins.predecessorSource,'predecessor hash');
  const namespace=source.toString('utf8').match(/"\/(?:__edlqa_[a-f0-9]{32})"/)?.[0]?.slice(1,-1);
  assert.ok(namespace,'namespace binding');
  const show=(r,p)=>execFileSync('git',['show',r+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  const old=new Map(runtimePaths.filter(p=>p!=='lhs-eduverse-workspace.js').map(p=>[p,show(predecessor,p)]));
  const next=new Map([...runtimePaths,...qaSupportPaths].map(p=>[p,show(candidate,p)]));
  const result=prepareOverlay(source,old,next,namespace);
  assert.equal(sha(result.previousSource),pins.source);
  assert.equal(result.paths.length,51);
  assert.notEqual(sha(result.source),pins.source);
  const bindings=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text',
    'MEMBER_ORIGIN:plain_text','MEMBER_SESSIONS:d1','PILOT_ENABLED:plain_text',
    'PILOT_HOSTED_DOMAIN:plain_text','STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text']
    .map(x=>({name:x.split(':')[0],type:x.split(':')[1]}));
  const state={active:pins.version,latest:pins.version,deployment:pins.deployment,source:result.previousSource,bindings};
  assert.equal(verifyCurrentSnapshot(state),true);
  assert.throws(()=>verifyCurrentSnapshot({...state,bindings:[...bindings,{name:'EDUVERSE_DB',type:'d1'}]}),/BINDING_DRIFT/);
});
