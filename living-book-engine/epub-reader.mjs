import { createDriveAuthorization } from './drive-auth.mjs';

const EPUB_FILE_ID = '1XJvgYxgAeAGjScbHi24dBVHzLd3ovPxD';
const BOOK_KEY = 'vod-act1-mobile-v1-8';
const POSITION_KEY = 'lhs.epub.position.' + BOOK_KEY + '.scroll-v1';
const SCRIPT_URL = 'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js';
const JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
const $ = (selector, root = document) => root.querySelector(selector);

const style = document.createElement('style');
style.textContent = [
  '.epub-shelf-card .card-cover{background:linear-gradient(150deg,#192e3b,#52675c 58%,#d4b879);color:#fff8e8}',
  '.epub-shelf-card .card-cover:after{content:"";position:absolute;inset:9px;border:1px solid rgba(239,218,169,.55);pointer-events:none}',
  '.epub-shelf-card .card-info{align-self:center}',
  '.epub-view{position:fixed;inset:0;z-index:1000;background:#111b19;color:#f3eddf;display:grid;grid-template-rows:minmax(0,1fr) auto;font-family:Georgia,"Times New Roman",serif}',
  '.epub-view[hidden]{display:none}',
  '.epub-toolbar{display:flex;align-items:center;gap:12px;padding:12px clamp(12px,3vw,28px);background:#182522;border-bottom:1px solid #394640;min-width:0}',
  '.epub-toolbar button,.epub-controls button,.epub-toolbar select{font:inherit;color:inherit;background:#263630;border:1px solid #4b5b52;border-radius:8px;padding:9px 12px;cursor:pointer}',
  '.epub-toolbar button:hover,.epub-controls button:hover{background:#35483f}',
  '.epub-title{min-width:0;flex:1;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:clamp(14px,2vw,18px)}',
  '.epub-toc{max-width:min(32vw,300px);font-size:14px}',
  '.epub-stage{position:relative;min-height:0;display:grid;place-items:center;padding:10px}',
  '.epub-content{width:min(100%,1050px);height:100%;min-height:0;background:#f4eddd;color:#211f1a;box-shadow:0 12px 50px #0008;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y}',
  '.epub-status{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:28px;color:#eadfca;background:#111b19e8;z-index:2;font:16px/1.5 system-ui,sans-serif}',
  '.epub-status[hidden]{display:none}',
  '.epub-status progress{width:min(76vw,360px);height:10px;accent-color:#d4b879;border:0;border-radius:999px;overflow:hidden}',
  '.epub-download-detail{font:13px/1.4 system-ui,sans-serif;color:#c8c1b3}',
  '.epub-controls{display:flex;align-items:center;justify-content:center;gap:18px;padding:10px 14px max(10px,env(safe-area-inset-bottom));background:#182522;border-top:1px solid #394640;font:14px system-ui,sans-serif}',
  '.epub-location{min-width:110px;text-align:center;color:#c8c1b3}',
  '.epub-toolbar{display:none}',
  '.epub-controls{gap:clamp(4px,1.5vw,14px);flex-wrap:wrap}',
  '.epub-controls .epub-toc{max-width:min(30vw,240px);font:inherit;color:inherit;background:#263630;border:1px solid #4b5b52;border-radius:8px;padding:9px 10px}',
  '.epub-reconnect{margin-left:8px}',
  '@media(max-width:600px){.epub-toolbar{gap:6px;padding:9px}.epub-toolbar button,.epub-controls button,.epub-toolbar select{padding:8px}.epub-title{font-size:13px}.epub-toc{max-width:34vw;font-size:12px}.epub-stage{padding:0}.epub-content{width:100%;box-shadow:none}.epub-location{min-width:72px;font-size:12px}}',
  '@media(prefers-reduced-motion:reduce){.epub-view *{scroll-behavior:auto!important}}'
].join('\n');
document.head.append(style);

