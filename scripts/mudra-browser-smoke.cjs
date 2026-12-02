const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--enable-webgl','--use-gl=angle','--use-angle=swiftshader'] });
  const pageErrors = [];
  const base = 'http://127.0.0.1:8765/mudra/';
  try {
    const desktop = await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true});
    desktop.on('pageerror', e => pageErrors.push(String(e)));
    await desktop.goto(base,{waitUntil:'networkidle'});
    await desktop.getByRole('button',{name:'Mudra Viewer'}).click();
    await desktop.locator('#scene canvas').waitFor({timeout:45000});
    assert.equal(await desktop.locator('#sceneError').isVisible(),false,'WebGL renderer initializes');
    await desktop.getByRole('button',{name:'Mudra Studio'}).click();
    await desktop.locator('#handSelect').selectOption('right');
    await desktop.locator('#fingerSelect').selectOption('index');
    await desktop.locator('[data-control="spread"]').evaluate(el=>{el.value='18';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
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
    await desktop.getByRole('button',{name:'Mudra Viewer'}).click();
    await desktop.locator('[data-view="top"]').click();
    await desktop.locator('#toggleSkeleton').click();
    await desktop.screenshot({path:'/tmp/mudra-desktop.png',fullPage:true});

    const mobile=await browser.newPage({...devices['Pixel 7'],acceptDownloads:true});
    mobile.on('pageerror',e=>pageErrors.push(String(e)));
    await mobile.goto(base,{waitUntil:'networkidle'});
    await mobile.getByRole('button',{name:'Mudra Viewer'}).click();
    await mobile.locator('#scene canvas').waitFor({timeout:45000});
    await mobile.locator('[data-view="left"]').click();
    await mobile.getByRole('button',{name:'Mudra Studio'}).click();
    assert.equal(await mobile.locator('#handSelect').isVisible(),true,'Studio controls remain visible in mobile layout');
    await mobile.screenshot({path:'/tmp/mudra-mobile.png',fullPage:true});
    assert.deepEqual(pageErrors,[],'no uncaught browser errors');
    console.log('Mudra browser smoke passed: WebGL, Studio, camera, local save, JSON round-trip, GLB export/load, desktop and Pixel 7 viewport.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
