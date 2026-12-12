import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {SignJWT, generateKeyPair} from 'jose';
import {worker,googleVerifier} from './worker.mjs';
const origin='https://lhs.installindonesia.org', path='/api/member-session';
const sid='__Host-lhs-member', cid='__Host-lhs-member-challenge';
function system(){
  const sql=new DatabaseSync(':memory:');
  for(const name of ['0001_member_sessions','0002_pilot_identity']) sql.exec(readFileSync(new URL('./migrations/'+name+'.sql',import.meta.url),'utf8'));
  const db={prepare(query){return{bind(...args){return{
    async first(){return sql.prepare(query).get(...args)??null;},
    async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}};}
  };}};},async batch(stmts){for(const stmt of stmts) await stmt.run();}};
  const env={MEMBER_ORIGIN:origin,GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',PILOT_HOSTED_DOMAIN:'example.com',PILOT_EMAIL:'owner@example.com',LIMIT_SALT:'fixture-only',PILOT_GOOGLE_SUB:'1234',PILOT_ENABLED:'1',MEMBER_SESSIONS:db};
  let now=1797033600, jwt=null;
  const clock=()=>now;
  const verify=async(credential,audience)=>{if(credential!=='mock-id-token'||audience!==env.GOOGLE_CLIENT_ID||!jwt)throw Error('invalid Google token');return jwt;};
  let app=worker(verify,clock);
  const request=(route='',{method='POST',cookies='',data={},from=origin}={})=>app.fetch(new Request(origin+path+route,{method,headers:{cookie:cookies,'CF-Connecting-IP':'192.0.2.1',...(method==='POST'?{origin:from,'content-type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify(data)}:{})}),env);
  async function challenge(){
    const c=await request('/challenge',{method:'POST'}), cookies=c.headers.getSetCookie()[0].split(';')[0], x=await c.json();
    jwt={nonce:x.nonce,hd:env.PILOT_HOSTED_DOMAIN,email:env.PILOT_EMAIL,email_verified:true,sub:env.PILOT_GOOGLE_SUB};
    return {c,cookies,x};
  }
  const login=(cookies,data={credential:'mock-id-token',remember:true})=>request('/login',{method:'POST',cookies,data});
  return {sql,env,request,challenge,login,setClaims:claims=>Object.assign(jwt,claims),advance:s=>now+=s,restart:()=>{app=worker(verify,clock);}};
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
