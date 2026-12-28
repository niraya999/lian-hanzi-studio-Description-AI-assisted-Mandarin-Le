import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildOverlay,sha,runtimePaths,validateChanges,candidate,predecessor,base} from './lhs-navigation-staging.mjs';
import {assetEntries} from './lhs-staging-release.mjs';

function fixture(){
  const old=new Map(),next=new Map(),map={};
  for(const p of runtimePaths){
    if(p==='lhs-eduverse-workspace.js'){next.set(p,Buffer.from('new workspace'));continue;}
    old.set(p,Buffer.from('old '+p));next.set(p,Buffer.from('new '+p));
    map['/'+p]=old.get(p).toString('base64');
  }
  for(let i=0;Object.keys(map).length<47;i++)map['/fixture/'+i]=Buffer.from('asset '+i).toString('base64');
  const source=Buffer.from('const before=1;\nconst assets='+JSON.stringify(map,null,2)+';\nconst after=2;');
  return {old,next,map,source};
}
test('only pinned runtime entries change and a single new entry is added',()=>{
  const {old,next,map,source}=fixture();
  const result=buildOverlay(source,old,next,sha(source));
  assert.equal(result.paths.length,48);
  const entries=Object.fromEntries(assetEntries(result.source,sha(next.get('living-book-engine/epub-reader.mjs'))).map(x=>[x.path,x.value]));
  for(const [p,v] of Object.entries(map))if(!runtimePaths.includes(p.slice(1)))assert.equal(entries[p],v);
  for(const p of runtimePaths)assert.equal(entries['/'+p],next.get(p).toString('base64'));
  assert.ok(result.source.toString().startsWith('const before=1;'));
  assert.ok(result.source.toString().endsWith('const after=2;'));
});
test('rejects drift, missing old assets, collision and absent candidate bytes',()=>{
  let f=fixture();
  assert.throws(()=>buildOverlay(f.source,f.old,f.next,'0'.repeat(64)),/BASELINE_HASH/);
  f.old.set('index.html',Buffer.from('drift'));
  assert.throws(()=>buildOverlay(f.source,f.old,f.next,sha(f.source)),/OLD_ASSET_MISMATCH/);
  f=fixture();f.next.delete('index.html');
  assert.throws(()=>buildOverlay(f.source,f.old,f.next,sha(f.source)),/NEW_FILE/);
  f=fixture();f.map['/lhs-eduverse-workspace.js']=Buffer.from('collision').toString('base64');
  delete f.map['/fixture/0'];
  f.source=Buffer.from('const assets='+JSON.stringify(f.map,null,2)+';');
  assert.throws(()=>buildOverlay(f.source,f.old,f.next,sha(f.source)),/NEW_PATH_COLLISION/);
});
test('rejects any unreviewed candidate diff',()=>{
  assert.throws(()=>validateChanges([...runtimePaths,'unexpected.js']),/CANDIDATE_DIFF/);
});
test('missing credentials and disabled deploy fail before any network call',()=>{
  const script=fileURLToPath(new URL('./lhs-navigation-staging.mjs',import.meta.url));
  for(const [mode,reason] of [['deploy','DEPLOY_DISABLED'],['preflight','AUTH_CONFIG'],['invalid','MODE']]){
    const run=spawnSync(process.execPath,[script],{encoding:'utf8',env:{PATH:process.env.PATH,RELEASE_MODE:mode}});
    assert.equal(run.status,1);assert.equal(JSON.parse(run.stderr).reason,reason);
  }
});

test('exact pinned Git blobs fit the isolated overlay contract',()=>{
  const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  assert.equal(git('rev-parse',candidate+'^{commit}').toString().trim(),candidate);
  validateChanges(git('diff','--name-only',base,candidate).toString().trim().split(/\r?\n/));
  const old=new Map(),next=new Map(),map={};
  for(const p of runtimePaths){
    next.set(p,git('show',candidate+':'+p));
    if(p!=='lhs-eduverse-workspace.js'){
      old.set(p,git('show',predecessor+':'+p));
      map['/'+p]=old.get(p).toString('base64');
    }
  }
  for(let i=0;Object.keys(map).length<47;i++)map['/fixture/'+i]=Buffer.from('fixture '+i).toString('base64');
  const source=Buffer.from('const assets='+JSON.stringify(map,null,2)+';');
  const result=buildOverlay(source,old,next,sha(source));
  assert.equal(result.paths.length,48);
  const entries=new Map(assetEntries(result.source,sha(next.get('living-book-engine/epub-reader.mjs'))).map(x=>[x.path,x.value]));
  for(const p of runtimePaths)assert.equal(entries.get('/'+p),next.get(p).toString('base64'));
});
