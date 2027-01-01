const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const base=path.join(__dirname,'vendor');
const hashes=require('./vendor/integrity.json');
test('all pinned local landmark assets match their SHA-256',()=>{
  assert.equal(hashes['hand_landmarker.task'],'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1');
  for(const [file,expected] of Object.entries(hashes)){
    const actual=crypto.createHash('sha256').update(fs.readFileSync(path.join(base,file))).digest('hex');
    assert.equal(actual,expected,file);
  }
});
test('photo editor remains sandboxed and uses local assets only',()=>{
  const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
  assert.match(read('launch.js'),/setAttribute\('sandbox','allow-scripts'\)/);
  assert.doesNotMatch(read('launch.js'),/allow-same-origin/);
  assert.match(read('index.html'),/connect-src 'self'/);
  assert.doesNotMatch(read('atlas.js'),/\b(?:localStorage|sessionStorage|indexedDB|XMLHttpRequest|fetch|sendBeacon)\b/);
});