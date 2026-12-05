const {chromium,devices}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
const browser=await chromium.launch({executablePath:process.env.MUDRA_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const context of [devices['Pixel 7'],{viewport:{width:1200,height:950}}]){
  const page=await browser.newPage(context), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  if(process.env.MUDRA_THREE_DIR)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8845/mudra/#studio',{waitUntil:'domcontentloaded'});
  const play=page.getByRole('button',{name:'Play Transition'}), stop=page.getByRole('button',{name:'Stop Transition'});
  await play.waitFor();
  await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
  const sample=()=>page.evaluate(()=>{
   const t=window.__mudraTest;
   return Object.fromEntries(['left','right'].flatMap(s=>['thumb','index','middle','ring','little'].map(d=>[s+d,t.jointPosition(s,d,2)])));
  });
  const canonical=()=>page.evaluate(()=>window.__mudraTest.exportShape());
  const camera=()=>page.evaluate(()=>window.__mudraTest.cameraPosition());
  const anjali=await sample();
  await play.click();
  await page.getByText('Current pose is already Añjali.').waitFor();
  let target=await canonical();
  if(process.env.MUDRA_TRANSITION_FIXTURE)target=JSON.parse(fs.readFileSync(process.env.MUDRA_TRANSITION_FIXTURE));
  else {target.name='Motion fixture';target.leftHand.position.x=.42;target.rightHand.position.x=-.42;target.leftHand.fingers.index.flex=[29,46,29];}
  await page.locator('#importJson').setInputFiles({name:'Mudra.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(target))});
  await page.getByText(/Pose imported/).waitFor();
  const logicalEnd=await canonical(),physicalEnd=await sample(),initialCamera=await camera();
  const q=await play.boundingBox();assert(q.x>=0&&q.x+q.width<=page.viewportSize().width);
  const samples=await page.evaluate(()=>new Promise(resolve=>{
    const t=window.__mudraTest;
    const sample=()=>Object.fromEntries(['left','right'].flatMap(s=>['thumb','index','middle','ring','little'].map(d=>[s+d,t.jointPosition(s,d,2)])));
    const b=document.querySelector('#playTransition');
    b.click();
    const first=sample(), untouched=JSON.stringify(t.exportShape());
    let frames=[];
    function loop(){
      frames.push(sample());
      if(b.textContent.includes('Stop Transition'))requestAnimationFrame(loop);
      else resolve({first,untouched,frames});
    }
    requestAnimationFrame(loop);
  }));
  assert.deepEqual(samples.first,anjali,'the actual mesh starts exactly at Añjali');
  assert(samples.frames.some(f=>JSON.stringify(f)!==JSON.stringify(anjali)&&JSON.stringify(f)!==JSON.stringify(physicalEnd)),'an intermediate skeletal frame visibly differs from both poses');
  assert.deepEqual(samples.frames.at(-1),physicalEnd,'the actual mesh ends exactly at the imported pose');
  assert.deepEqual(JSON.parse(samples.untouched),logicalEnd,'preview does not modify the working pose');
  assert.deepEqual(await canonical(),logicalEnd);
  assert.deepEqual(await camera(),initialCamera);
  assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null);
  await page.getByText('Current pose reached.').waitFor();
  await play.click();
  await stop.waitFor();
  await stop.click();
  await page.getByText('Preview stopped.').waitFor();
  assert.deepEqual(await sample(),physicalEnd,'stop restores the pose');
  await play.click();await stop.waitFor();
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Mudra Studio',exact:true}).click();
  await play.waitFor();assert.deepEqual(await sample(),physicalEnd);
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('PASS: Play, first/intermediate/last skeleton, Stop, tab switch, read-only pose and stable camera on mobile/desktop');
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
