// The host must inject private file IDs; public source control must not contain them.
export function createSeason2Book(config = {}) { return Object.freeze({
  id: 'voices-of-dawn-s02',
  bookKey: 'voices-of-dawn-s02-act1-id-v1',
  fileId: typeof config.epubFileId === 'string' ? config.epubFileId.trim() : '',
  pdfFileId: typeof config.pdfFileId === 'string' ? config.pdfFileId.trim() : '',
  title: '破曉之聲 II — Aftermath',
  edition: 'SEASON II · ACT I · BAHASA INDONESIA',
  cover: null,
  language: 'id-ID',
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
export const season2Book = createSeason2Book(globalThis.lhsSeason2PrivateConfig);
