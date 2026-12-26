import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createEpubDownloadManager,foregroundMemoryLimit} from '../living-book-engine/epub-download-manager.mjs';

const MiB=1024*1024;
const data=Uint8Array.from({length:64},(_,i)=>i);
const sha=createHash('sha256').update(data).digest('hex');
const wait=async fn=>{for(let n=0;n<200;n++){if(fn())return;await new Promise(r=>setTimeout(r,5));}throw Error('fixture timeout');};
function fixture({size=64,maxBytes=32,foregroundMaxBytes=64,denyMedia=false}={}){
  const state={account:'owner',size,deny:false,media:[],sha};
  const fetchImpl=async(url,init)=>{
    if(state.deny)return new Response(null,{status:403});
    if(!url.includes('alt=media'))return Response.json({id:'synthetic-file',name:'fixture.epub',
      mimeType:'application/epub+zip',size:String(state.size),version:'1',sha256Checksum:state.sha,
      trashed:false,capabilities:{canDownload:true}});
    state.media.push({});
    if(denyMedia)return new Response(null,{status:403});
    const item=state.media.at(-1);
    const stream=new ReadableStream({start(c){item.controller=c;
      init.signal.addEventListener('abort',()=>{try{c.error(new DOMException('Aborted','AbortError'));}catch{}},{once:true});
    }});
    return new Response(stream);
  };
  const manager=createEpubDownloadManager({fetchImpl,checkMs:0,maxBytes,foregroundMaxBytes});
  const spec={accountId:'owner',fileId:'synthetic-file',sha256:sha,allowForeground:true,
    foregroundActive:()=>true,authorize:async()=>({token:'synthetic',accountId:state.account}),validate:async()=>{}};
  return {state,manager,spec};
}
test('foreground policy is bounded by device class',()=>{
  assert.equal(foregroundMemoryLimit({deviceMemory:8}),768*MiB);
  assert.equal(foregroundMemoryLimit({deviceMemory:4}),512*MiB);
  assert.equal(foregroundMemoryLimit({deviceMemory:8,userAgent:'Android Mobile'}),384*MiB);
  assert.equal(foregroundMemoryLimit({}),384*MiB);
});
test('threshold uses foreground only above the background budget and releases after confirm',async()=>{
  for(const maxBytes of [64,63]){
    const {state,manager,spec}=fixture({maxBytes});
    const a=manager.request(spec),b=manager.request(spec);
    await wait(()=>state.media[0]?.controller);
    assert.equal(manager.snapshot()[0].foreground,maxBytes<64);
    assert.equal(state.media.length,1);
    state.media[0].controller.enqueue(data);state.media[0].controller.close();
    const [x,y]=await Promise.all([a,b]);assert.equal(x,y);
    await manager.confirm(spec,x);manager.release(x);
    assert.equal(manager.snapshot().length,maxBytes<64?0:1);
    manager.clear();
  }
});
test('large metadata reaches authorization without allocating an enormous fixture',async()=>{
  const {state,manager,spec}=fixture({size:300*MiB,maxBytes:256*MiB,foregroundMaxBytes:384*MiB,denyMedia:true});
  await assert.rejects(manager.request(spec),{code:'AUTH_REQUIRED'});
  assert.equal(state.media.length,1);assert.deepEqual(manager.snapshot(),[]);
  const tooLarge=fixture({size:385*MiB,maxBytes:256*MiB,foregroundMaxBytes:384*MiB});
  await assert.rejects(tooLarge.manager.request(tooLarge.spec),{code:'SIZE'});
  assert.equal(tooLarge.state.media.length,0);
});
test('foreground is opt-in, bounded, and unavailable to personal-size overrides',async()=>{
  for(const patch of [{allowForeground:false},{maxBytes:32},{foregroundActive:()=>false}]){
    const {state,manager,spec}=fixture();
    await assert.rejects(manager.request({...spec,...patch}),e=>['SIZE','CANCELLED'].includes(e.code));
    assert.equal(state.media.length,0);assert.deepEqual(manager.snapshot(),[]);
  }
});
test('foreground cancel, logout, denied access and checksum failure purge bytes',async()=>{
  for(const scenario of ['cancel','logout','denied','checksum','closed']){
    const {state,manager,spec}=fixture();let active=true;
    const p=manager.request({...spec,foregroundActive:()=>active});
    const rejected=assert.rejects(p,e=>['CANCELLED','AUTH_REQUIRED','CHECKSUM'].includes(e.code));
    await wait(()=>state.media[0]?.controller);
    if(scenario==='cancel')manager.action(manager.snapshot()[0].id,'cancel');
    if(scenario==='logout')manager.clear();
    if(scenario==='denied'){state.account='other';state.media[0].controller.enqueue(data);state.media[0].controller.close();}
    if(scenario==='checksum'){state.media[0].controller.enqueue(new Uint8Array(64));state.media[0].controller.close();}
    if(scenario==='closed'){active=false;state.media[0].controller.enqueue(data);state.media[0].controller.close();}
    await rejected;assert.deepEqual(manager.snapshot(),[]);
  }
});
test('foreground interruption does not retain partial data or offer unsafe resume',async()=>{
  const {state,manager,spec}=fixture();const p=manager.request(spec);
  const rejected=assert.rejects(p,{code:'NETWORK'});
  await wait(()=>state.media[0]?.controller);
  state.media[0].controller.enqueue(data.slice(0,20));await wait(()=>manager.snapshot()[0]?.received===20);
  manager.action(manager.snapshot()[0].id,'pause');assert.equal(manager.snapshot()[0].state,'downloading');
  state.media[0].controller.error(new TypeError('offline'));
  await rejected;assert.deepEqual(manager.snapshot(),[]);
});
