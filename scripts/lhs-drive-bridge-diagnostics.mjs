// Staging-only instrumentation. The caller first verifies the complete pinned
// module hash. Only fixed strings enter the protected Worker log.
const check=(ok,code)=>{if(!ok)throw Error(code);};
export function instrumentDriveBridge(source){
  const start='async function bridgeDriveSession(',end='\n}\n__name(bridgeDriveSession,';
  check(source.split(start).length===2&&source.split(end).length===2,'DIAGNOSTIC_CONTRACT');
  const a=source.indexOf(start),z=source.indexOf(end,a),bridge=source.slice(a,z);
  const denied='return reply(403, { error: "NOT_ALLOWED" });';
  const enrolled='return reply(403, { error: "MEMBER_NOT_ENROLLED" });';
  const counts={config:0,validation:0,email:0,about:0,subject:0};
  const log=category=>'console.warn("lhs-staging-drive-bridge:'+category+'");';
  const privateReply='expires: old.expires, email';
  check(bridge.split(privateReply).length===2,'DIAGNOSTIC_CONTRACT');
  const lines=bridge.replace(privateReply,'expires: old.expires').split('\n').map(line=>{
    if(line.includes(enrolled)){
      check(line.includes('bound?.subject !== info.sub'),'DIAGNOSTIC_CONTRACT');
      counts.subject++;
      return line.replace(enrolled,'{ '+log('SUBJECT')+' '+enrolled+' }');
    }
    if(!line.includes(denied))return line;
    if(line.includes('info.aud !== LHS_DRIVE_CLIENT')){
      check(line.includes('info.azp')&&line.includes('info.sub')&&line.includes('exp')&&line.includes('scopes'),'DIAGNOSTIC_CONTRACT');
      counts.validation++;
      const classify='if (info.aud !== LHS_DRIVE_CLIENT || info.azp !== LHS_DRIVE_CLIENT) '+log('CLIENT')+
        ' else if (!/^[0-9]{1,30}$/.test(info.sub || "")) '+log('SUBJECT_FORMAT')+
        ' else if (!Number.isSafeInteger(exp) || exp <= s + 30 || exp > s + 3700) '+log('EXPIRY')+
        ' else '+log('SCOPE');
      return line.replace(denied,'{ '+classify+' '+denied+' }');
    }
    if(line.includes('allowedEmail(env, about')){counts.about++;return line.replace(denied,'{ '+log('ACCOUNT')+' '+denied+' }');}
    if(line.includes('if (info.email &&')&&line.includes('info.email_verified')&&line.includes('allowedEmail')){
      counts.email++;return line.replace(denied,'{ '+log('ACCOUNT')+' '+denied+' }');
    }
    // The existing configuration gate precedes Google verification. Leave it
    // unchanged, so anonymous requests cannot emit diagnostic events.
    if(line.includes('env.PILOT_ENABLED')){counts.config++;return line;}
    throw Error('DIAGNOSTIC_CONTRACT');
  });
  check(Object.values(counts).every(n=>n===1),'DIAGNOSTIC_CONTRACT');
  return source.slice(0,a)+lines.join('\n')+source.slice(z);
}
