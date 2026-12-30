import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

// Synthetic local cookie/HTTP contract only. No Google or staging requests.
const script=readFileSync(new URL('../member-session-ui.js',import.meta.url));
const html=`<!doctype html><meta charset="utf-8">
<div id="lhsRememberPanel" hidden><button id="lhsRememberDevice"></button></div>
<button id="lhsWelcomeGoogle"></button><div id="lhsRememberGoogle"></div>
<button id="lhsEndMemberSession" hidden></button><p id="lhsWelcomeStatus"></p>
<p id="lhsMemberSessionStatus"></p><a id="openEduverse" href="/eduverse/">Open Eduverse</a>
<script>window.lhsDriveBroker={connected:()=>true,getAccessToken:async()=>({token:'synthetic-fixture-only'})};</script>
<script src="/member-session-ui.js"></script>`;
let mode='denied',denied=0,opened=0;
const server=createServer((req,res)=>{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  const valid=(req.headers.cookie||'').includes('fixture-member=verified');
  const json=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store',...headers});res.end(JSON.stringify(data));};
  if(p==='/member-session-ui.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(script);return;}
  if(p==='/api/member-session'&&req.method==='POST'){json(200,{ready:true,authenticated:valid,expires:valid?Math.floor(Date.now()/1000)+600:null});return;}
  if(p==='/api/member-session/drive-login'&&req.method==='POST'){
    if(mode==='denied'){denied++;json(403,{error:'NOT_ALLOWED',reason:'SCOPE'});return;}
    const headers=mode==='success'?{'Set-Cookie':'fixture-member=verified; HttpOnly; SameSite=Lax; Path=/'}:{};
    json(200,{authenticated:true,expires:Math.floor(Date.now()/1000)+600},headers);return;
  }
  if(p==='/eduverse/'){opened++;res.writeHead(valid?200:401,{'Content-Type':'text/html'});res.end(valid?'Verified fixture dashboard':'Denied');return;}
  if(p==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end(html);return;}
  res.writeHead(404).end();
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    for(const scenario of ['denied','cookie-blocked','success']){
      mode=scenario;const context=await browser.newContext({viewport});
      const page=await context.newPage();const before=opened;
      await page.goto(origin+'/?memberPilot=1#member');
      await page.locator('#openEduverse').click();
      if(scenario==='success'){
        await page.waitForURL(origin+'/eduverse/');
        assert.match(await page.textContent('body'),/Verified fixture dashboard/);
        assert.equal(opened,before+1);
        assert.ok((await context.cookies()).some(c=>c.name==='fixture-member'&&c.httpOnly));
      }else{
        await page.waitForFunction(()=>document.getElementById('lhsMemberSessionStatus').textContent.includes('could not be verified')||
          document.getElementById('lhsMemberSessionStatus').textContent.includes('read-only permission'));
        assert.equal(new URL(page.url()).pathname,'/');assert.equal(opened,before);
      }
      await context.close();
    }
  }
  assert.ok(denied>0);
  console.log('PASS: desktop/mobile real Chromium navigation, denied scope, missing cookie and verified HttpOnly session');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
