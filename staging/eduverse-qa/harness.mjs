import {Miniflare} from 'miniflare';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {verifyUi} from './overlay.mjs';

const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,'../..');
export const candidate='9d9cede65ab6722f9709d63a0494a098323bb835';
export const testCookie='a'.repeat(64);
const show=p=>execFileSync('git',['show',candidate+':'+p],{cwd:root,maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
const cache=new Map(),types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',svg:'image/svg+xml'};
// Permit binary/data assets only when explicitly listed by the pinned public SW.
const appList=show('sw.js').toString('utf8').match(/const APP_URLS=\[([\s\S]*?)\];/)?.[1];
if(!appList)throw Error('SW_PUBLIC_LIST');
const publicPaths=new Set([...appList.matchAll(/'([^']+)'/g)].map(m=>new URL(m[1],'http://localhost/').pathname));
Object.assign(types,{json:'application/json',webp:'image/webp',png:'image/png',jpg:'image/jpeg',
  jpeg:'image/jpeg',txt:'text/plain',tsv:'text/tab-separated-values',webmanifest:'application/manifest+json',woff2:'font/woff2'});
const owner='martin@installindonesia.org';
export async function startHarness(){
  let mf,origin;const observations=[],publicFailures=[];
  const server=createServer(async(req,res)=>{
    try{
      const u=new URL(req.url,origin);
      if(u.origin!==origin)throw Error('origin');
      if(u.pathname.startsWith('/api/')||u.pathname==='/eduverse'||u.pathname.startsWith('/eduverse/')){
        if(u.pathname.startsWith('/api/')&&!['/api/member-session','/api/eduverse-d1/teacher'].includes(u.pathname)){
          res.writeHead(404).end();return;
        }
        const chunks=[];for await(const chunk of req)chunks.push(chunk);
        const response=await mf.dispatchFetch(u.href,{method:req.method,headers:req.headers,
          ...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
        observations.push({path:u.pathname,status:response.status,hasCookie:!!req.headers.cookie,
          sameOrigin:req.headers.origin===origin});
        res.writeHead(response.status,Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));return;
      }
      if(req.method!=='GET'){res.writeHead(405).end();return;}
      if(u.pathname==='/living-book-engine/book-manifest.json'){
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({bookId:'qa-sample',title:{en:'Synthetic sample'},chapters:[
          {chapterId:'qa-chapter',title:{en:'Synthetic chapter'},pages:[
            {pageId:'qa-page',illustration:'dusk-path',text:{en:'Synthetic text',id:'Teks sintetis','zh-Hant':'測試'}}]}]}));return;
      }
      let p=u.pathname==='/'?'index.html':u.pathname.endsWith('/')?u.pathname.slice(1)+'index.html':u.pathname.slice(1);
      if(!/^[A-Za-z0-9_./-]+\.[A-Za-z0-9]+$/.test(p)||p.split('/').includes('..')||
        (!publicPaths.has(u.pathname)&&!/\.(?:html|js|mjs|css|svg)$/.test(p))){
        res.writeHead(404).end();return;
      }
      // Serve only tracked candidate UI files, never arbitrary local files or data exports.
      if(!cache.has(p)){try{cache.set(p,show(p));}catch{cache.set(p,null);}}
      const bytes=cache.get(p);if(!bytes){if(publicPaths.has(u.pathname))publicFailures.push(u.pathname);res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':types[p.split('.').at(-1)]||'application/octet-stream',
        'Cache-Control':publicPaths.has(u.pathname)?'public, max-age=60':'no-store'});res.end(bytes);
    }catch{res.writeHead(500).end();}
  });
  await new Promise((ok,err)=>server.once('error',err).listen(0,'127.0.0.1',ok));
  origin='http://localhost:'+server.address().port;
  try{
    const ui=verifyUi(Object.fromEntries(['index.html','app.mjs','dashboard.css'].map(p=>[p,show('eduverse/'+p)])));
    mf=new Miniflare({workers:[
      {name:'qa',modules:true,scriptPath:resolve(here,'local-entry.mjs'),modulesRoot:root,
        bindings:{STAGING_ONLY:'1',QA_LOCAL_TEST:'1',MEMBER_ORIGIN:origin,PILOT_EMAIL:owner,QA_UI:JSON.stringify(ui)},
        d1Databases:{EDUVERSE_DB:'local-eduverse'},serviceBindings:{MEMBER_WORKER:'member'}},
      {name:'member',modules:true,script:readFileSync(resolve(root,'member-session/worker.bundle.txt'),'utf8'),
        bindings:{MEMBER_ORIGIN:origin,PILOT_ENABLED:'1',PILOT_EMAIL:owner,
          PILOT_HOSTED_DOMAIN:'installindonesia.org',GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',
          LIMIT_SALT:'local-fixture-only'},d1Databases:{MEMBER_SESSIONS:'local-member'}}
    ]});
    const db=await mf.getD1Database('EDUVERSE_DB','qa');
    // D1 exec accepts one statement per line. Batch prepared statements keeps
    // the checked-in multi-line schema reproducible without a remote database.
    const sql=readFileSync(resolve(here,'001-synthetic.sql'),'utf8').replace(/^--.*$/gm,'');
    const statements=sql.split(';').map(x=>x.trim()).filter(Boolean);
    await db.batch(statements.map(s=>db.prepare(s)));
    const sessions=await mf.getD1Database('MEMBER_SESSIONS','member');
    for(const p of ['0001_member_sessions.sql','0002_pilot_identity.sql'])
      for(const s of readFileSync(resolve(root,'member-session/migrations',p),'utf8').split(';').map(x=>x.trim()).filter(Boolean))
        await sessions.prepare(s).run();
    const digest=createHash('sha256').update(testCookie).digest('hex');
    await sessions.prepare('INSERT INTO pilot_identities(email,subject) VALUES(?,?)').bind(owner,'1234567890').run();
    await sessions.prepare('INSERT INTO sessions(digest,subject,expires) VALUES(?,?,?)')
      .bind(digest,'1234567890',Math.floor(Date.now()/1000)+3600).run();
    return {origin,db,observations,publicFailures,close:async()=>{await mf.dispose();await new Promise(ok=>server.close(ok));}};
  }catch(e){await mf?.dispose();server.close();throw e;}
}
