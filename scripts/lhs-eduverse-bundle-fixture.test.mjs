import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {correctRetainedShell,correctShellLayout,pins} from './lhs-eduverse-staging.mjs';
import {assetEntries,sha} from './lhs-staging-release.mjs';
const ns='/__edlqa_'+'0'.repeat(32),label='fixture-label';
const reader=execFileSync('git',['show','9d9cede65ab6722f9709d63a0494a098323bb835:living-book-engine/epub-reader.mjs']);
function fixture(){
  const shell=Buffer.from('<iframe src="./living-book-engine/'+label+'/?embedded=1"></iframe><script src="'+ns+'/living-book-engine/'+label+'/epub-download-bootstrap.mjs"></script>');
  const entries={'/download-qa.html':shell.toString('base64'),
    ['/living-book-engine/'+label+'/epub-reader.mjs']:reader.toString('base64')};
  for(let i=0;Object.keys(entries).length<51;i++)entries['/fixture/asset'+i]=Buffer.from('synthetic asset '+i).toString('base64');
  return {entries,source:()=>Buffer.from('const assets= '+JSON.stringify(entries,null,2)+';')};
}
test('synthetic retained layout corrects only the shell and preserves all other assets',()=>{
  const f=fixture(),source=f.source(),out=correctShellLayout(source,sha(reader),ns);
  const before=new Map(assetEntries(source,sha(reader)).map(x=>[x.path,x.value]));
  const after=new Map(assetEntries(out.source,sha(reader)).map(x=>[x.path,x.value]));
  assert.equal(before.size,51);assert.equal(after.size,51);
  for(const [p,v] of before)if(p!=='/download-qa.html')assert.equal(after.get(p),v);
  const shell=Buffer.from(after.get('/download-qa.html'),'base64').toString();
  assert.ok(shell.includes('./living-book-engine/?embedded=1'));
  assert.ok(shell.includes('./living-book-engine/epub-download-bootstrap.mjs'));
  assert.ok(!shell.includes(ns));
  // Production entry always requires the exact real source pin.
  assert.notEqual(sha(source),pins.source);
  assert.throws(()=>correctRetainedShell(source,sha(reader),ns),/CURRENT_SOURCE_HASH/);
});
test('layout rejects missing or conflicting shell, wrong namespace and reader drift',()=>{
  let f=fixture();assert.throws(()=>correctShellLayout(f.source(),sha(reader),'/__edlqa_'+'1'.repeat(32)),/CURRENT_SHELL/);
  assert.throws(()=>correctShellLayout(f.source(),'f'.repeat(64),ns),/ASSET_MAP/);
  f.entries['/duplicate.html']=f.entries['/download-qa.html'];delete f.entries['/fixture/asset0'];
  assert.throws(()=>correctShellLayout(f.source(),sha(reader),ns),/CURRENT_SHELL/);
  f=fixture();delete f.entries['/download-qa.html'];
  assert.throws(()=>correctShellLayout(f.source(),sha(reader),ns),/CURRENT_LAYOUT/);
});
