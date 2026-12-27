import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {assetEntries,sha} from './lhs-staging-release.mjs';

assert.deepEqual(assetEntries(Buffer.from('{"/fixture/demo": "YQ=="}'),sha('a')),
  [{path:'/fixture/demo',value:'YQ=='}]);
assert.throws(()=>assetEntries(Buffer.from('{"/fixture/demo": "YQ=="}'),sha('b')),/ASSET_MAP/);

const script=fileURLToPath(new URL('./lhs-staging-release.mjs',import.meta.url));
for(const [mode,reason] of [['deploy','DEPLOY_DISABLED'],['invalid','MODE'],['preflight','AUTH_CONFIG']]){
  const run=spawnSync(process.execPath,[script],{encoding:'utf8',
    env:{PATH:process.env.PATH,RELEASE_MODE:mode}});
  assert.equal(run.status,1);
  assert.equal(JSON.parse(run.stderr).reason,reason);
}
console.log('fail-closed tests PASS');
