import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { S1_RELEASES, createSeason1RegistryResolver, resolveSeason1Registry } from '../living-book-engine/season1-registry.mjs';
import { EPUB_BOOKS, publishedBooks } from '../living-book-engine/published-books.mjs';

const session={token:'synthetic',accountId:'ownerA'};
const book=id=>({id,verifiedRelease:true});
const hash=(identifier,sha)=>createHash('sha256').update(JSON.stringify([identifier,sha])).digest('hex');
const synthetic=Object.fromEntries(['act1','act2'].map(id=>{
  const identifier='urn:synthetic:'+id,sha256=createHash('sha256').update(id).digest('hex');
  return [id,{identifier,sha256,name:'synthetic-'+id+'.json',commitment:hash(identifier,sha256)}];
}));
const resolve=createSeason1RegistryResolver(synthetic);
function fixture(id,alter={}){
  const e=synthetic[id],regId='registry_'+id+'_synthetic',fileId='epub_'+id+'_synthetic',md5='a'.repeat(32);
  const file={id:regId,name:e.name,mimeType:'application/json',trashed:false};
  const registry={schemaVersion:1,bookId:id,version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:e.identifier,sha256:e.sha256,epubFileId:fileId,epubMd5:md5,supportedLanguages:['zh-Hant','en','id']};
  const meta={id:fileId,mimeType:'application/epub+zip',md5Checksum:md5,sha256Checksum:e.sha256,trashed:false};
  const calls=[];
  const fetchImpl=async(url,opts)=>{
    calls.push(url);assert.equal(opts.cache,'no-store');assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer synthetic');
    const u=new URL(url);let result;
    if(u.pathname.endsWith('/files')){assert.ok(u.searchParams.get('q').includes(e.name));result=alter.list||{files:[{...file,...alter.file}]};}
    else if(u.pathname.endsWith('/'+regId))result={...registry,...alter.registry};
    else if(u.pathname.endsWith('/'+fileId))result={...meta,...alter.meta};
    else return {ok:false,status:404};
    return {ok:!alter.status,status:alter.status||200,json:async()=>result};
  };
  return {fetchImpl,calls,fileId};
}
for(const id of ['act1','act2']) test(id+' private registry resolves the pinned synthetic edition',async()=>{
  const f=fixture(id);const r=await resolve({book:book(id),session,fetchImpl:f.fetchImpl});
  assert.equal(r.fileId,f.fileId);assert.equal(r.sha256,synthetic[id].sha256);assert.equal(r.accountId,'ownerA');assert.equal(f.calls.length,3);
});
test('fail closed on missing auth, unknown books and denied access',async()=>{
  const f=fixture('act1',{status:403});
  await assert.rejects(resolve({book:book('act1'),session:null,fetchImpl:f.fetchImpl}),{code:'AUTH_REQUIRED'});
  await assert.rejects(resolve({book:book('unknown'),session,fetchImpl:f.fetchImpl}),/Unknown/);
  await assert.rejects(resolve({book:book('act1'),session,fetchImpl:f.fetchImpl}),/denied/);
});
test('ambiguous, staging, wrong edition and altered commitments rejected',async()=>{
  for(const alter of [{list:{files:[]}},{list:{nextPageToken:'next',files:[{},{}]}},{file:{trashed:true}},{registry:{stagingOnly:true}},{registry:{releaseStatus:'DRAFT'}},{registry:{publication:'HOLD'}},{registry:{bookId:'act2'}},{registry:{epubIdentifier:'wrong'}},{registry:{sha256:'b'.repeat(64)}},{registry:{supportedLanguages:['id','en']}}]){
    const f=fixture('act1',alter);await assert.rejects(resolve({book:book('act1'),session,fetchImpl:f.fetchImpl}));
  }
});
test('revocation and metadata mismatch never select an old book',async()=>{
  for(const alter of [{status:403},{meta:{sha256Checksum:'c'.repeat(64)}},{meta:{md5Checksum:'c'.repeat(32)}},{meta:{trashed:true}},{meta:{mimeType:'text/plain'}}]){
    const f=fixture('act2',alter);await assert.rejects(resolve({book:book('act2'),session,fetchImpl:f.fetchImpl}));
  }
});
test('production pins reject synthetic editions; shelf identity remains stable',async()=>{
  const fetchImpl=async url=>({ok:true,status:200,json:async()=>new URL(url).pathname.endsWith('/files')
    ? {files:[{id:'registry_synthetic',name:S1_RELEASES.act1.name,mimeType:'application/json',trashed:false}]}
    : {schemaVersion:1,bookId:'act1',version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:synthetic.act1.identifier,sha256:synthetic.act1.sha256,epubFileId:'epub_synthetic',epubMd5:'a'.repeat(32),supportedLanguages:['zh-Hant','en','id']}});
  await assert.rejects(resolveSeason1Registry({book:book('act1'),session,fetchImpl}),/Invalid or unreleased/);
  assert.deepEqual(publishedBooks.map(b=>b.id),['act1','act2','voices-of-dawn-s02','vod-s02-act2-id']);
  assert.equal(EPUB_BOOKS.act1.bookKey,'vod-act1-mobile-v1-8');assert.equal(EPUB_BOOKS.act2.bookKey,'vod-act2-mobile-v1-1');
  for(const id of ['act1','act2']){assert.equal(EPUB_BOOKS[id].fileId,undefined);assert.equal(EPUB_BOOKS[id].legacyFileId,undefined);assert.match(S1_RELEASES[id].commitment,/^[a-f0-9]{64}$/);}
});
