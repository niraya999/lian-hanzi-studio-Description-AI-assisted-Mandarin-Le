const {chromium,devices}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const [i,layout] of [devices['Pixel 7'],{viewport:{width:1200,height:920}}].entries()){
  const page=await browser.newPage({...layout,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(process.env.MUDRA_THREE_DIR)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8845/mudra/#studio',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
  const dual=page.getByRole('button',{name:'Front + Side',exact:true});
  const play=page.getByRole('button',{name:'Play Transition'});
  const read=()=>page.evaluate(()=>__mudraTest.exportShape());
  const current=process.env.MUDRA_TRANSITION_FIXTURE?JSON.parse(fs.readFileSync(process.env.MUDRA_TRANSITION_FIXTURE)):await read();
  if(!process.env.MUDRA_TRANSITION_FIXTURE){current.leftHand.position.x=.39;current.rightHand.position.x=-.36;current.leftHand.fingers.index.flex=[35,55,25];}
  await dual.click();assert.equal(await dual.getAttribute('aria-pressed'),'true');
  await page.locator('#splitCameraLabels').waitFor({state:'visible'});
  await page.locator('#importJson').setInputFiles({name:'Mudra.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(current))});
  await page.getByText(/Pose imported/).waitFor();
  const reference=await read();
  assert.equal(await dual.getAttribute('aria-pressed'),'true','import keeps the split camera mode');
  if(i===0)await page.locator('.scene-wrap').screenshot({path:'/tmp/dual-preview-proof.png'});
  await play.click();assert.equal(await dual.getAttribute('aria-pressed'),'true');await page.getByText('Current pose reached.').waitFor();
  assert.deepEqual(await read(),reference);
  const downloadPromise=page.waitForEvent('download',{timeout:35000});
  await page.getByRole('button',{name:'Export Video'}).click();
  assert(await dual.isDisabled(),'the video layout is locked while recording');
  const download=await downloadPromise,extension=download.suggestedFilename().split('.').at(-1),file='/tmp/mudra-split-'+i+'.'+extension;
  await download.saveAs(file);assert.equal(await download.failure(),null);
  const data=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file],{encoding:'utf8'}));
  assert.equal(data.streams.length,1);
  assert.ok(Number(data.streams[0].nb_read_frames)>=18);
  function halfSums(side){
    const filter=`crop=iw/2:ih-40:${side===0?'0':'iw/2'}:40,scale=64:64`;
    return execFileSync('ffmpeg',['-v','error','-threads','1','-i',file,'-vf',filter,'-c:v','rawvideo','-threads','1','-f','framemd5','-'],{encoding:'utf8'}).split('\n').filter(s=>/^0,/.test(s)).map(s=>s.split(',').at(-1).trim());
  }
  const fronts=halfSums(0),sides=halfSums(1);
  assert.equal(fronts.length,sides.length);
  assert.notEqual(fronts.at(-1),sides.at(-1),'the video shows two distinct camera views');
  for(const view of [fronts,sides]){
    assert.notEqual(view[0],view.at(-1),'both views move between start and finish');
    assert.ok(new Set(view).size>10,'both cameras show genuine motion');
  }
  if(i===0)execFileSync('ffmpeg',['-y','-v','error','-ss','1.4','-i',file,'-frames:v','1','-threads','1','/tmp/dual-video-proof.png']);
  assert.deepEqual(await read(),reference);
  assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null);
  await page.getByRole('button',{name:'Front',exact:true}).click();
  assert.equal(await dual.getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('#splitCameraLabels').isVisible(),false);
  assert.deepEqual(errors,[]);
  console.log('PASS '+(i===0?'Android-size':'desktop')+': synchronized two-camera play and '+extension+' export, stable target, return to single view');
  await page.close();
 }
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
