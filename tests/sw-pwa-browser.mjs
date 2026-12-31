import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {chromium} from 'playwright';

// Exercise the real worker on a loopback origin with synthetic responses only.
const sw=readFileSync(new URL('../sw.js',import.meta.url));
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/sw.js'){
    res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});res.end(sw);return;
  }
  if(path==='/api/private'||path==='/private.json'){
    const account=/fixture-account=([^;]+)/.exec(req.headers.cookie||'')?.[1]||'none';
    res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'private, no-store','Vary':'Cookie'});
    res.end(JSON.stringify({account}));return;
  }
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'public, max-age=60'});
  res.end('<!doctype html><title>Public fixture shell</title><p>Public fixture shell</p>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true});
  const context=await browser.newContext();
  const page=await context.newPage();
  await page.goto(origin+'/index.html');
  await page.evaluate(async()=>{
    await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const setAccount=async value=>context.addCookies([{name:'fixture-account',value,url:origin}]);
  await setAccount('A');
  const readPrivate=()=>page.evaluate(async()=>Promise.all(
    ['/api/private','/private.json'].map(async path=>(await fetch(path,{headers:{Authorization:'Bearer fixture'}})).json())
  ));
  assert.deepEqual(await readPrivate(),[{account:'A'},{account:'A'}]);
  await setAccount('B');
  assert.deepEqual(await readPrivate(),[{account:'B'},{account:'B'}]);
  const privateEntries=await page.evaluate(async()=>{
    const result=[];
    for(const name of await caches.keys()){
      const cache=await caches.open(name);
      for(const req of await cache.keys())if(/\/api\/private|\/private\.json/.test(new URL(req.url).pathname))result.push(name);
    }
    return result;
  });
  assert.deepEqual(privateEntries,[]);
  await page.evaluate(async()=>{
    await (await caches.open('lhs-bcs-thumbnails-v1')).put('/fixture-thumbnail',new Response('fixture'));
    await (await caches.open('lhs-shell-old')).put('/fixture-private',new Response('fixture'));
    await (await caches.open('unrelated-fixture')).put('/keep',new Response('keep'));
    navigator.serviceWorker.controller.postMessage({type:'LHS_PURGE_PRIVATE_CACHE'});
  });
  await page.waitForFunction(async()=>!(await caches.keys()).includes('lhs-bcs-thumbnails-v1')
    &&!(await caches.keys()).includes('lhs-shell-old'));
  assert.ok((await page.evaluate(()=>caches.keys())).includes('unrelated-fixture'));
  await context.clearCookies();
  await context.setOffline(true);
  await page.goto(origin+'/index.html');
  assert.match(await page.title(),/Public fixture shell/);
  await context.close();
  console.log('PASS: real service worker, account isolation, purge and offline public shell');
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
