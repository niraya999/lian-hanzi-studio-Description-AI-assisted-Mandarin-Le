import {test} from 'node:test';
import assert from 'node:assert/strict';
import {act2PrivateBooks,isPrivateSeasonBook,resolveAct2Registry,verifyAct2Bytes} from '../season2-act2.mjs';
const book=act2PrivateBooks[0], session={token:'fixture',accountId:'test-account'}, md5='a'.repeat(32);
function mock({status=200,checksum=md5,duplicate=false}={}) {
 return async (url,opts)=>{
  assert.equal(opts.headers.Authorization,'Bearer fixture');
  if(status!==200) return new Response('',{status});
  if(url.includes('name+%3D')||url.includes('name%20')) return Response.json({files:duplicate?[{id:'reg'},{id:'other'}]:[{id:'reg'}]});
  if(url.includes('/reg?alt=')) return Response.json({schemaVersion:1,releaseStatus:'OWNER_APPROVED',bookId:book.id,locale:book.locale,epubFileId:'epub',epubMd5:md5,sha256:'b'.repeat(64)});
  if(url.includes('/reg?')) return Response.json({id:'reg',name:book.registryName,mimeType:'application/json',trashed:false});
  if(url.includes('/epub?')) return Response.json({id:'epub',mimeType:'application/epub+zip',md5Checksum:checksum});
  throw Error('Unexpected request');
 };
}
test('private editions have distinct identities and fail closed',async()=>{
 assert.notEqual(act2PrivateBooks[0].id,act2PrivateBooks[1].id);
 assert.ok(isPrivateSeasonBook(book));
 await assert.rejects(resolveAct2Registry({book,session:{}}),e=>e.code==='AUTH_REQUIRED');
 await assert.rejects(resolveAct2Registry({book,session,fetchImpl:mock({status:403})}),e=>e.code==='AUTH_REQUIRED');
 await assert.rejects(resolveAct2Registry({book,session,fetchImpl:mock({duplicate:true})}),e=>e.code==='REGISTRY_LINK_REQUIRED');
 await assert.rejects(resolveAct2Registry({book,session,fetchImpl:mock({checksum:'b'.repeat(32)})}),/changed/);
});
test('valid private registry is checked against Drive metadata',async()=>{
 assert.deepEqual(await resolveAct2Registry({book,session,fetchImpl:mock()}),{epubFileId:'epub',version:md5,sha256:'b'.repeat(64),accountId:'test-account'});
});

test('downloaded bytes must match the approved SHA-256',async()=>{
 const bytes=new TextEncoder().encode('fixture');
 await verifyAct2Bytes(bytes,'f16d05ec6b29248d2c61adb1e9263f78e4f7bace1b955014a2d17872cfe4064d');
 await assert.rejects(verifyAct2Bytes(bytes,'a'.repeat(64)),/mismatch/);
});

test('automatic mapping recovers zero or ambiguous search results and still checks edition', async () => {
 for (const files of [[],[{id:'reg'},{id:'other'}]]) {
  const normal=mock();
  const fetchImpl=(url,opts)=>url.includes('name+%3D') ? Promise.resolve(Response.json({files})) : normal(url,opts);
  let requests=0;
  const result=await resolveAct2Registry({book,session,fetchImpl,lookupPrivate:async (requested, current)=>{
    requests++;
    assert.equal(requested.id,book.id);
    assert.equal(current,session);
    return 'reg';
  }});
  assert.equal(requests,1);
  assert.equal(result.epubFileId,'epub');
  await assert.rejects(resolveAct2Registry({book,session,fetchImpl,lookupPrivate:async ()=>'https://example.invalid'}),e=>e.code==='REGISTRY_LINK_REQUIRED');
 }
});
