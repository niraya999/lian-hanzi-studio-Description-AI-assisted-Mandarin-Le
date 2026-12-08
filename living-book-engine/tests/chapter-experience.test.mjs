import test from 'node:test';
import assert from 'node:assert/strict';
import {suggestEffect,chapterTarget,chapterKey,cleanExperience} from '../chapter-experience.mjs';

test('suggest conservative effects in Indonesian, English and Traditional Chinese',()=>{
 assert.equal(suggestEffect('Hujan malam',''), 'rain');
 assert.equal(suggestEffect('Chapter 2','The mist rose. Dense fog blocked the road.'), 'mist');
 assert.equal(suggestEffect('第三章','雨滴落下，窗外的細雨未歇。'), 'rain');
 assert.equal(suggestEffect('An ordinary day','Perhaps rain tomorrow.'), '');
 assert.equal(suggestEffect('Chapter 3','Rain fell. More rain. The mist. More mist.'), '');
});
test('same-page headings have different keys; reject external and malformed targets',()=>{
 assert.equal(chapterTarget('EPUB/text/nav.xhtml','../p.xhtml#%E9%9B%A8').key,chapterKey('EPUB/p.xhtml','雨'));
 assert.notEqual(chapterTarget('EPUB/nav.xhtml','p.xhtml#a').key,chapterTarget('EPUB/nav.xhtml','p.xhtml#b').key);
 assert.equal(chapterTarget('EPUB/nav.xhtml','https://example.org/p.xhtml'),null);
 assert.equal(chapterTarget('EPUB/nav.xhtml','p.xhtml#%bad'),null);
});
test('catalog accepts only settings, never scripts or audio URLs',()=>{
 const key=chapterKey('EPUB/p.xhtml','a');
 assert.deepEqual(cleanExperience([{key,effect:'rain',music:{albumId:'album-001',trackId:'track-001',label:'Title',url:'https://example.org'},script:'evil()'}]),
  [{key,effect:'rain',music:{albumId:'album-001',trackId:'track-001',label:'Title'}}]);
 assert.deepEqual(cleanExperience([{key,effect:'javascript:evil()',music:{albumId:'https://e.org',trackId:'track-001'}}]),[]);
 assert.deepEqual(cleanExperience([{key:'__proto__',effect:'rain'}]),[]);
});
