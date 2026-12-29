import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {execFileSync} from 'node:child_process';
import {entrySource,readinessRevision,guardRuntimeWrapper,pins} from './lhs-eduverse-staging.mjs';
const readyRevision=readinessRevision('12345678-1234-4234-8234-123456789abc');

// All HTTP traffic stays on loopback. The session and both databases are synthetic.
const show=p=>execFileSync('git',['show',pins.candidate+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
const moduleUrl=b=>'data:text/javascript;base64,'+Buffer.from(b).toString('base64');
const member=(await import(moduleUrl(show('member-session/worker.bundle.txt')))).default;
const dashboard=moduleUrl(show('member-session/eduverse-dashboard-worker.mjs'));
const wrapper=guardRuntimeWrapper(show('staging/eduverse-qa/worker.mjs'))
  .replace("import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';",'import dashboard from '+JSON.stringify(dashboard)+';');
const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
const owner='martin@installindonesia.org', cookie='a'.repeat(64);
const digest=s=>createHash('sha256').update(s).digest('hex');
function d1(sql){
  return {prepare(query){
    const stmt=sql.prepare(query);
    const bind=(...args)=>({first:async()=>stmt.get(...args),all:async()=>({results:stmt.all(...args)})});
    return {...bind(),bind};
  }};
}
async function harness(){
  const sessions=new DatabaseSync(':memory:'),data=new DatabaseSync(':memory:');
  for(const p of ['member-session/migrations/0001_member_sessions.sql','member-session/migrations/0002_pilot_identity.sql'])
    sessions.exec(show(p).toString());
  sessions.prepare('INSERT INTO pilot_identities VALUES(?,?)').run(owner,'1234567890');
  sessions.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(cookie),'1234567890',Math.floor(Date.now()/1000)+3600);
  data.exec(show('staging/eduverse-qa/001-synthetic.sql').toString());
  const env={STAGING_ONLY:'1',MEMBER_ORIGIN:origin,PILOT_ENABLED:'1',PILOT_EMAIL:owner,
    PILOT_HOSTED_DOMAIN:'installindonesia.org',GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',
    MEMBER_SESSIONS:d1(sessions),EDUVERSE_DB:d1(data)};
  const legacy=moduleUrl(`import member from ${JSON.stringify(moduleUrl(show('member-session/worker.bundle.txt')))};
    export default {async fetch(req,env){
      const path=new URL(req.url).pathname;
      if(path==='/api/member-session')return member.fetch(req,env);
      if(path==='/'||path==='/health'||path==='/sw.js')return new Response('unchanged '+path);
      return new Response(null,{status:404});
    }};`);
  const ui=moduleUrl('export default '+JSON.stringify({'index.html':'Synthetic dashboard','app.mjs':'export {}','dashboard.css':'body{}'})+';');
  const entry=entrySource(readyRevision)
    .replace("'./stage-s1-entry.js'",JSON.stringify(legacy))
    .replace("'./qa-eduverse.js'",JSON.stringify(moduleUrl(wrapper)))
    .replace("'./qa-ui.js'",JSON.stringify(ui));
  const app=(await import(moduleUrl(entry))).default;
  const server=createServer(async(req,res)=>{
    try{
      const chunks=[];for await(const c of req)chunks.push(c);
      const response=await app.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,
        ...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})}),env,{});
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
    }catch{res.writeHead(500).end();}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  return {url,sessions,env,close:async()=>{await new Promise(r=>server.close(r));sessions.close();data.close();}};
}
test('real member Worker contract and anonymous dashboard gate over local HTTP',async()=>{
  const f=await harness();try{
    const headers={Origin:origin,'Content-Type':'application/json',Cookie:'__Host-lhs-member='+cookie};
    const status=await fetch(f.url+'/api/member-session',{method:'POST',headers,body:'{}'});
    const identity=await status.json();assert.equal(identity.authenticated,true);
    assert.equal(Object.hasOwn(identity,'email'),false);
    for(const path of ['/eduverse/','/eduverse/app.mjs','/eduverse/dashboard.css']){
      const anon=await fetch(f.url+path,{redirect:'manual'});assert.ok([401,403,404].includes(anon.status));
      assert.equal(anon.headers.has('X-LHS-QA-Revision'),false);
    }
    const probe=await fetch(f.url+'/eduverse/?__lhs_ready=12345678-1234-1234-1234-123456789abc',{redirect:'manual'});
    assert.equal(probe.status,401);assert.equal(probe.headers.get('X-LHS-QA-Revision'),readyRevision);
    assert.match(probe.headers.get('Cache-Control'),/no-store/);
    const invalid=await fetch(f.url+'/eduverse/?__lhs_ready=invalid');
    assert.equal(invalid.status,401);assert.equal(invalid.headers.has('X-LHS-QA-Revision'),false);
    for(const path of ['/','/health','/sw.js']){
      const publicControl=await fetch(f.url+path);assert.equal(publicControl.status,200);
      assert.equal(await publicControl.text(),'unchanged '+path);
      assert.equal(publicControl.headers.has('X-LHS-QA-Revision'),false);
    }
    const authorized=await fetch(f.url+'/eduverse/',{headers,redirect:'manual'});
    assert.equal(authorized.status,200);
    const list=await fetch(f.url+'/api/eduverse-d1/teacher',{method:'POST',headers,body:JSON.stringify({op:'list'})});
    assert.equal(list.status,200);assert.equal((await list.json()).students.length,2);
    for(const value of ['', '__Host-lhs-member='+cookie+'; __Host-lhs-member='+cookie,
      '__Host-lhs-member='+'b'.repeat(64)]){
      const denied=await fetch(f.url+'/eduverse/',{headers:{...headers,Cookie:value}});
      assert.equal(denied.status,401);
    }
    assert.equal((await fetch(f.url+'/eduverse/',{headers:{...headers,Origin:'https://other.invalid'}})).status,403);
    f.sessions.prepare('UPDATE sessions SET expires=?').run(1);
    assert.equal((await fetch(f.url+'/eduverse/',{headers})).status,401);
    f.sessions.prepare('UPDATE sessions SET expires=?').run(Math.floor(Date.now()/1000)+3600);
    f.sessions.prepare('UPDATE pilot_identities SET email=?').run('other@example.invalid');
    assert.equal((await fetch(f.url+'/eduverse/',{headers})).status,401);
  }finally{await f.close();}
});
