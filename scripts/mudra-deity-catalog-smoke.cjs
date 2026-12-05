const {chromium,devices}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.LHS_TEST_ORIGIN||'http://127.0.0.1:8845';
const source='./mudra/data/DI_MU_MUDRA_DRAFT_V0.1.json';
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.MUDRA_CHROMIUM||undefined,args:['--no-sandbox','--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  for(const connected of [false,true]){
   const context=await browser.newContext({...devices['Pixel 7'],serviceWorkers:'block'});
   if(process.env.MUDRA_BVH_PATH)await context.route('https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js',r=>r.fulfill({path:process.env.MUDRA_BVH_PATH,contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
   if(process.env.MUDRA_THREE_DIR)await context.route('https://cdn.jsdelivr.net/npm/three@0.180.0/**',r=>r.fulfill({path:process.env.MUDRA_THREE_DIR+new URL(r.request().url()).pathname.split('@0.180.0')[1],contentType:'text/javascript',headers:{'access-control-allow-origin':'*'}}));
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await context.route(url=>url.origin===origin&&url.pathname==='/',async route=>{
    const fetched=await route.fetch(),html=await fetched.text();
    const mock=`<script>
    window.lhsBcsDrive.connected=()=>${connected};window.lhsBcsDrive.identity=async()=>null;
    const fixtureFolder={id:'dimufolder',name:'地母菩薩',mimeType:'application/vnd.google-apps.folder'};
    const otherFolder={id:'other',name:'Maitreya',mimeType:'application/vnd.google-apps.folder'};
    window.lhsBcsDrive.list=async id=>id==='16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1'?[fixtureFolder,otherFolder]:id==='dimufolder'?[{id:'img1',name:'Drive drawing example.jpg',mimeType:'image/jpeg'}]:[];
    window.lhsBcsDrive.blob=async()=>{throw new Error('No mocked thumbnail');};
    <\/script>`;
    await route.fulfill({response:fetched,body:html.replace('<script src="./bcs/deity-gallery.js',mock+'<script src="./bcs/deity-gallery.js')});
   });
   await page.goto(origin+'/mudra/#reference',{waitUntil:'domcontentloaded'});
   await page.waitForURL('**/?deity=di-mu');
   await page.getByRole('heading',{name:connected?'地母菩薩':'Di Mu Bodhisattva',exact:true}).waitFor();
   const area=page.locator('#bcsGallery');
   await area.getByRole('heading',{name:'Mudra media & references'}).waitFor();
   assert.match(await area.getByRole('link',{name:'Original post'}).getAttribute('href'),/mudra-bodhisattva-di-mu/);
   assert.match(await area.getByRole('link',{name:'Download catalog'}).getAttribute('href'),/download\/mudra/);
   assert.match(await area.getByRole('link',{name:'Open reference drawing'}).getAttribute('href'),/mudra_dimu\.jpg/);
   assert.match(await area.textContent(),/OWNER REVIEW REQUIRED/);
   assert.equal(await area.getByRole('button',{name:'Drive drawing example.jpg'}).count(),connected?1:0);
   await area.getByRole('button',{name:'← All deities'}).click();
   const cards=area.getByRole('button',{name:connected?'地母菩薩':'Di Mu Bodhisattva',exact:true});
   await cards.waitFor();assert.equal(await cards.count(),1);
   if(connected){
    assert.equal(await area.getByRole('button',{name:'Di Mu Bodhisattva',exact:true}).count(),0);
    await area.getByRole('button',{name:'Maitreya',exact:true}).click();
    await area.getByRole('heading',{name:'Maitreya',exact:true}).waitFor();
    assert.equal(await area.getByRole('heading',{name:'Mudra media & references'}).count(),0);
    await area.getByRole('button',{name:'← All deities'}).click();
    await cards.waitFor();
   }
   await cards.click();
   await area.getByRole('link',{name:'Open Mudra Studio'}).click();
   await page.waitForFunction(()=>window.__mudraTest?.rigSummary().hands===2);
   const tabs=page.locator('nav[aria-label="Mudra navigation"]');
   assert.deepEqual(await tabs.getByRole('button').allTextContents(),['Mudra Studio','Settings']);
   await page.getByRole('button',{name:'Add to Deity',exact:true}).click();
   const modal=page.getByRole('dialog');const name=connected?'地母菩薩':'Di Mu Bodhisattva';
   await modal.getByLabel('Deity',{exact:true}).selectOption({label:name});
   await modal.getByLabel('Mudra draft name').fill('Study with its reference');
   await modal.getByRole('button',{name:'Save as Draft'}).click();
   await area.getByRole('link',{name:'View 3D Mudra: Study with its reference'}).waitFor();
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('lhs.mudra.deity-drafts.v1')));
   assert.equal(saved[0].target.kind,connected?'drive':'catalog');
   assert.equal(saved[0].target.id,connected?'dimufolder':'di-mu');
   assert.deepEqual(errors,[]);
   const x=await (await context.request.get(origin+'/'+source.slice(2))).json();
   assert.equal(x.pose.leftHand,null);
   await context.close();
  }
  console.log('PASS: deity-scoped public references, offline/sign-in fallback, merged Drive media, deduplication, legacy links and draft attachment');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
