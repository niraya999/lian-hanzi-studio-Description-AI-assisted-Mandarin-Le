import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';

const productionOrigin='https://lhs.installindonesia.org';
const stagingOrigin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const owner='martin@installindonesia.org';
const teacher='/api/eduverse-d1/teacher';
const fail=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'private, no-store'}});
const syntheticId=id=>typeof id==='string'&&/^QA-SYNTH-[A-Z0-9]{1,16}$/.test(id);

// The legacy object is the existing staging Worker. No external request is made
// to the production origin used by the shared handler's internal contract.
export function createStagingEduverse(legacy,{allowLocalTest=false,ui={}}={}){
  return {async fetch(req,env,ctx){
    const url=new URL(req.url);
    const uiPaths={'/eduverse/':['index.html','text/html; charset=utf-8'],
      '/eduverse/app.mjs':['app.mjs','text/javascript; charset=utf-8'],
      '/eduverse/dashboard.css':['dashboard.css','text/css; charset=utf-8']};
    const isUi=Object.hasOwn(uiPaths,url.pathname);
    if(url.pathname!==teacher&&!isUi){
      if(url.pathname==='/eduverse'||url.pathname.startsWith('/eduverse/'))return fail(404,'NOT_FOUND');
      return legacy.fetch(req,env,ctx);
    }
    const local=allowLocalTest&&env.QA_LOCAL_TEST==='1'&&/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(env.MEMBER_ORIGIN||'');
    const origin=local?env.MEMBER_ORIGIN:stagingOrigin;
    if(env.STAGING_ONLY!=='1'||env.MEMBER_ORIGIN!==origin||url.origin!==origin||
      (isUi?(req.method!=='GET'||(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)||
        req.headers.get('Sec-Fetch-Site')==='cross-site'):
        (url.search||req.method!=='POST'||req.headers.get('Origin')!==origin)))return fail(403,'ORIGIN');
    const session=async input=>{
      if(input.url!==productionOrigin+'/api/member-session'||input.method!=='POST')return fail(403,'SESSION_ROUTE');
      const headers=new Headers({Origin:origin,'Content-Type':'application/json'});
      const cookie=input.headers.get('Cookie');if(cookie)headers.set('Cookie',cookie);
      return legacy.fetch(new Request(origin+'/api/member-session',{method:'POST',headers,body:'{}'}),env,ctx);
    };
    const headers=new Headers({Origin:productionOrigin,'Content-Type':'application/json'});
    const cookie=req.headers.get('Cookie');if(cookie)headers.set('Cookie',cookie);
    const state=await session(new Request(productionOrigin+'/api/member-session',{method:'POST',headers,body:'{}'}));
    if(!state.ok)return fail(401,'SIGN_IN');
    const identity=await state.json().catch(()=>null);
    if(identity?.authenticated!==true||identity.email!==owner||
      !Number.isSafeInteger(identity.expires)||identity.expires<=Date.now()/1000)return fail(401,'SIGN_IN');
    if(isUi){
      const [file,type]=uiPaths[url.pathname];
      if(typeof ui[file]!=='string')return fail(503,'QA_UI_UNAVAILABLE');
      return new Response(ui[file],{headers:{'Content-Type':type,'Cache-Control':'private, no-store',
        'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
    }
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return fail(400,'REQUEST');
    let data;try{
      const reader=req.body?.getReader();if(!reader)return fail(400,'REQUEST');
      const decoder=new TextDecoder();let size=0,body='';
      for(;;){const {value,done}=await reader.read();if(done)break;
        if((size+=value.byteLength)>8192){await reader.cancel();return fail(400,'REQUEST');}
        body+=decoder.decode(value,{stream:true});}
      data=JSON.parse(body+decoder.decode());
    }catch{return fail(400,'REQUEST');}
    if(!data||Array.isArray(data)||!['list','get','dashboard'].includes(data.op)||
      (data.op!=='list'&&!syntheticId(data.studentId)))return fail(403,'READ_ONLY');
    const db=env.EDUVERSE_DB;
    if(!db?.prepare)return fail(503,'QA_STORE_UNAVAILABLE');
    try{
      const marker=await db.prepare('SELECT identity FROM qa_store_identity WHERE singleton=1').first();
      if(marker?.identity!=='lhs-eduverse-qa-v1')return fail(503,'QA_STORE_IDENTITY');
      const roster=(await db.prepare('SELECT student_id FROM students LIMIT 11').all()).results||[];
      if(!roster.length||roster.length>10||!roster.every(r=>syntheticId(r.student_id))||
        (data.op!=='list'&&!roster.some(r=>r.student_id===data.studentId)))return fail(503,'QA_ROSTER');
      const readonly={prepare(sql){
        if(!/^\s*SELECT\b/i.test(sql))throw Error('READ_ONLY');
        const stmt=db.prepare(sql);
        return {bind(...args){const bound=stmt.bind(...args);return {first:()=>bound.first(),all:()=>bound.all()};}};
      }};
      const internal=new Request(productionOrigin+teacher,{method:'POST',headers,body:JSON.stringify(data)});
      return dashboard.fetch(internal,{EDUVERSE_DB:readonly,EDUVERSE_D1_PILOT:'1',
        EDUVERSE_D1_GENERAL:'1',EDUVERSE_D1_REAL:'1',LHS_SESSION:{fetch:session}});
    }catch{return fail(503,'QA_STORE_UNVERIFIED');}
  }};
}
