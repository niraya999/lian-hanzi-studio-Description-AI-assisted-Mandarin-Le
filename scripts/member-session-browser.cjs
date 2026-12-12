const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const tvRemote=require('node:fs').readFileSync('android-tv/assets/remote.js','utf8');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
  let enabled=false, valid=false, driveProbes=0, authChecks=0;
  await context.route('https://accounts.google.com/gsi/client',route=>route.fulfill({status:200,contentType:'application/javascript',body:`
   window.google={accounts:{id:{
    initialize(cfg){window.testMemberCallback=cfg.callback;},
    renderButton(el){const b=document.createElement('button');b.textContent='Mock Google';b.onclick=()=>window.testMemberCallback({credential:'fixture'});el.append(b);},
    disableAutoSelect(){}
   },oauth2:{initTokenClient(){return{requestAccessToken(){window.testDriveRequested=true;}};}}}};
  `}));
  await context.route('https://www.googleapis.com/drive/**',route=>{driveProbes++;return route.fulfill({json:{files:[]}})});
  await context.route(url=>url.pathname==='/api/member-session'||url.pathname.startsWith('/api/member-session/'),route=>{
    const {pathname}=new URL(route.request().url());
    assert.equal(route.request().method(),'POST');
    authChecks++;
    const json=o=>route.fulfill({json:o,headers:{'Cache-Control':'no-store'}});
    if(pathname.endsWith('/challenge')) return json({nonce:'fixture',clientId:'fixture'});
    if(pathname.endsWith('/login')){assert.equal(route.request().postDataJSON().remember,true);valid=true;}
    if(pathname.endsWith('/logout'))valid=false;
    return json({ready:enabled,authenticated:valid,expires:valid?Math.floor(Date.now()/1000)+2592000:null});
  });
  const root=process.env.MEMBER_SMOKE_ORIGIN||'http://127.0.0.1:8766/';
  let page=await context.newPage();
  await page.goto(root,{waitUntil:'domcontentloaded'});
  await page.locator('html[data-lhs-view="public"]').waitFor();
  assert.equal(authChecks,0);
  await page.goto(root+'?memberPilot=1#member',{waitUntil:'domcontentloaded'});
  await page.locator('html[data-lhs-view="login"]').waitFor();
  assert.equal(await page.locator('#lhsRememberPanel').isVisible(),false);
  enabled=true;
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#lhsRememberPanel').waitFor();
  const legacy=page.locator('#lhsWelcomeGoogle');
  const google=page.locator('#lhsRememberGoogle button');
  await legacy.waitFor({state:'visible'});
  assert.equal(await google.count(),0);
  // The GIS script is async. Wait for the test double just as a ready provider would be required.
  await page.waitForFunction(()=>typeof window.google?.accounts?.id?.renderButton==='function');
  await page.locator('#lhsRememberDevice').click();
  await google.waitFor({state:'visible'});
  assert.equal(await legacy.isVisible(),false,'Only one Google button in portrait');
  assert.equal(await page.locator('#lhsRememberGoogle').evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(196, 154, 105)','VoD frame surrounds the provider button');
  await page.setViewportSize({width:844,height:390});
  assert.equal(await legacy.isVisible(),false,'Only one Google button in landscape');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#lhsRememberDevice').click();
  await legacy.waitFor({state:'visible'});
  assert.equal(await google.count(),0);
  await page.locator('#lhsRememberDevice').click();
  await page.getByRole('button',{name:'Mock Google'}).click();
  await page.locator('html[data-lhs-view="member"]').waitFor();
  assert.equal(driveProbes,0);
  await page.close();
  page=await context.newPage();
  await page.goto(root+'#member',{waitUntil:'domcontentloaded'});
  await page.locator('html[data-lhs-view="member"]').waitFor();
  assert.equal(await page.evaluate(()=>Boolean(sessionStorage.getItem('lhs.drive.session.v1'))),false);
  assert.equal(driveProbes,0);
  await page.locator('#lhsEndMemberSession').evaluate(el=>el.click());
  await page.locator('html[data-lhs-view="login"]').waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('html[data-lhs-view="login"]').waitFor();
  assert.equal(await page.locator('#lhsRememberPanel').isVisible(),false);
  // A valid TV session must restore even when WebView lacks AbortSignal.timeout.
  await page.close();
  await context.addInitScript(()=>{delete AbortSignal.timeout;});
  valid=true;
  page=await context.newPage();
  await page.goto(root+'?tvMember=1#member',{waitUntil:'domcontentloaded'});
  assert.equal(await page.evaluate(()=>typeof AbortSignal.timeout),'undefined');
  await page.locator('html[data-lhs-view="member"]').waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('html[data-lhs-view="member"]').waitFor();
  await page.locator('#lhsEndMemberSession').evaluate(el=>el.click());
  await page.locator('html[data-lhs-view="login"]').waitFor();
  console.log('PASS: TV session restores and signs out on legacy WebView.');
  await page.close();
  valid=true;
  page=await context.newPage();
  await page.setViewportSize({width:1280,height:720});
  const navJs=page.waitForResponse(r=>r.url().includes('/tv-member/workspace-nav.js'));
  await page.goto(root+'?tvMember=1&fixture=tv-layout#member',{waitUntil:'domcontentloaded'});
  assert.equal((await navJs).status(),200,'TV navigation script served');
  await page.locator('#studioTabs').waitFor({state:'visible'});
  assert.equal(await page.locator('html').getAttribute('data-lhs-view'),'member');
  assert.equal(await page.locator('html').getAttribute('data-lhs-tv-nav'),'1');
  await page.addScriptTag({content:tvRemote});
  const nav=page.locator('#studioTabs');
  assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),'sticky');
  assert.ok((await nav.boundingBox()).y<130,'TV nav is near the top');
  assert.equal(await nav.getByRole('link',{name:'Eduverse'}).count(),0);
  const home=nav.getByRole('button',{name:'Home'});
  await home.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Living Book');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Music');
  await page.keyboard.press('Enter');
  await page.locator('#player:not([hidden])').waitFor();
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>!!document.activeElement.closest('#player')),true,'Down enters Music controls');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('aria-label')),'Music');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.locator('#hub:not([hidden])').waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.goto(root+'#member',{waitUntil:'domcontentloaded'});
  // Remove the TV query via a full page navigation, not a section change.
  await page.locator('html[data-lhs-view="member"]:not([data-lhs-tv-nav])').waitFor();
  assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),'fixed');
  assert.equal(await nav.getByRole('link',{name:'Eduverse'}).count(),1);
  console.log('PASS: TV remote uses top menu; regular phone keeps bottom navigation.');
  console.log('PASS: mobile public unchanged, opt-in, reopen member without Drive, logout and reload.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
