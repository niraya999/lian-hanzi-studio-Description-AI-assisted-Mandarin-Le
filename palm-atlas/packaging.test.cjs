const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
test('site build includes only the complete Palm Atlas runtime',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'lhs-palm-build-'));
  try{
    execFileSync(process.execPath,[path.join(__dirname,'../scripts/copy-palm-atlas.mjs'),tmp]);
    const files=['index.html','atlas.css','atlas.js','lines.js','launch.js','vendor/vision.js',
      'vendor/hand_landmarker.task','vendor/wasm/vision_wasm_nosimd_internal.js',
      'vendor/wasm/vision_wasm_nosimd_internal.wasm','vendor/LICENSE.txt'];
    for(const f of files)assert.deepEqual(fs.readFileSync(path.join(tmp,'palm-atlas',f)),fs.readFileSync(path.join(__dirname,f)),f);
    const headers=fs.readFileSync(path.join(tmp,'_headers'),'utf8');
    assert.match(headers,/^\/palm-atlas\/vendor\/\*\s+Access-Control-Allow-Origin: \*$/m);
    assert.equal(fs.existsSync(path.join(tmp,'palm-atlas','browser-test.cjs')),false);
    for(const workflow of ['build-preview.yml','deploy-pages.yml']){
      assert.match(fs.readFileSync(path.join(__dirname,'../.github/workflows',workflow),'utf8'),/node scripts\/copy-palm-atlas\.mjs dist/);
    }
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});