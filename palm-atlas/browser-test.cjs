// Local-only browser regression. Supply an authorized public or local test photo.
// No photo is served by the HTTP server or written to the repository.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PALM_PLAYWRIGHT_PATH||'playwright');
const photo=process.env.PALM_TEST_PHOTO;
if(!photo||!fs.existsSync(photo))throw Error('Set PALM_TEST_PHOTO to an authorized local test photo.');
const root=__dirname,types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.task':'application/octet-stream'};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<html data-lhs-view="member"><button id="openPalmAtlas">Palm Atlas</button><script src="/palm-atlas/launch.js"></script></html>');return;}
  if(u.pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const rel=u.pathname.replace(/^\/palm-atlas\//,'');
  const file=path.resolve(root,rel);
  if(rel===u.pathname||!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(err,bytes)=>{
    if(err){res.writeHead(404).end();return;}
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(bytes);
  });
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--disable-gpu','--no-sandbox']});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    const requests=[],errors=[];
    page.on('request',r=>requests.push({method:r.method(),url:r.url()}));
    page.on('pageerror',e=>errors.push(e.message));
    if(process.env.PALM_CPU_RATE){
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.PALM_CPU_RATE)});
    }
    if(process.env.PALM_TEST_INIT_FAILURE)
      await page.route('**/vendor/hand_landmarker.task*',route=>route.abort());
    await page.goto(origin);await page.click('#openPalmAtlas');
    await page.frameLocator('iframe').locator('#status').waitFor();
    const frame=page.frames().find(f=>f.url().includes('/palm-atlas/index.html'));
    assert.ok(frame,'member launcher opens sandboxed editor');
    if(process.env.PALM_TEST_INIT_FAILURE){
      await frame.locator('#retryModel:not([hidden])').waitFor({timeout:60000});
      assert.equal(await frame.locator('#take').isDisabled(),true);
      await page.unroute('**/vendor/hand_landmarker.task*');
      await frame.locator('#retryModel').click();
    }
    await frame.locator('#take:not([disabled])').waitFor({timeout:60000});
    const isolation=await frame.evaluate(()=>{
      let storage=false,parent=false;
      try{localStorage.getItem('probe');storage=true;}catch{}
      try{void window.parent.document.body;parent=true;}catch{}
      return {storage,parent};
    });
    assert.deepEqual(isolation,{storage:false,parent:false},'opaque sandbox isolation');
    assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts');
    const original=fs.readFileSync(photo);
    const variants=[{name:'original'},{name:'mirrored',mirror:true},{name:'rotated',angle:Math.PI/2},{name:'scaled-lit',scale:.78,angle:-.3,light:true}];
    for(const v of variants){
      let bytes=original;
      if(v.name!=='original'){
        const data=await page.evaluate(async({b64,v})=>{
          const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
          const c=document.createElement('canvas');c.width=c.height=1000;const x=c.getContext('2d');
          x.fillStyle='#eee';x.fillRect(0,0,1000,1000);x.translate(500,500);x.rotate(v.angle||0);
          const s=Math.min(1000/im.width,1000/im.height)*(v.scale||.95);
          x.scale((v.mirror?-1:1)*s,s);
          if(v.light)x.filter='brightness(.82) contrast(1.12)';
          x.drawImage(im,-im.width/2,-im.height/2);return c.toDataURL('image/png').split(',')[1];
        },{b64:original.toString('base64'),v});
        bytes=Buffer.from(data,'base64');
      }
      const before=requests.length,start=Date.now();
      await frame.locator('#gallery').setInputFiles({name:'local-test.png',mimeType:'image/png',buffer:bytes});
      await frame.waitForFunction(()=>document.querySelector('#image').width>0&&!/Reading the photo|Aligning the hand/.test(document.querySelector('#status').textContent),{},{timeout:30000});
      const status=await frame.locator('#status').textContent();
      const count=await frame.locator('polyline.trace').count();
      const network=requests.slice(before).filter(r=>!r.url.startsWith('blob:'));
      assert.deepEqual(network,[],'photo processing must not make network requests');
      assert.ok(count>0,v.name+': '+status);
      console.log(JSON.stringify({variant:v.name,lines:count,ms:Date.now()-start,status}));
    }
    const blank=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=c.height=500;const x=c.getContext('2d');
      x.fillStyle='#aaa';x.fillRect(0,0,500,250);x.fillStyle='#666';x.fillRect(0,250,500,250);
      return c.toDataURL('image/png').split(',')[1];
    });
    await frame.locator('#gallery').setInputFiles({name:'blank.png',mimeType:'image/png',buffer:Buffer.from(blank,'base64')});
    await frame.locator('#status').filter({hasText:'No reliable open hand'}).waitFor({timeout:30000});
    assert.equal(await frame.locator('polyline.trace').count(),0);
    await frame.locator('#discard').click();
    assert.equal(await frame.locator('#image').evaluate(c=>c.width),0);
    assert.deepEqual(errors,[]);
    assert.ok(requests.every(r=>r.method==='GET'&&(r.url.startsWith(origin+'/')||r.url.startsWith('blob:'))),'no external requests');
  }finally{await browser.close();server.close();}
})().catch(e=>{server.close();console.error(e.message);process.exitCode=1;});
