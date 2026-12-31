import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {SignJWT, generateKeyPair} from 'jose';
import {worker,googleVerifier} from './worker.mjs';
const origin='https://lhs.installindonesia.org', path='/api/member-session';
const sid='__Host-lhs-member', cid='__Host-lhs-member-challenge';
function system(googleFetch=fetch){
  const sql=new DatabaseSync(':memory:');
  for(const name of ['0001_member_sessions','0002_pilot_identity','0003_tv_pairing']) sql.exec(readFileSync(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  const db={prepare(query){return{bind(...args){return{
    async first(){return sql.prepare(query).get(...args)??null;},
    async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}};}
  };}};},async batch(stmts){for(const stmt of stmts) await stmt.run();}};
  const env={MEMBER_ORIGIN:origin,GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',PILOT_HOSTED_DOMAIN:'example.com',PILOT_EMAIL:'owner@example.com',LIMIT_SALT:'fixture-only',PILOT_GOOGLE_SUB:'1234',PILOT_ENABLED:'1',MEMBER_SESSIONS:db};
  let now=1797033600, jwt=null;
  const clock=()=>now;
  const verify=async(credential,audience)=>{if(credential!=='mock-id-token'||audience!==env.GOOGLE_CLIENT_ID||!jwt)throw Error('invalid Google token');return jwt;};
  let app=worker(verify,clock,googleFetch);
  const request=(route='',{method='POST',cookies='',data={},from=origin,authorization=''}={})=>app.fetch(new Request(origin+path+route,{method,headers:{cookie:cookies,authorization,'CF-Connecting-IP':'192.0.2.1',...(method==='POST'?{origin:from,'content-type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify(data)}:{})}),env);
  async function challenge(){
    const c=await request('/challenge',{method:'POST'}), cookies=c.headers.getSetCookie()[0].split(';')[0], x=await c.json();
    jwt={nonce:x.nonce,hd:env.PILOT_HOSTED_DOMAIN,email:env.PILOT_EMAIL,email_verified:true,sub:env.PILOT_GOOGLE_SUB};
    return {c,cookies,x};
  }
  const login=(cookies,data={credential:'mock-id-token',remember:true})=>request('/login',{method:'POST',cookies,data});
  return {sql,env,request,challenge,login,setMockClaims:claims=>{jwt=claims;},setClaims:claims=>Object.assign(jwt,claims),advance:s=>now+=s,restart:()=>{app=worker(verify,clock,googleFetch);}};
}
const thirty=2592000;
test('Google session survives worker recreation, expires exactly 30 days, httpOnly secure cookie',async()=>{
  const s=system(), {cookies}=await s.challenge(), l=await s.login(cookies);
  assert.equal(l.status,200);
  const [c]=l.headers.getSetCookie();
  assert.match(c,new RegExp('^'+sid+'=[0-9a-f]{64}; Path=/; Max-Age='+thirty+'; Secure; HttpOnly; SameSite=Lax$'));
  const key=c.split(';')[0];
  assert.notEqual(s.sql.prepare('SELECT digest FROM sessions').get().digest,key.split('=')[1]);
  s.restart();
  s.advance(thirty-1);
  const a=await s.request('',{cookies:key});
  assert.match(a.headers.get('cache-control'),/no-store/);
  assert.equal((await a.json()).authenticated,true);
  s.advance(1);
  assert.equal((await (await s.request('',{cookies:key})).json()).authenticated,false);
});
test('blocks wrong Google identities, invalid signature result, missing opt-in, and cross-origin actions',async()=>{
  for(const claims of [{sub:'not-numeric'},{hd:'other.com'},{email:'other@example.com'},{email_verified:false},{nonce:'other'}]){
    const s=system(), {cookies}=await s.challenge();
    s.setClaims(claims);
    assert.equal((await s.login(cookies)).status,403);
    assert.equal(s.sql.prepare('SELECT count(*) n FROM sessions').get().n,0);
  }
  const s=system(), {cookies}=await s.challenge();
  assert.equal((await s.login(cookies,{credential:'bad',remember:true})).status,401);
  assert.equal((await s.login(cookies,{credential:'mock-id-token',remember:false})).status,401);
  assert.equal((await s.request('/challenge',{method:'POST',from:'https://other.example'})).status,403);
});
test('OAuth challenge is one-use across parallel replay and has a five-minute expiry',async()=>{
  const s=system(), {cookies}=await s.challenge();
  const results=await Promise.all([s.login(cookies),s.login(cookies)]);
  assert.deepEqual(results.map(x=>x.status).sort(),[200,401]);
  const c=await s.challenge();
  s.advance(300);
  assert.equal((await s.login(c.cookies)).status,401);
});
test('logout revokes the session server-side and switch stops existing sessions',async()=>{
  const s=system(), {cookies}=await s.challenge(), l=await s.login(cookies);
  const key=l.headers.getSetCookie()[0].split(';')[0];
  s.env.PILOT_ENABLED='0';
  assert.deepEqual(await (await s.request('',{cookies:key})).json(),{ready:false,authenticated:false,expires:null});
  const logout=await s.request('/logout',{method:'POST',cookies:key});
  assert.match(logout.headers.getSetCookie()[0],/Max-Age=0/);
  s.env.PILOT_ENABLED='1';
  assert.equal((await (await s.request('',{cookies:key})).json()).authenticated,false);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM sessions').get().n,0);
  assert.equal((await s.request('/x')).status,404);
});
test('service worker excludes auth, and frontend gate remains after Drive expiration',()=>{
  const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
  assert.match(sw,/function publicRequest/);
  assert.match(sw,/request\.headers\.has\('authorization'\)/);
  assert.match(sw,/publicURLs\.has\(url\.href\)/);
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(html,/active\|\|window\.lhsMemberSession\?\.active\(\)/);
  assert.match(html,/id="lhsRememberPanel" hidden/);
});

test('real verifier checks cryptographic signature, Google issuer, audience and lifetime against test keys',async()=>{
  const {privateKey,publicKey}=await generateKeyPair('RS256');
  const other=(await generateKeyPair('RS256')).publicKey;
  const verify=googleVerifier(publicKey), audience='test.apps.googleusercontent.com';
  function sign({iss='https://accounts.google.com',aud=audience,exp='5m'}={}){
    return new SignJWT({nonce:'nonce'}).setProtectedHeader({alg:'RS256'}).setIssuer(iss).setSubject('1234').setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(privateKey);
  }
  assert.equal((await verify(await sign(),audience)).sub,'1234');
  await assert.rejects(verify(await sign({aud:'other.apps.googleusercontent.com'}),audience));
  await assert.rejects(verify(await sign({iss:'https://other.example'}),audience));
  await assert.rejects(verify(await sign({exp:1}),audience));
  await assert.rejects(googleVerifier(other)(await sign(),audience));
});

test('verified first sign-in pins the stable Google subject and throttles further challenge requests',async()=>{
  const s=system(), c=await s.challenge();
  assert.equal((await s.login(c.cookies)).status,200);
  assert.equal(s.sql.prepare('SELECT subject FROM pilot_identities').get().subject,'1234');
  const d=await s.challenge();s.setClaims({sub:'9999'});
  assert.equal((await s.login(d.cookies)).status,403);
  assert.equal(s.sql.prepare('SELECT subject FROM pilot_identities').get().subject,'1234');
  for(let i=0;i<6;i++) assert.equal((await s.request('/challenge')).status,200);
  assert.equal((await s.request('/challenge')).status,429);
  assert.equal(s.sql.prepare('SELECT count(*) n FROM sessions').get().n,1);
});

const tvCookie=r=>r.headers.getSetCookie()[0].split(';')[0];
function readyTv(){
  const s=system();
  s.env.TV_PAIRING_SCHEMA='1';s.env.TV_PAIRING_ENABLED='1';
  return s;
}
async function tvStart(s){
  const r=await s.request('/tv/start');
  assert.equal(r.status,200);
  const {id,code}=await r.json();
  assert.match(id,/^[a-f0-9]{32}$/);
  assert.match(code,/^\d{6}$/);
  return {id,code,claim:tvCookie(r)};
}
async function tvPhone(s,id,code){
  const r=await s.request('/tv/challenge',{data:{id,code}});
  assert.equal(r.status,200);
  const d=await r.json();
  s.setMockClaims({nonce:d.nonce,hd:s.env.PILOT_HOSTED_DOMAIN,email:s.env.PILOT_EMAIL,email_verified:true,sub:s.env.PILOT_GOOGLE_SUB});
  return tvCookie(r);
}
const tvApprove=(s,id,cookies,confirm=true)=>s.request('/tv/approve',{cookies,data:{id,credential:'mock-id-token',confirm}});
test('TV QR is off without explicit flag and no effect on ordinary login',async()=>{
  const s=system();
  assert.equal((await s.request('/tv/start')).status,404);
  s.env.TV_PAIRING_ENABLED='1';
  assert.equal((await s.request('/tv/start')).status,404);
  const a=await s.challenge();
  assert.equal((await s.login(a.cookies)).status,200);
});
test('TV pairing requires independent claim cookie and explicit approval from verified owner; one claim wins',async()=>{
  const s=readyTv(), {id,code,claim}=await tvStart(s);
  assert.equal((await s.request('/tv/claim',{data:{id}})).status,401);
  assert.equal((await s.request('/tv/claim',{cookies:claim,data:{id}})).status,202);
  const phone=await tvPhone(s,id,code);
  assert.equal((await tvApprove(s,id,phone,false)).status,401);
  assert.equal((await tvApprove(s,id,phone)).status,200);
  assert.equal((await tvApprove(s,id,phone)).status,401);
  assert.equal((await s.request('/tv/claim',{cookies:phone,data:{id}})).status,401);
  const rounds=await Promise.all([s.request('/tv/claim',{cookies:claim,data:{id}}),s.request('/tv/claim',{cookies:claim,data:{id}})]);
  assert.deepEqual(rounds.map(r=>r.status).sort(),[200,401]);
  const sessionResponse=rounds.find(r=>r.status===200), tv=tvCookie(sessionResponse);
  assert.match(sessionResponse.headers.getSetCookie()[0],/^__Host-lhs-member-tv=.*; Max-Age=2592000; Secure; HttpOnly; SameSite=Lax$/);
  s.restart();
  assert.equal((await (await s.request('',{cookies:tv})).json()).authenticated,true);
  assert.equal((await (await s.request('',{cookies:phone})).json()).authenticated,false);
  s.env.TV_PAIRING_ENABLED='0';
  assert.equal((await (await s.request('',{cookies:tv})).json()).authenticated,false);
});
test('wrong account, wrong nonce, and wrong code are rejected before granting the TV',async()=>{
  const s=readyTv(),{id,code,claim}=await tvStart(s);
  const other=code==='000000'?'111111':'000000';
  assert.equal((await s.request('/tv/challenge',{data:{id,code:other}})).status,401);
  const phone=await tvPhone(s,id,code);
  s.setClaims({email:'someone-else@example.com'});
  assert.equal((await tvApprove(s,id,phone)).status,403);
  s.setClaims({email:s.env.PILOT_EMAIL,nonce:'wrong'});
  assert.equal((await tvApprove(s,id,phone)).status,403);
  assert.equal((await s.request('/tv/claim',{cookies:claim,data:{id}})).status,202);
});
test('TV QR expires, can be cancelled, and own session can be revoked',async()=>{
  const s=readyTv(), p=await tvStart(s);
  const phone=await tvPhone(s,p.id,p.code);
  s.advance(300);
  assert.equal((await tvApprove(s,p.id,phone)).status,401);
  const c=await tvStart(s);
  assert.equal((await s.request('/tv/cancel',{cookies:c.claim,data:{id:c.id}})).status,200);
  assert.equal((await s.request('/tv/claim',{cookies:c.claim,data:{id:c.id}})).status,401);
  const n=await tvStart(s);
  assert.equal((await tvApprove(s,n.id,await tvPhone(s,n.id,n.code))).status,200);
  const tv=tvCookie(await s.request('/tv/claim',{cookies:n.claim,data:{id:n.id}}));
  assert.equal((await s.request('/logout',{cookies:tv})).status,200);
  assert.equal((await (await s.request('',{cookies:tv})).json()).authenticated,false);
});
test('only the paired TV can download a configured private APK, never cached',async()=>{
  const s=readyTv(), p=await tvStart(s);
  assert.equal((await s.request('/tv/download',{method:'GET'})).status,401);
  assert.equal((await s.request('/tv/internal/LHS-TV-Member-Pilot.apk',{method:'GET'})).status,404);
  assert.equal((await tvApprove(s,p.id,await tvPhone(s,p.id,p.code))).status,200);
  const sid=tvCookie(await s.request('/tv/claim',{cookies:p.claim,data:{id:p.id}}));
  assert.equal((await s.request('/tv/download',{method:'GET',cookies:sid})).status,503);
  s.env.TV_APK_ASSETS={fetch:async req=>{
    assert.ok(req.url.endsWith('/tv/internal/LHS-TV-Member-Pilot.apk'));return new Response('fixture');
  }};
  const file=await s.request('/tv/download',{method:'GET',cookies:sid});
  assert.equal(file.status,200);
  assert.match(file.headers.get('content-type'),/android.package-archive/);
  assert.match(file.headers.get('cache-control'),/no-store/);
  assert.equal(await file.text(),'fixture');
  s.advance(thirty);
  assert.equal((await s.request('/tv/download',{method:'GET',cookies:sid})).status,401);
});

test('Drive bridge uses only the pinned subject, expected client, owner address and short expiry',async()=>{
 const client='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com';
 let info={aud:client,azp:client,sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly openid email',exp:'1797034800'},email='owner@example.com';
 const google=async(url,opt)=>url.includes('tokeninfo')?Response.json(info):url.includes('userinfo')?Response.json({sub:'1234',email,email_verified:true}):Response.json({user:{emailAddress:email}});
 const s=system(google),auth='Bearer synthetic-token-for-qa-only';
 assert.equal((await s.request('/drive-login',{authorization:auth})).status,403);
 const c=await s.challenge(),l=await s.login(c.cookies);assert.equal(l.status,200);
 const id=l.headers.getSetCookie()[0].split(';')[0];
 const kept=await s.request('/drive-login',{cookies:id,authorization:auth});assert.equal(kept.status,200);assert.equal((await kept.json()).expires,1797033600+2592000);
 await s.request('/logout',{cookies:id});
 assert.equal((await s.request('/drive-login',{authorization:auth,from:'https://other.example'})).status,403);
 const old=info;info={...old,sub:'9999'};assert.equal((await s.request('/drive-login',{authorization:auth})).status,403);
 info=old;email='wrong@example.com';assert.equal((await s.request('/drive-login',{authorization:auth})).status,403);
 email='owner@example.com';const r=await s.request('/drive-login',{authorization:auth});assert.equal(r.status,200);const k=r.headers.getSetCookie()[0].split(';')[0];
 assert.match(r.headers.getSetCookie()[0],/Max-Age=1190; Secure; HttpOnly; SameSite=Lax/);
 assert.equal((await (await s.request('',{cookies:k})).json()).authenticated,true);
 await s.request('/logout',{cookies:k});assert.equal((await(await s.request('',{cookies:k})).json()).authenticated,false);
});

test('Drive bridge diagnostics distinguish client and scope without disclosing identity',async()=>{
 const client='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com';
 const good={aud:client,azp:client,sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly openid email',exp:'1797034800'};
 let info=good;
 const s=system(async url=>url.includes('tokeninfo')?Response.json(info):url.includes('userinfo')?Response.json({sub:'1234',email:'owner@example.com',email_verified:true}):Response.json({user:{emailAddress:'owner@example.com'}}));
 const challenge=await s.challenge(),login=await s.login(challenge.cookies);assert.equal(login.status,200);
 const request=()=>s.request('/drive-login',{authorization:'Bearer synthetic-token-for-qa-only'});
 for(const [claims,expected] of [
   [{...good,aud:'other'}, {error:'NOT_ALLOWED',reason:'CLIENT'}],
   [{...good,azp:'other'}, {error:'NOT_ALLOWED',reason:'CLIENT'}],
   [{...good,scope:'openid'}, {error:'NOT_ALLOWED',reason:'SCOPE'}],
   [{...good,sub:'9999'}, {error:'NOT_ALLOWED'}],
   [{...good,exp:'1'}, {error:'NOT_ALLOWED'}]
 ]){
   info=claims;const response=await request();assert.equal(response.status,403);
   assert.deepEqual(await response.json(),expected);assert.equal(response.headers.get('set-cookie'),null);
 }
});
