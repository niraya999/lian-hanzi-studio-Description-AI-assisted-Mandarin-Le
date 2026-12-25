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
  const state={account:'owner',version:'1',sha,media:[],deny:false,badRange:false,ignoreRange:false};
  const fetchImpl=async(url,init)=>{
    if(state.deny)return new Response(null,{status:403});
    if(!url.includes('alt=media'))return Response.json({id:'synthetic-file',mimeType:'application/epub+zip',
      size:String(bytes.length),version:state.version,sha256Checksum:state.sha,trashed:false,capabilities:{canDownload:true}});
    const offset=Number(init.headers.Range?.match(/bytes=(\d+)-/)?.[1]||0);
    const actual=state.ignoreRange?0:offset;
    const item={offset:actual,requested:offset,controller:null};
    state.media.push(item);
    const stream=new ReadableStream({start(c){item.controller=c;
      init.signal.addEventListener('abort',()=>{try{c.error(new DOMException('Aborted','AbortError'));}catch{}},{once:true});
    }});
    return new Response(stream,{status:actual?206:200,headers:actual?{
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
  assert.equal(state.media.length,2);assert.deepEqual(manager.snapshot(),[]);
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
  push(1,0,64,true);assert.deepEqual(new Uint8Array(await result),bytes);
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
