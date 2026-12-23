import { act2PrivateBooks, act2MultilingualBook } from './season2-act2.mjs?v=act2-multilingual-1';
import { season2Book } from './season2-book.mjs?v=r6-release-1';

export const EPUB_BOOKS = {
  act1: {
    id: 'act1', fileId: '1XJvgYxgAeAGjScbHi24dBVHzLd3ovPxD',
    bookKey: 'vod-act1-mobile-v1-8', cover: 'assets/act1-cover.jpg', title: 'Voices of Dawn — Act I',
    edition: 'ACT I · EPUB EDITION', language:'id'
  },
  act2: {
    id: 'act2', fileId: '1iw-BuK8DxQkjVTZgSCIJ8DvhySLBVNqd',
    // Bump this key when replacing the Drive EPUB so stale IndexedDB bytes are ignored.
    bookKey: 'vod-act2-mobile-v1-1', cacheKey: 'vod-act2-mobile-v1-4', cover: 'assets/act2-cover.jpg', title: 'Voices of Dawn — Act II',
    edition: 'ACT II · EPUB EDITION', language:'id'
  },
  season2: season2Book,
  act2PrivateZh: act2PrivateBooks[0],
  act2PrivateId: act2MultilingualBook
};
export const publishedBooks=Object.freeze(Object.values(EPUB_BOOKS).filter(b=>b.id!=='vod-s02-act2-zh'));
