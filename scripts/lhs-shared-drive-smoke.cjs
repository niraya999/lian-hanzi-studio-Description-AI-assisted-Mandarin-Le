const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({executablePath: process.env.LHS_CHROMIUM_PATH || undefined, args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}, serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let oauthCalls=0, scopes=[], galleryReads=0, rejectDrive=false;
    await page.exposeFunction('countLhsOauth',scope=>{oauthCalls++; scopes.push(scope)});
    await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({
      contentType:'application/javascript',
      body:`window.google={accounts:{oauth2:{initTokenClient(config){
        return { requestAccessToken(){window.countLhsOauth(config.scope);setTimeout(()=>config.callback({access_token:'synthetic-drive-token',expires_in:3600,scope:config.scope}),30)} };
      },revoke(token,done){done()}}}};`
    }));
    await page.route('https://www.googleapis.com/drive/v3/**',async route=>{
      const url=new URL(route.request().url());
      const deity=url.searchParams.get('q')?.includes('16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1');
      if(deity) galleryReads++;
      if(deity&&rejectDrive)return route.fulfill({status:401});
      assert.equal(route.request().headers().authorization,'Bearer synthetic-drive-token');
      return route.fulfill({json:deity?{files:[{id:'test-deity',name:'Synthetic Deity',mimeType:'application/vnd.google-apps.folder'}]}:{files:[],user:{emailAddress:'synthetic@example.test'}}});
    });
    await page.goto(process.env.LHS_TEST_URL||'http://127.0.0.1:8766/',{waitUntil:'load'});
    await page.locator('#lhsDriveSignIn').waitFor();
    assert.equal(oauthCalls,0);
    await page.locator('#lhsDriveSignIn').click();
    await page.locator('#lhsDriveEntry').waitFor({state:'hidden'});
    assert.equal(oauthCalls,1);
    assert.deepEqual(scopes,['https://www.googleapis.com/auth/drive.readonly']);
    for(let i=0;i<2;i++){
      await page.evaluate(()=>window.showTab('hub'));
      await page.locator('nav [data-tab="bcs"]').click();
      await page.getByRole('button',{name:'Synthetic Deity'}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Connect / refresh Drive'}).count(),0);
    }
    assert.equal(oauthCalls,1);
    await page.reload({waitUntil:'load'});
    await page.getByRole('button',{name:'Synthetic Deity'}).waitFor();
    assert.equal(await page.locator('#lhsDriveEntry').isVisible(),false);
    assert.equal(oauthCalls,1);
    assert.ok(galleryReads>=3);
    rejectDrive=true;
    await page.evaluate(()=>{window.lhsBcsGallery.refresh()});
    await page.locator('#lhsDriveSignIn').waitFor();
    await page.getByRole('button',{name:'Go to LHS sign-in'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'lhsDriveSignIn');
    assert.equal(oauthCalls,1,'Expired session must not auto-open an OAuth popup');
    assert.deepEqual(errors,[]);
    console.log('PASS: one OAuth request; Deity reuses read-only session across switches and reload; revoked session returns to LHS sign-in.');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
