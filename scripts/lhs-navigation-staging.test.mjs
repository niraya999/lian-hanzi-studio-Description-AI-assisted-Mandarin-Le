import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assetParity,buildOverlay,qaLayout,sha,runtimePaths,qaSupportPaths,validateChanges,candidate,predecessor,base} from './lhs-navigation-staging.mjs';
import {assetEntries} from './lhs-staging-release.mjs';

const ns='/__edlqa_'+'0'.repeat(32);
const sourceFor=map=>Buffer.from('const namespace='+JSON.stringify(ns)+';const assets='+JSON.stringify(map,null,2)+';');
function fixture(real=false){
  const old=new Map(),next=new Map(),map={};
  const git=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  for(const p of runtimePaths){
    if(p!=='lhs-eduverse-workspace.js')old.set(p,real?git(predecessor,p):Buffer.from('old '+p));
    next.set(p,real?git(candidate,p):Buffer.from(p==='index.html'
      ?'<html><iframe src="./living-book-engine/?embedded=1"></iframe><script src="./living-book-engine/epub-download-bootstrap.mjs?v=download-3"></script><script src="./member-session-ui.js"></script><script src="./bcs/deity-gallery.js?v=4"></script><script src="./lhs-eduverse-workspace.js"></script></html>'
      :p==='living-book-engine/index.html'?'<html><a href="../">Back</a></html>':'new '+p));
  }
  for(const p of qaSupportPaths)next.set(p,real?git(candidate,p):Buffer.from('support '+p));
  const aliases={'index.html':'/fixture-shell.html','living-book-engine/epub-reader.mjs':'/living-book-engine/fixture/epub-reader.mjs',
    'living-book-engine/index.html':'/living-book-engine/fixture/index.html'};
  for(const [p,k] of Object.entries(aliases))map[k]=old.get(p).toString('base64');
  for(let i=0;Object.keys(map).length<47;i++)map['/fixture/asset'+i]=Buffer.from('asset '+i).toString('base64');
  const source=sourceFor(map);
  const hashes=Object.fromEntries(Object.keys(aliases).map(p=>[p,sha(old.get(p))]));
  return {old,next,map,source,hashes,aliases};
}
test('isolated aliases replace only reviewed QA entries and add isolated scripts',()=>{
  const f=fixture(),result=buildOverlay(f.source,f.old,f.next,sha(f.source),ns,f.hashes);
  assert.equal(result.paths.length,55);
  const entries=new Map(assetEntries(result.source,sha(f.next.get('living-book-engine/epub-reader.mjs'))).map(x=>[x.path,x.value]));
  const changed=new Set(Object.values(f.aliases));
  for(const [p,v] of Object.entries(f.map))if(!changed.has(p))assert.equal(entries.get(p),v);
  assert.equal(entries.get('/living-book-engine/fixture/epub-reader.mjs'),f.next.get('living-book-engine/epub-reader.mjs').toString('base64'));
  const shell=Buffer.from(entries.get('/fixture-shell.html'),'base64').toString();
  assert.ok(shell.includes('./living-book-engine/?embedded=1'));
  for(const p of ['member-session-ui.js','lhs-eduverse-workspace.js','sw.js','bcs/deity-gallery.js'])
    assert.equal(entries.get('/fixture/'+p),f.next.get(p).toString('base64'));
  assert.ok(shell.includes(ns+'/fixture/member-session-ui.js'));
  assert.ok(shell.includes(ns+'/fixture/lhs-eduverse-workspace.js'));
  assert.ok(shell.includes('./living-book-engine/epub-download-bootstrap.mjs?v=download-3'));
  for(const p of qaSupportPaths)
    assert.equal(entries.get('/living-book-engine/fixture/'+p.split('/').at(-1)),f.next.get(p).toString('base64'));
  assert.ok(Buffer.from(entries.get('/living-book-engine/fixture/index.html'),'base64').toString().includes('href="'+ns+'/fixture-shell.html?'));
});
test('audit reports hashes for the actual aliases without exposing namespace or source',()=>{
  const f=fixture(),files=assetParity(f.source,f.old,sha(f.source),ns,f.hashes);
  assert.equal(files.length,7);
  for(const x of files.slice(0,1))assert.equal(x.actualSha256,x.expectedSha256);
  assert.equal(files.find(x=>x.path==='member-session-ui.js').actualSha256,null);
  assert.ok(!JSON.stringify(files).includes(ns));
  f.map['/fixture-shell.html']=Buffer.from('changed').toString('base64');
  const changed=sourceFor(f.map);
  assert.throws(()=>assetParity(changed,f.old,sha(changed),ns,f.hashes),/QA_SHELL_LAYOUT/);
  assert.throws(()=>buildOverlay(changed,f.old,f.next,sha(changed),ns,f.hashes),/QA_SHELL_LAYOUT/);
});
test('rejects wrong namespace, root-only layouts, collisions and source drift',()=>{
  let f=fixture();
  assert.throws(()=>qaLayout(f.source,f.old,sha(f.source),'/wrong'),/QA_NAMESPACE/);
  assert.throws(()=>qaLayout(f.source,f.old,sha(f.source),'/__edlqa_'+'1'.repeat(32)),/QA_NAMESPACE_BINDING/);
  assert.throws(()=>qaLayout(f.source,f.old,'0'.repeat(64),ns),/BASELINE_HASH/);
  delete f.map['/fixture-shell.html'];f.map['/index.html']=f.old.get('index.html').toString('base64');
  let src=sourceFor(f.map);
  // A root index can match the hash, but cannot stand in for the historical alias.
  assert.throws(()=>buildOverlay(src,f.old,f.next,sha(src),ns,f.hashes),/QA_(SHELL_LAYOUT|LAYOUT)/);
  f=fixture();delete f.map['/fixture/asset0'];f.map['/fixture/member-session-ui.js']='YWJj';
  src=sourceFor(f.map);
  assert.throws(()=>buildOverlay(src,f.old,f.next,sha(src),ns,f.hashes),/QA_NEW_PATH_COLLISION/);
  assert.throws(()=>validateChanges([...runtimePaths,'unexpected.js']),/CANDIDATE_DIFF/);
});
test('rejects ambiguous historical shell aliases even when their bytes match',()=>{
  const f=fixture();
  delete f.map['/fixture/asset0'];
  f.map['/another-shell.html']=f.map['/fixture-shell.html'];
  const src=sourceFor(f.map);
  assert.throws(()=>buildOverlay(src,f.old,f.next,sha(src),ns,f.hashes),/QA_SHELL_LAYOUT/);
});
test('reuses only exact pinned support assets and rejects conflicting copies',()=>{
  const f=fixture(),key='/living-book-engine/fixture/epub-download-manager.mjs';
  f.map[key]=f.next.get('living-book-engine/epub-download-manager.mjs').toString('base64');
  delete f.map['/fixture/asset0'];
  let src=sourceFor(f.map);
  assert.equal(buildOverlay(src,f.old,f.next,sha(src),ns,f.hashes).paths.length,54);
  f.map[key]=Buffer.from('different').toString('base64');src=sourceFor(f.map);
  assert.throws(()=>buildOverlay(src,f.old,f.next,sha(src),ns,f.hashes),/QA_SUPPORT_MISMATCH/);
});
test('pinned candidate transforms against a faithful QA alias fixture',()=>{
  const f=fixture(true),result=buildOverlay(f.source,f.old,f.next,sha(f.source),ns,f.hashes);
  assert.equal(result.paths.length,55);
  assert.ok(result.source.length>0);
  validateChanges(execFileSync('git',['diff','--name-only',base,candidate],{encoding:'utf8'}).trim().split(/\r?\n/));
});
// Optional owner-local regression against the retained, hash-pinned module.
// Neither the module nor its private namespace is written to test output.
test('retained staging bundle preserves all unrelated assets',
  {skip:!process.env.LHS_RETAINED_WORKER_MODULE},async()=>{
  const {readFileSync}=await import('node:fs');
  const expected=process.env.LHS_RETAINED_WORKER_SHA256;
  assert.ok(/^[a-f0-9]{64}$/.test(expected??''),'expected source hash required');
  const source=readFileSync(process.env.LHS_RETAINED_WORKER_MODULE);
  assert.ok(sha(source)===expected,'retained source hash mismatch');
  const namespace=source.toString('utf8').match(/"\/__edlqa_[a-f0-9]{32}"/)?.[0]?.slice(1,-1);
  assert.ok(namespace,'namespace binding absent');
  const show=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  const old=new Map(runtimePaths.filter(p=>p!=='lhs-eduverse-workspace.js').map(p=>[p,show(predecessor,p)]));
  const next=new Map([...runtimePaths,...qaSupportPaths].map(p=>[p,show(candidate,p)]));
  const out=buildOverlay(source,old,next,expected,namespace);
  const before=new Map(assetEntries(source,sha(old.get('living-book-engine/epub-reader.mjs'))).map(x=>[x.path,x.value]));
  const after=new Map(assetEntries(out.source,sha(next.get('living-book-engine/epub-reader.mjs'))).map(x=>[x.path,x.value]));
  const oldHashes=new Set(['index.html','living-book-engine/index.html','living-book-engine/epub-reader.mjs'].map(p=>sha(old.get(p))));
  const changed=[...before].filter(([p,v])=>after.get(p)!==v);
  assert.equal(before.size,47);assert.equal(changed.length,3);
  assert.ok(changed.every(([,v])=>oldHashes.has(sha(Buffer.from(v,'base64')))),'unexpected replacement');
  assert.equal([...after.keys()].filter(p=>!before.has(p)).length,4);
  assert.ok(['/index.html','/sw.js','/member-session-ui.js','/living-book-engine/epub-reader.mjs','/living-book-engine/index.html']
    .every(p=>before.get(p)===after.get(p)),'root assets changed');
  assert.throws(()=>buildOverlay(source,old,next,'0'.repeat(64),namespace),/BASELINE_HASH/);
});

