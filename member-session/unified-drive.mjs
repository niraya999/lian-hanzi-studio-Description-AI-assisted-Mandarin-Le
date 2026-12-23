/** One Google authorization-code login (read-only Drive) for the pinned LHS owner.
 * Existing member sessions/TV and explicit write grants remain independent.
 * Refresh and cached access tokens are AES-GCM sealed with a Worker-only key.
 */
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.readonly';
const AUTH_SCOPE='openid email '+DRIVE_SCOPE;
const GOOGLE_TOKEN='https://oauth2.googleapis.com/token';
const AUTH_URL='https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_COOKIE='__Host-lhs-oauth';
const SID='__Host-lhs-member';
const BASE='/api/member-session';
const NORMAL_TTL=8*60*60, REMEMBER_TTL=30*24*60*60;
const allowedScopes=new Set(['openid','email','profile','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile',DRIVE_SCOPE]);
const tokenRE=/^[A-Za-z0-9._~+\/-]{10,8192}={0,2}$/;
const b64url=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encoder=new TextEncoder(),decoder=new TextDecoder();
function unb64(s){const raw=atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0))}
const readOnly=scopes=>{const a=String(scopes||'').trim().split(/\s+/);return a.includes(DRIVE_SCOPE)&&a.every(x=>allowedScopes.has(x))};
const keyBytes=h=>Uint8Array.from(h.match(/../g)||[],s=>parseInt(s,16));
function enabled(env){return env.PILOT_ENABLED==='1'&&env.UNIFIED_DRIVE_ENABLED==='1'&&env.UNIFIED_DRIVE_SCHEMA==='1'&&/^[0-9a-f]{64}$/i.test(env.UNIFIED_DRIVE_KEY||'')&&typeof env.GOOGLE_DRIVE_CLIENT_SECRET==='string'&&env.GOOGLE_DRIVE_CLIENT_SECRET.length>=16;}
async function cryptoKey(env){return crypto.subtle.importKey('raw',keyBytes(env.UNIFIED_DRIVE_KEY),'AES-GCM',false,['encrypt','decrypt'])}
async function seal(env,aad,bundle){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(aad)},await cryptoKey(env),encoder.encode(JSON.stringify(bundle)));
 return 'v1.'+b64url(iv)+'.'+b64url(cipher);
}
async function unseal(env,aad,sealed){
 const [v,iv,ct]=String(sealed).split('.');
 if(v!=='v1'||!iv||!ct)throw Error('invalid sealed grant');
 return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode(aad)},await cryptoKey(env),unb64(ct))));
}
const accessGood=(d,now)=>tokenRE.test(d.access||'')&&Number.isSafeInteger(d.accessExpires)&&d.accessExpires>now+90;
function parsedTokens(data,now,previous){
 if(data.token_type?.toLowerCase()!=='bearer'||!tokenRE.test(data.access_token||'')||!Number.isSafeInteger(Number(data.expires_in))||Number(data.expires_in)<120||Number(data.expires_in)>3700)return null;
 const scope=data.scope??previous?.scope;if(!readOnly(scope))return null;
 const refresh=data.refresh_token??previous?.refresh;
 if(!tokenRE.test(refresh||''))return null;
 return {refresh,access:data.access_token,accessExpires:now+Number(data.expires_in),scope};
}
export function unifiedDrive({cookie,setCookie,reply,random,digest,verify,googleFetch=fetch,clientId,clock=()=>Math.floor(Date.now()/1000)}){
 const handlers=new Set(['/oauth/start','/oauth/callback','/drive-token','/drive-disconnect']);
 const lookup=async(db,env,req,s)=>{
  const sid=cookie(req,SID);if(!sid)return null;
  const hash=await digest(sid);
  const row=await db.prepare('SELECT sessions.subject,sessions.expires FROM sessions JOIN pilot_identities ON sessions.subject=pilot_identities.subject WHERE sessions.digest=? AND pilot_identities.email=? AND sessions.expires>?').bind(hash,env.PILOT_EMAIL,s).first();
  return row?{...row,hash}:null;
 };
 const grant=(db,session,s)=>db.prepare('SELECT sealed FROM unified_drive_grants WHERE session_digest=? AND subject=? AND expires>?').bind(session.hash,session.subject,s).first();
 const returnTo=(env,ok,cookies=[])=>{
  const h=new Headers({'Location':env.MEMBER_ORIGIN+'/?driveAuth='+(ok?'ok':'failed')+'#member','Cache-Control':'private, no-store, max-age=0','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
  for(const value of cookies)h.append('Set-Cookie',value);
  return new Response(null,{status:303,headers:h});
 };
 const sessionCookie=(sid,ttl,remember)=>remember?setCookie(SID,sid,ttl):SID+'='+sid+'; Path=/; Secure; HttpOnly; SameSite=Lax';
 async function tokenExchange(params,env){
  const res=await googleFetch(GOOGLE_TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Cache-Control':'no-store'},body:new URLSearchParams({...params,client_id:clientId,client_secret:env.GOOGLE_DRIVE_CLIENT_SECRET}).toString(),redirect:'error',signal:AbortSignal.timeout(12000),cf:{cacheTtl:0}});
  const data=await res.json();return {ok:res.ok,data};
 }
 async function begin(req,data,env,db,s){
  if(typeof data.remember!=='boolean'||Object.keys(data).length!==1)return reply(400,{error:'REQUEST'});
  const old=cookie(req,OAUTH_COOKIE);if(old)await db.prepare('DELETE FROM unified_oauth_challenges WHERE digest=?').bind(await digest(old)).run();
  const key=random(),state=random(),nonce=random(),verifier=b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge=b64url(await crypto.subtle.digest('SHA-256',encoder.encode(verifier)));
  const existing=await lookup(db,env,req,s);
  await db.prepare('INSERT INTO unified_oauth_challenges VALUES (?,?,?,?,?,?,?)').bind(await digest(key),await digest(state),nonce,verifier,existing?.hash||null,data.remember?1:0,s+300).run();
  const url=new URL(AUTH_URL);url.search=new URLSearchParams({client_id:clientId,redirect_uri:env.MEMBER_ORIGIN+BASE+'/oauth/callback',response_type:'code',access_type:'offline',scope:AUTH_SCOPE,include_granted_scopes:'false',prompt:'consent',login_hint:env.PILOT_EMAIL,hd:env.PILOT_HOSTED_DOMAIN,state,nonce,code_challenge:challenge,code_challenge_method:'S256'}).toString();
  return reply(200,{url:url.href},[setCookie(OAUTH_COOKIE,key,300)]);
 }
 async function callback(req,env,db,s){
  const key=cookie(req,OAUTH_COOKIE),clear=[setCookie(OAUTH_COOKIE,'',0)];const fail=()=>returnTo(env,false,clear);
  const u=new URL(req.url),code=u.searchParams.get('code')||'',state=u.searchParams.get('state')||'';
  if(!key||!/^[a-f0-9]{64}$/.test(state)||code.length<8||code.length>4096||u.searchParams.has('error'))return fail();
  const h=await digest(key);const pending=await db.prepare('SELECT * FROM unified_oauth_challenges WHERE digest=? AND expires>?').bind(h,s).first();
  if(!pending||pending.state_digest!==await digest(state))return fail();
  const consumed=await db.prepare('DELETE FROM unified_oauth_challenges WHERE digest=? AND expires>?').bind(h,s).run();
  if(consumed.meta.changes!==1)return fail();
  const existing=await lookup(db,env,req,s);
  // A challenge started in a member session is not transferable to another session.
  if(pending.prior_digest&&pending.prior_digest!==existing?.hash)return fail();
  try{
   const exchange=await tokenExchange({grant_type:'authorization_code',code,code_verifier:pending.verifier,redirect_uri:env.MEMBER_ORIGIN+BASE+'/oauth/callback'},env);
   if(!exchange.ok||typeof exchange.data.id_token!=='string')return fail();
   const identity=await verify(exchange.data.id_token,clientId);
   if(identity.nonce!==pending.nonce||identity.email_verified!==true||identity.email!==env.PILOT_EMAIL||identity.hd!==env.PILOT_HOSTED_DOMAIN||!/^[0-9]{1,30}$/.test(identity.sub||''))return fail();
   const pin=await db.prepare('SELECT subject FROM pilot_identities WHERE email=?').bind(env.PILOT_EMAIL).first();
   // This release only extends an existing enrolled owner. No new identities.
   if(!pin||pin.subject!==identity.sub||existing&&existing.subject!==identity.sub)return fail();
   const bundle=parsedTokens(exchange.data,s);if(!bundle)return fail();
   const newSid=random(),hash=await digest(newSid),expires=existing?.expires??s+(pending.remember?REMEMBER_TTL:NORMAL_TTL);
   const aad=hash+'|'+identity.sub;const sealed=await seal(env,aad,bundle);
   // Recheck the original session after the external request, before rotating it.
   if(pending.prior_digest&&!(await lookup(db,env,req,clock())))return fail();
   if(expires<=clock())return fail();
   const statements=[db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(hash,identity.sub,expires),db.prepare('INSERT INTO unified_drive_grants VALUES (?,?,?,?)').bind(hash,identity.sub,sealed,expires)];
   if(existing)statements.push(db.prepare('DELETE FROM sessions WHERE digest=?').bind(existing.hash));
   await db.batch(statements);
   return returnTo(env,true,[...clear,sessionCookie(newSid,expires-s,!!pending.remember||expires-s>NORMAL_TTL)]);
  }catch{return fail();}
 }
 async function getToken(req,data,env,db,s){
  if(Object.keys(data).some(k=>k!=='force')||(data.force!==undefined&&typeof data.force!=='boolean'))return reply(400,{error:'REQUEST'});
  const session=await lookup(db,env,req,s);if(!session)return reply(401,{error:'MEMBER_REQUIRED'});
  let record=await grant(db,session,s);if(!record)return reply(404,{error:'DRIVE_NOT_LINKED'});
  const aad=session.hash+'|'+session.subject;
  try{
   let bundle=await unseal(env,aad,record.sealed);
   if(!readOnly(bundle.scope)||!tokenRE.test(bundle.refresh||''))return reply(503,{error:'INVALID_GRANT_STORE'});
   if(data.force||!accessGood(bundle,s)){
    const exchanged=await tokenExchange({grant_type:'refresh_token',refresh_token:bundle.refresh},env);
    if(!exchanged.ok){
     if(exchanged.data.error==='invalid_grant'){
      await db.prepare('DELETE FROM unified_drive_grants WHERE session_digest=? AND sealed=?').bind(session.hash,record.sealed).run();
      return reply(401,{error:'DRIVE_REAUTHORIZE'});
     }
     return reply(503,{error:'GOOGLE_UNAVAILABLE'});
    }
    const next=parsedTokens(exchanged.data,s,bundle);if(!next)return reply(503,{error:'INVALID_TOKEN_RESPONSE'});
    const sealed=await seal(env,aad,next);
    const result=await db.prepare('UPDATE unified_drive_grants SET sealed=? WHERE session_digest=? AND sealed=?').bind(sealed,session.hash,record.sealed).run();
    if(result.meta.changes!==1){record=await grant(db,session,s);if(!record)return reply(401,{error:'MEMBER_REQUIRED'});bundle=await unseal(env,aad,record.sealed);}
    else bundle=next;
   }
   const end=clock();if(!(await lookup(db,env,req,end))||!(await grant(db,session,end)))return reply(401,{error:'MEMBER_REQUIRED'});
   if(!accessGood(bundle,s))return reply(503,{error:'GOOGLE_UNAVAILABLE'});
   return reply(200,{accessToken:bundle.access,expires:Math.min(bundle.accessExpires,session.expires)*1000});
  }catch{return reply(503,{error:'UNAVAILABLE'});}
 }
 async function disconnect(req,data,env,db,s){
  if(Object.keys(data).length)return reply(400,{error:'REQUEST'});
  const session=await lookup(db,env,req,s);if(!session)return reply(401,{error:'MEMBER_REQUIRED'});
  await db.prepare('DELETE FROM unified_drive_grants WHERE session_digest=?').bind(session.hash).run();return reply(200,{linked:false});
 }
 return {
  handles:path=>handlers.has(path),enabled,
  async status(req,env,db,s){if(!enabled(env))return {};try{const session=await lookup(db,env,req,s);if(!session)await db.prepare('SELECT 1 FROM unified_drive_grants LIMIT 1').bind().first();return {unifiedDrive:true,driveLinked:!!session&&!!(await grant(db,session,s))};}catch{return {}; }},
  async cancelChallenge(req,env,db){if(env.UNIFIED_DRIVE_SCHEMA==='1'){const key=cookie(req,OAUTH_COOKIE);if(key)try{await db.prepare('DELETE FROM unified_oauth_challenges WHERE digest=?').bind(await digest(key)).run();}catch{}}return setCookie(OAUTH_COOKIE,'',0);},
  async handle(path,req,data,env,db,s){
   if(!enabled(env))return reply(404,{error:'NOT_READY'});
   if(path==='/oauth/callback')return callback(req,env,db,s);
   if(path==='/oauth/start')return begin(req,data,env,db,s);
   if(path==='/drive-token')return getToken(req,data,env,db,s);
   if(path==='/drive-disconnect')return disconnect(req,data,env,db,s);
   return reply(404,{error:'NOT_FOUND'});
  },
  cleanup(db,s){return [db.prepare('DELETE FROM unified_oauth_challenges WHERE expires<=?').bind(s),db.prepare('DELETE FROM unified_drive_grants WHERE expires<=?').bind(s)]}
 };
}
