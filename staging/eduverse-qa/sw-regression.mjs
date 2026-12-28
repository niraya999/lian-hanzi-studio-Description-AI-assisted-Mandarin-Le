import {execFileSync} from 'node:child_process';
import {candidate} from '../../scripts/lhs-navigation-staging.mjs';

// Run the candidate's unmodified privacy assertions against its own SW bytes,
// without checking out or replacing any root files.
const show=p=>execFileSync('git',['show',candidate+':'+p],{encoding:'utf8',maxBuffer:16*1024*1024});
const original=show('tests/sw-cache-privacy.test.mjs');
const marker="readFileSync(new URL('../sw.js',import.meta.url),'utf8')";
if(original.split(marker).length!==2)throw Error('SW_TEST_LAYOUT');
let source=original.replace(marker,()=>JSON.stringify(show('sw.js')));
for(const p of ['bcs/deity-gallery.js','member-session-ui.js']){
  const expression="readFileSync(new URL('../"+p+"',import.meta.url),'utf8')";
  if(source.split(expression).length!==2)throw Error('SW_TEST_LAYOUT');
  source=source.replace(expression,()=>JSON.stringify(show(p)));
}
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
