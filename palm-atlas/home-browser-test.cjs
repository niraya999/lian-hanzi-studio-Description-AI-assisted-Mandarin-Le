/* Exercise the real Member Home with a local, synthetic session and built assets. */
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {chromium}=require(process.env.PALM_PLAYWRIGHT_PATH||'playwright');
const photo=process.env.PALM_TEST_PHOTO;
if(!photo||!fs.existsSync(photo))throw Error('Set PALM_TEST_PHOTO to an authorized local test photo.');
const root=path.resolve(__dirname,'..'),built=fs.mkdtempSync(path.join(os.tmpdir(),'lhs-palm-home-'));
execFileSync(process.execPath,[path.join(root,'scripts/copy-palm-atlas.mjs'),built]);
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css',
  '.wasm':'application/wasm','.task':'application/octet-stream','.svg':'image/svg+xml','.json':'application/json'};
let posts=[];
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://127.0.0.1').pathname;
  if(p==='/api/member-session/tv/status'&&req.method==='POST'){res.setHeader('Content-Type','application/json');res.end('{}');return;}
  if(p==='/api/member-session'&&req.method==='POST'){
    posts.push(p);res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify({ready:true,authenticated:true,expires:Math.floor(Date.now()/1000)+3600}));return;
  }
  if(req.method!=='GET'){res.writeHead(405).end();return;}
  const base=p.startsWith('/palm-atlas/')?built:root;
  const file=path.resolve(base,'.'+(p==='/'?'/index.html':p));
  if(!file.startsWith(base+path.sep)){res.writeHead(403).end();return;}
  fs.readFile(file,(err,bytes)=>{
    if(err){res.writeHead(404).end();return;}
    if(p.startsWith('/palm-atlas/vendor/'))res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(bytes);
  });
});
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--disable-gpu','--no-sandbox']});
  try{
    for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
      const context=await browser.newContext({viewport,serviceWorkers:'block'});
      const page=await context.newPage();let unexpected=[];
      await page.route('**/*',route=>{
        const req=route.request(),url=req.url();
        if(url.startsWith(origin+'/')||url.startsWith('blob:'))return route.continue();
        return route.abort();
      });
      page.on('request',req=>{if(req.method()!=='GET'&&!['/api/member-session','/api/member-session/tv/status'].includes(new URL(req.url()).pathname))unexpected.push(req.method()+":"+new URL(req.url()).pathname);});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.locator('#lhsOpenMember').click();
      await page.locator('html[data-lhs-view="member"]').waitFor({timeout:30000});
      await page.locator('#openPalmAtlas').click();
      const frame=page.frameLocator('iframe[title="Palm Atlas photo editor"]');
      await frame.locator('#pick:enabled').waitFor({timeout:45000});
      await frame.locator('#gallery').setInputFiles(photo);
      await frame.locator('#status').filter({hasText:/Photo-contrast suggestion|No reliable suggestion for this line|No reliable open hand|no reliable creases|Local analysis failed/}).waitFor({timeout:45000});
      const count=await frame.locator('polyline.trace').count();
      assert.ok(count>0,'real photo should have at least one suggested line');
      assert.equal(await frame.locator('body').evaluate(()=>{try{void parent.document;return true}catch{return false}}),false);
      assert.deepEqual(unexpected,[]);
      await page.getByRole('button',{name:'Close Palm Atlas'}).click();
      assert.equal(await page.locator('iframe[title="Palm Atlas photo editor"]').count(),0);
      console.log(JSON.stringify({viewport,entry:'Member Home',suggestedLines:count,sandbox:'isolated'}));
      await context.close();
    }
    assert.ok(posts.length>0);
  }finally{await browser.close();server.close();fs.rmSync(built,{recursive:true,force:true});}
})().catch(e=>{server.close();console.error(e.message);process.exitCode=1;});