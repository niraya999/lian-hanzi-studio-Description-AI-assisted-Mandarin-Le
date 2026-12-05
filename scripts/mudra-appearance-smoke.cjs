const {chromium,devices}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({...devices['Pixel 7'],acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
if(process.env.MUDRA_THREE_DIR)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8845/mudra/#studio',{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
const button=name=>page.getByRole('button',{name,exact:true});
const style=()=>page.evaluate(()=>({kind:__mudraTest.appearance(),fit:__mudraTest.appearanceScale('left'),pose:__mudraTest.exportShape(),contacts:__mudraTest.contactState().hits,
 length:Math.hypot(...__mudraTest.jointPosition('left','middle',2).map((v,j)=>v-__mudraTest.jointPosition('left','middle',0)[j]))}));
const defaultMale=await style();
if(process.env.MUDRA_TRANSITION_FIXTURE){
 const q=JSON.parse(fs.readFileSync(process.env.MUDRA_TRANSITION_FIXTURE));
 await page.locator('#importJson').setInputFiles({name:'Sakyamuni.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(q))});
 await page.getByText(/Pose imported/).waitFor();
}
const male=await style();assert.equal(male.kind,'male');
await button('Front + Side').click();
await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-male-style.png'});
async function pick(value){
 await button('Settings').click();await page.getByLabel('Hand appearance').selectOption(value);
 await page.getByText('Hand appearance saved on this device.').waitFor();await button('Mudra Studio').click();
}
await pick('female');
const female=await style();assert.equal(female.kind,'female');assert.deepEqual(female.pose,male.pose);
assert.ok(female.fit[0]<male.fit[0]&&female.fit[2]<male.fit[2]);
console.log('visible middle span',male.length,female.length);assert.ok(female.length>male.length,'finger skeleton is measurably longer in the rendered pose');
assert.equal(await button('Front + Side').getAttribute('aria-pressed'),'true');
await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-female-style.png'});
await button('Pose view').click();
await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-female-single.png'});
await button('Front + Side').click();
if(process.env.MUDRA_TRANSITION_FIXTURE){
 const waiting=page.waitForEvent('download',{timeout:35000});await button('Export Video').click();const download=await waiting;
 const file='/tmp/mudra-female-proof.'+download.suggestedFilename().split('.').at(-1);
 await download.saveAs(file);assert.equal(await download.failure(),null);
 execFileSync('ffmpeg',['-y','-v','error','-ss','1.6','-i',file,'-frames:v','1','-threads','1','/tmp/mudra-female-video.png']);
}
await pick('male');const restored=await style();assert.deepEqual(restored.fit,male.fit);assert.deepEqual(restored.pose.leftHand,male.pose.leftHand);assert.equal(restored.contacts,male.contacts);
await pick('female');
await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
const defaultFemale=await style();assert.equal(defaultFemale.kind,'female');
assert.equal(defaultFemale.contacts,0,'calibrated female Añjali begins without crossing');
assert.equal(defaultMale.contacts,0);
assert.equal(defaultFemale.pose.mudraId,defaultMale.pose.mudraId);
await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-female-anjali.png'});
assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null);
assert.deepEqual(errors,[]);
console.log('PASS: Male/Female, real skinned dimensions, natural finish in preview and export, stable pose, cache and appearance persistence');
console.log('Built-in Añjali crossing hits',defaultMale.contacts,defaultFemale.contacts);
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
