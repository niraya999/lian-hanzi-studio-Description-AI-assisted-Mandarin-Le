import { act2Registry } from './act2-registry.mjs';
import {tvRoutes,tvPairing,tvEnabled,tvSession,tvCleanup,TVSID} from './tv-pairing.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export const googleVerifier = (keys=jwks) => async (credential, audience) => (await jwtVerify(credential, keys, {
  issuer: ['https://accounts.google.com', 'accounts.google.com'], audience, algorithms: ['RS256'], requiredClaims: ['iat','exp','sub','nonce'],
})).payload;
const verifyGoogle=googleVerifier();
const BASE = '/api/member-session';
const THIRTY_DAYS = 30 * 24 * 60 * 60;
const CHALLENGE_SECONDS = 300;
const SID = '__Host-lhs-member';
const CID = '__Host-lhs-member-challenge';
const ID = /^[a-f0-9]{64}$/;
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2,'0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async s => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
function cookie(req, name) {
  const vals=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));
  const v=vals.length===1 ? vals[0].slice(name.length+1) : '';
  return ID.test(v)?v:'';
}
const setCookie = (name, v, ttl) => name+'='+v+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite=Lax';
function reply(status,data, cookies=[]) {
  const h = new Headers({'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
  for (const c of cookies) h.append('Set-Cookie',c);
  return new Response(JSON.stringify(data),{status,headers:h});
}
async function body(req) {
  if (!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json') || !req.body) return null;
  const reader=req.body.getReader();
  let size=0, raw='';
  const decoder=new TextDecoder();
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    if ((size+=value.byteLength)>8192) {await reader.cancel();return null;}
    raw+=decoder.decode(value,{stream:true});
  }
  try {return JSON.parse(raw+decoder.decode());} catch {return null;}
}
// Bridge only an already-authorized LHS Drive token to the existing pinned member.
// Never store or log the Google bearer. Preserve longer explicit remembered sessions.
const LHS_DRIVE_CLIENT='405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com';
async function bridgeDriveSession(req,data,env,db,s,googleFetch=fetch) {
  if(env.PILOT_ENABLED!=='1'||!env.PILOT_EMAIL||!env.PILOT_HOSTED_DOMAIN||!env.PILOT_EMAIL.endsWith('@'+env.PILOT_HOSTED_DOMAIN))return reply(403,{error:'NOT_ALLOWED'});
  if(Object.keys(data).length!==0)return reply(400,{error:'REQUEST'});
  const match=/^Bearer ([A-Za-z0-9._~-]{20,4096})$/.exec(req.headers.get('Authorization')||'');
  if(!match)return reply(401,{error:'SIGN_IN'});
  const bound=await db.prepare('SELECT subject FROM pilot_identities WHERE email=?').bind(env.PILOT_EMAIL).first();
  if(!bound||!/^[0-9]{1,30}$/.test(bound.subject||''))return reply(403,{error:'MEMBER_NOT_ENROLLED'});
  // Retain the existing valid member session (including its remembered expiry).
  const existing=cookie(req,SID);
  if(existing){
    const old=await db.prepare('SELECT sessions.expires FROM sessions JOIN pilot_identities ON sessions.subject=pilot_identities.subject WHERE sessions.digest=? AND pilot_identities.email=? AND sessions.expires>?').bind(await digest(existing),env.PILOT_EMAIL,s).first();
    if(old)return reply(200,{authenticated:true,expires:old.expires});
  }
  const token=match[1];
  let info,about,identity;
  try{
    const g=await googleFetch('https://oauth2.googleapis.com/tokeninfo',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Cache-Control':'no-store'},body:new URLSearchParams({access_token:token}).toString(),redirect:'manual',cf:{cacheTtl:0},signal:AbortSignal.timeout(8000)});
    if(!g.ok)return reply(401,{error:'SIGN_IN'});
    info=await g.json();
    const scopes=String(info.scope||'').split(' '), exp=Number(info.exp);
    if(!Number.isSafeInteger(exp)||exp<=s+30||exp>s+3700)return reply(403,{error:'NOT_ALLOWED'});
    if(info.aud!==LHS_DRIVE_CLIENT||info.azp!==LHS_DRIVE_CLIENT)return reply(403,{error:'NOT_ALLOWED',reason:'CLIENT'});
    if(!scopes.includes('https://www.googleapis.com/auth/drive.readonly')||scopes.some(scope=>!['https://www.googleapis.com/auth/drive.readonly','https://www.googleapis.com/auth/drive.file','https://www.googleapis.com/auth/userinfo.email','openid','email'].includes(scope))||!scopes.includes('openid')||!scopes.some(scope=>scope==='email'||scope==='https://www.googleapis.com/auth/userinfo.email'))return reply(403,{error:'NOT_ALLOWED',reason:'SCOPE'});
    if(info.email&& (info.email!==env.PILOT_EMAIL||![true,'true'].includes(info.email_verified)))return reply(403,{error:'NOT_ALLOWED'});
    const a=await googleFetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',{method:'GET',headers:{Authorization:'Bearer '+token,'Cache-Control':'no-store'},redirect:'manual',cf:{cacheTtl:0},signal:AbortSignal.timeout(8000)});
    if(!a.ok)return reply(401,{error:'SIGN_IN'});
    about=await a.json();
    if(about?.user?.emailAddress!==env.PILOT_EMAIL)return reply(403,{error:'NOT_ALLOWED'});
    const u=await googleFetch('https://openidconnect.googleapis.com/v1/userinfo',{method:'GET',headers:{Authorization:'Bearer '+token,'Cache-Control':'no-store'},redirect:'manual',cf:{cacheTtl:0},signal:AbortSignal.timeout(8000)});
    if(!u.ok)return reply(401,{error:'SIGN_IN'});
    identity=await u.json();
    if(typeof identity.sub!=='string'||!/^[0-9]{1,30}$/.test(identity.sub)||identity.sub!==bound.subject||![true,'true'].includes(identity.email_verified)||identity.email!==env.PILOT_EMAIL||(info.sub!==undefined&&info.sub!==identity.sub))return reply(403,{error:'NOT_ALLOWED'});
  }catch{return reply(503,{error:'GOOGLE_UNAVAILABLE'});}
  const ttl=Math.min(3600,Number(info.exp)-s-10);
  const session=random(),expires=s+ttl;
  await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await digest(session),bound.subject,expires).run();
  return reply(200,{authenticated:true,expires,source:'drive'},[setCookie(SID,session,ttl)]);
}

export function worker(verify=verifyGoogle, now=()=>Math.floor(Date.now()/1000), googleFetch=fetch) {
  const tv=tvPairing({cookie,setCookie,reply,random,digest,verify});
  return {
    async fetch(req,env) {
      const u=new URL(req.url);
      if (u.origin !== env.MEMBER_ORIGIN || (![BASE,BASE+'/challenge',BASE+'/login',BASE+'/logout',BASE+'/act2-registry',BASE+'/drive-login'].includes(u.pathname)&&!(u.pathname.startsWith(BASE)&&tvRoutes.has(u.pathname.slice(BASE.length))))) return reply(404,{ready:false});
      const configured=!!(env.MEMBER_SESSIONS && /^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_CLIENT_ID||'') && env.PILOT_EMAIL && env.PILOT_HOSTED_DOMAIN);
      if (!configured) return reply(503,{ready:false});
      const {MEMBER_SESSIONS:db}=env;
      const s=now();
      try {
        // Only the authenticated APK download uses GET; the service worker excludes this path.
        if(u.pathname===BASE+'/tv/download'&&req.method==='GET'){
          const site=req.headers.get('sec-fetch-site');
          if(site&&site!=='same-origin')return reply(403,{error:'ORIGIN'});
          return await tv('/tv/download',req,{},env,db,s);
        }
        // POST only: earlier published service workers already ignore all POST requests.
        if (req.method!=='POST') return reply(405,{error:'METHOD'});
        if (req.headers.get('origin') !== env.MEMBER_ORIGIN) return reply(403,{error:'ORIGIN'});
        const data=await body(req);
        if (!data || Array.isArray(data) || typeof data!=='object') return reply(400,{error:'REQUEST'});
        if (u.pathname===BASE+'/act2-registry') return await act2Registry(req,data,env,reply,googleFetch);
        if(tvRoutes.has(u.pathname.slice(BASE.length))){
          return await tv(u.pathname.slice(BASE.length),req,data,env,db,s);
        }
        if (u.pathname===BASE) {
          const key=cookie(req,SID);
          const standard=env.PILOT_ENABLED==='1' && key && await db.prepare(
            'SELECT sessions.expires FROM sessions JOIN pilot_identities ON sessions.subject=pilot_identities.subject WHERE sessions.digest=? AND pilot_identities.email=? AND sessions.expires>?'
          ).bind(await digest(key),env.PILOT_EMAIL,s).first();
          const tvKey=cookie(req,TVSID);
          const session=standard||(tvEnabled(env)&&tvKey&&await tvSession(db,await digest(tvKey),env.PILOT_EMAIL,s));
          return reply(200,{ready:env.PILOT_ENABLED==='1',authenticated:env.PILOT_ENABLED==='1'&&!!session,expires:env.PILOT_ENABLED==='1'&&session?session.expires:null});
        }
        if (u.pathname===BASE+'/logout') {
          const key=cookie(req,SID), c=cookie(req,CID);
          if (key) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(await digest(key)).run();
          const tvKey=cookie(req,TVSID);
          if(tvKey&&env.TV_PAIRING_SCHEMA==='1')await db.prepare('DELETE FROM tv_sessions WHERE digest=?').bind(await digest(tvKey)).run();
          if (c) await db.prepare('DELETE FROM challenges WHERE digest=?').bind(await digest(c)).run();
          return reply(200,{authenticated:false},[setCookie(SID,'',0),setCookie(CID,'',0),setCookie(TVSID,'',0)]);
        }
        if (env.PILOT_ENABLED!=='1') return reply(404,{ready:false});
        if (u.pathname===BASE+'/challenge' || u.pathname===BASE+'/login' || u.pathname===BASE+'/drive-login') {
          // Key is scoped to a one-minute window and mixed with a deployment-only secret.
          const ip=req.headers.get('CF-Connecting-IP');
          if (!ip || !env.LIMIT_SALT) return reply(503,{error:'UNAVAILABLE'});
          const expires=Math.floor(s/60)*60+60;
          const bucket=await digest(env.LIMIT_SALT+'|'+ip+'|'+expires);
          const hit=await db.prepare('INSERT INTO request_limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<10').bind(bucket,expires).run();
          if(hit.meta.changes!==1) return reply(429,{error:'RETRY_LATER'});
        }
        if (u.pathname===BASE+'/drive-login') return await bridgeDriveSession(req,data,env,db,s,googleFetch);
        if (u.pathname===BASE+'/challenge') {
          const old=cookie(req,CID);
          if(old) await db.prepare('DELETE FROM challenges WHERE digest=?').bind(await digest(old)).run();
          const key=random(),nonce=random();
          await db.prepare('INSERT INTO challenges VALUES (?,?,?)').bind(await digest(key),nonce,s+CHALLENGE_SECONDS).run();
          return reply(200,{nonce,clientId:env.GOOGLE_CLIENT_ID},[setCookie(CID,key,CHALLENGE_SECONDS)]);
        }
        if (u.pathname!==BASE+'/login') return reply(405,{error:'METHOD'});
        const challenge=cookie(req,CID);
        if (!challenge || typeof data.credential!=='string' || data.credential.length>7600 || data.remember!==true) return reply(401,{error:'SIGN_IN'});
        const key=await digest(challenge);
        const pending=await db.prepare('SELECT nonce FROM challenges WHERE digest=? AND expires>?').bind(key,s).first();
        if (!pending) return reply(401,{error:'SIGN_IN'});
        let identity;
        try {identity=await verify(data.credential,env.GOOGLE_CLIENT_ID);} catch {return reply(401,{error:'SIGN_IN'});}
        if (identity.nonce!==pending.nonce || identity.email_verified!==true || identity.hd!==env.PILOT_HOSTED_DOMAIN || identity.email!==env.PILOT_EMAIL || !/^[0-9]{1,30}$/.test(identity.sub||'')) return reply(403,{error:'NOT_ALLOWED'});
        const consumed=await db.prepare('DELETE FROM challenges WHERE digest=? AND expires>?').bind(key,s).run();
        if (consumed.meta.changes!==1) return reply(401,{error:'SIGN_IN'});
        // Pin the stable Google account ID only after verifying the pre-approved Workspace address.
        await db.prepare('INSERT OR IGNORE INTO pilot_identities VALUES (?,?)').bind(env.PILOT_EMAIL,identity.sub).run();
        const bound=await db.prepare('SELECT subject FROM pilot_identities WHERE email=?').bind(env.PILOT_EMAIL).first();
        if (bound?.subject!==identity.sub) return reply(403,{error:'NOT_ALLOWED'});
        const prior=cookie(req,SID);
        if (prior) await db.prepare('DELETE FROM sessions WHERE digest=?').bind(await digest(prior)).run();
        const session=random(), expires=s+THIRTY_DAYS;
        await db.prepare('INSERT INTO sessions VALUES (?,?,?)').bind(await digest(session),identity.sub,expires).run();
        return reply(200,{authenticated:true,expires},[setCookie(SID,session,THIRTY_DAYS),setCookie(CID,'',0)]);
      } catch {return reply(503,{error:'UNAVAILABLE'});}
    },
    async scheduled(_event,env) {
      const s=now(),db=env.MEMBER_SESSIONS;
      if(db) await db.batch([db.prepare('DELETE FROM challenges WHERE expires<=?').bind(s),db.prepare('DELETE FROM sessions WHERE expires<=?').bind(s),db.prepare('DELETE FROM request_limits WHERE expires<=?').bind(s),...(env.TV_PAIRING_SCHEMA==='1'?tvCleanup(db,s):[])]);
    }
  };
}
export default worker();
