import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync, createReadStream} from 'node:fs';
import {resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {worker} from '../member-session/worker.mjs';
const {chromium}=process.env.PLAYWRIGHT_PATH ? await import(pathToFileURL(process.env.PLAYWRIGHT_PATH).href) : await import('playwright');
const sql=new DatabaseSync(':memory:');
for(const name of ['0001_member_sessions','0002_pilot_identity','0003_tv_pairing']) sql.exec(readFileSync(new URL('../member-session/migrations/'+name+'.sql',import.meta.url),'utf8'));
const db={prepare(query){return{bind(...args){return{
  async first(){return sql.prepare(query).get(...args)??null;},
  async run(){return{meta:{changes:sql.prepare(query).run(...args).changes}};}
};}};}};
const client='fixture.apps.googleusercontent.com', email='pilot@example.org';
const mock=worker(async (token,aud)=>{
  assert.equal(aud,client);
  return {email,hd:'example.org',email_verified:true,sub:'123456',nonce:token};
});
const mime={html:'text/html',css:'text/css',js:'text/javascript'};
const assets=new Set(['/tv-member/index.html','/tv-member/pair.js','/tv-member/pair.css','/tv-member/qrcode.js','/tv-member-entry.js']);
const server=createServer(async (req,out)=>{
  const origin='http://127.0.0.1:'+server.address().port,url=new URL(req.url,origin);
  if(url.pathname.startsWith('/api/member-session')){
    const data=[];for await(const c of req)data.push(c);
    const headers=new Headers({...req.headers,'cf-connecting-ip':'192.0.2.1'});
    const input=new Request(url,{method:req.method,headers,...(req.method==='POST'?{body:Buffer.concat(data)}:{})});
    const result=await mock.fetch(input,{MEMBER_ORIGIN:origin,MEMBER_SESSIONS:db,GOOGLE_CLIENT_ID:client,PILOT_EMAIL:email,
      PILOT_HOSTED_DOMAIN:'example.org',LIMIT_SALT:'local fixture',PILOT_ENABLED:'1',TV_PAIRING_SCHEMA:'1',TV_PAIRING_ENABLED:'1',
      TV_APK_ASSETS:{fetch:async ()=>new Response('fake APK for testing')}});
    for(const [k,v] of result.headers){if(k!=='set-cookie')out.setHeader(k,v);}
    const cookies=result.headers.getSetCookie();if(cookies.length)out.setHeader('set-cookie',cookies);
    out.writeHead(result.status);out.end(Buffer.from(await result.arrayBuffer()));return;
  }
  if(url.pathname==='/'){
    out.writeHead(200,{'content-type':'text/html'});
    out.end('<!doctype html><title>Settings fixture</title><a id="lhsTvPair" hidden></a><p id="lhsTvInstallStatus" hidden></p><a href="/api/member-session/tv/download" id="lhsTvInstall" download hidden>Install LHS TV</a><script defer src="/tv-member-entry.js"></script>');return;
  }
  const path=url.pathname==='/tv-member/'?'/tv-member/index.html':url.pathname;
  if(!assets.has(path)){out.writeHead(404);out.end();return;}
  out.writeHead(200,{'content-type':mime[path.split('.').at(-1)]});
  createReadStream(resolve('.'+path)).pipe(out);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
try{
  const tv=await browser.newContext({viewport:{width:1280,height:720}});
  const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await phone.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'text/javascript',body:
    'window.google={accounts:{id:{initialize(x){window._gis=x},renderButton(el){const b=document.createElement("button");b.textContent="Mock Google approve";b.onclick=()=>window._gis.callback({credential:window._gis.nonce});el.append(b)}}}}'}));
  const receiver=await tv.newPage(), approver=await phone.newPage();
  await receiver.goto(origin+'/tv-member/');
  const startResult=receiver.waitForResponse(r=>r.url().endsWith('/tv/start'));
  await receiver.getByRole('button',{name:/Show QR/}).click();
  const pair=await (await startResult).json();
  assert.match(pair.id,/^[a-f0-9]{32}$/);
  await receiver.locator('#qr[src^="data:image/"]').waitFor();
  await approver.goto(origin+'/tv-member/?pair='+pair.id);
  await approver.getByRole('textbox',{name:'TV pairing code'}).fill('42');
  await approver.getByRole('button',{name:/Continue/}).click();
  await approver.getByText('Enter all six digits').waitFor();
  await approver.getByRole('textbox',{name:'TV pairing code'}).fill(pair.code);
  await approver.getByRole('button',{name:/Continue/}).click();
  await approver.getByRole('button',{name:'Mock Google approve'}).click();
  await approver.getByText('TV approved.').waitFor();
  await receiver.waitForURL('**/?tvMember=1#member');
  const install=receiver.getByRole('link',{name:'Install LHS TV'});
  await install.waitFor();
  await install.click();
  await receiver.getByText('APK ready. Press the download icon again to save it.',{exact:true}).waitFor();
  assert.match(await install.getAttribute('href'),/^blob:/);
  const downloadEvent=receiver.waitForEvent('download');
  await install.click();
  const file=await downloadEvent;
  assert.equal(file.suggestedFilename(),'LHS-TV-Member-Pilot.apk');
  assert.equal(readFileSync(await file.path(),'utf8'),'fake APK for testing');
  assert.equal((await phone.request.get(origin+'/api/member-session/tv/download')).status(),401);
  await receiver.close();
  const reopened=await tv.newPage();
  await reopened.goto(origin+'/tv-member/?app=1');
  await reopened.waitForURL('**/?tvMember=1#member');
  await reopened.getByRole('link',{name:'Install LHS TV'}).waitFor();
  console.log('PASS QR shown → independent phone approval → same TV Settings → gated download → reopen');
}finally{await browser.close();server.close();}
