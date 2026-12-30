import test from 'node:test';
import assert from 'node:assert/strict';
import {rewriteBackend,oldClient,pins} from './lhs-oauth-staging.mjs';
import {compiledBridgeFixture,bridgeFromCompiled} from './lhs-oauth-compiled-fixture.mjs';
import {instrumentDriveBridge} from './lhs-drive-bridge-diagnostics.mjs';

const original=rewriteBackend(compiledBridgeFixture(oldClient));
const instrumented=instrumentDriveBridge(original);
const good={aud:pins.client,azp:pins.client,sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly',exp:1100};
async function exercise(source,{info=good,subject='1234',email='owner@example.com',enabled='1',authorization=true,googleStatus=200,existing=false}={}){
  const events=[],writes=[];
  const reply=(status,body)=>({status,body});
  const bridge=new Function('reply','allowedEmail','cookie','digest','random','setCookie','SID','__name','LHS_DRIVE_CLIENT','console',
    bridgeFromCompiled(source)+';return bridgeDriveSession')(reply,(_,v)=>v==='owner@example.com',()=>existing?'synthetic-cookie':null,
      async()=> 'fixture-digest',()=> 'fixture-session',()=>'', 'sid',()=>{},pins.client,{warn:v=>events.push(v)});
  const db={prepare:sql=>({bind:()=>({first:async()=>sql.includes('SELECT sessions.expires')?{expires:1200}:subject?{subject}:null,
    run:async()=>{writes.push('write');}})})};
  const google=async url=>url.includes('tokeninfo')?Response.json(info,{status:googleStatus}):
    Response.json({user:{emailAddress:email}});
  const req=new Request('https://example.test',{headers:authorization?{Authorization:'Bearer synthetic-fixture-token'}:{}});
  const result=await bridge(req,{}, {PILOT_ENABLED:enabled,STAGING_TEST_EMAILS:'owner@example.com',PILOT_HOSTED_DOMAIN:'example.com'},db,1000,google);
  return {result,events,writes};
}
test('instrumentation preserves decisions and writes while logging only fixed categories',async()=>{
  const cases=[
    [{},null],[{info:{...good,aud:'wrong'}},'CLIENT'],[{info:{...good,azp:'wrong'}},'CLIENT'],
    [{info:{...good,sub:undefined}},'SUBJECT_FORMAT'],[{info:{...good,exp:1001}},'EXPIRY'],
    [{info:{...good,scope:'https://www.googleapis.com/auth/drive'}},'SCOPE'],
    [{info:{...good,scope:good.scope+' https://www.googleapis.com/auth/drive.file'}},'SCOPE'],
    [{info:{...good,email:'other@example.com',email_verified:true}},'ACCOUNT'],
    [{info:{...good,email:'owner@example.com'}},'ACCOUNT'],[{email:'other@example.com'},'ACCOUNT'],
    [{subject:'9999'},'SUBJECT'],[{subject:null},'SUBJECT'],
    [{enabled:'0'},null],[{authorization:false},null],[{googleStatus:400},null]
  ];
  for(const [input,category] of cases){
    const a=await exercise(original,input),b=await exercise(instrumented,input);
    assert.deepEqual(b.result,a.result);assert.deepEqual(b.writes,a.writes);
    assert.deepEqual(b.events,category?['lhs-staging-drive-bridge:'+category]:[]);
  }
});
test('existing valid session retains expiry without returning an email',async()=>{
  const {result,events,writes}=await exercise(instrumented,{existing:true});
  assert.deepEqual(result,{status:200,body:{authenticated:true,expires:1200}});
  assert.deepEqual(events,[]);assert.deepEqual(writes,[]);
});
test('source drift fails closed and no provider values enter logs',()=>{
  for(const marker of ['async function bridgeDriveSession(','info.aud !== LHS_DRIVE_CLIENT','bound?.subject !== info.sub',
    'allowedEmail(env, about','info.email &&'])assert.throws(()=>instrumentDriveBridge(original.replace(marker,'changed')),/DIAGNOSTIC_CONTRACT/);
  const logs=instrumented.split('\n').filter(x=>x.includes('console.warn'));
  assert.ok(logs.every(x=>/console\.warn\("lhs-staging-drive-bridge:[A-Z_]+"\)/.test(x)));
});
