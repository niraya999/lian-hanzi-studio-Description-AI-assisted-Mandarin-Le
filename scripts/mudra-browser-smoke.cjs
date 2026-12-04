const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MUDRA_CHROMIUM || undefined, args: ['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const pageErrors = [];
  const base = process.env.MUDRA_TEST_URL || 'http://127.0.0.1:8765/mudra/';
  async function localDependencies(page){
    if(!process.env.MUDRA_THREE_DIR)return;
    await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',route=>route.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(route.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  }
  try {
    const desktop = await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true});
    desktop.on('pageerror', e => pageErrors.push(String(e)));
    await localDependencies(desktop);
    await desktop.goto(base,{waitUntil:'networkidle'});
    await desktop.getByRole('button',{name:'Open 3D Studio'}).click();
    await desktop.locator('#scene canvas').waitFor({timeout:45000});
    assert.equal(await desktop.locator('#sceneError').isVisible(),false,'WebGL renderer initializes');
    await desktop.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:60000});
    assert.deepEqual(await desktop.evaluate(()=>window.__mudraTest.rigSummary()),{hands:2,bones:32,fingers:10,skinnedMeshes:2},'two anatomical hands and all finger joints load');
    const indexJointBefore=await desktop.evaluate(()=>window.__mudraTest.jointRotation('right','index',0));
    const canvas=desktop.locator('#scene canvas');
    const [view,editor]=await Promise.all([canvas.boundingBox(),desktop.locator('.studio-editor').boundingBox()]);
    assert.ok(view.x+view.width<editor.x && Math.abs(view.y-editor.y)<4,'preview and editor are side by side');
    await desktop.locator('#handSelect').selectOption('right');
    await desktop.locator('#fingerSelect').selectOption('index');
    await desktop.locator('[data-control="spread"]').evaluate(el=>{el.value='18';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    assert.ok(await canvas.isVisible(),'preview remains visible as finger slider moves');
    const indexJointAfter=await desktop.evaluate(()=>window.__mudraTest.jointRotation('right','index',0));
    assert.notDeepEqual(indexJointAfter,indexJointBefore,'anatomical finger joint responds to spread control');
    await desktop.locator('#savePose').click();
    const before=await desktop.evaluate(()=>window.__mudraTest.exportShape());
    const jsonDownload=desktop.waitForEvent('download');
    await desktop.locator('#exportJson').click();
    const jsonFile=await (await jsonDownload).path();
    const downloaded=JSON.parse(fs.readFileSync(jsonFile,'utf8'));
    assert.equal(downloaded.rightHand.fingers.index.spread,18,'JSON export contains current pose');
    await desktop.locator('#importJson').setInputFiles({name:'round-trip.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(downloaded))});
    await desktop.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('Pose imported'));
    const after=await desktop.evaluate(()=>window.__mudraTest.exportShape());
    assert.deepEqual(after.rightHand,before.rightHand,'JSON import restores right hand transforms');
    const glbDownload=desktop.waitForEvent('download');
    await desktop.locator('#exportGlb').click();
    const glbFile=await (await glbDownload).path();
    const glb=fs.readFileSync(glbFile);
    assert.equal(glb.toString('ascii',0,4),'glTF','GLB export has binary glTF header');
    await desktop.locator('#importGlb').setInputFiles({name:'master.glb',mimeType:'model/gltf-binary',buffer:glb});
    await desktop.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('Loaded GLTF/GLB'));
    await desktop.locator('.view-tools summary').click();
    await desktop.locator('[data-view="top"]').click();
    await desktop.locator('#toggleSkeleton').click();
    await desktop.screenshot({path:'/tmp/mudra-desktop.png',fullPage:true});

    const mobile=await browser.newPage({...devices['Pixel 7'],acceptDownloads:true});
    mobile.on('pageerror',e=>pageErrors.push(String(e)));
    await localDependencies(mobile);
    await mobile.goto(base+'#viewer',{waitUntil:'networkidle'});
    await mobile.waitForFunction(()=>location.hash==='#studio' && document.querySelector('#studio').classList.contains('active'), null, {timeout:15000});
    await mobile.locator('#scene canvas').waitFor({timeout:45000});
    await mobile.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:60000});
    const mobileBefore=await mobile.evaluate(()=>window.__mudraTest.jointRotation('left','thumb',0));
    await mobile.evaluate(()=>window.scrollTo(0,document.querySelector('[data-control="flex0"]').getBoundingClientRect().top+window.scrollY-innerHeight*.72));
    const [mv,slider]=await Promise.all([mobile.locator('#scene canvas').boundingBox(),mobile.locator('[data-control="flex0"]').boundingBox()]);
    assert.ok(mv.y>=58 && mv.y+mv.height<slider.y,'phone preview stays visible above the active slider');
    assert.ok(slider.y+slider.height<(await mobile.evaluate(()=>innerHeight)),'preview and slider fit in the phone viewport');
    await mobile.touchscreen.tap(slider.x+slider.width*.62,slider.y+slider.height/2);
    assert.notDeepEqual(await mobile.evaluate(()=>window.__mudraTest.jointRotation('left','thumb',0)),mobileBefore,'touch editing changes the displayed anatomical joint');
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'no horizontal page overflow');
    await mobile.screenshot({path:'/tmp/mudra-mobile.png',fullPage:true});
    assert.deepEqual(pageErrors,[],'no uncaught browser errors');
    console.log('Mudra browser smoke passed: WebGL, Studio, camera, local save, JSON round-trip, GLB export/load, desktop and Pixel 7 viewport.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
