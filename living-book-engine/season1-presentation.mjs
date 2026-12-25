const subtitles = Object.freeze({
  act1: 'Season I · Act I · Multilingual WORKING CANDIDATE',
  act2: 'Season I · Act II · Multilingual WORKING CANDIDATE'
});
const normalized = text => String(text ?? '').trim().replace(/\s+/g, ' ');

// Called only after the reader has verified the registry, downloaded bytes and
// checked the EPUB identity. Never rewrite source EPUB content or other editions.
export function finalSeason1Subtitle(book, text) {
  if (book?.verifiedRelease !== true || book.personal || !book.accountId ||
      !book.fileId || !/^[a-f0-9]{64}$/.test(book.sha256 || '') || !book.epubIdentifier ||
      !Object.hasOwn(subtitles, book.id) || normalized(text) !== subtitles[book.id]) return text;
  return subtitles[book.id].replace('WORKING CANDIDATE', 'FINAL');
}

export function applySeason1FinalTitle(titlePage, book) {
  if (!titlePage) return false;
  // Match the complete subtitle in the title page only. Preserve its markup.
  const elements = [titlePage, ...titlePage.querySelectorAll('*')].reverse();
  for (const element of elements) {
    const text = element.textContent;
    if (finalSeason1Subtitle(book, text) === text) continue;
    const walker = element.ownerDocument.createTreeWalker(element, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.data.includes('WORKING CANDIDATE')) {
        node.data = node.data.replace('WORKING CANDIDATE', 'FINAL');
        return true;
      }
    }
  }
  return false;
}

export function readerAccessibleTitle(book, renderedTitle) {
  return book?.verifiedRelease === true && !book.personal && Object.hasOwn(subtitles, book.id)
    ? book.title : book?.personal || book?.profileApplied ? book.title : renderedTitle;
}
