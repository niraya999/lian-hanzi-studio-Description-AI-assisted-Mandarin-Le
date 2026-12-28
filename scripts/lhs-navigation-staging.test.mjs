import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assetParity,buildOverlay,sha,runtimePaths,validateChanges,candidate,predecessor,base} from './lhs-navigation-staging.mjs';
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


test('asset audit reports only pinned public paths and hashes, including missing and changed assets',()=>{
  const {old,map}=fixture();
  map['/index.html']=Buffer.from('changed').toString('base64');
  delete map['/sw.js'];map['/fixture/replacement']=Buffer.from('replacement').toString('base64');
  const source=Buffer.from('const assets='+JSON.stringify(map,null,2)+';');
  const files=assetParity(source,old,sha(source));
  assert.equal(files.length,5);
  assert.deepEqual(Object.keys(files[0]).sort(),['actualSha256','expectedSha256','path']);
  assert.notEqual(files.find(x=>x.path==='index.html').actualSha256,files.find(x=>x.path==='index.html').expectedSha256);
  assert.equal(files.find(x=>x.path==='sw.js').actualSha256,null);
  assert.throws(()=>assetParity(source,old,'0'.repeat(64)),/BASELINE_HASH/);
});

test('audit mode performs GET only, returns hashes and never reaches upload',async()=>{
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const dir=mkdtempSync(join(tmpdir(),'lhs-asset-audit-test-'));
  try{
    const git=(...args)=>execFileSync('git',args,{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
    const map={};
    for(const p of runtimePaths.filter(p=>p!=='lhs-eduverse-workspace.js'))
      map['/'+p]=git('show',predecessor+':'+p).toString('base64');
    map['/index.html']=Buffer.from('synthetic staged index').toString('base64');
    for(let i=0;Object.keys(map).length<47;i++)map['/fixture/'+i]=Buffer.from('asset '+i).toString('base64');
    const source=Buffer.from('const assets='+JSON.stringify(map,null,2)+';');
    const sourcePath=join(dir,'source.bin'),preload=join(dir,'mock.mjs');
    writeFileSync(sourcePath,source);
    writeFileSync(preload,`
      import {readFileSync} from 'node:fs';
      const id='11111111-1111-1111-1111-111111111111',dep='22222222-2222-2222-2222-222222222222';
      globalThis.fetch=async(url,init={})=>{
        if(init.method&&init.method!=='GET')throw Error('WRITE_ATTEMPT');
        const u=new URL(url);let result;
        if(u.pathname.endsWith('/scripts/lhs-r6-staging/deployments'))result={deployments:[{id:dep,versions:[{version_id:id,percentage:100}]}]};
        else if(u.pathname.endsWith('/workers/lhs-r6-staging/versions'))result={versions:[{id}]};
        else if(u.pathname.endsWith('/workers/lhs-r6-staging/versions/'+id)&&u.search==='?include=modules')
          result={id,modules:[{content_base64:readFileSync(process.env.MOCK_SOURCE).toString('base64')}]};
        else throw Error('UNEXPECTED_REQUEST');
        return {ok:true,status:200,json:async()=>({success:true,result})};
      };
    `);
    const env={PATH:process.env.PATH,RELEASE_MODE:'audit-assets',STAGING_DEPLOY_ENABLED:'false',
      CLOUDFLARE_API_TOKEN:'cfat_synthetic_not_a_credential',CF_ACCOUNT_ID:'0'.repeat(32),
      STAGING_QA_NAMESPACE:'/__edlqa_'+'0'.repeat(32),STAGING_OWNER_EMAIL:'test@example.invalid',
      STAGING_PREVIOUS_VERSION:'11111111-1111-1111-1111-111111111111',
      STAGING_PREVIOUS_DEPLOYMENT:'22222222-2222-2222-2222-222222222222',
      STAGING_BASELINE_SHA256:sha(source),MOCK_SOURCE:sourcePath};
    const script=fileURLToPath(new URL('./lhs-navigation-staging.mjs',import.meta.url));
    const run=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,script],{env,encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);
    const output=JSON.parse(run.stdout);
    assert.deepEqual(Object.keys(output),['files']);assert.equal(output.files.length,5);
    assert.notEqual(output.files.find(x=>x.path==='index.html').actualSha256,output.files.find(x=>x.path==='index.html').expectedSha256);
    assert.ok(!run.stdout.includes('synthetic staged index'));
    const denied=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,script],
      {env:{...env,STAGING_DEPLOY_ENABLED:'true'},encoding:'utf8'});
    assert.equal(denied.status,1);assert.equal(JSON.parse(denied.stderr).reason,'AUDIT_DEPLOY_ENABLED');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