function addShelfCard() {
  const shelf = $('.shelf');
  if (!shelf || $('#epubBookCard')) return;
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'book-card epub-shelf-card';
  card.id = 'epubBookCard';
  card.setAttribute('aria-describedby', 'epubBookStatus');
  card.innerHTML = '<span class="card-cover" aria-hidden="true"><span class="card-title">破曉之聲<br>VOICES OF DAWN</span><span class="card-author">ACT I · EPUB EDITION</span><span class="card-spine"></span></span><span class="card-info"><span class="card-tag">MOBILE READING EDITION · v1.8</span><strong>Voices of Dawn — Act I</strong><span id="epubBookStatus">Open the EPUB edition in Living Book.</span><span class="card-meta"><span>Google Drive</span><span>·</span><span>EPUB</span></span><span class="resume-line" id="epubResumeLine">Open book <span aria-hidden="true">↗</span></span></span>';
  card.addEventListener('click', openReader);
  shelf.insertBefore(card, shelf.querySelector('.privacy-note'));
  // Use the approved EPUB as the single Voices of Dawn reading route. The legacy Google Docs card depends on a separately enabled Docs API.
  $('#voicesCard')?.remove();
  $('#voicesConnect')?.remove();
}

function createReader() {
  let view = $('#epubReader');
  if (view) return view;
  view = document.createElement('main');
  view.id = 'epubReader';
  view.className = 'epub-view';
  view.hidden = true;
  view.innerHTML = '<section class="epub-stage"><div class="epub-content" data-epub-content></div><div class="epub-status" data-epub-status role="status" aria-live="polite">Preparing the EPUB reader…</div></section><nav class="epub-controls" aria-label="EPUB navigation"><button type="button" data-epub-back aria-label="Back to library">← Library</button><button type="button" data-epub-prev aria-label="Previous page">←</button><select class="epub-toc" data-epub-toc aria-label="Chapter navigation" disabled><option>Contents</option></select><span class="epub-location" data-epub-location>—</span><button type="button" data-epub-next aria-label="Next page">→</button></nav>';
  document.body.append(view);
  view.querySelector('[data-epub-back]').addEventListener('click', closeReader);
  view.querySelector('[data-epub-prev]').addEventListener('click', () => rendition?.prev());
  view.querySelector('[data-epub-next]').addEventListener('click', () => rendition?.next());
  view.querySelector('[data-epub-toc]').addEventListener('change', event => {
    if (event.target.value) rendition?.display(event.target.value);
  });
  view.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') { event.preventDefault(); rendition?.next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); rendition?.prev(); }
    if (event.key === 'Escape') { event.preventDefault(); closeReader(); }
  });
  return view;
}

let rendition = null;
let book = null;
let isLoading = false;
const auth = createDriveAuthorization();

function setStatus(message, options = {}) {
  const view = createReader();
  const status = view.querySelector('[data-epub-status]');
  status.replaceChildren();
  const text = document.createElement('span');
  text.textContent = message;
  status.append(text);
  if (options.progress) {
    const meter = document.createElement('progress');
    meter.max = 100;
    if (Number.isFinite(options.progress.percent)) meter.value = options.progress.percent;
    else meter.removeAttribute('value');
    meter.setAttribute('aria-label', 'EPUB download progress');
    status.append(meter);
    if (options.progress.detail) {
      const detail = document.createElement('span');
      detail.className = 'epub-download-detail';
      detail.textContent = options.progress.detail;
      status.append(detail);
    }
  }
  if (options.retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'epub-reconnect';
    button.textContent = options.retry;
    button.addEventListener('click', options.onRetry, { once: true });
    status.append(button);
  }
  status.hidden = false;
}

function clearStatus() {
  const status = $('#epubReader [data-epub-status]');
  if (status) status.hidden = true;
}

function showOnlyEpub() {
  $('#library').hidden = true;
  $('#reader').hidden = true;
  const voices = $('#voicesReader');
  if (voices) voices.hidden = true;
  createReader().hidden = false;
}

function closeReader() {
  const view = $('#epubReader');
  if (!view) return;
  rendition?.destroy();
  rendition = null;
  book = null;
  view.hidden = true;
  $('#library').hidden = false;
  document.querySelector('#epubBookCard')?.focus();
}

function loadExternalScript(src, globalName, label) {
  if (globalThis[globalName]) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => globalThis[globalName] ? resolve() : reject(new Error(label + ' library did not initialize.'));
    script.onerror = () => reject(new Error('Could not load ' + label + '. Check your internet connection and try again.'));
    document.head.append(script);
  });
}

