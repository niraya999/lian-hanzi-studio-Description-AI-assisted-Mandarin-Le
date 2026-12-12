const CAP=300, THIRTY_DAYS=2592000;
const CLAIM='__Host-lhs-tv-claim', PHONE='__Host-lhs-tv-phone';
export const TVSID='__Host-lhs-member-tv';
const DOWNLOAD_ASSET='/api/member-session/tv/internal/LHS-TV-Member-Pilot.apk';
const PENDING=/^[a-f0-9]{32}$/;
const CODE=/^\d{6}$/;
export const tvRoutes=new Set(['/tv/status','/tv/start','/tv/challenge','/tv/approve','/tv/claim','/tv/cancel','/tv/download']);
export const tvEnabled=env=>env.PILOT_ENABLED==='1'&&env.TV_PAIRING_SCHEMA==='1'&&env.TV_PAIRING_ENABLED==='1';
const sql=(db,q,...args)=>db.prepare(q).bind(...args);
export async function tvSession(db,d,email,now) {
  return sql(db,'SELECT tv_sessions.expires FROM tv_sessions JOIN pilot_identities ON tv_sessions.subject=pilot_identities.subject WHERE tv_sessions.digest=? AND pilot_identities.email=? AND tv_sessions.expires>?',d,email,now).first();
}
export const tvCleanup=(db,now)=>['tv_pairings','tv_phone_challenges','tv_sessions'].map(table=>sql(db,'DELETE FROM '+table+' WHERE expires<=?',now));
export function tvPairing({cookie,setCookie,reply,random,digest,verify}) {
  return async (route,req,data,env,db,now) => {
    if(!tvEnabled(env))return reply(404,{ready:false});
    const bail=()=>reply(401,{error:'PAIRING'});
    const claim=cookie(req,CLAIM);
    const cd=claim?await digest(claim):'';
    const id=typeof data.id==='string'&&PENDING.test(data.id)?data.id:'';
    if(route==='/tv/status'||route==='/tv/download'){
      const sid=cookie(req,TVSID);
      const current=sid&&await tvSession(db,await digest(sid),env.PILOT_EMAIL,now);
      if(route==='/tv/status')return reply(200,{ready:true,paired:!!current,download:!!(current&&env.TV_APK_ASSETS)});
      if(!current)return bail();
      if(!env.TV_APK_ASSETS)return reply(503,{error:'APK_NOT_READY'});
      const apk=await env.TV_APK_ASSETS.fetch(new Request(new URL(DOWNLOAD_ASSET,env.MEMBER_ORIGIN)));
      if(!apk.ok)return reply(503,{error:'APK_NOT_READY'});
      return new Response(apk.body,{headers:{'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="LHS-TV-Member-Pilot.apk"','Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
    }
    if(route==='/tv/start'||route==='/tv/challenge'||route==='/tv/approve'){
      const ip=req.headers.get('CF-Connecting-IP');
      if(!ip||!env.LIMIT_SALT)return reply(503,{error:'UNAVAILABLE'});
      const expires=Math.floor(now/60)*60+60;
      const bucket=await digest(env.LIMIT_SALT+'|tv|'+route+'|'+ip+'|'+expires);
      const hit=await sql(db,'INSERT INTO request_limits VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<6',bucket,expires).run();
      if(hit.meta.changes!==1)return reply(429,{error:'RETRY_LATER'});
    }
    if(route==='/tv/start'){
      // A new QR on this TV invalidates its previous, unclaimed pairing.
      if(cd)await sql(db,'DELETE FROM tv_pairings WHERE claim_digest=?',cd).run();
      const key=random(), publicId=random().slice(0,32);
      const value=crypto.getRandomValues(new Uint32Array(1))[0];
      const code=String(value%1000000).padStart(6,'0');
      await sql(db,'INSERT INTO tv_pairings VALUES (?,?,?,?,NULL)',publicId,await digest(key),code,now+CAP).run();
      return reply(200,{id:publicId,code,expires:now+CAP},[setCookie(CLAIM,key,CAP)]);
    }
    if(route==='/tv/cancel'){
      if(id&&cd)await sql(db,'DELETE FROM tv_pairings WHERE id=? AND claim_digest=?',id,cd).run();
      return reply(200,{cancelled:true},[setCookie(CLAIM,'',0)]);
    }
    if(!id)return bail();
    if(route==='/tv/challenge'){
      if(typeof data.code!=='string'||!CODE.test(data.code))return bail();
      const match=await sql(db,'SELECT expires FROM tv_pairings WHERE id=? AND code=? AND expires>? AND approved_subject IS NULL',id,data.code,now).first();
      if(!match)return bail();
      const prior=cookie(req,PHONE);
      if(prior)await sql(db,'DELETE FROM tv_phone_challenges WHERE digest=?',await digest(prior)).run();
      const key=random(),nonce=random(),ttl=Math.min(CAP,match.expires-now);
      await sql(db,'INSERT INTO tv_phone_challenges VALUES (?,?,?,?)',await digest(key),id,nonce,now+ttl).run();
      return reply(200,{nonce,clientId:env.GOOGLE_CLIENT_ID},[setCookie(PHONE,key,ttl)]);
    }
    if(route==='/tv/approve'){
      const phone=cookie(req,PHONE);
      if(data.confirm!==true||!phone||typeof data.credential!=='string'||data.credential.length>7600)return bail();
      const pd=await digest(phone);
      const pending=await sql(db,'SELECT nonce FROM tv_phone_challenges WHERE digest=? AND pairing_id=? AND expires>?',pd,id,now).first();
      if(!pending)return bail();
      let person;
      try{person=await verify(data.credential,env.GOOGLE_CLIENT_ID);}catch{return bail();}
      if(person.nonce!==pending.nonce||person.email_verified!==true||person.email!==env.PILOT_EMAIL||person.hd!==env.PILOT_HOSTED_DOMAIN||!/^\d{1,30}$/.test(person.sub||''))return reply(403,{error:'NOT_ALLOWED'});
      // Pin the same exact account as the existing Member Area login.
      await sql(db,'INSERT OR IGNORE INTO pilot_identities VALUES (?,?)',env.PILOT_EMAIL,person.sub).run();
      const bound=await sql(db,'SELECT subject FROM pilot_identities WHERE email=?',env.PILOT_EMAIL).first();
      if(bound?.subject!==person.sub)return reply(403,{error:'NOT_ALLOWED'});
      const used=await sql(db,'DELETE FROM tv_phone_challenges WHERE digest=? AND pairing_id=? AND expires>?',pd,id,now).run();
      if(used.meta.changes!==1)return bail();
      const saved=await sql(db,'UPDATE tv_pairings SET approved_subject=? WHERE id=? AND expires>? AND approved_subject IS NULL',person.sub,id,now).run();
      if(saved.meta.changes!==1)return bail();
      return reply(200,{approved:true},[setCookie(PHONE,'',0)]);
    }
    if(route==='/tv/claim'){
      if(!cd)return bail();
      const row=await sql(db,'SELECT approved_subject FROM tv_pairings WHERE id=? AND claim_digest=? AND expires>?',id,cd,now).first();
      if(!row)return bail();
      if(!row.approved_subject)return reply(202,{pending:true});
      const used=await sql(db,'DELETE FROM tv_pairings WHERE id=? AND claim_digest=? AND approved_subject=? AND expires>?',id,cd,row.approved_subject,now).run();
      if(used.meta.changes!==1)return bail();
      const prior=cookie(req,TVSID);
      if(prior)await sql(db,'DELETE FROM tv_sessions WHERE digest=?',await digest(prior)).run();
      const session=random(), expires=now+THIRTY_DAYS;
      await sql(db,'INSERT INTO tv_sessions VALUES (?,?,?)',await digest(session),row.approved_subject,expires).run();
      return reply(200,{authenticated:true,expires},[setCookie(TVSID,session,THIRTY_DAYS),setCookie(CLAIM,'',0)]);
    }
    return reply(404,{ready:false});
  };
}
