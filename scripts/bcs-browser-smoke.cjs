const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { runMusicTabSmoke } = require('./music-tab-browser-smoke.cjs');
const {execFileSync}=require('node:child_process');
execFileSync(process.execPath,['--test','scripts/deity-assets.test.cjs'],{stdio:'inherit'});
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.LHS_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  const diagnostics = { pageErrors: [], consoleErrors: [], failedRequests: [], navigations: [] };
  let traceContext;
  let diagnosticPage;
  const attachDiagnostics = page => {
    page.on('pageerror', error => diagnostics.pageErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') diagnostics.consoleErrors.push(message.text()); });
    page.on('requestfailed', request => diagnostics.failedRequests.push({ url: request.url(), error: request.failure()?.errorText }));
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) diagnostics.navigations.push(frame.url()); });
  };
  try {
    traceContext = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await traceContext.addInitScript(()=>{if(location.hostname==='127.0.0.1'||location.hostname==='localhost')sessionStorage.setItem('lhs.drive.session.v1',JSON.stringify({token:'fixture-read-only',expires:Date.now()+3600000,upload:false,subjectVersion:1,clientId:'405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com'}))});
    await traceContext.route('https://www.googleapis.com/drive/v3/**',route=>route.fulfill({json:{files:[],user:{emailAddress:'fixture@example.test'}}}));
    await traceContext.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await traceContext.newPage();
    diagnosticPage = page;
    attachDiagnostics(page);
    const errors = diagnostics.pageErrors;
    await page.goto('http://127.0.0.1:8765/#member', { waitUntil: 'domcontentloaded' });
    // Compare actual outer edges, including the desktop shell cap and mobile gutters.
    for (const [width,height] of [[320,740],[390,844],[844,390],[1024,768],[1665,900],[1920,1080]]) {
      await page.setViewportSize({width,height});
      const boxes=await page.evaluate(()=>{
        const box=selector=>{const b=document.querySelector(selector).getBoundingClientRect();return [b.left,b.right]};
        return {hub:box('#hub'),header:box('#studioAutoHeader'),entry:box('#lhsDriveEntry'),overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.deepEqual(boxes.header,boxes.hub,`Header must match Apps at ${width}px`);
      assert.equal(await page.locator('#lhsDriveEntry').isVisible(),false,'Connected members do not see the Drive prompt');
      assert.equal(boxes.overflow,false,`No horizontal overflow at ${width}px`);
    }
    await page.setViewportSize({width:390,height:844});

    // Verify the actual Home gear Browse click handler runs on mobile, with synthetic read-only authentication.
    await page.locator('#hub .hub-card-more').first().click();
    await page.locator('.hub-card-dialog').waitFor({ state: 'visible' }).catch(async error => {
      console.error('Home settings diagnostic:', JSON.stringify({ errors, state: await page.locator('#hub .hub-card-more').first().evaluate(el => ({ html: el.outerHTML, handler: typeof el.onclick, connected: el.isConnected })), dialogs: await page.locator('dialog').count() }));
      throw error;
    });
    await page.locator('.hub-card-dialog').getByRole('button', { name: 'Apply to this device' }).waitFor({ state: 'visible' });
    assert.equal(await page.locator('.hub-card-dialog').getByRole('button', { name: 'Apply to this device' }).isVisible(), true);
    assert.equal(await page.locator('.hub-card-dialog').getByRole('button', { name: 'Reset local image' }).isVisible(), true);
    await page.locator('.hub-card-dialog').getByRole('button', { name: 'Browse Google Drive' }).click();
    await page.locator('#driveLogoDialog').waitFor();
    await page.locator('#closeDriveLogo').click();
    await page.locator('.hub-card-dialog').getByRole('button', { name: 'Close' }).click();
    await page.locator('nav [data-tab="bcs"]').click();
    await page.locator('#bcsGallery').waitFor();
    assert.equal(await page.locator('#bcsGallery').isVisible(), true);
    await page.locator('#deityWorkspace').getByRole('button', { name: 'Projects', exact: true }).click();
    await page.locator('#bcsRoot [data-view="Studio"]').waitFor();
    for (const section of ['Studio', 'Calendar', 'Asset library', 'Sources', 'Connected accounts']) {
      await page.locator('#bcsRoot [data-view="' + section + '"]').click();
      assert.equal(await page.locator('#bcsRoot [data-view="' + section + '"]').getAttribute('aria-selected'), 'true');
    }
    await page.locator('#bcsRoot [data-view="Studio"]').click();
    assert.equal(await page.locator('#bcs').isVisible(), true);
    page.once('dialog', dialog => dialog.accept('Smoke Test Project'));
    await page.locator('#bcsRoot [data-action="new"]').first().click();
    await page.getByText('Smoke Test Project', { exact: true }).first().waitFor();
    await page.locator('#bcsRoot [data-field="rawImage"]').fill('https://example.com/image');
    await page.locator('#bcsRoot [data-action="save"]').click();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('nav [data-tab="bcs"]').click();
    await page.locator('#deityWorkspace').getByRole('button', { name: 'Projects', exact: true }).click();
    await page.locator('#bcsRoot [data-project]').filter({ hasText: 'Smoke Test Project' }).click();
    assert.equal(await page.locator('#bcsRoot [data-field="rawImage"]').inputValue(), 'https://example.com/image');
    for (const tab of ['library', 'learn', 'settings', 'bcs']) {
      const homeCard = { learn: '#openLearn', settings: '#openSettings' }[tab];
      if (homeCard) {
        await page.locator('#studioTabs [data-tab="hub"]').click();
        await page.locator('#hub ' + homeCard).click();
      } else {
        await page.locator('#studioTabs [data-tab="' + tab + '"]').click();
      }
      const visiblePanel = tab === 'bcs' ? '#bcsGallery' : tab === 'library' ? '#player' : '#' + tab;
      assert.equal(await page.locator(visiblePanel).isVisible(), true, tab + ' must be visible');
    }
    assert.deepEqual(errors, [], 'Unexpected browser errors');
    await page.screenshot({ path: '/tmp/lhs-bcs-mobile.png', fullPage: true });
    const desktop = await traceContext.newPage();
    await desktop.setViewportSize({ width: 1440, height: 900 });
    diagnosticPage = desktop;
    attachDiagnostics(desktop);
    const navigations = [];
    desktop.on('framenavigated', frame => {
      if (frame === desktop.mainFrame()) navigations.push(frame.url());
    });
    await desktop.goto('http://127.0.0.1:8765/#member', { waitUntil: 'domcontentloaded' });
    await desktop.locator('nav [data-tab="bcs"]').click();
    assert.equal(await desktop.locator('#bcs').isVisible(), true, 'Desktop BCS must be visible');
    assert.equal(await desktop.locator('#bcsGallery').isVisible(), true, 'Desktop deity gallery must be visible');
    assert.ok(navigations.every(url => !url.includes('buddhist-content-studio.mrtnhasen.chatgpt.site')), 'BCS must remain inside LHS');
    // Mock read-only Drive data: deterministic UI coverage without external OAuth.
    await desktop.evaluate(async () => {
      const folders = {
        root: [{id:'tara',name:'Green Tara',mimeType:'application/vnd.google-apps.folder'},{id:'testing',name:'Testing',mimeType:'application/vnd.google-apps.folder'},{id:'nestedDeity',name:'Nested Deity',mimeType:'application/vnd.google-apps.folder'}],
        tara: [
          {id:'image1',name:'cover.png',mimeType:'image/png'},
          {id:'video1',name:'teaser.mp4',mimeType:'video/mp4'},
          {id:'text1',name:'notes.txt',mimeType:'text/plain'},
          {id:'nested',name:'Research',mimeType:'application/vnd.google-apps.folder'}
        ],
        nested: [{id:'note2',name:'detail.txt',mimeType:'text/plain'}],
        nestedDeity: [{id:'artFolder',name:'Images',mimeType:'application/vnd.google-apps.folder'}],
        artFolder: [{id:'nestedImage',name:'artwork.svg',mimeType:'image/svg+xml'}]
      };
      window.lhsBcsDrive.connected = () => true;
      window.lhsBcsDrive.identity = async () => 'smoke@example.com';
      window.__bcsBlobCalls = 0;
      window.__lhsBcsSmoke = { mockInitialized: true, mockListCalls: [], refreshCompleted: false };
      const listMock = async id => { window.__lhsBcsSmoke.mockListCalls.push(id); return folders[id === '16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1' ? 'root' : id] || []; };
      window.lhsBcsDrive.list = listMock;
      window.lhsBcsDrive.blob = async id => { window.__bcsBlobCalls++; return id === 'text1' ? new Blob(['Tara research notes'], {type:'text/plain'}) : new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="green"/></svg>'], {type:'image/svg+xml'}); };
      if (!window.lhsBcsGallery?.refresh) throw new Error('BCS gallery refresh API was not initialized.');
      await window.lhsBcsGallery.refresh();
      window.__lhsBcsSmoke.refreshCompleted = true;
      window.__lhsBcsSmoke.renderedCards = [...document.querySelectorAll('#bcsGallery .dg-card')].map(card => card.getAttribute('aria-label'));
    });
    const galleryReadiness = await desktop.evaluate(() => window.__lhsBcsSmoke);
    console.log('BCS mock gallery readiness:', JSON.stringify(galleryReadiness));
    assert.equal(galleryReadiness.mockInitialized, true, 'Drive mock must be initialized before gallery assertions');
    assert.equal(galleryReadiness.refreshCompleted, true, 'Mock gallery refresh must finish before locating rendered deities');
    assert.ok(galleryReadiness.renderedCards.includes('Green Tara'), 'Green Tara must be present after the mocked root listing completes');
    assert.equal(await desktop.getByRole('button', { name: 'Testing' }).count(), 0, 'Non-deity collections must be excluded');
    await desktop.getByRole('button', { name: 'Green Tara', exact: true }).scrollIntoViewIfNeeded();
    await desktop.locator('#bcsGallery .dg-cover img').first().waitFor();
    await desktop.getByRole('button', { name: 'Nested Deity' }).scrollIntoViewIfNeeded();
    await desktop.getByRole('button', { name: 'Nested Deity' }).locator('img').waitFor();
    // Cache must survive a gallery refresh without downloading artwork again.
    const beforeRefresh = await desktop.evaluate(() => window.__bcsBlobCalls);
    await desktop.evaluate(() => window.lhsBcsGallery.refresh());
    await desktop.locator('#bcsGallery .dg-cover img').first().waitFor();
    const afterRefresh = await desktop.evaluate(() => window.__bcsBlobCalls);
    assert.equal(afterRefresh, beforeRefresh, 'Thumbnail cache should avoid repeat Drive blob download');
    // Simulate OAuth success notification: gallery must refresh without a manual click.
    await desktop.evaluate(() => {
      const F='application/vnd.google-apps.folder',D='application/vnd.google-apps.document';
      const map={
        root:[{id:'tara',name:'Green Tara',mimeType:F},{id:'maitreya',name:'Maitreya',mimeType:F}],
        tara:[{id:'character',name:'Character',mimeType:F},{id:'knowledge',name:'Knowledge Base',mimeType:F},{id:'source1',name:'Source',mimeType:F},{id:'source2',name:'Source',mimeType:F},{id:'teaser',name:'Teaser',mimeType:F},{id:'music',name:'Music',mimeType:F},{id:'lyrics',name:'Lyrics',mimeType:F},{id:'empty',name:'Music Video',mimeType:F}],
        character:[{id:'image1',name:'cover.png',mimeType:'image/png'}],
        knowledge:[{id:'kb1',name:'Dharma knowledge',mimeType:D}],
        source1:[{id:'text1',name:'notes.txt',mimeType:'text/plain'}],
        source2:[{id:'nested',name:'Reference material',mimeType:F}],
        nested:[{id:'note2',name:'detail.txt',mimeType:'text/plain'}],
        teaser:[{id:'video1',name:'teaser.mp4',mimeType:'video/mp4'}],
        music:[{id:'music1',name:'chant.mp3',mimeType:'audio/mpeg'}],
        lyrics:[{id:'lyrics1',name:'Green Tara lyrics',mimeType:D}],empty:[]
      };
      window.lhsBcsDrive.list=async id=>map[id==='16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1'?'root':id]||[];
      window.lhsBcsDrive.exportText=async id=>id==='kb1'?'Synthetic Dharma knowledge text':'Synthetic lyrics';
      window.dispatchEvent(new Event('lhs-drive-connected'));
    });
    await desktop.getByRole('button', { name: 'Maitreya' }).waitFor();
    await desktop.getByRole('button', { name: 'Green Tara' }).click();
    for (const heading of ['Character artwork · 1','Teaser · 1','Music · 1','Lyrics · 1','Dharma knowledge · 1','Sources & references · 2']) {
      await desktop.locator('#bcsGallery').getByRole('heading', { name: heading,exact:true }).waitFor();
    }
    assert.equal(await desktop.locator('#bcsGallery').getByRole('button',{name:'Source',exact:true}).count(),0,'Do not expose source folders as navigation');
    assert.equal(await desktop.locator('#bcsGallery').getByRole('heading',{name:'Music video · 1',exact:true}).count(),0);
    await desktop.getByRole('button',{name:'Knowledge & sources',exact:true}).click();
    assert.equal(await desktop.getByRole('button',{name:'cover.png',exact:true}).count(),0);
    await desktop.getByRole('button',{name:'Dharma knowledge',exact:true}).click();
    await desktop.getByText('Synthetic Dharma knowledge text',{exact:true}).waitFor();
    await desktop.getByRole('button',{name:'Back to Green Tara'}).click();
    await desktop.getByRole('button', { name: 'notes.txt' }).click();
    await desktop.getByText('Tara research notes').waitFor();
    await desktop.getByRole('button', { name: 'Back to Green Tara' }).click();
    await desktop.getByRole('button', { name: 'detail.txt' }).waitFor();
    await desktop.setViewportSize({width:390,height:844});
    assert.ok(await desktop.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Deity record fits mobile');
    await desktop.setViewportSize({width:1440,height:900});
    await desktop.getByRole('button', { name: 'All deities' }).click();
    await desktop.getByRole('button', { name: 'Green Tara' }).waitFor();
    await desktop.screenshot({ path: '/tmp/lhs-bcs-desktop.png', fullPage: true });

    console.log('Mobile and desktop BCS navigation smoke tests passed');
    await runMusicTabSmoke(browser);
  } catch (error) {
    if (diagnosticPage) {
      try {
        await diagnosticPage.screenshot({ path: '/tmp/lhs-bcs-failure.png', fullPage: true });
        const state = await diagnosticPage.evaluate(() => ({
          url: location.href, readyState: document.readyState, title: document.title,
          mock: window.__lhsBcsSmoke || null,
          drive: { exists: !!window.lhsBcsDrive, connected: typeof window.lhsBcsDrive?.connected === 'function' ? window.lhsBcsDrive.connected() : null, listType: typeof window.lhsBcsDrive?.list },
          gallery: { exists: !!document.querySelector('#bcsGallery'), hidden: document.querySelector('#bcsGallery')?.hidden ?? null, visible: !!document.querySelector('#bcsGallery') && !!document.querySelector('#bcsGallery').getClientRects().length, cardCount: document.querySelectorAll('#bcsGallery .dg-card').length, labels: [...document.querySelectorAll('#bcsGallery .dg-card')].map(card => card.getAttribute('aria-label')) },
          bcs: { rootHidden: document.querySelector('#bcsRoot')?.hidden ?? null, body: document.body.innerHTML.slice(0, 60000) }
        }));
        fs.writeFileSync('/tmp/lhs-bcs-diagnostic.json', JSON.stringify({ error: { name: error.name, message: error.message, stack: error.stack }, diagnostics, state }, null, 2));
      } catch (captureError) { console.error('Diagnostic capture failed:', captureError.message); }
    }
    throw error;
  } finally {
    if (traceContext) await traceContext.tracing.stop({ path: '/tmp/lhs-bcs-trace.zip' }).catch(error => console.error('Trace capture failed:', error.message));
    await browser.close();
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
