const {chromium,devices}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),{execFileSync}=require('node:child_process');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
 for(const forceWebM of [false,true]){
  const page=await browser.newPage({...devices['Pixel 7'],acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(forceWebM)await page.addInitScript(()=>{const orig=MediaRecorder.isTypeSupported;MediaRecorder.isTypeSupported=mime=>!mime.startsWith('video/mp4')&&orig.call(MediaRecorder,mime);});
  if(process.env.MUDRA_THREE_DIR)await page.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  if(process.env.MUDRA_BVH_PATH)await page.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  await page.goto(process.env.MUDRA_TEST_URL||'http://127.0.0.1:8845/mudra/#studio',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
  const read=()=>page.evaluate(()=>__mudraTest.exportShape());
  const view=()=>page.evaluate(()=>__mudraTest.cameraPosition());
  const exportButton=page.getByRole('button',{name:'Export Video'});
  await exportButton.click();await page.getByText('Edit or import a different pose before exporting.').waitFor();
  const q=process.env.MUDRA_TRANSITION_FIXTURE?JSON.parse(fs.readFileSync(process.env.MUDRA_TRANSITION_FIXTURE)):await read();
  if(!process.env.MUDRA_TRANSITION_FIXTURE){q.leftHand.position.x=.44;q.rightHand.position.x=-.44;q.leftHand.fingers.index.flex=[35,50,25];}
  await page.locator('#importJson').setInputFiles({name:'Test-mudra.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(q))});
  await page.getByText(/Pose imported/).waitFor();
  const target=await read(),cam=await view();
  await exportButton.click();
  const cancel=page.getByRole('button',{name:'Cancel Export'});
  await cancel.waitFor();await cancel.click();
  await page.getByText('Video export cancelled.').waitFor();
  assert.deepEqual(await read(),target);assert.deepEqual(await view(),cam);
  const downloadPromise=page.waitForEvent('download',{timeout:20000});
  await exportButton.click();
  const download=await downloadPromise;
  assert.equal(await download.failure(),null);
  const name=download.suggestedFilename();
  assert.match(name,forceWebM?/-anjali-transition\.webm$/:/-anjali-transition\.(mp4|webm)$/);
  const file='/tmp/mudra-video-'+(forceWebM?'fallback':'default')+(name.endsWith('.mp4')?'.mp4':'.webm');
  await download.saveAs(file);
  const data=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_streams','-of','json',file],{encoding:'utf8'}));
  assert.equal(data.streams.length,1);const stream=data.streams[0];assert.equal(stream.codec_type,'video');
  assert.ok(stream.width>=320&&stream.height>=150);assert.ok(+stream.nb_read_frames>=18);
  assert.equal(stream.codec_name,name.endsWith('.mp4')?'h264':'vp8');
  const sums=execFileSync('ffmpeg',['-v','error','-threads','1','-i',file,'-vf','scale=64:64','-c:v','rawvideo','-threads','1','-f','framemd5','-'],{encoding:'utf8'}).split('\n').filter(s=>/^0,/.test(s)).map(s=>s.split(',').at(-1).trim());
  assert.notEqual(sums[0],sums.at(-1),'first and final decoded frames show different hand shapes');
  assert.ok(new Set(sums).size>10,'many distinct decoded frames');
  await page.getByRole('link',{name:/Download (MP4|WEBM)/}).waitFor();
  assert.deepEqual(await read(),target);assert.deepEqual(await view(),cam);
  assert.equal(await page.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),null);
  assert.deepEqual(errors,[]);
  await page.getByRole('button',{name:'Save pose'}).click();
  await page.getByText(/Saved locally on this device/).waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__mudraTest?.contactState().ready);
  const reopened=await read();assert.equal(reopened.mudraId,target.mudraId);assert.deepEqual(reopened.leftHand,target.leftHand);assert.deepEqual(reopened.rightHand,target.rightHand);
  console.log('PASS: '+name+' · '+stream.width+'x'+stream.height+' · '+stream.nb_read_frames+' frames');
  await page.close();
 }
}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
