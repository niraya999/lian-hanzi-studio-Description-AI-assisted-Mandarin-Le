import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const origin='https://lhs.test';
const source=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const keyOf=value=>new URL(typeof value==='string'?value:value.url,origin).href;
function harness(script=source){
  const stores=new Map(),handlers=new Map(),calls=[];
  let network=async()=>new Response('public',{headers:{'cache-control':'public, max-age=60'}});
  const storage={
    async keys(){return [...stores.keys()]},
    async delete(name){return stores.delete(name)},
    async open(name){
      if(!stores.has(name))stores.set(name,new Map());
      const entries=stores.get(name);
      return {
        async put(req,res){entries.set(keyOf(req),res.clone())},
        async match(req){return entries.get(keyOf(req))?.clone()},
        async delete(req){return entries.delete(keyOf(req))},
        async keys(){return [...entries.keys()].map(url=>new Request(url))}
      };
    }
  };
  const self={location:new URL(origin+'/sw.js'),registration:{scope:origin+'/'},
    clients:{async claim(){}},skipWaiting(){},addEventListener(type,fn){handlers.set(type,fn)}};
  const fetch=async(req,init)=>{calls.push({url:keyOf(req),init});return network(req,init)};
  runInNewContext(script,{self,caches:storage,fetch,URL,Request,Response,Set,Promise});
  async function dispatch(type,props={}){
    let response,wait;
    handlers.get(type)?.({...props,respondWith(p){response=p},waitUntil(p){wait=p}});
    if(wait)await wait;
    return response?await response:undefined;
  }
  return {storage,stores,calls,dispatch,setNetwork(fn){network=fn},
    fetch:(path,init={})=>dispatch('fetch',{request:new Request(new URL(path,origin),init)})};
}
test('private, arbitrary, authenticated, range and external requests bypass the worker',async()=>{
  const h=harness();
  for(const [path,init] of [
    ['/api/member-session/status',{}],['/api/other-private',{}],['/eduverse/private',{}],
    ['/unlisted-private.json',{}],['/index.html',{headers:{Authorization:'Bearer fixture'}}],
    ['/index.html',{headers:{Range:'bytes=0-10'}}],['https://drive.example/private',{}],
    ['/index.html?account=fixture',{}],['/__qa__/index.html',{}]
  ])assert.equal(await h.fetch(path,init),undefined,path);
  assert.equal(h.stores.size,0);assert.equal(h.calls.length,0);
});
test('public static fetch is anonymous; private/no-store, vary, redirects and cookies are not stored',async()=>{
  for(const headers of [
    {'cache-control':'private, max-age=60'},{'cache-control':'no-store'},
    {vary:'Authorization'},{vary:'Cookie'},{vary:'*'},{'set-cookie':'fixture=1'}
  ]){
    const h=harness();h.setNetwork(async()=>new Response('private',{headers}));
    assert.equal(await (await h.fetch('/index.html')).text(),'private');
    assert.equal(h.calls[0].init.credentials,'omit');
    assert.equal(h.stores.get('lhs-shell-v293').size,0);
  }
  const h=harness();h.setNetwork(async()=>{const r=new Response('redirect');Object.defineProperty(r,'redirected',{value:true});return r});
  await h.fetch('/index.html');assert.equal(h.stores.get('lhs-shell-v293').size,0);
});
test('public install and offline fallback work without storing credentialed navigation',async()=>{
  const h=harness();await h.dispatch('install');
  assert.ok(h.calls.length>20);assert.ok(h.calls.every(c=>c.init.credentials==='omit'));
  await h.dispatch('activate');
  const req=new Request(origin+'/index.html');Object.defineProperty(req,'mode',{value:'navigate'});
  h.setNetwork(async()=>new Response('session-specific'));
  assert.equal(await (await h.dispatch('fetch',{request:req})).text(),'session-specific');
  h.setNetwork(async()=>{throw Error('offline')});
  assert.equal(await (await h.dispatch('fetch',{request:req})).text(),'public');
});
test('activation and logout purge owned legacy account cache without deleting unrelated stores',async()=>{
  const h=harness();
  for(const name of ['lhs-shell-v292','lhs-vendor-v1','lhs-bcs-thumbnails-v1','unrelated'])await (await h.storage.open(name)).put(origin+'/private',new Response('fixture'));
  await h.dispatch('activate');
  assert.deepEqual(await h.storage.keys(),['unrelated']);
  const shell=await h.storage.open('lhs-shell-v293');
  await shell.put(origin+'/private',new Response('fixture'));
  await shell.put(origin+'/index.html',new Response('public'));
  await h.storage.open('lhs-bcs-thumbnails-v1');
  await h.dispatch('message',{data:{type:'LHS_PURGE_PRIVATE_CACHE'}});
  assert.ok(!h.stores.has('lhs-bcs-thumbnails-v1'));
  assert.equal(await shell.match(origin+'/private'),undefined);
  assert.equal(await (await shell.match(origin+'/index.html')).text(),'public');
  assert.ok(h.stores.has('unrelated'));
});
test('pinned vendor files are fetched without credentials and private responses are not retained',async()=>{
  const h=harness(),url='https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
  assert.equal(await h.fetch(url,{headers:{Authorization:'Bearer fixture'}}),undefined);
  h.setNetwork(async()=>new Response('private',{headers:{'cache-control':'private'}}));
  await h.fetch(url);
  assert.equal(h.calls[0].init.credentials,'omit');
  assert.equal(h.stores.get('lhs-vendor-v2').size,0);
});
test('an in-flight public response cannot repopulate after a purge',async()=>{
  const h=harness();let finish,started;
  const begun=new Promise(r=>started=r);
  h.setNetwork(async()=>{started();return new Promise(r=>finish=r)});
  const pending=h.fetch('/index.html');await begun;
  await h.dispatch('message',{data:{type:'LHS_PURGE_PRIVATE_CACHE'}});
  finish(new Response('late'));await pending;
  assert.equal(h.stores.get('lhs-shell-v293').size,0);
});
test('private thumbnail writer is removed and session events request purge',()=>{
  const gallery=readFileSync(new URL('../bcs/deity-gallery.js',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../member-session-ui.js',import.meta.url),'utf8');
  assert.doesNotMatch(gallery,/caches\.open|cachePut\(/);
  for(const event of ['lhs:member-signout','lhs-drive-disconnected','lhs-drive-session-required','lhs-drive-connected'])
    assert.ok(ui.includes("addEventListener('"+event+"'"),event);
  assert.match(ui,/LHS_PURGE_PRIVATE_CACHE/);
});