async function loadEpubScript() {
  if (globalThis.ePub && globalThis.JSZip) return;
  if (globalThis.__lhsEpubScriptPromise) return globalThis.__lhsEpubScriptPromise;
  const loadLibraries = async () => {
    await loadExternalScript(JSZIP_URL, 'JSZip', 'JSZip');
    await loadExternalScript(SCRIPT_URL, 'ePub', 'EPUB reader');
  };
  globalThis.__lhsEpubScriptPromise = loadLibraries().catch(error => {
    globalThis.__lhsEpubScriptPromise = null;
    throw error;
  });
  return globalThis.__lhsEpubScriptPromise;
}

const EPUB_DB = 'lhs-epub-offline-v1';
const EPUB_STORE = 'books';

function openEpubCache() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable.'));
    const request = indexedDB.open(EPUB_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(EPUB_STORE)) {
        request.result.createObjectStore(EPUB_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open EPUB cache.'));
  });
}

async function readCachedEpub() {
  const db = await openEpubCache();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(EPUB_STORE, 'readonly').objectStore(EPUB_STORE).get(BOOK_KEY);
      request.onsuccess = () => resolve(request.result?.fileId === EPUB_FILE_ID ? request.result : null);
      request.onerror = () => reject(request.error || new Error('Could not read EPUB cache.'));
    });
  } finally { db.close(); }
}

async function saveCachedEpub(bytes) {
  const db = await openEpubCache();
  try {
    await new Promise((resolve, reject) => {
      const request = db.transaction(EPUB_STORE, 'readwrite').objectStore(EPUB_STORE).put({
        key: BOOK_KEY, fileId: EPUB_FILE_ID, bytes, savedAt: Date.now()
      });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Could not save EPUB cache.'));
    });
  } finally { db.close(); }
}

async function loadEpubBytes(onProgress) {
  try {
    const cached = await readCachedEpub();
    if (cached?.bytes) { onProgress?.({ phase: 'device' }); return { bytes: cached.bytes, source: 'device' }; }
  } catch (error) {
    console.warn('EPUB local cache could not be read; trying Google Drive.', error);
  }

  onProgress?.({ phase: 'download', percent: null, detail: 'Connecting to Google Drive…' });
  let session;
  try {
    session = await auth.getAccessToken();
  } catch (error) {
    if (error.code !== 'AUTH_REQUIRED') throw error;
    session = await auth.connect();
  }
  const response = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(EPUB_FILE_ID) + '?alt=media', {
    headers: { Authorization: 'Bearer ' + session.token },
    cache: 'no-store'
  });
  if (response.status === 401) {
    auth.clear();
    const error = new Error('The LHS Google Drive session expired. Reconnect Drive from LHS Settings, then reopen the book.');
    error.code = 'AUTH_REQUIRED';
    throw error;
  }
  if (response.status === 403) {
    throw new Error('Google Drive denied access to this EPUB for the connected account. Check that the selected Google account can open the file.');
  }
  if (!response.ok) throw new Error('Google Drive could not load the EPUB (HTTP ' + response.status + ').');
  const total = Number(response.headers.get('content-length')) || 0;
  const report = (received, complete = false) => {
    const percent = total ? Math.min(100, Math.round(received / total * 100)) : null;
    const amount = (received / 1048576).toFixed(1);
    const size = total ? ' of ' + (total / 1048576).toFixed(1) + ' MB' : '';
    onProgress?.({ phase: 'download', percent: complete ? 100 : percent, detail: amount + ' MB' + size });
  };
  let bytes;
  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0, lastPercent = -1, lastUpdate = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      const percent = total ? Math.min(100, Math.round(received / total * 100)) : null;
      const now = Date.now();
      if (percent !== lastPercent || now - lastUpdate > 180) {
        report(received);
        lastPercent = percent;
        lastUpdate = now;
      }
    }
    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
    bytes = combined.buffer;
    report(received, true);
  } else {
    bytes = await response.arrayBuffer();
    report(bytes.byteLength, true);
  }
  let saved = false;
  try { await saveCachedEpub(bytes); saved = true; }
  catch (error) { console.warn('EPUB opened but could not be saved for offline reading.', error); }
  return { bytes, source: saved ? 'downloaded' : 'online' };
}

