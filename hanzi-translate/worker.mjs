const ORIGIN='https://lhs.installindonesia.org';
const PATH='/api/hanzi-translate';
const languages=new Set(['zh','id','en']);
const response=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
async function member(request,env){
 const vals=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-lhs-member='));
 if(vals.length!==1||!/^__Host-lhs-member=[a-f0-9]{64}$/.test(vals[0])||!env.LHS_SESSION)return false;
 const check=await env.LHS_SESSION.fetch(new Request(ORIGIN+'/api/member-session',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Cookie:vals[0]},body:'{}'}));
 if(!check.ok)return false;
 const data=await check.json();
 return data.authenticated===true&&Number.isSafeInteger(data.expires)&&data.expires>Date.now()/1000;
}
async function body(request){
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||'')||!request.body)return null;
 const reader=request.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let total=0,t='';
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>8192){await reader.cancel();return null;}t+=dec.decode(value,{stream:true});}return JSON.parse(t+dec.decode());}catch{return null;}
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.origin!==ORIGIN||url.pathname!==PATH||request.method!=='POST')return response(404,{error:'NOT_FOUND'});
 if(request.headers.get('Origin')!==ORIGIN)return response(403,{error:'ORIGIN_REQUIRED'});
 try{if(!await member(request,env))return response(401,{error:'MEMBER_SESSION_REQUIRED'});}catch{return response(503,{error:'SESSION_UNAVAILABLE'});}
 const input=await body(request);
 if(!input||Object.keys(input).sort().join(',')!=='source,target,text'||!languages.has(input.source)||!languages.has(input.target)||input.source===input.target||typeof input.text!=='string'||!input.text.trim()||Array.from(input.text).length>1000)return response(400,{error:'INVALID_INPUT'});
 if(!env.AI)return response(503,{error:'TRANSLATOR_NOT_CONFIGURED'});
 try{
  const r=await env.AI.run('@cf/meta/m2m100-1.2b',{text:input.text.trim(),source_lang:input.source,target_lang:input.target});
  if(typeof r?.translated_text!=='string'||!r.translated_text.trim())return response(502,{error:'EMPTY_TRANSLATION'});
  return response(200,{translation:r.translated_text,source:input.source,target:input.target,provider:'Cloudflare Workers AI'});
 }catch{return response(503,{error:'TRANSLATION_UNAVAILABLE_OR_FREE_QUOTA_EXHAUSTED'});}
}};
