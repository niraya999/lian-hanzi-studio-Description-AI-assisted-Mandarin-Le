// Private file references are resolved from the owner's Drive at runtime.
export function createSeason2Book(config = {}) { return Object.freeze({
  id: 'voices-of-dawn-s02',
  bookKey: 'voices-of-dawn-s02-act1-id-v1',
  fileId: typeof config.epubFileId === 'string' ? config.epubFileId.trim() : '',
  pdfFileId: typeof config.pdfFileId === 'string' ? config.pdfFileId.trim() : '',
  title: 'Voice of Dawn II — Aftermath · Act I',
  edition: 'SEASON II · ACT I · MULTILINGUAL',
  cover: 'assets/season2-cover.jpg',
  language: 'id-ID',
  supportedLanguages: Object.freeze(['id','zh-Hant','en']),
  chapters: Object.freeze([
    { id: 'VOD-S02-CH01', title: '重複的印記' },
    { id: 'VOD-S02-CH02', title: '城門內外' },
    { id: 'VOD-S02-CH03', title: '石下有路' },
    { id: 'VOD-S02-CH04', title: '微光' },
    { id: 'VOD-S02-CH05', title: '人潮之外' },
    { id: 'VOD-S02-CH06', title: '風中的鈴聲' },
    { id: 'VOD-S02-A1E', title: '留白之間' }
  ])
}); }
export const season2Book = createSeason2Book();