async function openReader() {
  if (isLoading) return;
  isLoading = true;
  showOnlyEpub();
  const view = createReader();
  const cardStatus = $('#epubBookStatus');
  cardStatus.textContent = 'Loading EPUB…';
  setStatus('Checking for a saved EPUB on this device…');
  const updateDownloadStatus = progress => {
    if (progress.phase === 'device') {
      setStatus('Opening the saved EPUB from this device…');
      return;
    }
    const downloading = progress.detail === 'Connecting to Google Drive…';
    setStatus(downloading ? 'Connecting to Google Drive…' : 'Downloading Voices of Dawn EPUB…', {
      progress: { percent: progress.percent, detail: progress.detail }
    });
  };
  try {
    const [loaded,] = await Promise.all([loadEpubBytes(updateDownloadStatus), loadEpubScript()]);
    if (view.hidden) return;
    if (loaded.source !== 'device') setStatus('Download complete. Preparing the EPUB…');
    book = globalThis.ePub(loaded.bytes);
    await book.ready;
    const metadata = await book.loaded.metadata;
    if (metadata?.title) view.setAttribute('aria-label', 'Reading ' + metadata.title);
    // Defer decoding the large illustration set; eager loading the entire one-file EPUB can exhaust mobile memory.
    book.spine.hooks.content.register(document => {
      const images = document.getElementsByTagNameNS
        ? document.getElementsByTagNameNS('http://www.w3.org/1999/xhtml', 'img')
        : document.querySelectorAll('img');
      Array.from(images).forEach(image => {
        image.setAttribute('loading', 'lazy');
        image.setAttribute('decoding', 'async');
      });
    });
    const content = view.querySelector('[data-epub-content]');
    setStatus('Preparing the page layout…');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const bounds = content.getBoundingClientRect();
    const renderWidth = Math.max(1, Math.round(bounds.width || view.clientWidth || window.innerWidth));
    const renderHeight = Math.max(1, Math.round(bounds.height || view.clientHeight || window.innerHeight));
    rendition = book.renderTo(content, { width: renderWidth, height: renderHeight, flow: 'scrolled-doc', spread: 'auto' });
    const firstSpineItem = book.spine.first();
    if (!firstSpineItem?.href) throw new Error('The EPUB has no readable opening section.');
    // Start at the explicit first spine item. Old saved CFIs in this single, very long XHTML
    // can resolve thousands of pages into the file and leave the visible viewport empty.
    const openingTarget = firstSpineItem.href + '#title-page';
    // The EPUB's first node is an image-only cover with a forced full-screen page break.
    // Some mobile WebViews leave that cover viewport blank, so land on the first text page.
    await rendition.display(openingTarget).catch(async () => rendition.display(firstSpineItem.href)).catch(async () => rendition.display());
    // Re-measure after the iframe is visible; hidden-tab launches can initially report zero-sized pages.
    const finalBounds = content.getBoundingClientRect();
    if (finalBounds.width > 0 && finalBounds.height > 0) {
      rendition.resize(Math.round(finalBounds.width), Math.round(finalBounds.height));
    }
    rendition.on('relocated', location => {
      try { if (location?.start?.cfi) localStorage.setItem(POSITION_KEY, location.start.cfi); } catch {}
      const current = location?.start?.displayed?.page || 1;
      const total = location?.start?.displayed?.total || 1;
      view.querySelector('[data-epub-location]').textContent = current + ' / ' + total;
    });
    const toc = view.querySelector('[data-epub-toc]');
    const items = book.navigation?.toc || [];
    if (items.length) {
      toc.replaceChildren();
      for (const item of items) {
        const option = document.createElement('option');
        option.value = item.href;
        option.textContent = item.label?.trim() || 'Chapter';
        toc.append(option);
      }
      toc.disabled = false;
    }
    clearStatus();
    cardStatus.textContent = loaded.source === 'device' ? 'Opened from this device. Available offline.' : loaded.source === 'downloaded' ? 'Saved on this device for your next visit.' : 'Opened online. Local saving is unavailable on this device.';
    $('#epubResumeLine').innerHTML = 'Open book <span aria-hidden="true">↗</span>';
    view.focus?.();
  } catch (error) {
    if (!view.hidden) {
      setStatus(error.message || 'The EPUB could not be opened.', {
        retry: error.code === 'AUTH_REQUIRED' ? 'Reconnect Google Drive' : 'Try again',
        onRetry: async () => {
          if (error.code === 'AUTH_REQUIRED') {
            try { await auth.connect({ force: true }); } catch (authError) { setStatus(authError.message); return; }
          }
          rendition?.destroy(); rendition = null; book = null; isLoading = false; openReader();
        }
      });
    }
    cardStatus.textContent = 'Unable to open. Tap to retry.';
  } finally {
    isLoading = false;
  }
}

addShelfCard();