// Exercise the actual retained Worker, including its shell transform and
// member-session guard. No network, credentials or private paths are emitted.
test('retained Worker serves the transformed shell only to the authorized fixture',
  {skip:!process.env.LHS_RETAINED_WORKER_MODULE},async()=>{
  const {readFileSync,mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const source=readFileSync(process.env.LHS_RETAINED_WORKER_MODULE);
  const expected=process.env.LHS_RETAINED_WORKER_SHA256;
  assert.ok(/^[a-f0-9]{64}$/.test(expected??'')&&sha(source)===expected,'retained hash');
  const namespace=source.toString('utf8').match(/"\/(?:__edlqa_[a-f0-9]{32})"/)?.[0]?.slice(1,-1);
  assert.ok(namespace,'namespace binding absent');
  const show=(ref,p)=>execFileSync('git',['show',ref+':'+p],{maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']});
  const old=new Map(runtimePaths.filter(p=>p!=='lhs-eduverse-workspace.js').map(p=>[p,show(predecessor,p)]));
  const next=new Map([...runtimePaths,...qaSupportPaths].map(p=>[p,show(candidate,p)]));
  const out=buildOverlay(source,old,next,expected,namespace);
  const dir=mkdtempSync(join(tmpdir(),'lhs-shell-guard-'));
  try{
    const file=join(dir,'worker.mjs');writeFileSync(file,out.source);
    const {default:worker}=await import(pathToFileURL(file).href);
    const origin='https://lhs-r6-staging.mrtnhasen.workers.dev';
    const owner='martin@installindonesia.org', cookie='__Host-lhs-member='+'a'.repeat(64);
    const env={STAGING_ONLY:'1',MEMBER_ORIGIN:origin,PILOT_ENABLED:'1',
      PILOT_HOSTED_DOMAIN:'installindonesia.org',STAGING_TEST_EMAILS:owner,
      GOOGLE_CLIENT_ID:'fixture.apps.googleusercontent.com',
      MEMBER_SESSIONS:{prepare(){return {bind(){return {async first(){return {expires:Math.floor(Date.now()/1000)+3600,email:owner};}};}};}}};
    const request=(headers={},path=namespace+'/download-qa.html')=>new Request(origin+path,{headers});
    assert.equal((await worker.fetch(request(),env,{})).status,404);
    const response=await worker.fetch(request({Cookie:cookie}),env,{});
    assert.equal(response.status,200,'authorized shell');
    assert.match(response.headers.get('cache-control'),/no-store/);
    const html=await response.text();
    assert.ok(html.includes(namespace+'/living-book-engine/s1-qa/?embedded=1'),'reader route');
    assert.ok(!html.includes("navigator.serviceWorker.register('./sw.js'"),'QA SW disabled');
    assert.equal((await worker.fetch(request({Cookie:cookie},namespace+'/unknown'),env,{})).status,404);
    const denied={...env,STAGING_TEST_EMAILS:'other@example.invalid'};
    assert.equal((await worker.fetch(request({Cookie:cookie}),denied,{})).status,404);
    // The retained staging module has no Eduverse teacher handler or D1 binding.
    // Do not mistake a connected Drive UI for an available dashboard backend.
    const moduleText=source.toString('utf8');
    assert.ok(!moduleText.includes('/api/eduverse-d1/teacher')&&!moduleText.includes('EDUVERSE_DB'),
      'unexpected Eduverse backend in pinned staging module');
    assert.ok(!env.EDUVERSE_DB,'no production database in the fixture');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('missing credentials and disabled deploy fail before network',()=>{
  const script=fileURLToPath(new URL('./lhs-navigation-staging.mjs',import.meta.url));
  for(const [mode,reason] of [['deploy','DEPLOY_DISABLED'],['preflight','AUTH_CONFIG'],['invalid','MODE']]){
    const run=spawnSync(process.execPath,[script],{encoding:'utf8',env:{PATH:process.env.PATH,RELEASE_MODE:mode}});
    assert.equal(run.status,1);assert.equal(JSON.parse(run.stderr).reason,reason);
  }
});
test('audit performs GET only and emits sanitized alias hashes',async()=>{
  const {mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const {pathToFileURL}=await import('node:url');
  const dir=mkdtempSync(join(tmpdir(),'lhs-qa-alias-test-'));
  try{
    const f=fixture(true),sourcePath=join(dir,'source.bin'),preload=join(dir,'mock.mjs');
    writeFileSync(sourcePath,f.source);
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
      STAGING_QA_NAMESPACE:ns,STAGING_OWNER_EMAIL:'test@example.invalid',
      STAGING_PREVIOUS_VERSION:'11111111-1111-1111-1111-111111111111',
      STAGING_PREVIOUS_DEPLOYMENT:'22222222-2222-2222-2222-222222222222',
      STAGING_BASELINE_SHA256:sha(f.source),MOCK_SOURCE:sourcePath};
    const script=fileURLToPath(new URL('./lhs-navigation-staging.mjs',import.meta.url));
    const run=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,script],{env,encoding:'utf8'});
    assert.equal(run.status,0,run.stderr);const output=JSON.parse(run.stdout);
    assert.deepEqual(Object.keys(output),['files']);assert.equal(output.files.length,7);
    assert.equal(output.files.find(x=>x.path==='living-book-engine/epub-reader.mjs').actualSha256,sha(f.old.get('living-book-engine/epub-reader.mjs')));
    assert.ok(!run.stdout.includes(ns)&&!run.stdout.includes('fixture.html'));
    const denied=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,script],
      {env:{...env,STAGING_DEPLOY_ENABLED:'true'},encoding:'utf8'});
    assert.equal(denied.status,1);assert.equal(JSON.parse(denied.stderr).reason,'AUDIT_DEPLOY_ENABLED');
    // Deploy mode must complete the same strict asset preflight before any POST.
    f.map['/living-book-engine/fixture/index.html']=Buffer.from('changed reader page').toString('base64');
    const corrupted=sourceFor(f.map);writeFileSync(sourcePath,corrupted);
    const mismatch=spawnSync(process.execPath,['--import',pathToFileURL(preload).href,script],
      {env:{...env,RELEASE_MODE:'deploy',STAGING_DEPLOY_ENABLED:'true',STAGING_BASELINE_SHA256:sha(corrupted)},encoding:'utf8'});
    assert.equal(mismatch.status,1);
    assert.equal(JSON.parse(mismatch.stderr).reason,'OLD_ASSET_MISMATCH');
    assert.ok(!mismatch.stdout.includes('upload-intent')&&!mismatch.stdout.includes('deploy-intent'));
  }finally{rmSync(dir,{recursive:true,force:true});}
});
