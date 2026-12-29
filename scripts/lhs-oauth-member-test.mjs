import {mkdtempSync,readdirSync,readFileSync,writeFileSync,cpSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {rewriteBackend,oldClient,pins} from './lhs-oauth-staging.mjs';
import {compiledBridgeFixture,memberWorkerWithCompiledBridge} from './lhs-oauth-compiled-fixture.mjs';
const parent=fileURLToPath(new URL('../member-session/',import.meta.url));
const dir=mkdtempSync(join(parent,'.lhs-oauth-test-'));
try{
  for(const name of readdirSync(parent)){
    if(name.endsWith('.mjs'))cpSync(join(parent,name),join(dir,name));
    if(name==='migrations')cpSync(join(parent,name),join(dir,name),{recursive:true});
  }
  const compiled=rewriteBackend(compiledBridgeFixture(oldClient));
  writeFileSync(join(dir,'worker.mjs'),memberWorkerWithCompiledBridge(
    readFileSync(join(dir,'worker.mjs'),'utf8'),compiled,oldClient));
  const test=join(dir,'worker.test.mjs');
  const extra=[
    "",
    "test('staging bridge rejects old audience, broad scope and wrong owner even with a session',async()=>{",
    "let info={aud:'"+pins.client+"',azp:'"+pins.client+"',sub:'1234',scope:'https://www.googleapis.com/auth/drive.readonly',exp:'1797034800'};",
    "let email='owner@example.com'; const google=async url=>url.includes('tokeninfo')?Response.json(info):Response.json({user:{emailAddress:email}});",
    "const s=system(google),c=await s.challenge(),l=await s.login(c.cookies),cookies=l.headers.getSetCookie()[0].split(';')[0],authorization='Bearer synthetic-token-for-qa-only';",
    "const good={...info}; for(const [i,bad] of [{aud:'"+oldClient+"'},{azp:'"+oldClient+"'},{scope:'https://www.googleapis.com/auth/drive'},{scope:good.scope+' https://www.googleapis.com/auth/drive.file'},{sub:'9999'}].entries()){info={...good,...bad};assert.equal((await s.request('/drive-login',{cookies,authorization})).status,403,'case '+i);}",
    "info=good;email='other@example.com';assert.equal((await s.request('/drive-login',{cookies,authorization})).status,403);email='owner@example.com';assert.equal((await s.request('/drive-login',{cookies,authorization})).status,200);",
    "});"
  ].join('\n');
  writeFileSync(test,readFileSync(test,'utf8').replaceAll(oldClient,pins.client)
    .replace("PILOT_ENABLED:'1',MEMBER_SESSIONS:db","PILOT_ENABLED:'1',STAGING_TEST_EMAILS:'owner@example.com',MEMBER_SESSIONS:db")
    .replaceAll("'../sw.js'","'../../sw.js'").replaceAll("'../index.html'","'../../index.html'")+extra);
  const p=spawnSync(process.execPath,['--test',test],{stdio:'inherit'});
  if(p.status!==0)process.exitCode=p.status??1;
}finally{rmSync(dir,{recursive:true,force:true});}
