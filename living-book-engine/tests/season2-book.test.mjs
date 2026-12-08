import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSeason2Book, season2Book } from '../season2-book.mjs';

test('Season II registration is separate and contains the seven canonical sections', () => {
  assert.equal(season2Book.id, 'voices-of-dawn-s02');
  assert.notEqual(season2Book.bookKey, 'vod-act1-mobile-v1-8');
  assert.deepEqual(season2Book.chapters.map(ch => ch.id), [
    'VOD-S02-CH01', 'VOD-S02-CH02', 'VOD-S02-CH03', 'VOD-S02-CH04',
    'VOD-S02-CH05', 'VOD-S02-CH06', 'VOD-S02-A1E'
  ]);
  assert.equal(season2Book.language, 'id-ID');
  assert.equal(season2Book.cover, 'assets/season2-cover.jpg');
  assert.equal(season2Book.fileId, '');
  assert.equal(season2Book.pdfFileId, '');
  const configured = createSeason2Book({ epubFileId: 'test-private-epub', pdfFileId: 'test-private-pdf' });
  assert.equal(configured.fileId, 'test-private-epub');
  assert.equal(configured.pdfFileId, 'test-private-pdf');
});
