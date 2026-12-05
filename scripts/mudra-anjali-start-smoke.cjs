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

  const target=await canonical();
  target.name='Existing target';target.leftHand.position.x=.57;target.rightHand.position.x=-.56;
  target.leftHand.fingers.index.flex=[28,28,21];
  await page.locator('#importJson').setInputFiles({name:'Target.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(target))});
  await page.getByText(/Pose imported/).waitFor();
  const targetSnapshot=await canonical();
  const edit=page.getByRole('button',{name:'Edit Añjali Start'});
  const save=page.getByRole('button',{name:'Save as Añjali Start'});
  const cancel=page.getByRole('button',{name:'Cancel Edit'});
  await edit.click();await save.waitFor();assert.deepEqual(await sample(),anjali);
  assert(await play.isDisabled());
  assert(await page.getByRole('button',{name:'Save pose'}).isDisabled());
  await page.locator('#handSelect').selectOption('left');
  await page.locator('[data-control="px"]').fill('0.29');
  const customStart=await sample();
  assert.notDeepEqual(customStart,anjali);
  await save.click();
  await page.getByText('Añjali start saved on this device. Target pose restored.').waitFor();
  assert.deepEqual(await canonical(),targetSnapshot);
  const key='lhs-vajra-mudra-anjali-start-v1';
  let stored=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.equal(stored.leftHand.position.x,.29);
  const first=()=>page.evaluate(()=>{
    document.querySelector('#playTransition').click();
    const t=window.__mudraTest;
    return Object.fromEntries(['left','right'].flatMap(s=>['thumb','index','middle','ring','little'].map(d=>[s+d,t.jointPosition(s,d,2)])));
  });
  assert.deepEqual(await first(),customStart);
  await stop.click();
  await edit.click();await page.locator('[data-control="px"]').fill('0.37');await cancel.click();
  assert.deepEqual(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),stored);
  assert.deepEqual(await canonical(),targetSnapshot);
  await page.getByRole('button',{name:'Save pose'}).click();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
  assert.equal((await canonical()).name,'Existing target');
  assert.deepEqual(await first(),customStart);
  await stop.click();
  await edit.click();await page.getByRole('button',{name:'Use Built-in'}).click();await save.click();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),null);
  assert.deepEqual(await first(),anjali);
  await stop.click();
  assert.deepEqual(errors,[]);
  await page.close();
 }
 console.log('PASS: Edit/save/cancel/restore Añjali, target separation, custom first frame, and local reload on mobile/desktop');
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
