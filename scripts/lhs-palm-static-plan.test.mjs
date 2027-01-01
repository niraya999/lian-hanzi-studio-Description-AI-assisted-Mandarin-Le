import test from 'node:test';
import assert from 'node:assert/strict';
import {baselinePin,palmFiles,readCandidate,makePlan,verifyBaseline,sha,safePath,mime} from './lhs-palm-static-plan.mjs';

function fixture(){
  const files=new Map(Object.entries({
    '/index.html':'<button id="openPalmAtlas"></button><script src="./palm-atlas/launch.js?v=1"></script>',
    '/sw.js':'public service worker',
    '/palm-atlas/launch.js':'old launcher',
    '/member-session-ui.js':'member UI',
    '/living-book-engine/index.html':'reader',
    '/living-book-engine/epub-reader.mjs':'reader engine',
    '/living-book-engine/styles.css':'reader css',
    '/unrelated/file.svg':'unrelated'
  }).map(([p,b])=>[p,Buffer.from(b)]));
  const headers=Buffer.from('/unrelated/*\n  Cache-Control: public, max-age=10\n');
  const pin={version:baselinePin.version,deployment:baselinePin.deployment,root:sha(files.get('/index.html'))};
  const manifest=Buffer.from(JSON.stringify({schema:1,complete:true,version:pin.version,deployment:pin.deployment,
    headersSha256:sha(headers),redirectsSha256:null,files:Object.fromEntries([...files].map(([p,b])=>[p,{size:b.length,sha256:sha(b)}]))}));
  const candidate=new Map(palmFiles.map(p=>['/palm-atlas/'+p,Buffer.from('fixture '+p)]));
  return {files,headers,pin,manifest,candidate,hash:sha(manifest)};
}
function plan(f){return makePlan(f.manifest,f.files,f.headers,f.hash,f.candidate,f.pin);}
test('complete manifest preserves unrelated files, reader and SW; only reviewed paths change',()=>{
  const f=fixture(),p=plan(f);
  assert.equal(p.files.size,f.files.size+palmFiles.length-1);
  for(const [k,v] of f.files)if(k!=='/palm-atlas/launch.js')assert.deepEqual(p.files.get(k),v);
  assert.match(p.files.get('/index.html').toString(),/launch\.js\?v=1/);
  assert.equal(p.receipt.previousLaunchSha256,sha(f.files.get('/palm-atlas/launch.js')));
  assert.match(p.headers.toString(),/\/palm-atlas\/vendor\/\*\n  Access-Control-Allow-Origin: \*/);
  assert.ok(p.headers.toString().startsWith(f.headers.toString().trimEnd()));
  assert.equal(Object.keys(p.manifest).length,p.files.size);
  for(const [path,b] of p.files){
    assert.equal(p.manifest[path].size,b.length);
    assert.deepEqual(p.byHash.get(p.manifest[path].hash),b);
    assert.equal(p.uploadIndex[p.manifest[path].hash].contentType,mime(path));
  }
});
test('reject missing, changed, unpinned, incomplete or wrong-version baselines',()=>{
  const f=fixture();
  assert.throws(()=>verifyBaseline(f.manifest,f.files,f.headers,'0'.repeat(64),f.pin),/MANIFEST_PIN/);
  f.files.delete('/sw.js');assert.throws(()=>plan(f),/BASELINE_COUNT/);
  const g=fixture();g.files.set('/sw.js',Buffer.from('changed'));assert.throws(()=>plan(g),/BASELINE_FILE/);
  const h=fixture();h.pin={...h.pin,version:'wrong'};assert.throws(()=>plan(h),/BASELINE_RECEIPT/);
  const j=fixture();j.headers=Buffer.from('changed');assert.throws(()=>plan(j),/BASELINE_RECEIPT/);
});
test('reject unsafe paths, ambiguous root and conflicting CORS rules',()=>{
  for(const p of ['/../x','/api/a','/__private/x','/qa/member-candidate','/member-session/a','/a/.env','/a.sql','//evil'])
    assert.throws(()=>safePath(p),/ASSET_PATH/);
  const f=fixture();f.pin={...f.pin,root:'0'.repeat(64)};assert.throws(()=>plan(f),/ROOT_PIN/);
  const g=fixture();g.candidate.delete('/palm-atlas/launch.js');assert.throws(()=>plan(g),/CANDIDATE_FILES/);
});
test('real pinned candidate contains verified local model and WASM with correct MIME',()=>{
  const files=readCandidate();
  assert.equal(files.size,palmFiles.length);
  assert.ok(files.get('/palm-atlas/vendor/hand_landmarker.task').length>7000000);
  assert.equal(mime('/palm-atlas/vendor/wasm/model.wasm'),'application/wasm');
  assert.equal(mime('/palm-atlas/vendor/hand_landmarker.task'),'application/octet-stream');
  assert.match(files.get('/palm-atlas/launch.js').toString(),/index\.html\?v=2/);
  const f=fixture(),p=makePlan(f.manifest,f.files,f.headers,f.hash,files,f.pin);
  assert.equal(p.files.get('/palm-atlas/vendor/hand_landmarker.task').length,files.get('/palm-atlas/vendor/hand_landmarker.task').length);
});
