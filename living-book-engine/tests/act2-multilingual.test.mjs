import {test} from 'node:test';
import assert from 'node:assert/strict';
import {act2PrivateBooks,act2MultilingualBook,resolveAct2Registry,isPrivateSeasonBook,lookupPrivateAct2Registry} from '../season2-act2.mjs';
import {publishedBooks,EPUB_BOOKS} from '../published-books.mjs';
import {migrateAct2MultilingualState} from '../act2-multilingual-state.mjs';
const book=act2MultilingualBook,session={token:'fixture',accountId:'one'},sha='d5b55c1a29bb1a2d50733b5219ebe49fa8bdc9a0ccb4bb74e5e40407f99475b6',md5='87d16ac2fbcbdf41614604ee4ab9c4e5';
const record={schemaVersion:1,bookId:book.id,locale:'id-ID',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',epubIdentifier:'urn:vod:s02:act2:multilingual:v1.0',legacyBookIds:act2PrivateBooks.map(x=>x.id),supportedLanguages:['id','en','zh-Hant'],epubFileId:'epub-fixture',epubMd5:md5,sha256:sha};
const mock=(over={},opt={})=>async(url,init)=>{
 assert.equal(init.headers.Authorization,'Bearer fixture');
 if(opt.denied)return new Response('',{status:403});
 if(url.includes('name+%3D'))return Response.json({files:opt.ambiguous?[{id:'reg'},{id:'another'}]:[{id:'reg'}]});
 if(url.includes('/reg?alt=media'))return Response.json({...record,...over});
 if(url.includes('/reg?'))return Response.json({id:'reg',name:opt.old?act2PrivateBooks[1].registryName:book.registryName,mimeType:'application/json',trashed:false});
 if(url.includes('/epub-fixture?'))return Response.json({id:'epub-fixture',mimeType:'application/epub+zip',md5Checksum:opt.md5||md5});
 throw Error('unexpected URI');
};
test('one multilingual shelf, both historical identities retained and private',()=>{
 assert.equal(publishedBooks.length,4);
 assert.equal(publishedBooks.filter(x=>x.id.startsWith('vod-s02-act2')).length,1);
 assert.equal(EPUB_BOOKS.act2PrivateZh.id,'vod-s02-act2-zh');
 assert.ok(act2PrivateBooks.every(isPrivateSeasonBook));
 assert.deepEqual(book.supportedLanguages,['zh-Hant','en','id']);
});
test('private release exact identity and integrity, no legacy registry fallback',async()=>{
 assert.equal((await resolveAct2Registry({book,session,fetchImpl:mock()})).version,md5);
 assert.equal(await lookupPrivateAct2Registry(book,session),'');
 for(const over of [{releaseStatus:'STAGING_ONLY'},{publication:'HOLD'},{sha256:'a'.repeat(64)},{epubIdentifier:'wrong'},{legacyBookIds:[book.id]},{supportedLanguages:['id']}])
  await assert.rejects(resolveAct2Registry({book,session,fetchImpl:mock(over)}));
 for(const opt of [{denied:true},{ambiguous:true},{old:true},{md5:'b'.repeat(32)}])
  await assert.rejects(resolveAct2Registry({book,session,fetchImpl:mock({},opt)}));
});
test('account-isolated migration preserves originals and never overwrites latest state',()=>{
 const vals=new Map(),store={get length(){return vals.size},key(i){return [...vals.keys()][i]},getItem(k){return vals.get(k)||null},setItem(k,v){vals.set(k,v)}};
 const key=(id,a,ver)=>JSON.stringify([id,a,ver]),pre='lhs.epub.season2.',put=(kind,k,v)=>store.setItem(pre+kind+'.'+k,JSON.stringify(v));
 const legacy=key('vod-s02-act2-zh','one','legacy'),id=key('vod-s02-act2-id','one','legacy2'),other=key('vod-s02-act2-id','two','legacy'),now=key(book.id,'one',md5);
 put('position',legacy,{id:'ch3',top:10,savedAt:20});put('position',other,{id:'ch7',savedAt:99});put('bookmarks',legacy,['ch3']);put('bookmarks',id,['ch2']);put('bookmarks',other,['ch7']);
 assert.equal(migrateAct2MultilingualState(store,now,['ch2','ch3','ch7']).migrated,true);
 assert.equal(JSON.parse(store.getItem(pre+'position.'+now)).id,'ch3');assert.deepEqual(new Set(JSON.parse(store.getItem(pre+'bookmarks.'+now))),new Set(['ch2','ch3']));
 assert.equal(JSON.parse(store.getItem(pre+'position.'+legacy)).top,10);
 assert.equal(migrateAct2MultilingualState(store,now,['ch2','ch3','ch7']).migrated,false);
});
