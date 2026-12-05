const {chromium,devices}=require('playwright'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({...devices['Pixel 7']});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const three=process.env.MUDRA_THREE_DIR;
 if(three)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',route=>route.fulfill({path:three+new URL(route.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
 if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',route=>route.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
 await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8765/mudra/#studio',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__mudraTest?.contactState().ready,undefined,{timeout:25000});
 if(!await page.locator('#studio').isVisible())await page.getByRole('button',{name:'Open 3D Studio'}).click();
 const pose=()=>page.evaluate(()=>window.__mudraTest.exportShape());
 const state=()=>page.evaluate(()=>window.__mudraTest.contactState());
 let baseline=await pose();
 assert.equal((await state()).hits,0,'fitted Añjali starts with no mesh intersections');
 assert.equal(await page.locator('#importJson').getAttribute('accept'),null,'Android picker is not filtered by MIME');
 baseline.name='Generic Downloads pose';
 const file=async(name,mimeType,buffer)=>page.locator('#importJson').setInputFiles({name,mimeType,buffer:Buffer.from(buffer)});
 await file('Sakyamuni-draft.json.txt','application/octet-stream',JSON.stringify(baseline));
 await page.getByText('Pose imported. Save it locally or export JSON.').waitFor();
 assert.deepEqual(await pose(),baseline);
 await file('corrupt.txt','text/plain','This is not JSON');
 await page.getByText('Import failed: this file is not valid pose JSON.').waitFor();
 assert.deepEqual(await pose(),baseline);
 await file('invalid.json','application/json',JSON.stringify({leftHand:{},rightHand:{}}));
 await page.getByText(/Choose a pose JSON with both/).waitFor();
 assert.deepEqual(await pose(),baseline);

 await page.locator('#handSelect').selectOption('left');
 const x=page.locator('[data-control="px"]');
 await x.fill('-0.9');
 assert.equal((await state()).blocked,true,'a large drag does not tunnel through the opposite hand');
 assert.equal((await state()).hits,0,'stopped pose has no skin intersection');
 assert.ok((await pose()).leftHand.position.x>0);
 await page.getByText('Hand contact: movement stopped at the other hand.').waitFor();
 await x.fill('0.55');
 assert.equal((await state()).blocked,false,'moving apart is permitted');
 assert.ok((await pose()).leftHand.position.x>.5);
 await x.fill('-0.95');
 assert.equal((await state()).hits,0,'sweep from separated hands stops at contact');
 assert.equal((await state()).blocked,true);
 const overlap=structuredClone(baseline);
 overlap.leftHand.position.x=-.03;
 await file('old-overlap.json','application/json',JSON.stringify(overlap));
 await page.getByText(/This draft already overlaps/).waitFor();
 assert.ok((await state()).hits>0);
 assert.deepEqual(await pose(),overlap,'legacy overlap is reported, not silently reshaped');
 await page.getByRole('button',{name:'Fix Overlap'}).click();
 await page.getByText(/Overlap fixed and checked/).waitFor();
 const fixed=await pose();
 assert.equal((await state()).hits,0,'fresh contact check passes after repair');
 for(const h of ['leftHand','rightHand']){
   assert.deepEqual(fixed[h].rotation,overlap[h].rotation);
   assert.deepEqual(fixed[h].fingers,overlap[h].fingers);
 }
 assert.notDeepEqual(fixed.leftHand.position,overlap.leftHand.position);
 assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null,'repair does not save');
 await page.getByRole('button',{name:'Fix Overlap'}).click();
 await page.getByText('No overlap detected. The pose is unchanged.').waitFor();
 assert.deepEqual(await pose(),fixed);
 await page.getByRole('button',{name:'Undo',exact:true}).click();
 assert.deepEqual(await pose(),overlap);
 assert.ok((await state()).hits>0);
 await page.getByRole('button',{name:'Redo',exact:true}).click();
 assert.deepEqual(await pose(),fixed);
 assert.equal((await state()).hits,0);
 if(process.env.MUDRA_SAKYAMUNI_FIXTURE){
   await page.locator('#importJson').setInputFiles(process.env.MUDRA_SAKYAMUNI_FIXTURE);
   await page.getByText(/This draft already overlaps/).waitFor();
   const original=await pose();
   await page.getByRole('button',{name:'Fix Overlap'}).click();
   await page.getByText(/Overlap fixed and checked/).waitFor();
   assert.equal((await state()).hits,0,'the original Sakyamuni download is also resolved');
   const after=await pose();
   for(const side of ['leftHand','rightHand']){
     assert.deepEqual(after[side].fingers,original[side].fingers);
     assert.deepEqual(after[side].rotation,original[side].rotation);
   }
   console.log('Sakyamuni repaired:',after.leftHand.position,after.rightHand.position);
 }
 await page.locator('#resetAll').click();
 assert.equal((await state()).hits,0,'reset provides a safe escape');
 assert.deepEqual(errors,[]);
 await page.locator('#scene canvas').screenshot({path:'/tmp/lhs-matte-skin.png'});
 console.log('PASS: Pixel 7 layout, unrestricted picker, generic MIME pose import, invalid files rejected, swept exact mesh contact, Fix Overlap validation, unchanged clean pose, and exact Undo/Redo.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
