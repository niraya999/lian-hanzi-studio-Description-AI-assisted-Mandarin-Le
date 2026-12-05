const { chromium, devices } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MUDRA_CHROMIUM || undefined, args: ['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const pageErrors = [];
  const base = process.env.MUDRA_TEST_URL || 'http://127.0.0.1:8765/mudra/';
  async function localDependencies(page){
    if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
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
    assert.equal(anjali.rigHandedness,'anatomical-v1');
    assert.ok(anjali.rightHand.position.x<0 && anjali.leftHand.position.x>0,'maker’s right hand is on the viewer’s left in Front');
    // The mesh's palm is toward -Y when the wrists are neutral (nails face +Y).
    // Check each individual joint on both actual mirrored skeletons.
    const deltas=await desktop.evaluate(()=>{
      const t=window.__mudraTest, rest=t.defaultPose(), samples=[];
      for(const side of ['left','right']){
        const h=rest[side+'Hand'];h.rotation={x:0,y:0,z:0};
        for(const finger of Object.keys(h.fingers))h.fingers[finger]={spread:0,flex:[0,0,0]};
      }
      for(const side of ['left','right'])for(const digit of ['thumb','index','middle','ring','little'])for(let joint=0;joint<3;joint++){
        t.applyPose(rest);
        const neutral=t.jointDirection(side,digit,joint);
        const flex=structuredClone(rest);flex[side+'Hand'].fingers[digit].flex[joint]=25;t.applyPose(flex);
        const bent=t.jointDirection(side,digit,joint);
        samples.push({side,digit,joint,palmward:neutral[1]-bent[1]});
      }
      t.applyPose( t.defaultPose() );
      return samples;
    });
    assert.equal(deltas.length,30);
    assert.ok(deltas.every(x=>x.palmward>0.015),'every joint bends toward the palm: '+JSON.stringify(deltas.filter(x=>x.palmward<=0.015)));
    assert.equal(await desktop.locator('[data-control="flex0"]').getAttribute('max'),'45','thumb base limit');
    await desktop.locator('#fingerSelect').selectOption('index');
    assert.deepEqual(await desktop.locator('[data-control^="flex"]').evaluateAll(items=>items.map(x=>[x.min,x.max])),[['0','85'],['0','95'],['0','70']]);
    const outOfRange=structuredClone(anjali);
    outOfRange.leftHand.fingers.index={spread:50,flex:[-30,160,99]};
    outOfRange.rightHand.fingers.thumb={spread:-60,flex:[290,-20,180]};
    await desktop.locator('#importJson').setInputFiles({name:'out-of-range.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(outOfRange))});
    await desktop.getByText(/Out-of-range angles were adjusted/).waitFor();
    const safe=await desktop.evaluate(()=>window.__mudraTest.exportShape());
    assert.deepEqual(safe.leftHand.fingers.index,{spread:45,flex:[0,95,70]});
    assert.deepEqual(safe.rightHand.fingers.thumb,{spread:-45,flex:[45,0,70]});
    assert.equal(await desktop.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null);
    await desktop.locator('#resetAll').click();
    const untouchedLegacy=structuredClone(anjali);
    delete untouchedLegacy.rigHandedness;
    delete untouchedLegacy.flexConvention;
    const oldFingers=sign=>Object.fromEntries(Object.entries({thumb:[40,16],index:[6,2],middle:[-8,1],ring:[-18,0],little:[-35,7]}).map(([digit,[spread,bend]])=>[digit,{spread:sign*spread,flex:[bend,0,0]}]));
    untouchedLegacy.leftHand={position:{x:-.251,y:0,z:0},rotation:{x:92.49,y:-10.12,z:-95.95},fingers:oldFingers(-1)};
    untouchedLegacy.rightHand={position:{x:.251,y:0,z:0},rotation:{x:92.49,y:10.12,z:95.95},fingers:oldFingers(1)};
    const fitted=await desktop.evaluate(()=>{
      const t=window.__mudraTest;
      return {leftScale:t.rigReflection('left'),rightScale:t.rigReflection('right'),gaps:t.sampleContactGaps([[-.29,-.06],[-.06,.15],[.37,.55],[.55,.85]])};
    });
    assert.ok(fitted.leftScale>0&&fitted.rightScale<0,'left uses bundled mesh; right uses the anatomical mirror');
    assert.ok(fitted.gaps.every(g=>g>=-.026&&g<.07),'skinned contact fit: '+fitted.gaps);
    const jointPositions=()=>desktop.evaluate(()=>Object.fromEntries(['right','left'].map(side=>[side,window.__mudraTest.jointPosition(side,'index',2)])));
    const indexJointBefore=await desktop.evaluate(()=>window.__mudraTest.jointRotation('right','index',0));
    const beforeRight=await jointPositions();
    const canvas=desktop.locator('#scene canvas');
    await desktop.evaluate(()=>window.scrollTo(0,0)); await desktop.waitForTimeout(100);
    const [view,editor]=await Promise.all([canvas.boundingBox(),desktop.locator('.studio-editor').boundingBox()]);
    assert.ok(view.x+view.width<editor.x && Math.abs(view.y-editor.y)<4,'preview and editor are side by side');
    await desktop.locator('#handSelect').selectOption('right');
    await desktop.locator('#fingerSelect').selectOption('index');
    await desktop.locator('[data-control="spread"]').evaluate(el=>{el.value='18';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))});
    assert.ok(await canvas.isVisible(),'preview remains visible as finger slider moves');
    const indexJointAfter=await desktop.evaluate(()=>window.__mudraTest.jointRotation('right','index',0));
    assert.notDeepEqual(indexJointAfter,indexJointBefore,'anatomical finger joint responds to spread control');
    const afterRight=await jointPositions();
    assert.deepEqual(beforeRight.left,afterRight.left,'Right Hand edits only the right rig');
    await desktop.locator('#handSelect').selectOption('left');
    await desktop.locator('[data-control="flex0"]').fill('45');
    const afterLeft=await jointPositions();
    assert.deepEqual(afterLeft.right,afterRight.right,'Left Hand leaves the right rig unchanged');
    assert.notDeepEqual(afterLeft.left,afterRight.left,'Left Hand edits the left rig');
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
    const stock=structuredClone(untouchedLegacy);
    stock.cameraPreset='left';
    await mobile.evaluate(p=>localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(p)),stock);
    await mobile.reload({waitUntil:'domcontentloaded'});
    await mobile.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:30000});
    assert.equal(await quick.getByRole('button',{name:'Pose view'}).getAttribute('aria-pressed'),'true','saved stock pose reopens in the clear view, not the side-on view');
    assert.deepEqual((await mobile.evaluate(()=>window.__mudraTest.exportShape())).rightHand,anjali.rightHand,'previous stock pose loads corrected rotation');
    assert.deepEqual(await mobile.evaluate(()=>JSON.parse(localStorage.getItem('lhs-vajra-mudra-pose-v1'))),stock,'normalizing the opening view does not write to storage');
    const legacy={...anjali,mudraId:'DI_MU_MUDRA_DRAFT_V0.1',name:'Existing local draft',cameraPreset:'front'};
    delete legacy.rigHandedness;
    legacy.leftHand.position.x=-.63;
    await mobile.evaluate(p=>localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(p)),legacy);
    await mobile.reload({waitUntil:'domcontentloaded'});
    await mobile.waitForFunction(()=>window.__mudraTest?.rigSummary?.().hands===2,{timeout:30000});
    assert.equal(await mobile.locator('#poseName').textContent(),'Existing local draft');
    assert.equal(await mobile.evaluate(()=>window.__mudraTest.exportShape().rightHand.position.x),-.63,'legacy custom transform stays on the same mesh as before, now under its correct label');
    await mobile.getByRole('button',{name:'Reset to Añjali'}).click();
    assert.equal(await mobile.evaluate(()=>window.__mudraTest.exportShape().mudraId),'ANJALI_STUDIO_PRESET_V1');
    assert.deepEqual(await mobile.evaluate(()=>JSON.parse(localStorage.getItem('lhs-vajra-mudra-pose-v1'))),legacy,'reset leaves saved drafts untouched until explicit save');
    assert.deepEqual(pageErrors,[],'no uncaught browser errors');
    console.log('Mudra browser smoke passed: WebGL, Studio, camera, local save, JSON round-trip, GLB export/load, desktop and Pixel 7 viewport.');
  } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1});
