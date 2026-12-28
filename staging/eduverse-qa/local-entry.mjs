import {createStagingEduverse} from './worker.mjs';

// Local-only adapter for the repository's single-owner member-session bundle.
// The real bundle verifies the cookie against its separate synthetic session D1.
// The pinned staging Worker already returns the verified email itself.
const legacy={async fetch(req,env){
  const u=new URL(req.url);
  if(u.origin!==env.MEMBER_ORIGIN||u.pathname!=='/api/member-session'||req.method!=='POST')
    return new Response(null,{status:404});
  const response=await env.MEMBER_WORKER.fetch(req);
  if(!response.ok)return response;
  const data=await response.json();
  return Response.json({...data,email:data.authenticated===true?env.PILOT_EMAIL:null});
}};
export default {fetch(req,env,ctx){
  return createStagingEduverse(legacy,{allowLocalTest:true,ui:JSON.parse(env.QA_UI)}).fetch(req,env,ctx);
}};
