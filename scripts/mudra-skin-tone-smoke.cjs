const {chromium,devices}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
const page=await browser.newPage({...devices['Pixel 7'],acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
if(process.env.MUDRA_THREE_DIR)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8845/mudra/#studio',{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
const button=name=>page.getByRole('button',{name,exact:true});

const state=()=>page.evaluate(()=>({tone:__mudraTest.skinTone(),kind:__mudraTest.appearance(),skin:__mudraTest.skinColor('left'),fit:__mudraTest.appearanceScale('left'),pose:__mudraTest.exportShape(),contacts:__mudraTest.contactState().hits}));
const original=await state();assert.equal(original.tone,'warm');
const target=JSON.parse(fs.readFileSync(process.env.MUDRA_TRANSITION_FIXTURE));
await page.locator('#importJson').setInputFiles({name:'Sakyamuni.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(target))});
await page.getByText(/Pose imported/).waitFor();const imported=await state();
await button('Settings').click();await page.getByLabel('Hand appearance').selectOption('female');await button('Mudra Studio').click();
const femaleWarm=await state();assert.deepEqual(femaleWarm.skin,original.skin,'natural default color is shared');
assert.ok(femaleWarm.fit[0]<imported.fit[0]);assert.deepEqual(femaleWarm.pose,imported.pose);
await button('Front + Side').click();
await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-natural-warm.png'});
const colors=[];
for(const tone of ['light','tan','deep']){
 await button('Settings').click();await page.getByLabel('Skin tone').selectOption(tone);await page.getByText('Skin tone saved on this device.').waitFor();
 await button('Mudra Studio').click();
 const changed=await state();colors.push(changed.skin[0]);
 assert.equal(changed.tone,tone);assert.equal(changed.kind,'female');
 assert.deepEqual(changed.fit,femaleWarm.fit);assert.deepEqual(changed.pose,imported.pose);assert.equal(changed.contacts,femaleWarm.contacts);
 assert.equal(await button('Front + Side').getAttribute('aria-pressed'),'true');
 await page.locator('.scene-wrap').screenshot({path:'/tmp/mudra-natural-'+tone+'.png'});
}
assert(colors[0]>original.skin[0]&&original.skin[0]>colors[1]&&colors[1]>colors[2]);
const pending=page.waitForEvent('download',{timeout:35000});await button('Export Video').click();const download=await pending;
const file='/tmp/mudra-tone-export.'+download.suggestedFilename().split('.').at(-1);
await download.saveAs(file);assert.equal(await download.failure(),null);
execFileSync('ffmpeg',['-y','-v','error','-sseof','-0.18','-i',file,'-frames:v','1','-threads','1','/tmp/mudra-tone-export.png']);
await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
const loaded=await state();assert.equal(loaded.tone,'deep');assert.equal(loaded.kind,'female');assert.equal(loaded.contacts,0);
await button('Settings').click();assert.equal(await page.getByLabel('Skin tone').inputValue(),'deep');
await page.getByLabel('Hand appearance').selectOption('male');
assert.deepEqual((await state()).skin,loaded.skin,'skin tone is independent of hand shape');
await page.getByLabel('Skin tone').selectOption('warm');
assert.deepEqual((await state()).skin,original.skin,'warm restores original tint exactly');
assert.deepEqual(errors,[]);
console.log('PASS: natural nails, independent four-tone settings, preserved sculpt and contact state, persistence and dual-view video export');
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
