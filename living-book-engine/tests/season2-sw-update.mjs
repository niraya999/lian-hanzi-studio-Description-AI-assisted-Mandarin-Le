import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const previous = await readFile(process.argv[2], 'utf8');
const previousReader = await readFile(process.argv[3], 'utf8');
const candidate = await readFile(new URL('../../sw.js', import.meta.url), 'utf8');
const unit = script => script.match(/^const C='([^']+)'/)?.[1];
assert.ok(unit(previous) && unit(candidate));
assert.notEqual(unit(previous), unit(candidate));
const readerAsset = script => script.match(/'\.\/(living-book-engine\/epub-reader\.mjs\?v=[^']+)'/)?.[1];
const htmlReader = html => html.match(/src="(\.\/epub-reader\.mjs\?v=[^"]+)"/)?.[1];
const candidateReader = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(readerAsset(previous) && readerAsset(candidate));
assert.ok(htmlReader(previousReader) && htmlReader(candidateReader));
let script = previous;
const root = new URL('../../', import.meta.url);
const driver = `<!doctype html><script>
let refreshing=false;
navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!refreshing){refreshing=true;location.reload()}
});
navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
</script>`;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/sw.js') return res.writeHead(200, {'Content-Type':'text/javascript','Cache-Control':'no-store'}).end(script);
  if (url.pathname === '/release-test') return res.writeHead(200, {'Content-Type':'text/html'}).end(driver);
  if (script === previous && url.pathname === '/living-book-engine/index.html') return res.writeHead(200, {'Content-Type':'text/html'}).end(previousReader);
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  try {
    const bytes = await readFile(new URL('.' + path, root));
    const type = /\.m?js$/.test(path) ? 'text/javascript' : path.endsWith('.html') ? 'text/html' : 'application/octet-stream';
    res.writeHead(200, {'Content-Type':type}).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? {executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}: {})});
try {
  const page = await browser.newPage({serviceWorkers:'allow'});
  const origin = 'http://127.0.0.1:' + server.address().port;
  await page.goto(origin + '/release-test');
  const active = async (expected, absent, readerUrl) => {
    const deadline = Date.now() + 25000;
    let seen;
    while (Date.now() < deadline) {
      try {
        seen = await page.evaluate(async ([on, readerUrl]) => {
          const names = await caches.keys();
          const ready = names.includes(on) && !!await (await caches.open(on)).match(readerUrl);
          return { names, ready, controlled: Boolean(navigator.serviceWorker.controller) };
        }, [expected, readerUrl]);
        if (seen.controlled && seen.ready && !seen.names.includes(absent)) return;
      } catch (error) {
        if (!error.message.includes('Execution context was destroyed')) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail('Service worker did not activate expected cache: ' + JSON.stringify({expected, absent, seen}));
  };
  await active(unit(previous), unit(candidate), '/' + readerAsset(previous));
  script = candidate;
  await page.evaluate(() => { navigator.serviceWorker.ready.then(r => r.update()).catch(() => {}); });
  await active(unit(candidate), unit(previous), '/' + readerAsset(candidate));
  const cached = await page.evaluate(async key => {
    const c = await caches.open(key);
    return (await c.keys()).map(r => new URL(r.url).pathname + new URL(r.url).search);
  }, unit(candidate));
  assert.ok(cached.includes('/' + readerAsset(candidate)));
  assert.ok(cached.includes('/living-book-engine/season2-registry.mjs?v=r6-release-1'));
  assert.ok(cached.includes('/living-book-engine/season2-book.mjs?v=r6-release-1'));
  assert.ok(cached.includes('/living-book-engine/assets/season2-cover.jpg'));
  const reader = () => page.evaluate(async () => (await fetch('/living-book-engine/index.html')).text());
  assert.ok((await reader()).includes(htmlReader(candidateReader)));
  script = previous;
  await page.evaluate(() => { navigator.serviceWorker.ready.then(r => r.update()).catch(() => {}); });
  await active(unit(previous), unit(candidate), '/' + readerAsset(previous));
  assert.ok((await reader()).includes(htmlReader(previousReader)));
  console.log('PASS: active service worker updates and rolls back; shell cache replaced in both directions');
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
