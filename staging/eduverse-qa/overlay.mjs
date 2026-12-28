import {buildOverlay,sha,runtimePaths,qaSupportPaths} from '../../scripts/lhs-navigation-staging.mjs';
import {assetEntries} from '../../scripts/lhs-staging-release.mjs';

// Read-only pins from the successful protected staging run. The source digest
// is reconstructed from the hash-pinned predecessor and trusted build;
// that run independently checked uploaded source against the built bytes.
export const pins=Object.freeze({
  version:'ff587c75-3d5a-4ca0-8635-0ad5a5d7644e',
  deployment:'06a6b591-8c7c-4d41-a62d-6a1b746f7607',
  source:'c3b478e5fe8112ce7f067d165d26e3af7f3da130ea0fce341e57f41ad3eb2d68',
  predecessorSource:'e7cba4719acd001f1219bac70c8f9e94170208fe3ee3377bfaaf6993d0317687'
});
const check=(ok,code)=>{if(!ok)throw Error(code);};
const once=(s,a,b)=>{check(s.split(a).length===2,'OVERLAY_MARKER');return s.replace(a,b);};
export const uiHashes=Object.freeze({
  'index.html':'42b236bb919e20271d68b7c7f0883aea1c36519737a28693f524d8cb94a7ee6c',
  'app.mjs':'824e3b629d6f552cef7903b187c19cab634dcd135be36a1fd5766a933a8387c6',
  'dashboard.css':'08a91449751e94be0af22b61ab1a7d898e63327c70fe7b8c4bd0fd54a5fcab8b'
});
export function verifyUi(ui){
  check(ui&&Object.keys(ui).sort().join()===Object.keys(uiHashes).sort().join(),'UI_PATHS');
  for(const [p,hash] of Object.entries(uiHashes))check(Buffer.isBuffer(ui[p])&&sha(ui[p])===hash,'UI_HASH');
  return Object.fromEntries(Object.entries(ui).map(([p,b])=>[p,b.toString('utf8')]));
}
export function prepareOverlay(predecessorSource,oldFiles,newFiles,namespace){
  const corrected=buildOverlay(predecessorSource,oldFiles,newFiles,pins.predecessorSource,namespace);
  const entries=assetEntries(corrected.source,sha(newFiles.get('living-book-engine/epub-reader.mjs')));
  const shell=entries.find(x=>x.path==='/download-qa.html');
  check(shell&&entries.length===51,'CURRENT_LAYOUT');
  let html=Buffer.from(shell.value,'base64').toString('utf8');
  const labels=entries.filter(x=>/^\/living-book-engine\/[A-Za-z0-9_-]+\/epub-reader\.mjs$/.test(x.path));
  check(labels.length===1,'READER_ALIAS');
  const label=labels[0].path.split('/')[2];
  html=once(html,'./living-book-engine/?embedded=1','./living-book-engine/'+label+'/?embedded=1');
  html=once(html,'./living-book-engine/epub-download-bootstrap.mjs',
    namespace+'/living-book-engine/'+label+'/epub-download-bootstrap.mjs');
  const old64=Buffer.from(html).toString('base64');
  const prior=Buffer.from(once(corrected.source.toString('utf8'),JSON.stringify(shell.value),JSON.stringify(old64)));
  check(sha(prior)===pins.source,'CURRENT_SOURCE_HASH');
  return {source:corrected.source,previousSource:prior,paths:corrected.paths};
}

// Offline gate for a future separately approved upload. No API calls or
// credential handling. A new D1 binding is never inferred from a name.
export function verifyCurrentSnapshot({active,latest,deployment,source,bindings}){
  check(active===pins.version&&latest===pins.version&&deployment===pins.deployment,'STAGE_DRIFT');
  check(sha(source)===pins.source,'CURRENT_SOURCE_HASH');
  const names=(bindings??[]).map(b=>b.name+':'+b.type).sort();
  const expected=['ASSETS:assets','GOOGLE_CLIENT_ID:plain_text','LIMIT_SALT:secret_text',
    'MEMBER_ORIGIN:plain_text','MEMBER_SESSIONS:d1','PILOT_ENABLED:plain_text',
    'PILOT_HOSTED_DOMAIN:plain_text','STAGING_ONLY:plain_text','STAGING_TEST_EMAILS:plain_text'].sort();
  check(JSON.stringify(names)===JSON.stringify(expected),'BINDING_DRIFT');
  return true;
}
// Package only the isolated QA entry and the unchanged shared dashboard handler.
// No upload is performed here. A future reviewed workflow must validate these
// modules and the separately verified isolated D1 binding before deployment.
export function packageModules(source,wrapper,dashboard,ui){
  check(Buffer.isBuffer(source)&&typeof wrapper==='string'&&typeof dashboard==='string','MODULE_INPUT');
  const qa=once(wrapper,"import dashboard from '../../member-session/eduverse-dashboard-worker.mjs';",
    "import dashboard from './eduverse-dashboard.js';");
  check(!/^\s*import\s/m.test(dashboard)&&/export default/.test(dashboard),'DASHBOARD_MODULE');
  const verifiedUi=verifyUi(ui);
  const modules=new Map([
    ['qa-entry.js',Buffer.from("import legacy from './stage-s1-entry.js';\nimport {createStagingEduverse} from './qa-eduverse.js';\nimport ui from './qa-ui.js';\nexport default createStagingEduverse(legacy,{ui});\n")],
    ['qa-ui.js',Buffer.from('export default '+JSON.stringify(verifiedUi)+';\n')],
    ['stage-s1-entry.js',source],['qa-eduverse.js',Buffer.from(qa)],['eduverse-dashboard.js',Buffer.from(dashboard)]
  ]);
  return {modules,hashes:Object.fromEntries([...modules].map(([name,bytes])=>[name,sha(bytes)]))};
}
export {runtimePaths,qaSupportPaths};
