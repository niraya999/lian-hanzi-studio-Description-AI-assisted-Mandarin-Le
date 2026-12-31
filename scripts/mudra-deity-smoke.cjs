const {chromium,devices}=require('playwright');
const assert=require('node:assert/strict');
const origin=process.env.LHS_TEST_ORIGIN||'http://127.0.0.1:8765';
const three=process.env.MUDRA_THREE_DIR;
const savedKey='lhs.mudra.deity-drafts.v1';

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const ready=p=>p.waitForFunction(()=>window.__mudraTest?.rigSummary().hands===2,undefined,{timeout:60000});
 const home=p=>p.goto(origin+'/#member',{waitUntil:'domcontentloaded'});
 const edit=async(p,value)=>{
  await p.locator('#handSelect').selectOption('right');
  await p.locator('#fingerSelect').selectOption('index');
  await p.locator('[data-control="spread"]').fill(String(value));
  return p.evaluate(()=>window.__mudraTest.exportShape());
 };
 async function context(opts){
  const c=await browser.newContext({...opts,serviceWorkers:'block'});
  await c.addInitScript(()=>{if(location.hostname==='127.0.0.1'||location.hostname==='localhost')sessionStorage.setItem('lhs.drive.session.v1',JSON.stringify({token:'fixture-read-only',expires:Date.now()+3600000,upload:false,subjectVersion:1,clientId:'405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com'}))});
  await c.route('https://www.googleapis.com/drive/v3/**',route=>route.fulfill({json:{files:[],user:{emailAddress:'fixture@example.test'}}}));
    if(process.env.MUDRA_BVH_PATH)await c.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  if(three)await c.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:three+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
  return c;
 }
 try{
  const c=await context(devices['Pixel 7']),p=await c.newPage(),errors=[];
  p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(origin+'/mudra/#studio',{waitUntil:'domcontentloaded'});await ready(p);
  // The regular saved pose is different from the then-current, unsaved pose.
  await edit(p,11);await p.locator('#savePose').click();
  const baseline=await p.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1'));
  const first=await edit(p,27);
  await p.getByRole('button',{name:'Add to Deity'}).click();
  await p.getByRole('dialog').waitFor();
  assert.equal(await p.locator('#bcs').isVisible(),true);
  await p.getByRole('link',{name:'Back to Mudra Studio'}).click();await ready(p);
  assert.equal(await p.locator('[data-control="spread"]').count(),1);
  assert.deepEqual((await p.evaluate(()=>window.__mudraTest.exportShape())).rightHand,first.rightHand,'cancel restores unsaved pose');
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),savedKey),null);
  async function attach(name){
   await p.getByRole('button',{name:'Add to Deity'}).click();
   const d=p.getByRole('dialog');await d.waitFor();
   await d.getByLabel('Deity',{exact:true}).selectOption({label:'Green Tara'});
   await d.getByLabel('Mudra draft name').fill(name);
   await d.getByRole('button',{name:'Save as Draft'}).click();
   await p.getByText('Draft saved to Green Tara on this browser.').waitFor();
  }
  await attach('Pose study A');
  await p.getByRole('link',{name:'View 3D Mudra: Pose study A'}).click();await ready(p);
  let seen=await p.evaluate(()=>window.__mudraTest.exportShape());
  assert.equal(seen.name,'Pose study A');assert.equal(seen.verified,false);
  assert.deepEqual(seen.rightHand,first.rightHand);assert.deepEqual(seen.leftHand,first.leftHand);
  const second=await edit(p,33);await attach('Pose study B');
  assert.equal(await p.getByRole('link',{name:/View 3D Mudra:/}).count(),2);
  await p.reload({waitUntil:'domcontentloaded'});
  await p.locator('nav [data-tab="bcs"]').click();
  await p.locator('#deityWorkspace').getByRole('button',{name:'Projects',exact:true}).click();
  await p.locator('#bcsRoot [data-project]').filter({hasText:'Green Tara'}).click();
  await p.getByRole('link',{name:'View 3D Mudra: Pose study B'}).click();await ready(p);
  seen=await p.evaluate(()=>window.__mudraTest.exportShape());
  assert.deepEqual(seen.rightHand,second.rightHand);
  assert.equal(await p.evaluate(()=>localStorage.getItem('lhs-vajra-mudra-pose-v1')),baseline);
  await p.goto(origin+'/mudra/?deityMudra=00000000-0000-0000-0000-000000000000#studio');await ready(p);
  assert.match(await p.locator('#saveStatus').textContent(),/not available in this browser/);
  assert.deepEqual(errors,[]);
  await c.close();

  const dc=await context({viewport:{width:1440,height:900}}),desktop=await dc.newPage();
  // Deterministic read-only Drive fixture: same widget as the live gallery, no OAuth or writes.
  await dc.route(url=>url.origin===origin&&url.pathname==='/',async route=>{
   const fetched=await route.fetch(),html=await fetched.text();
   const mock=`<script>
   const fixtureFolder={id:'di_mu_test',name:'Di Mu Bodhisattva',mimeType:'application/vnd.google-apps.folder'};
   window.lhsBcsDrive.connected=()=>true;window.lhsBcsDrive.identity=async()=>null;
   window.lhsBcsDrive.list=async id=>id==='16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1'?[fixtureFolder]:[];
   </script>`;
   await route.fulfill({response:fetched,body:html.replace('<script src="./bcs/deity-gallery.js',mock+'<script src="./bcs/deity-gallery.js')});
  });
  await desktop.goto(origin+'/mudra/#studio');await ready(desktop);
  const sample=await edit(desktop,35);
  await desktop.getByRole('button',{name:'Add to Deity'}).click();
  const dialog=desktop.getByRole('dialog');
  await dialog.locator('option').filter({hasText:'Di Mu Bodhisattva'}).waitFor({state:'attached'});
  await dialog.getByLabel('Deity',{exact:true}).selectOption({label:'Di Mu Bodhisattva'});
  await dialog.getByLabel('Mudra draft name').fill('Unverified hand study');
  await dialog.getByRole('button',{name:'Save as Draft'}).click();
  await desktop.getByRole('heading',{name:'Di Mu Bodhisattva',exact:true}).waitFor();
  await desktop.getByRole('link',{name:'View 3D Mudra: Unverified hand study'}).click();await ready(desktop);
  assert.deepEqual((await desktop.evaluate(()=>window.__mudraTest.exportShape())).rightHand,sample.rightHand);
  await dc.close();
  console.log('PASS: mobile local project, desktop Di Mu (mock Drive), cancel, reload, multiple snapshots, missing draft, preserved editor save.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
