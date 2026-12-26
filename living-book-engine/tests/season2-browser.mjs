import './shelf-spines-browser.mjs';
// Uses a locally supplied copy of the authorized EPUB with mocked Google Drive.
// No credentials or book content are committed. This is not a live Drive auth test.
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { stat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { REGISTRY_NAME } from '../season2-registry.mjs';
import { S1_RELEASES } from '../season1-registry.mjs';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import JSZip from 'jszip';

const fixture = process.env.SEASON2_EPUB;
async function syntheticFixture() {
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip');
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
  const labels = ['Bab 1 — Satu', 'Bab 2 — Dua', 'Bab 3 — Tiga', 'Bab 4 — Empat', 'Bab 5 — Lima', 'Bab 6 — Enam', 'Epilog Act I'];
  const items = labels.map((_,i) => `<item id="c${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join('');
  zip.file('EPUB/book.opf', `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bookid">urn:vod:s02:act1:multilingual:r6-v4.7</dc:identifier></metadata><manifest>${items}<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="im" href="tiny.png" media-type="image/png"/></manifest><spine>${labels.map((_,i)=>`<itemref idref="c${i}"/>`).join('')}</spine></package>`);
  zip.file('EPUB/nav.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${labels.map((s,i)=>`<li><a href="ch${i}.xhtml">${s}</a></li>`).join('')}</ol></nav></body></html>`);
  zip.file('EPUB/tiny.png', Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZ0AAAAASUVORK5CYII=', 'base64'));
  labels.forEach((s,i) => zip.file(`EPUB/ch${i}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Synthetic</title><style>body:has(.r6-lang-en:checked) [data-lang]:not([data-lang=en]){display:none!important} body:has(.r6-lang-id:checked) [data-lang]:not([data-lang=id]){display:none!important} body:has(.r6-lang-zh:checked) [data-lang]:not([data-lang=zh]){display:none!important}</style></head><body><h1>${s}</h1>${i===0?'<div class="r6-languages"><input type="radio" name="r6-mode" class="r6-lang-en" value="en"/><input type="radio" name="r6-mode" class="r6-lang-id" value="id" checked="checked"/><input type="radio" name="r6-mode" class="r6-lang-zh" value="zh"/></div>':''}<p data-lang="en">Sample English.</p><p data-lang="id">Contoh Indonesia.</p><p data-lang="zh">範例。</p>${'<img src="tiny.png" alt=""/>'.repeat(i===0?23:20)}</body></html>`));
  return zip.generateAsync({ type: 'nodebuffer' });
}
const bytes = fixture ? undefined : await syntheticFixture();
const fixtureSize = fixture ? (await stat(fixture)).size : 0;
const hashBytes=fixture?await readFile(fixture):bytes;
const md5=createHash('md5').update(hashBytes).digest('hex'),sha256=createHash('sha256').update(hashBytes).digest('hex');
let fixtureServer;
if (fixture) {
  fixtureServer = createServer((_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'authorization');
    if (_req.method === 'OPTIONS') return res.writeHead(204).end();
    res.writeHead(200, {'Content-Type':'application/epub+zip','Content-Length':fixtureSize});
    createReadStream(fixture).pipe(res);
  });
  await new Promise(resolve => fixtureServer.listen(0, '127.0.0.1', resolve));
}
const require = createRequire(import.meta.url);
const jszip = require.resolve('jszip/dist/jszip.min.js');
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
const errors = [];
let downloads = 0;
let denyAccess = false;
let failDiscovery = false;
let accountId = 'mock-account';
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const session = { token: 'mock-only', expires: Date.now() + 3600000 };
    window.lhsDriveBroker = { getAccessToken: async () => session, requestAccessToken: async () => session };
    localStorage.setItem('lhs.vod.music.chapterProgress.v1', '4');
  });
  // This fixture exercises the S1 share UI without publishing real EPUB identity.
  await page.addInitScript(commitment => {
    const original=crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest=async (algorithm,data)=>{
      const text=new TextDecoder().decode(data);
      if(text===JSON.stringify(['urn:synthetic:act1','b'.repeat(64)]))
        return Uint8Array.from(commitment.match(/../g),v=>parseInt(v,16)).buffer;
      return original(algorithm,data);
    };
  }, S1_RELEASES.act1.commitment);
  await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', r => r.fulfill({ path: jszip, contentType: 'application/javascript' }));
  await page.route('https://www.googleapis.com/**', r => {
    if (r.request().url().includes('/about?')) return r.fulfill({ json: { user: { permissionId: accountId } } });
    const url = new URL(r.request().url());
    const query = url.searchParams.get('q') || '';
    const s1 = Object.entries(S1_RELEASES).find(([, release]) => query.includes(release.name));
    if (s1) return r.fulfill({ json: { files: [{ id: 'mock-s1-registry', name: s1[1].name, mimeType: 'application/json', trashed: false }] } });
    if (url.pathname.endsWith('/mock-s1-registry')) {
      return r.fulfill({ json: { schemaVersion: 1, bookId: 'act1', version: '0.4', releaseStatus: 'OWNER_APPROVED', publication: 'RELEASED', stagingOnly: false, epubIdentifier: 'urn:synthetic:act1', sha256: 'b'.repeat(64), epubFileId: 'mock-s1-epub', epubMd5: 'a'.repeat(32), supportedLanguages: ['zh-Hant','en','id'] } });
    }
    if (url.pathname.endsWith('/mock-s1-epub')) return r.fulfill({ json: { id: 'mock-s1-epub', mimeType: 'application/epub+zip', trashed: false, size:'100',version:'1',capabilities:{canDownload:true}, md5Checksum: 'a'.repeat(32), sha256Checksum: 'b'.repeat(64) } });
    if (r.request().url().includes('/files?')) return r.fulfill({ json: { files: failDiscovery ? [] : [{ id: 'mock-registry' }] } });
    if (r.request().url().includes('/mock-registry?fields=')) return r.fulfill({ json: { id: 'mock-registry', name: REGISTRY_NAME, mimeType: 'application/json', trashed: false } });
    if (r.request().url().includes('/mock-registry?')) return r.fulfill({ json: { schemaVersion: 1, bookId: 'voices-of-dawn-s02', edition: 'act1-multilingual-r6-v4.7', releaseStatus:'OWNER_APPROVED',stagingOnly:false,epubIdentifier:'urn:vod:s02:act1:multilingual:r6-v4.7',epubSha256:sha256, epubFileId: 'mock-season2-epub', pdfFileId: 'mock-season2-pdf', epubMd5: md5 } });
    if (r.request().url().includes('mock-season2-epub') && r.request().url().includes('alt=media')) {
      downloads++;
      if (fixtureServer) return r.fulfill({ status: 302, headers: {
        location: 'http://127.0.0.1:' + fixtureServer.address().port + '/fixture.epub',
        'access-control-allow-origin': '*'
      }});
      return r.fulfill({ status: 200, contentType: 'application/epub+zip', body: bytes });
    }
    if (r.request().url().includes('mock-season2-epub')) return denyAccess ? r.fulfill({ status: 403 }) : r.fulfill({ json: { id: 'mock-season2-epub', mimeType: 'application/epub+zip', trashed:false, size:String(hashBytes.length), version:'1', capabilities:{canDownload:true},md5Checksum: md5,sha256Checksum:sha256 } });
    return r.fulfill({ status: 404, body: 'Not a configured mock.' });
  });
  await page.goto(process.env.LIVING_BOOK_URL || 'http://127.0.0.1:4173/');
  assert.equal(new URL(page.url()).searchParams.has('season2Pilot'), false);
  for (const id of ['act1', 'act2', 'voices-of-dawn-s02']) await page.locator(`#epubBookCard-${id}`).waitFor();
  assert.equal(downloads, 0, 'Listing the shelf must not download private book content');
  assert.equal(await page.getByRole('button',{name:'Daftarkan registri Drive privat'}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Pilih file registri'}).count(),0);
  const firstCard = page.locator('#epubBookCard-act1-wrap');
  const shareIcon = firstCard.getByRole('button',{name:'Share Book',exact:true});
  const removeIcon = firstCard.getByRole('button',{name:/Remove saved offline copy/});
  for (const action of [shareIcon,removeIcon]) {
    assert.equal((await action.textContent()).trim(),'');
    assert.equal(await action.locator('svg').count(),1);
    assert.ok(await action.getAttribute('title'));
  }
  await shareIcon.click();
  await page.getByRole('dialog').getByLabel('Book link').waitFor();
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  page.once('dialog', async dialog=>{assert.match(dialog.message(),/Other books and the reading position/);await dialog.dismiss();});
  await removeIcon.click();
  const cover = page.locator('#epubBookCard-voices-of-dawn-s02 .epub-cover-image');
  await cover.evaluate(img => img.decode());
  assert.match(await cover.getAttribute('src'), /\/season2-cover\.jpg$/);
  assert.ok(await cover.evaluate(img => img.naturalWidth > 0));
  await page.locator('#languageSelect').selectOption('id');
  await page.getByLabel('Language',{exact:true}).selectOption('v:en');
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(await page.locator('#languageSelect').inputValue(),'en','English shelf selection must override previous Indonesian Reader language');
  const select = page.locator('#epubReader [data-epub-toc]');
  const labels = await select.locator('option').allTextContents();
  if (!fixture) {for (let i = 1; i <= 6; i++) assert.ok(labels.some(x => x.includes(`Bab ${i} —`)), `Missing Bab ${i}`);assert.ok(labels.some(x => x.includes('Epilog Act I')));}
  else assert.equal(labels.length,8);
  assert.equal(await page.locator('#epubReader .epub-music-controls').isVisible(), false);
  const frame = page.frameLocator('[data-epub-frame]');
  assert.equal(await frame.locator('img').count(), 143);
  assert.equal(await frame.locator('.r6-languages input:checked').getAttribute('value'),'en');
  assert.equal(await frame.locator('[data-lang=en]').first().isVisible(),true);
  assert.equal(await frame.locator('[data-lang=id]').first().isVisible(),false);
  await page.locator('#languageSelect').selectOption('id');
  assert.equal(await frame.locator('[data-lang=id]').first().isVisible(),true);
  // A Reader override is still respected until the next explicit shelf opening.
  assert.equal(await frame.locator('[data-lang=en]').first().isVisible(),false);

  assert.equal(await frame.locator('meta[http-equiv="Content-Security-Policy"]').count(), 1);
  for (const width of [390, 412, 360, 320]) {
    await page.setViewportSize({width, height:844});
    assert.ok(await page.locator('#epubReader .epub-controls').evaluate(nav => nav.scrollWidth <= nav.clientWidth + 2),
      'Mobile reader controls must fit without horizontal overflow at ' + width + 'px');
  }
  await page.setViewportSize({width:390, height:844});
  if (fixture) {
    // Force lazy illustrations to decode only in this local real-EPUB test.
    const decoded = await frame.locator('img').evaluateAll(async images => {
      let count = 0;
      for (const image of images) {
        image.loading = 'eager';
        try { await image.decode(); if (image.naturalWidth > 0) count++; } catch {}
      }
      return count;
    });
    assert.equal(decoded, 143, 'All genuine EPUB illustrations must decode');
  }
  const option = await select.locator('option').evaluateAll((opts,real) => real ? opts.find(o=>o.textContent.includes('微光'))?.value : opts.find(o => o.textContent.includes('Bab 4 —'))?.value,Boolean(fixture));
  assert.ok(option); await select.selectOption(option);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => localStorage.getItem('lhs.vod.music.chapterProgress.v1')), '4');
  assert.equal(downloads, 1);
  const bookmark = page.locator('[data-epub-bookmark]');
  await bookmark.click();
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'true');
  await page.screenshot({ path: '/tmp/season2-reader-mobile.png' });
  await page.locator('#epubReader [data-epub-back]').click();
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(downloads, 1, 'R6 reopens verified ready bytes without a second media fetch');
  assert.equal(await page.locator('#languageSelect').inputValue(),'en');
  assert.equal(await frame.locator('[data-lang=en]').first().isVisible(),true);
  assert.equal(await frame.locator('[data-lang=id]').first().isVisible(),false);
  assert.equal(await select.inputValue(), option, 'Separate Season II reading position should resume');
  await page.locator('#epubReader [data-epub-back]').click();
  denyAccess = true;
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.querySelector('#epubReader [data-epub-status]')?.textContent.includes('denied'));
  assert.equal(downloads, 1, 'Revoked access must fail before downloading');
  assert.equal(await page.getByRole('button',{name:'Pilih file registri'}).count(),0);
  await page.locator('#epubReader [data-epub-back]').click();
  denyAccess = false; failDiscovery = true;
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  const manual = page.getByRole('button', { name: 'Pilih file registri' });
  await manual.waitFor();
  page.once('dialog', dialog => dialog.dismiss());
  await manual.click();
  await manual.waitFor();
  page.once('dialog', dialog => dialog.accept('mock-registry'));
  await manual.click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(downloads, 1, 'Validated manual recovery may reuse the authorized ready copy');
  await page.locator('#epubReader [data-epub-back]').click();
  failDiscovery = false; accountId = 'other-mock-account';
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(downloads, 2, 'A different authorized account must retrieve its own EPUB');
  assert.notEqual(await select.inputValue(), option, 'Another account must not inherit the original reading position');
  await select.selectOption(option);
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'false', 'Another account must not inherit the original bookmark');
  await page.locator('#epubReader [data-epub-back]').click();
  accountId = 'mock-account';
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor({ state: 'hidden', timeout: 120000 });
  assert.equal(downloads, 3, 'Returning to the first account requires authorized retrieval after switching accounts');
  assert.equal(await select.inputValue(), option, 'Original account must resume its own chapter');
  assert.equal(await bookmark.getAttribute('aria-pressed'), 'true', 'Original account must retain its own bookmark');
  assert.deepEqual(errors, []);
  console.log(`PASS: mocked Drive with ${fixture ? 'supplied' : 'synthetic'} EPUB, 7-section navigation, 143 images, mobile, resume and isolated Season I progress`);
} finally {
  await browser.close();
  fixtureServer?.closeAllConnections();
  fixtureServer?.close();
}
