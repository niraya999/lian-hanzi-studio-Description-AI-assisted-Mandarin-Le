import test from 'node:test';
import assert from 'node:assert/strict';
import { finalSeason1Subtitle, readerAccessibleTitle } from '../living-book-engine/season1-presentation.mjs';

const verified = id => ({id,verifiedRelease:true,accountId:'synthetic-owner',fileId:'synthetic-file',
  sha256:'a'.repeat(64),epubIdentifier:'urn:synthetic:'+id,title:'Voices of Dawn — '+(id==='act1'?'Act I':'Act II')});
for (const [id,act] of [['act1','I'],['act2','II']]) {
  test(id+' replaces only its exact verified title subtitle',()=>{
    const book=verified(id),candidate='Season I · Act '+act+' · Multilingual WORKING CANDIDATE';
    assert.equal(finalSeason1Subtitle(book,candidate),'Season I · Act '+act+' · Multilingual FINAL');
    assert.equal(finalSeason1Subtitle(book,'  '+candidate+'  '),'Season I · Act '+act+' · Multilingual FINAL');
    assert.equal(finalSeason1Subtitle(book,candidate+' notes'),candidate+' notes');
    for (const changed of [{verifiedRelease:false},{personal:true},{accountId:''},{fileId:''},{sha256:''},{epubIdentifier:''},{id:id==='act1'?'act2':'act1'},{id:'voices-of-dawn-s02'}])
      assert.equal(finalSeason1Subtitle({...book,...changed},candidate),candidate);
  });
}
test('reader labels follow the current verified book and preserve other readers',()=>{
  assert.equal(readerAccessibleTitle(verified('act1'),'old candidate'),'Voices of Dawn — Act I');
  assert.equal(readerAccessibleTitle(verified('act2'),'old candidate'),'Voices of Dawn — Act II');
  assert.equal(readerAccessibleTitle({id:'voices-of-dawn-s02'},'Season II title'),'Season II title');
  assert.equal(readerAccessibleTitle({personal:true,title:'Personal title'},'EPUB title'),'Personal title');
});
