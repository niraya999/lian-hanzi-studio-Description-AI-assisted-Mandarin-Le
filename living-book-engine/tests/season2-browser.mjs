// Uses a locally supplied copy of the authorized EPUB with mocked Google Drive.
// No credentials or book content are committed. This is not a live Drive auth test.
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';

const fixture = process.env.SEASON2_EPUB;
async function syntheticFixture() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
  const labels = ['Bab 1 — Satu', 'Bab 2 — Dua', 'Bab 3 — Tiga', 'Bab 4 — Empat', 'Bab 5 — Lima', 'Bab 6 — Enam', 'Epilog Act I'];
  const items = labels.map((_,i) => `<item id="c${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join('');
  zip.file('EPUB/book.opf', `<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata/><manifest>${items}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="im" href="tiny.png" media-type="image/png"/></manifest><spine>${labels.map((_,i)=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`);
  zip.file('EPUB/nav.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${labels.map((s,i)=>`<li><a href="ch${i}.xhtml">${s}</a></li>`).join('')}</ol></nav></body></html>`);
  zip.file('EPUB/tiny.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZ0AAAAASUVORK5CYII=', 'base64'));
  labels.forEach((s,i) => zip.file(`EPUB/ch${i}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Synthetic</title></head><body><h1>${s}</h1><p>Sample only.</p>${'<img src="tiny.png" alt=""/>'.repeat(i===0?23:20)}</body></html>`));
  return zip.generateAsync({ type: 'nodebuffer' });
}
const bytes = fixture ? await readFile(fixture) : await syntheticFixture();
const require = createRequire(import.meta.url);
const jszip = require.resolve('jszip/dist/jszip.min.js');
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
const errors = [];
let downloads = 0;
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.lhsSeason2PrivateConfig = { epubFileId: 'mock-season2-epub', pdfFileId: 'mock-season2-pdf' };
    const session = { token: 'mock-only', expires: Date.now() + 3600000 };
    window.lhsDriveBroker = { getAccessToken: async () => session, requestAccessToken: async () => session };
    localStorage.setItem('lhs.vod.music.chapterProgress.v1', '4');
  });
  await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', r => r.fulfill({ path: jszip, contentType: 'application/javascript' }));
  await page.route('https://www.googleapis.com/**', r => {
    if (r.request().url().includes('/about?')) return r.fulfill({ json: { user: { permissionId: 'mock-account' } } });
    if (r.request().url().includes('mock-season2-epub') && r.request().url().includes('alt=media')) {
      downloads++; return r.fulfill({ status: 200, contentType: 'application/epub+zip', body: bytes });
    }
    return r.fulfill({ status: 404, body: 'Not a configured mock.' });
  });
  await page.goto(process.env.LIVING_BOOK_URL || 'http://127.0.0.1:4173/');
  for (const id of ['act1', 'act2', 'voices-of-dawn-s02']) await page.locator(`#epubBookCard-${id}`).waitFor();
  assert.equal(await page.locator('#epubBookCard-voices-of-dawn-s02 .epub-cover-image').count(), 0);
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  const select = page.locator('#epubReader [data-epub-toc]');
  const labels = await select.locator('option').allTextContents();
  for (let i = 1; i <= 6; i++) assert.ok(labels.some(x => x.includes(`Bab ${i} —`)), `Missing Bab ${i}`);
  assert.ok(labels.some(x => x.includes('Epilog Act I')));
  assert.equal(await page.locator('#epubReader .epub-music-controls').isVisible(), false);
  const frame = page.frameLocator('[data-epub-frame]');
  assert.equal(await frame.locator('img').count(), 143);
  const option = await select.locator('option').evaluateAll((opts) => opts.find(o => o.textContent.includes('Bab 4 —'))?.value);
  assert.ok(option); await select.selectOption(option);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => localStorage.getItem('lhs.vod.music.chapterProgress.v1')), '4');
  assert.equal(downloads, 1);
  await page.screenshot({ path: '/tmp/season2-reader-mobile.png' });
  await page.locator('#epubReader [data-epub-back]').click();
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(downloads, 1, 'Second open should use the existing offline cache');
  assert.equal(await select.inputValue(), option, 'Separate Season II reading position should resume');
  assert.deepEqual(errors, []);
  console.log(`PASS: mocked Drive with ${fixture ? 'supplied' : 'synthetic'} EPUB, 7-section navigation, 143 images, mobile, resume and isolated Season I progress`);
} finally { await browser.close(); }
