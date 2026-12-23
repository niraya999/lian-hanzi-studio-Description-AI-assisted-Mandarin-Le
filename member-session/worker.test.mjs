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
  for(const name of ['0001_member_sessions','0002_pilot_identity','0003_tv_pairing','0004_unified_drive']) sql.exec(readFileSync(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  const db={prepare(query){return{bind(...args){return{
    async first(){return sql.prepare(query).get(...args)??null;},
    async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}};}
  };}};},async batch(stmts){for(const stmt of stmts) await stmt.run();}};
  const env={MEMBER_ORIGIN:origin,GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',PILOT_HOSTED_DOMAIN:'example.com',PILOT_EMAIL:'owner@example.com',LIMIT_SALT:'fixture-only',PILOT_GOOGLE_SUB:'1234',PILOT_ENABLED:'1',MEMBER_SESSIONS:db};
  let now=1797033600, jwt=null;
  const clock=()=>now;
  const verify=async(credential,audience)=>{if(!jwt||!((credential==='mock-id-token'&&audience===env.GOOGLE_CLIENT_ID)||(credential==='mock-unified-id'&&audience==='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com')))throw Error('invalid Google token');return jwt;};
  let app=worker(verify,clock,googleFetch);
  const request=(route='',{method='POST',cookies='',data={},from=origin,authorization='',query=''}={})=>app.fetch(new Request(origin+path+route+query,{method,headers:{cookie:cookies,authorization,'CF-Connecting-IP':'192.0.2.1',...(method==='POST'?{origin:from,'content-type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify(data)}:{})}),env);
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
  assert.match(sw,/api\\\/member-session/);
  assert.ok(sw.indexOf('member-session(?:')<sw.indexOf('const cache=await caches.open(C)'));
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
 let info={aud:client,azp:client,sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly',exp:'1797034800'},email='owner@example.com';
 const google=async(url,opt)=>url.includes('tokeninfo')?Response.json(info):Response.json({user:{emailAddress:email}});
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

const readonly='https://www.googleapis.com/auth/drive.readonly';
function unifiedFixture(overrides={}){
 let refreshes=0,exchanges=0,expectedChallenge='',mode='valid',verifierSeen='';
 const fx=system(async(url,opts)=>{
  assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(opts.redirect,'error');
  const body=new URLSearchParams(opts.body);assert.equal(body.get('client_secret'),'fixture-secret-not-real-credential');
  if(body.get('grant_type')==='authorization_code'){
   exchanges++;assert.equal(body.get('redirect_uri'),origin+path+'/oauth/callback');
   verifierSeen=body.get('code_verifier');const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifierSeen));
   const pkce=Buffer.from(b).toString('base64url');assert.equal(pkce,expectedChallenge);
   return Response.json({token_type:'Bearer',access_token:'fixture-access-original',refresh_token:'fixture-refresh-token-only',expires_in:3600,scope:'openid email '+readonly,id_token:'mock-unified-id',...overrides});
  }
  refreshes++;assert.equal(body.get('refresh_token'),'fixture-refresh-token-only');
  if(mode==='invalid')return Response.json({error:'invalid_grant'},{status:400});
  if(mode==='temporary')return Response.json({error:'temporarily_unavailable'},{status:503});
  return Response.json({token_type:'Bearer',access_token:'fixture-access-renewed',expires_in:3600,scope:'openid email '+readonly});
 });
 Object.assign(fx.env,{UNIFIED_DRIVE_SCHEMA:'1',UNIFIED_DRIVE_ENABLED:'1',UNIFIED_DRIVE_KEY:'ab'.repeat(32),GOOGLE_DRIVE_CLIENT_SECRET:'fixture-secret-not-real-credential'});
 fx.sql.prepare('INSERT INTO pilot_identities VALUES (?,?)').run('owner@example.com','1234');
 const start=async(remember=false,cookies='')=>{
  const r=await fx.request('/oauth/start',{data:{remember},cookies});assert.equal(r.status,200);
  const d=await r.json(),u=new URL(d.url);assert.equal(u.origin,'https://accounts.google.com');assert.equal(u.searchParams.get('access_type'),'offline');assert.equal(u.searchParams.get('include_granted_scopes'),'false');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('scope'),'openid email '+readonly);assert.equal(u.searchParams.get('login_hint'),'owner@example.com');
  expectedChallenge=u.searchParams.get('code_challenge');fx.setMockClaims({nonce:u.searchParams.get('nonce'),email:'owner@example.com',hd:'example.com',email_verified:true,sub:'1234'});
  return {cookie:r.headers.getSetCookie()[0].split(';')[0],state:u.searchParams.get('state')};
 };
 const callback=(a,queryState=a.state,cookies=a.cookie)=>fx.request('/oauth/callback',{method:'GET',cookies,query:'?code=fixture-authorization-code&state='+queryState});
 return {...fx,start,callback,get refreshes(){return refreshes},get exchanges(){return exchanges},setMode:s=>mode=s};
}
test('Unified login blocks disabled/misconfigured flow and wrong origin',async()=>{
 const f=unifiedFixture();f.env.UNIFIED_DRIVE_ENABLED='0';assert.equal((await f.request('/oauth/start',{data:{remember:false}})).status,404);f.env.UNIFIED_DRIVE_ENABLED='1';assert.equal((await f.request('/oauth/start',{from:'https://evil.example',data:{remember:false}})).status,403);
 assert.equal((await f.request('/drive-token')).status,401);f.env.GOOGLE_DRIVE_CLIENT_SECRET='';assert.equal((await f.request('/oauth/start',{data:{remember:true}})).status,404);assert.equal(f.exchanges,0);
});
test('Unified one login makes an eight-hour member session and encrypted read-only grant; silent refresh and reopen',async()=>{
 const f=unifiedFixture(),a=await f.start();const r=await f.callback(a);assert.equal(r.status,303);assert.match(r.headers.get('location'),/driveAuth=ok/);const h=r.headers.getSetCookie().find(v=>v.startsWith(sid+'='));assert.doesNotMatch(h,/Max-Age/);const key=h.split(';')[0];const stored=f.sql.prepare('SELECT * FROM unified_drive_grants').get();assert.ok(stored.sealed.startsWith('v1.'));assert.doesNotMatch(stored.sealed,/fixture-refresh|fixture-access/);
 const me=await (await f.request('',{cookies:key})).json();assert.equal(me.authenticated,true);assert.equal(me.driveLinked,true);assert.equal(me.unifiedDrive,true);
 const first=await(await f.request('/drive-token',{cookies:key})).json();assert.equal(first.accessToken,'fixture-access-original');assert.equal(first.refreshToken,undefined);assert.equal(f.refreshes,0);
 f.advance(3600);f.restart();const fresh=await(await f.request('/drive-token',{cookies:key})).json();assert.equal(fresh.accessToken,'fixture-access-renewed');assert.equal(f.refreshes,1);
 assert.equal((await f.request('/drive-token',{cookies:'__Host-lhs-member-tv='+'a'.repeat(64)})).status,401);
 f.advance(7*3600);assert.equal((await f.request('/drive-token',{cookies:key})).status,401);
});
test('Unified remember opt-in retains 30-day lifetime and logout deletes session grant',async()=>{
 const f=unifiedFixture(),a=await f.start(true);const r=await f.callback(a);const c=r.headers.getSetCookie().find(v=>v.startsWith(sid+'='));assert.match(c,/Max-Age=2592000/);const key=c.split(';')[0];assert.equal(f.sql.prepare('SELECT count(*) n FROM unified_drive_grants').get().n,1);await f.request('/logout',{cookies:key});assert.equal(f.sql.prepare('SELECT count(*) n FROM unified_drive_grants').get().n,0);assert.equal((await f.request('/drive-token',{cookies:key})).status,401);
});
test('State, replay, expiry, wrong subject, wrong scope and missing refresh token fail closed',async()=>{
 let f=unifiedFixture(),a=await f.start();assert.match((await f.callback(a,'a'.repeat(64))).headers.get('location'),/failed/);assert.equal(f.exchanges,0);
 let r=await f.callback(a);assert.match(r.headers.get('location'),/ok/);r=await f.callback(a);assert.match(r.headers.get('location'),/failed/);assert.equal(f.exchanges,1);
 f=unifiedFixture();a=await f.start();f.advance(300);assert.match((await f.callback(a)).headers.get('location'),/failed/);assert.equal(f.exchanges,0);
 f=unifiedFixture();a=await f.start();f.setClaims({sub:'9999'});assert.match((await f.callback(a)).headers.get('location'),/failed/);assert.equal(f.sql.prepare('SELECT count(*) n FROM unified_drive_grants').get().n,0);
 f=unifiedFixture({scope:'openid email https://www.googleapis.com/auth/drive'});a=await f.start();assert.match((await f.callback(a)).headers.get('location'),/failed/);
 f=unifiedFixture({refresh_token:undefined});a=await f.start();assert.match((await f.callback(a)).headers.get('location'),/failed/);
});
test('Temporary Google failure preserves grant, invalid_grant removes it but not member session',async()=>{
 const f=unifiedFixture(),a=await f.start(),r=await f.callback(a),key=r.headers.getSetCookie().find(v=>v.startsWith(sid+'=')).split(';')[0];f.advance(3600);
 f.setMode('temporary');assert.equal((await f.request('/drive-token',{cookies:key})).status,503);assert.equal(f.sql.prepare('SELECT count(*) n FROM unified_drive_grants').get().n,1);
 f.setMode('invalid');assert.equal((await f.request('/drive-token',{cookies:key})).status,401);assert.equal(f.sql.prepare('SELECT count(*) n FROM unified_drive_grants').get().n,0);assert.equal((await (await f.request('',{cookies:key})).json()).authenticated,true);
});
test('Link from existing remembered member preserves expiry, rotates cookie and disconnect only drops Drive',async()=>{
 const f=unifiedFixture(),old=await f.challenge(),member=await f.login(old.cookies),key=member.headers.getSetCookie()[0].split(';')[0];
 const originalExpiry=(await member.json()).expires;const a=await f.start(false,key);const rejected=await f.callback(a);assert.match(rejected.headers.get('location'),/failed/);
 // New one-use challenge from the same member, not a new login session.
 const b=await f.start(false,key),result=await f.callback(b,b.state,b.cookie+'; '+key),newKey=result.headers.getSetCookie().find(v=>v.startsWith(sid+'=')).split(';')[0];assert.match(result.headers.get('location'),/ok/);
 assert.notEqual(key,newKey);assert.equal((await (await f.request('',{cookies:newKey})).json()).expires,originalExpiry);
 assert.equal((await f.request('/drive-token',{cookies:key})).status,401);assert.equal((await f.request('/drive-disconnect',{cookies:newKey})).status,200);assert.equal((await f.request('/drive-token',{cookies:newKey})).status,404);assert.equal((await (await f.request('',{cookies:newKey})).json()).authenticated,true);
});
