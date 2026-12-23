const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const tvRemote=require('node:fs').readFileSync('android-tv/assets/remote.js','utf8');
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
  let enabled=false, valid=false, driveProbes=0, authChecks=0, unified=false, linked=false, oauthStarts=0, tokenRequests=0;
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
    if(pathname.endsWith('/oauth/start')){assert.equal(unified,true);oauthStarts++;assert.equal(typeof route.request().postDataJSON().remember,'boolean');return json({url:'https://accounts.google.com/o/oauth2/v2/auth?fixture=1'});}
    if(pathname.endsWith('/drive-token')){
      tokenRequests++;assert.ok(unified&&valid&&linked);return json({accessToken:'synthetic-managed-drive-access',expires:Date.now()+3600000});
    }
    if(pathname.endsWith('/logout')){valid=false;linked=false;}
    return json({ready:enabled,authenticated:valid,expires:valid?Math.floor(Date.now()/1000)+2592000:null,...(unified?{unifiedDrive:true,driveLinked:valid&&linked}:{})});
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
  // Remembered member session should not show a separate Drive banner. The
  // existing Drive OAuth button is an icon in the header, independent of SSO.
  const driveIcon=page.locator('#studioAutoHeader > #lhsDriveEntry #lhsDriveSignIn');
  await driveIcon.waitFor({state:'visible'});
  const headerBounds=await page.locator('#studioAutoHeader').boundingBox(),iconBounds=await driveIcon.boundingBox(),logoBounds=await page.locator('#studioLogo').boundingBox();
  assert.ok(iconBounds.width<=46 && iconBounds.height<=46,'Compact Google icon');
  assert.ok(Math.abs((iconBounds.y+iconBounds.height/2)-(logoBounds.y+logoBounds.height/2))<3,'Google icon aligns with LHS logo');
  assert.ok(iconBounds.x+iconBounds.width<=headerBounds.x+headerBounds.width,'Icon stays inside mobile header');
  assert.equal(await page.locator('body > #lhsDriveEntry').count(),0);
  await page.waitForFunction(()=>typeof window.google?.accounts?.oauth2?.initTokenClient==='function');
  await driveIcon.click();
  await page.waitForFunction(()=>window.testDriveRequested===true);
  assert.equal(driveProbes,0,'No Drive access until OAuth callback');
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
  await page.locator('#lhsTvCatalog #music').waitFor();
  assert.equal(await page.locator('#lhsTvCatalog').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(244, 231, 206)');
  assert.equal(await page.locator('#lhsDriveSignIn').isVisible(),false);
  assert.ok(await page.locator('#guestAlbum option').count()>10);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>!!document.activeElement.closest('#music')),true,'Down enters public Music controls');
  await nav.getByRole('button',{name:'Deity Library'}).focus();
  await page.keyboard.press('Enter');
  await page.locator('#lhsTvCatalog #publicDeityGrid').waitFor();
  assert.ok(await page.locator('#publicDeityGrid button').count()>20);
  assert.equal(await page.locator('#publicDeityGrid button').count(), await page.locator('#publicDeityGrid .tv-deity-seal').count());
  const contrast=async (heading)=>page.locator(heading).evaluate(el=>{
    const color=x=>x.match(/[\d.]+/g).slice(0,3).map(v=>Number(v)/255);
    const lum=x=>color(x).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const fg=lum(getComputedStyle(el).color), bg=lum(getComputedStyle(el.closest('#lhsTvCatalog')).backgroundColor);
    return (Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05);
  });
  assert.ok(await contrast('#inkDeityTitle')>=4.5,'Deity title readable against TV catalog');
  await page.getByRole('button',{name:'Green Tara',exact:true}).click();
  assert.equal(await page.locator('#publicDeityDetail').isVisible(),true);
  assert.equal(await page.locator('#publicDeityTitle').textContent(),'Green Tara');
  assert.equal(await page.locator('#publicDeityOpenMember').isVisible(),false);
  await page.getByRole('button',{name:'Close Deity details'}).click();
  assert.equal(await page.locator('#bcs').isVisible(),false);
  await nav.getByRole('button',{name:'Home'}).focus();
  await page.keyboard.press('Enter');
  await page.locator('#hub:not([hidden])').waitFor();
  const featured=page.locator('#lhsTvHome');
  await featured.waitFor();
  assert.equal(await featured.locator('.tv-shelf-section h3').allTextContents().then(a=>a.join(',')),'Living Book,Music,Deity,Tools');
  assert.equal(await page.locator('#hub > .hub-app-grid').isVisible(),false);
  await nav.getByRole('button',{name:'Home'}).focus();
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(()=>document.activeElement.textContent),'Open Aftermath');
  await page.keyboard.press('Enter');
  await page.locator('#lhsTvCatalog #ink-preview-aftermath').waitFor();
  assert.equal(await page.locator('#livingBook').isVisible(),false);
  await home.click();
  await featured.getByRole('button',{name:/Second Chance/}).focus();
  await page.keyboard.press('Enter');
  await page.locator('#lhsTvCatalog #music').waitFor();
  assert.equal(await page.locator('#guestAlbum option:checked').textContent(),'Second Chance');
  assert.equal(await page.locator('#player').isVisible(),false);
  await nav.getByRole('button',{name:'Settings'}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#lhsDriveSignIn').isVisible(),false);
  assert.equal(await page.evaluate(()=>Boolean(window.testDriveRequested)),false);
  await page.locator('#settings summary').filter({hasText:'My Drive'}).click();
  assert.equal(await page.locator('#lhsDriveSignIn').isVisible(),true);
  assert.equal(await page.getByRole('button',{name:'My Deity Collection'}).isVisible(),false);
  assert.equal(await page.evaluate(()=>Boolean(window.testDriveRequested)),false);
  assert.equal(driveProbes,0,'TV public shelves never call Drive');
  await page.evaluate(()=>{location.hash='deity-library';});
  await page.locator('#lhsPublic #publicDeityGrid').waitFor();
  await page.evaluate(()=>{location.hash='member';});
  await page.locator('#lhsTvHome').waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.goto(root+'#member',{waitUntil:'domcontentloaded'});
  // Remove the TV query via a full page navigation, not a section change.
  await page.locator('html[data-lhs-view="member"]:not([data-lhs-tv-nav])').waitFor();
  assert.equal(await nav.evaluate(el=>getComputedStyle(el).position),'fixed');
  assert.equal(await nav.getByRole('link',{name:'Eduverse'}).count(),1);
  assert.equal(await page.locator('#lhsTvHome').count(),0);
  console.log('PASS: TV remote uses top menu and poster shelves; regular phone keeps its layout.');
  console.log('PASS: mobile public unchanged, opt-in, reopen member without Drive, logout and reload.');
  // One Google redirect on an Android-sized browser. The OAuth provider and
  // backend response are synthetic; no actual Google account or Drive data.
  await page.close();unified=true;enabled=true;valid=false;linked=false;
  await context.route('https://accounts.google.com/o/oauth2/v2/auth?fixture=1',route=>{
    valid=true;linked=true;return route.fulfill({status:302,headers:{location:root+'?driveAuth=ok#member'}});
  });
  page=await context.newPage();
  await page.goto(root+'#member',{waitUntil:'domcontentloaded'});
  await page.locator('#lhsRememberPanel').waitFor({state:'visible'});
  await page.locator('#lhsRememberDevice').click();
  assert.equal(await page.locator('#lhsWelcomeGoogle').isVisible(),true,'One visible Google button after remember opt-in');
  assert.equal(await page.locator('#lhsRememberGoogle button').count(),0);
  await page.locator('#lhsWelcomeGoogle').click();
  await page.waitForURL(/driveAuth=ok/);await page.locator('html[data-lhs-view="member"]').waitFor();
  await page.waitForFunction(()=>window.lhsDriveBroker?.connected?.()===true);
  assert.equal(oauthStarts,1);assert.equal(await page.locator('#lhsDriveSignIn').isVisible(),false);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('lhs.drive.session.v1')),null,'Managed bearer not persisted in sessionStorage');
  await page.close();page=await context.newPage();await page.goto(root+'#member',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.lhsDriveBroker?.connected?.()===true);
  assert.equal(oauthStarts,1,'reopen uses cookie + backend refresh, not new Google prompt');
  await page.evaluate(()=>window.lhsDriveBroker.restoreUnified(true));
  assert.ok(tokenRequests>=3);
  await page.locator('#lhsEndMemberSession').evaluate(el=>el.click());
  await page.locator('html[data-lhs-view="login"]').waitFor();assert.equal(await page.evaluate(()=>window.lhsDriveBroker.connected()),false);
  console.log('PASS: combined member+Drive login, remember toggle, reopen, force refresh and logout at mobile viewport.');

 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
