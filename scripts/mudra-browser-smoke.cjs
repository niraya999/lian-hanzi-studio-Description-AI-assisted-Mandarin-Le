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
    const anjali=await desktop.evaluate(()=>window.__mudraTest.exportShape());
    assert.equal(anjali.mudraId,'ANJALI_STUDIO_PRESET_V1','fresh Studio opens in Añjali, not Di Mu');
    assert.equal(anjali.cameraPreset,'thumb-side');
    assert.equal(anjali.leftHand.position.x,-anjali.rightHand.position.x);
    assert.equal(anjali.leftHand.rotation.z,-anjali.rightHand.rotation.z);
    assert.equal(anjali.leftHand.fingers.thumb.spread,-anjali.rightHand.fingers.thumb.spread);
    assert.match(await desktop.locator('#poseName').textContent(),/Añjali Mudra/);
    assert.ok(anjali.rightHand.position.x<0 && anjali.leftHand.position.x>0,'anatomical right hand is at screen left in Front view');
    const preTurn=structuredClone(anjali);
    preTurn.leftHand.rotation={x:99.07,y:11.46,z:86.55};
    preTurn.rightHand.rotation={x:99.07,y:-11.46,z:-86.55};
    const turns=await desktop.evaluate(previous=>{
      const t=window.__mudraTest;
      const sides=['left','right'];
      const snapshot=()=>sides.map(side=>['thumb','index','middle','ring','little'].flatMap(f=>[0,1,2].map(i=>t.jointPosition(side,f,i))));
      const current=t.exportShape(), after=snapshot(), cam=t.cameraPosition();
      t.applyPose(previous);
      const before=snapshot();
      t.applyPose(current);
      return {after,before,cam,endCamera:t.cameraPosition()};
    },preTurn);
    for (const [i,side] of ['left','right'].entries()){
      const pivot=anjali[side+'Hand'].position;
      turns.before[i].forEach(([x,y,z],j)=>{
        const expected=[2*pivot.x-x,y,2*pivot.z-z];
        assert.ok(turns.after[i][j].every((v,k)=>Math.abs(v-expected[k])<1e-6),
          side+' hand joint rotates 180° around its own vertical pivot');
      });
    }
    assert.deepEqual(turns.cam,turns.endCamera,'rotation does not change the camera');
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
    assert.equal(await mobile.evaluate(()=>window.__mudraTest.exportShape().mudraId),'ANJALI_STUDIO_PRESET_V1');
    const quick=mobile.locator('.quick-views');
    assert.equal(await quick.getByRole('button',{name:'Pose view'}).getAttribute('aria-pressed'),'true');
    assert.ok((await mobile.evaluate(()=>window.__mudraTest.cameraPosition()))[2]<-3,'default camera stays at the original pose view');
    const beforeView=await mobile.evaluate(()=>window.__mudraTest.exportShape());
    await quick.getByRole('button',{name:'Front',exact:true}).click();
    assert.ok((await mobile.evaluate(()=>window.__mudraTest.cameraPosition()))[2]>3,'front shortcut changes actual camera');
    await quick.getByRole('button',{name:'Pose view'}).click();
    assert.deepEqual((await mobile.evaluate(()=>window.__mudraTest.exportShape())).leftHand,beforeView.leftHand,'changing camera does not swap the hands');

    const mobileBefore=await mobile.evaluate(()=>window.__mudraTest.jointRotation('left','thumb',0));
    await mobile.evaluate(()=>window.scrollTo(0,document.querySelector('[data-control="flex0"]').getBoundingClientRect().top+window.scrollY-innerHeight*.72));
    const [mv,slider]=await Promise.all([mobile.locator('#scene canvas').boundingBox(),mobile.locator('[data-control="flex0"]').boundingBox()]);
    assert.ok(mv.y>=58 && mv.y+mv.height<slider.y,'phone preview stays visible above the active slider');
    assert.ok(slider.y+slider.height<(await mobile.evaluate(()=>innerHeight)),'preview and slider fit in the phone viewport');
    await mobile.touchscreen.tap(slider.x+slider.width*.62,slider.y+slider.height/2);
    assert.notDeepEqual(await mobile.evaluate(()=>window.__mudraTest.jointRotation('left','thumb',0)),mobileBefore,'touch editing changes the displayed anatomical joint');
    assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'no horizontal page overflow');
    await mobile.screenshot({path:'/tmp/mudra-mobile.png',fullPage:true});
    const stock=structuredClone(preTurn);
    stock.cameraPreset='left';
    await mobile.evaluate(p=>localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(p)),stock);
    await mobile.reload({waitUntil:'domcontentloaded'});
    await mobile.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:30000});
    assert.equal(await quick.getByRole('button',{name:'Pose view'}).getAttribute('aria-pressed'),'true','saved stock pose reopens in the clear view, not the side-on view');
    assert.deepEqual((await mobile.evaluate(()=>window.__mudraTest.exportShape())).rightHand,anjali.rightHand,'previous stock pose loads corrected rotation');
    assert.deepEqual(await mobile.evaluate(()=>JSON.parse(localStorage.getItem('lhs-vajra-mudra-pose-v1'))),stock,'normalizing the opening view does not write to storage');
    const legacy={...anjali,mudraId:'DI_MU_MUDRA_DRAFT_V0.1',name:'Existing local draft',cameraPreset:'front'};
    legacy.leftHand.position.x=-.63;
    await mobile.evaluate(p=>localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(p)),legacy);
    await mobile.reload({waitUntil:'domcontentloaded'});
    await mobile.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:30000});
    assert.equal(await mobile.locator('#poseName').textContent(),'Existing local draft');
    assert.equal(await mobile.evaluate(()=>window.__mudraTest.exportShape().leftHand.position.x),-.63);
    await mobile.getByRole('button',{name:'Reset to Añjali'}).click();
    assert.equal(await mobile.evaluate(()=>window.__mudraTest.exportShape().mudraId),'ANJALI_STUDIO_PRESET_V1');
    assert.deepEqual(await mobile.evaluate(()=>JSON.parse(localStorage.getItem('lhs-vajra-mudra-pose-v1'))),legacy,'reset leaves saved drafts untouched until explicit save');
    assert.deepEqual(pageErrors,[],'no uncaught browser errors');
    console.log('Mudra browser smoke passed: WebGL, Studio, camera, local save, JSON round-trip, GLB export/load, desktop and Pixel 7 viewport.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
