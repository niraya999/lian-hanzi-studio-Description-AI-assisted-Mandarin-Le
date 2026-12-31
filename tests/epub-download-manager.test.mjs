import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createEpubDownloadManager } from '../living-book-engine/epub-download-manager.mjs';

const bytes=Uint8Array.from({length:64},(_,i)=>i);
const sha=createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(predicate) {
  for(let i=0;i<200;i++){if(predicate())return;await sleep(5);}
  throw Error('Timed out waiting for fixture');
}
function fixture(options={}) {
  const state={account:'owner',version:'1',sha,media:[],deny:false,badRange:false,ignoreRange:false,
    mime:'application/epub+zip',urls:[],hiddenRange:false};
  const fetchImpl=async(url,init)=>{
    state.urls.push(url);
    if(state.deny)return new Response(null,{status:403});
    if(!url.includes('alt=media'))return Response.json({id:'synthetic-file',name:'book.epub',mimeType:state.mime,
      size:String(bytes.length),version:state.version,sha256Checksum:state.sha,trashed:false,capabilities:{canDownload:true}});
    const offset=Number(init.headers.Range?.match(/bytes=(\d+)-/)?.[1]||0);
    const actual=state.ignoreRange?0:offset;
    const item={offset:actual,requested:offset,controller:null};
    state.media.push(item);
    const stream=new ReadableStream({start(c){item.controller=c;
      init.signal.addEventListener('abort',()=>{try{c.error(new DOMException('Aborted','AbortError'));}catch{}},{once:true});
    }});
    return new Response(stream,{status:actual?206:200,headers:actual&&!state.hiddenRange?{
      'Content-Range':`bytes ${state.badRange?actual+1:actual}-63/64`}:{}});
  };
  const manager=createEpubDownloadManager({fetchImpl,checkMs:0,...options});
  const spec={accountId:'owner',fileId:'synthetic-file',sha256:sha,
    authorize:async()=>({token:'synthetic-token',accountId:state.account}),validate:async()=>{}};
  const push=(index,start,end,close=false)=>{const c=state.media[index].controller;c.enqueue(bytes.slice(start,end));if(close)c.close();};
  return {state,manager,spec,push};
}
test('coalesces duplicate opens; pause and validated range resume deliver one verified buffer',async()=>{
  const {state,manager,spec,push}=fixture();
  const a=manager.request(spec),b=manager.request(spec);
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,20);await until(()=>manager.snapshot()[0]?.received===20);
  manager.action(manager.snapshot()[0].id,'pause');
  await until(()=>manager.snapshot()[0]?.state==='paused');
  manager.action(manager.snapshot()[0].id,'resume');
  await until(()=>state.media.length===2);
  assert.equal(state.media[1].requested,20);
  push(1,20,64,true);
  const [x,y]=await Promise.all([a,b]);
  assert.deepEqual(new Uint8Array(x),bytes);assert.equal(x,y);
  assert.equal(state.media.length,2);assert.equal(manager.snapshot()[0].state,'ready');manager.clear();
});
test('network interruption resumes; ignored range restarts from zero safely',async()=>{
  const {state,manager,spec,push}=fixture();
  const result=manager.request(spec);
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,12);await until(()=>manager.snapshot()[0]?.received===12);
  state.media[0].controller.error(new TypeError('offline'));
  await until(()=>manager.snapshot()[0]?.state==='interrupted');
  state.ignoreRange=true;manager.action(manager.snapshot()[0].id,'resume');
  await until(()=>state.media.length===2&&manager.snapshot()[0]?.state==='downloading');
  assert.equal(manager.snapshot()[0].received,0);
  push(1,0,64,true);assert.deepEqual(new Uint8Array(await result),bytes);manager.clear();
});
test('CORS-hidden Content-Range restarts once without appending unverified bytes',async()=>{
  const {state,manager,spec,push}=fixture();
  const result=manager.request(spec);
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,12);await until(()=>manager.snapshot()[0]?.received===12);
  manager.action(manager.snapshot()[0].id,'pause');
  await until(()=>manager.snapshot()[0]?.state==='paused');
  state.hiddenRange=true;manager.action(manager.snapshot()[0].id,'resume');
  await until(()=>state.media.length===3&&manager.snapshot()[0]?.state==='downloading');
  assert.deepEqual(state.media.map(m=>m.requested),[0,12,0]);
  assert.equal(manager.snapshot()[0].received,0);
  push(2,0,64,true);assert.deepEqual(new Uint8Array(await result),bytes);manager.clear();
});
test('invalid range and checksum fail closed and discard buffers',async()=>{
  for(const scenario of ['range','checksum']){
    const {state,manager,spec,push}=fixture();
    const result=manager.request(spec);const rejected=assert.rejects(result,{code:scenario==='range'?'RANGE':'CHECKSUM'});
    await until(()=>manager.snapshot()[0]?.state==='downloading');
    if(scenario==='range'){
      push(0,0,10);await until(()=>manager.snapshot()[0]?.received===10);
      manager.action(manager.snapshot()[0].id,'pause');await until(()=>manager.snapshot()[0]?.state==='paused');
      state.badRange=true;manager.action(manager.snapshot()[0].id,'resume');
    }else{state.media[0].controller.enqueue(new Uint8Array(64));state.media[0].controller.close();}
    await rejected;assert.deepEqual(manager.snapshot(),[]);
  }
});
test('cancel, logout, account switch, revocation and version change never deliver bytes',async()=>{
  for(const scenario of ['cancel','logout','account','revoked','version']){
    const {state,manager,spec,push}=fixture({checkMs:10});
    const result=manager.request(spec);
    const rejected=assert.rejects(result,e=>['CANCELLED','AUTH_REQUIRED','CHANGED'].includes(e.code));
    await until(()=>manager.snapshot()[0]?.state==='downloading');
    push(0,0,8);await until(()=>manager.snapshot()[0]?.received===8);
    if(scenario==='cancel')manager.action(manager.snapshot()[0].id,'cancel');
    if(scenario==='logout')manager.clear();
    if(scenario==='account')state.account='other';
    if(scenario==='revoked')state.deny=true;
    if(scenario==='version')state.version='2';
    await rejected;assert.deepEqual(manager.snapshot(),[]);
  }
});
test('paused buffers expire and unverifiable versions restart rather than resume',async()=>{
  const {state,manager,spec,push}=fixture({retentionMs:30});
  state.version='';
  const result=manager.request(spec);const rejected=assert.rejects(result,{code:'EXPIRED'});
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,10);await until(()=>manager.snapshot()[0]?.received===10);
  manager.action(manager.snapshot()[0].id,'pause');
  await until(()=>manager.snapshot()[0]?.state==='paused');
  assert.equal(manager.snapshot()[0].received,0);assert.equal(manager.snapshot()[0].resumesBytes,false);
  await rejected;assert.deepEqual(manager.snapshot(),[]);
});
test('missing checksum fails closed and paused revocation discards retained bytes',async()=>{
  {
    const {state,manager,spec}=fixture();state.sha='';
    await assert.rejects(manager.request({...spec,sha256:undefined}),{code:'CHECKSUM'});
    assert.equal(state.media.length,0);
  }
  {
    const {state,manager,spec,push}=fixture({checkMs:10});
    const result=manager.request(spec);const rejected=assert.rejects(result,{code:'AUTH_REQUIRED'});
    await until(()=>manager.snapshot()[0]?.state==='downloading');
    push(0,0,10);await until(()=>manager.snapshot()[0]?.received===10);
    manager.action(manager.snapshot()[0].id,'pause');await until(()=>manager.snapshot()[0]?.state==='paused');
    state.deny=true;await rejected;assert.deepEqual(manager.snapshot(),[]);
  }
});
test('completed background bytes are reused only after fresh authorization and checksum',async()=>{
  const {state,manager,spec,push}=fixture();
  const first=manager.request(spec);
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,64,true);const bytes=await first;
  assert.equal(manager.snapshot()[0].state,'ready');
  const second=await manager.request(spec);
  assert.deepEqual(new Uint8Array(second),new Uint8Array(bytes));
  assert.equal(state.media.length,1);
  await manager.confirm(spec,second);
  state.deny=true;
  await assert.rejects(manager.request(spec),{code:'AUTH_REQUIRED'});
  await assert.rejects(manager.confirm(spec,second),{code:'AUTH_REQUIRED'});
  manager.clear();
});
test('ready expiry, changed version and tampered bytes never bypass checks',async()=>{
  for(const scenario of ['expiry','version','tamper']){
    const {state,manager,spec,push}=fixture({retentionMs:scenario==='expiry'?30:300000});
    const first=manager.request(spec);
    await until(()=>manager.snapshot()[0]?.state==='downloading');
    push(0,0,64,true);const result=await first;
    if(scenario==='expiry'){
      await until(()=>manager.snapshot().length===0);
      await assert.rejects(manager.confirm(spec,result),{code:'AUTH_REQUIRED'});
    }else if(scenario==='version'){
      state.version='2';
      await assert.rejects(manager.confirm(spec,result),{code:'CHANGED'});
    }else{
      new Uint8Array(result)[0]^=1;
      await assert.rejects(manager.request(spec),{code:'CHECKSUM'});
      assert.deepEqual(manager.snapshot(),[]);
    }
    manager.clear();
  }
});
test('late preflight from a previous account cannot clear a newer transfer',async()=>{
  const {state,manager,spec,push}=fixture();
  let release;
  const gate=new Promise(r=>{release=r;});
  const old=manager.request({...spec,authorize:async()=>{await gate;return {accountId:'old',token:'fake'};},accountId:'old'});
  const rejected=assert.rejects(old,{code:'AUTH_REQUIRED'});
  const current=manager.request(spec);
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  release();await rejected;
  assert.equal(manager.snapshot()[0].state,'downloading');
  push(0,0,64,true);await current;manager.clear();
});
test('personal legacy MIME and shared-drive requests preserve metadata and media flags',async()=>{
  const {state,manager,spec,push}=fixture();state.mime='application/octet-stream';
  const result=manager.request({...spec,allowLegacyMime:true});
  await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,64,true);await result;
  assert.ok(state.urls.length>1 && state.urls.every(url=>new URL(url).searchParams.get('supportsAllDrives')==='true'));
  manager.clear();
});
test('missing download capability denies access; unversioned ready data is never reused',async()=>{
  {
    const manager=createEpubDownloadManager({checkMs:0,fetchImpl:async()=>Response.json({
      id:'synthetic-file',mimeType:'application/epub+zip',size:'64',version:'1',
      sha256Checksum:sha,trashed:false})});
    await assert.rejects(manager.request({accountId:'owner',fileId:'synthetic-file',
      sha256:sha,authorize:async()=>({accountId:'owner',token:'fake'})}),{code:'AUTH_REQUIRED'});
  }
  const {state,manager,spec,push}=fixture();state.version='';
  const first=manager.request(spec);await until(()=>manager.snapshot()[0]?.state==='downloading');
  push(0,0,64,true);await first;
  const second=manager.request(spec);await until(()=>state.media.length===2);
  push(1,0,64,true);await second;manager.clear();
});


test('service worker claims never reload the live document', async()=>{
  const {readFile}=await import('node:fs/promises');
  const {runInNewContext}=await import('node:vm');
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  const start=html.indexOf("if('serviceWorker'in navigator)");
  const end=html.indexOf('</script>',start);
  assert.ok(start>=0&&end>start,'service worker registration contract');
  const registration=html.slice(start,end);
  const worker=new EventTarget();
  let registrations=0,updates=0,reloads=0;
  worker.register=(url,options)=>{
    assert.equal(url,'./sw.js');
    assert.equal(options.updateViaCache,'none');
    registrations++;
    return Promise.resolve({update:()=>{updates++;return Promise.resolve();}});
  };
  runInNewContext(registration,{navigator:{serviceWorker:worker},location:{reload:()=>reloads++}});
  await new Promise(resolve=>setImmediate(resolve));
  worker.dispatchEvent(new Event('controllerchange'));
  worker.dispatchEvent(new Event('controllerchange'));
  assert.equal(registrations,1);
  assert.equal(updates,1);
  assert.equal(reloads,0,'a claim must preserve in-memory downloads and playback');
  assert.doesNotThrow(()=>runInNewContext(registration,{navigator:{}}));
});
