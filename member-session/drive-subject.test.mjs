
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {worker} from './worker.mjs';

const client='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com';
const origin='https://lhs.installindonesia.org', now=1797033600;
const good={aud:client,azp:client,scope:'https://www.googleapis.com/auth/drive.readonly openid email',exp:String(now+1200)};
const identity={sub:'1234',email:'owner@example.com',email_verified:true};
async function fixture({info=good,user=identity,about='owner@example.com',fail='',scopes}={}){
  const sql=new DatabaseSync(':memory:');
  for(const name of ['0001_member_sessions','0002_pilot_identity','0003_tv_pairing'])
    sql.exec(readFileSync(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  sql.prepare('INSERT INTO pilot_identities (subject,email) VALUES (?,?)').run('1234','owner@example.com');
  const db={prepare(query){return{bind(...args){return{async first(){return sql.prepare(query).get(...args)??null;},async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}};}};}};}};
  const calls=[];
  const google=async(url,opt)=>{
    calls.push(url);
    const which=url.includes('tokeninfo')?'token':url.includes('/userinfo')?'user':'about';
    if(fail===which)throw Error('fixture network failure');
    if(fail===which+'-http')return new Response('',{status:401});
    if(which==='token')return Response.json({...info,...(scopes?{scope:scopes}:{})});
    if(which==='user')return Response.json(user);
    return Response.json({user:{emailAddress:about}});
  };
  const env={MEMBER_ORIGIN:origin,GOOGLE_CLIENT_ID:client,PILOT_HOSTED_DOMAIN:'example.com',PILOT_EMAIL:'owner@example.com',LIMIT_SALT:'fixture-only',PILOT_ENABLED:'1',MEMBER_SESSIONS:db};
  const app=worker(undefined,()=>now,google);
  const req=()=>app.fetch(new Request(origin+'/api/member-session/drive-login',{method:'POST',headers:{origin,'content-type':'application/json','CF-Connecting-IP':'192.0.2.1',authorization:'Bearer synthetic-token-for-qa-only'},body:'{}'}),env);
  return {req,calls,sql};
}
test('same-token userinfo establishes enrolled subject even when tokeninfo omits sub',async()=>{
  const f=await fixture();const r=await f.req();assert.equal(r.status,200);
  assert.match(r.headers.getSetCookie()[0],/Secure; HttpOnly; SameSite=Lax/);
  assert.ok(f.calls.some(u=>u.endsWith('/userinfo')));
  assert.equal(f.sql.prepare('SELECT subject FROM sessions').get().subject,'1234');f.sql.close();
});
test('subject, client, scope, expiration and Google failures all fail closed',async()=>{
  const cases=[
    [{user:{...identity,sub:undefined}},403],[{user:{...identity,sub:'abc'}},403],
    [{user:{...identity,sub:'9999'}},403],[{info:{...good,sub:'9999'}},403],
    [{user:{...identity,email_verified:false}},403],[{user:{...identity,email:'other@example.com'}},403],
    [{about:'other@example.com'},403],[{info:{...good,aud:'other'}},403],[{info:{...good,azp:'other'}},403],
    [{info:{...good,exp:String(now+30)}},403],[{info:{...good,exp:String(now+3701)}},403],
    [{scopes:'openid email'},403],[{scopes:good.scope+' https://www.googleapis.com/auth/drive'},403],
    [{scopes:'https://www.googleapis.com/auth/drive.readonly openid'},403],
    [{fail:'token-http'},401],[{fail:'about-http'},401],[{fail:'user-http'},401],
    [{fail:'token'},503],[{fail:'about'},503],[{fail:'user'},503]
  ];
  for(const [options,status] of cases){
    const f=await fixture(options),r=await f.req();assert.equal(r.status,status,JSON.stringify(options));
    assert.equal(r.headers.getSetCookie().length,0);assert.equal(f.sql.prepare('SELECT count(*) n FROM sessions').get().n,0);
    assert.match(r.headers.get('cache-control'),/no-store/);f.sql.close();
  }
});
test('existing explicitly requested drive.file permission does not grant a broader bridge',async()=>{
  const f=await fixture({scopes:good.scope+' https://www.googleapis.com/auth/drive.file'});
  assert.equal((await f.req()).status,200);f.sql.close();
});
test('frontend requests identity with readonly and rejects pre-identity cached tokens',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/scope:'https:\/\/www.googleapis.com\/auth\/drive.readonly openid email'/);
  assert.match(html,/include_granted_scopes:false/);
  assert.match(html,/v.subjectVersion!==1/);
  assert.match(html,/v.clientId!==/);
});
