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
 const classifications=await page.evaluate(async()=>{
   const {Vector3}=await import('three');
   const {ExtendedTriangle}=await import('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js');
   const {crossingClassifier}=await import('./contact-kind.mjs?v=1');
   const tri=(pts)=>new ExtendedTriangle(...pts.map(x=>new Vector3(...x)));
   const surface=tri([[-1,-1,0],[1,-1,0],[0,1,0]]);
   const touches=tri([[-.35,0,0],[.35,0,0],[0,.2,.5]]);
   const nearlyTangential=tri([[-.35,0,-.0002],[.35,0,-.0002],[0,.2,.5]]);
   const penetrates=tri([[-.35,0,-.2],[.35,0,-.2],[0,.2,.5]]);
   const classify=crossingClassifier();
   return [surface.intersectsTriangle(touches,null,true),classify(surface,touches),classify(surface,nearlyTangential),classify(surface,penetrates)];
 });
 assert.deepEqual(classifications,[true,false,false,true],'tangent/near-tangent contact is allowed; actual crossing is blocked');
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
 const fingertips=structuredClone(baseline);
 fingertips.leftHand.position.x=.145;fingertips.rightHand.position.x=-.145;
 fingertips.leftHand.fingers.index.flex[1]=37;fingertips.rightHand.fingers.index.flex[1]=37;
 await file('two-crossing-index-fingers.json','application/json',JSON.stringify(fingertips));
 await page.getByText(/This draft already overlaps/).waitFor();
 const contacts=await page.evaluate(()=>{
   const t=window.__mudraTest,w=t.contactWitnesses();
   return {profile:t.contactProfile(),w,anchors:t.contactAnchors(w)};
 });
 assert.deepEqual(Object.keys(contacts.profile.leftHand),['index']);
 assert.deepEqual(Object.keys(contacts.profile.rightHand),['index']);
 await page.getByRole('button',{name:'Fix Overlap'}).click();
 await page.getByText('Overlap fixed and checked').waitFor();
 assert.match(await page.locator('#repairDetail').textContent(),/shared across the contact pair/);
 assert.equal((await state()).hits,0);
 const correctedPair=await pose();
 const newAnchors=await page.evaluate(w=>window.__mudraTest.contactAnchors(w),contacts.w);
 const movement={leftHand:0,rightHand:0};
 for(const [i,sample] of contacts.w.entries()){
   for(const [j,point] of [sample.a,sample.b].entries()){
     movement[point.side]+=Math.hypot(...newAnchors[i][j].map((x,k)=>x-contacts.anchors[i][j][k]));
   }
 }
 assert.ok(movement.leftHand>0&&movement.rightHand>0);
 assert.ok(movement.leftHand/movement.rightHand>.74&&movement.leftHand/movement.rightHand<1.35,JSON.stringify(movement));
 for(const side of ['leftHand','rightHand']){
   assert.deepEqual(correctedPair[side].position,fingertips[side].position,'isolated contact does not move a wrist');
   assert.notDeepEqual(correctedPair[side].fingers.index,fingertips[side].fingers.index);
   for(const digit of ['thumb','middle','ring','little'])assert.deepEqual(correctedPair[side].fingers[digit],fingertips[side].fingers[digit]);
 }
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
 for(const h of ['leftHand','rightHand'])assert.deepEqual(fixed[h].rotation,overlap[h].rotation);
 assert.notDeepEqual(fixed,overlap);
 assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null,'repair does not save');
 await page.getByRole('button',{name:'Fix Overlap'}).click();
 await page.getByText(/Touching fingers are allowed/).waitFor();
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
   // While a real, complex pose is being repaired, the browser can paint the
   // progress panel, remain responsive, and restore the pose on cancellation.
   await page.evaluate(()=>{
     const panel=document.querySelector('#repairPanel'),title=document.querySelector('#repairTitle');
     const observer=new MutationObserver(()=>{
       if(title.textContent.includes('Step 2 of 3')){
         observer.disconnect();
         requestAnimationFrame(()=>{
           window.__visibleRepairBar=!document.querySelector('#repairProgress').hidden;
           document.querySelector('#cancelOverlap').click();
         });
       }
     });
     observer.observe(panel,{subtree:true,childList:true,attributes:true});
   });
   await page.getByRole('button',{name:'Fix Overlap'}).click();
   await page.getByText('Cancelled · pose unchanged').waitFor();
   assert.equal(await page.evaluate(()=>window.__visibleRepairBar),true);
   assert.deepEqual(await pose(),original,'cancellation restores the exact imported geometry');
   assert.equal(await page.locator('#repairProgress').isVisible(),false);
   await page.getByRole('button',{name:'Fix Overlap'}).click();
   await page.getByText('Overlap fixed and checked').waitFor();
   const after=await pose(),result=await state();
   assert.equal(result.hits,0,'the original crowded Sakyamuni fixture passes the crossing validator');
   assert.match(await page.locator('#repairDetail').textContent(),/Facing fingers were aligned along their surfaces/);
   const middle=await page.evaluate(()=>window.__mudraTest.digitAlignment('middle'));
   assert.ok(middle.angle<.94,'facing upper middle-finger shafts are better aligned: '+middle.angle);
   assert.ok(middle.strips[0]<.183&&middle.strips[1]<.088,'real skin gap decreases along the shaft, not just the tips: '+middle.strips);
   const gap=await page.evaluate(()=>{
     const t=window.__mudraTest,g=t.sampleContactGaps([[-.62,-.49],[-.49,-.34],[-.34,-.21]]);
     return g.map(x=>Math.max(0,x)).reduce((a,b)=>a+b,0)/g.length;
   });
   assert.ok(gap<.075,'the visible lower gap should be tighter without intersections, actual '+gap);
   for(const side of ['leftHand','rightHand']){
     const d=['x','y','z'].map(k=>after[side].position[k]-original[side].position[k]);
     assert.ok(Math.hypot(...d)<=.111,'pose keeps the hands nearby');
     assert.notDeepEqual(after[side].fingers.ring,original[side].fingers.ring);
   }
   const axisMid=(q,k)=>(q.leftHand.position[k]+q.rightHand.position[k])/2;
   for(const k of ['x','y','z'])assert.ok(Math.abs(axisMid(after,k)-axisMid(original,k))<1e-7);
   await page.getByRole('button',{name:'Undo',exact:true}).click();
   assert.deepEqual(await pose(),original,'the original remains available with Undo');
   await page.getByRole('button',{name:'Redo',exact:true}).click();
   assert.deepEqual(await pose(),after);
   assert.equal((await state()).hits,0);
   console.log('Sakyamuni: real draft repaired with the midpoint held and nearby hand positions; cancellation and Undo verified.');
 }
 await page.locator('#resetAll').click();
 assert.equal((await state()).hits,0,'reset provides a safe escape');
 assert.deepEqual(errors,[]);
 await page.locator('#scene canvas').screenshot({path:'/tmp/lhs-matte-skin.png'});
 console.log('PASS: Pixel 7 layout, unrestricted picker, generic MIME pose import, invalid files rejected, swept exact mesh contact, Fix Overlap validation, unchanged clean pose, and exact Undo/Redo.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
