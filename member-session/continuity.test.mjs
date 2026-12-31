import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const __dirname=path.dirname(fileURLToPath(import.meta.url));
import vm from 'node:vm';
const source=fs.readFileSync(path.join(__dirname,'../member-session-ui.js'),'utf8');
async function settle(){for(let i=0;i<8;i++)await new Promise(r=>setImmediate(r));}
async function fixture({mode='success',workspace=false,initial=false}={}){
  let cookie=initial,connected=mode!=='disconnected',nav=[],calls=[],popups=[],elements=new Map();
  function element(id){
    if(!elements.has(id))elements.set(id,{listeners:{},setAttribute(){},replaceChildren(){},
      addEventListener(type,fn){this.listeners[type]=fn;}});
    return elements.get(id);
  }
  const location={search:'?memberPilot=1',hash:'',assign:url=>nav.push(url)};
  const document={readyState:'complete',hidden:false,getElementById:element,
    addEventListener(){},dispatchEvent(){}};
  const window={lhsDriveBroker:{connected:()=>connected,getAccessToken:async()=>({token:'synthetic-only'})},
    addEventListener(){},open(){const p={closed:false,close(){this.closed=true;},location:{replace:u=>nav.push(u)}};popups.push(p);return p;}};
  if(workspace)window.lhsOpenEduverseWorkspace=()=>nav.push('workspace');
  async function fetch(url){
    calls.push(url);
    let status=200,body;
    if(url==='/api/member-session')body={ready:true,authenticated:cookie,expires:cookie?Math.floor(Date.now()/1000)+600:null};
    else if(url.endsWith('/drive-login')){
      if(mode==='denied'){status=403;body={error:'NOT_ALLOWED'};}
      else if(mode==='client'||mode==='scope'){status=403;body={error:'NOT_ALLOWED',reason:mode==='client'?'CLIENT':'SCOPE'};}
      else if(mode==='unenrolled'){status=403;body={error:'MEMBER_NOT_ENROLLED'};}
      else if(mode==='unavailable'){status=503;body={error:'GOOGLE_UNAVAILABLE'};}
      else {if(mode!=='cookie-blocked')cookie=true;body={authenticated:true,expires:Math.floor(Date.now()/1000)+600};}
    }else {status=401;body={};}
    return {ok:status===200,status,headers:{get:()=> 'application/json'},json:async()=>body};
  }
  vm.runInNewContext(source,{window,document,location,fetch,URLSearchParams,AbortController,Event,setTimeout:()=>1,clearTimeout(){}});
  await settle();
  return {nav,calls,popups,element,expire(){cookie=false;},async click(external=false){
    const a=element('openEduverse');a.href='./eduverse/';a.target=external?'_blank':'';
    let prevented=false;a.listeners.click({currentTarget:a,button:0,preventDefault(){prevented=true;}});
    await settle();assert.equal(prevented,true);
  }};
}
test('verified bridge precedes navigation',async()=>{
  const f=await fixture();await f.click();
  assert.deepEqual(f.calls.filter(x=>x.startsWith('/api/member-session')),['/api/member-session','/api/member-session/drive-login','/api/member-session']);
  assert.deepEqual(f.nav,['./eduverse/']);
});
for(const mode of ['denied','client','scope','unenrolled','unavailable','disconnected','cookie-blocked']){
  test(mode+' cannot navigate',async()=>{
    const f=await fixture({mode});await f.click(true);
    assert.deepEqual(f.nav,[]);assert.equal(f.popups[0].closed,true);
    assert.ok(f.element('lhsMemberSessionStatus').textContent);
  });
}
test('diagnostics use fixed messages only',async()=>{
  const client=await fixture({mode:'client'});await client.click();
  assert.match(client.element('lhsMemberSessionStatus').textContent,/OAuth client/);
  const scope=await fixture({mode:'scope'});await scope.click();
  assert.match(scope.element('lhsMemberSessionStatus').textContent,/read-only permission/);
});
test('workspace requires verified server session too',async()=>{
  const bad=await fixture({mode:'denied',workspace:true});await bad.click();assert.deepEqual(bad.nav,[]);
  const good=await fixture({workspace:true});await good.click();assert.deepEqual(good.nav,['workspace']);
});
test('expired previously active session is rechecked',async()=>{
  const f=await fixture({initial:true});f.expire();await f.click();
  assert.ok(f.calls.includes('/api/member-session/drive-login'));assert.deepEqual(f.nav,['./eduverse/']);
});
