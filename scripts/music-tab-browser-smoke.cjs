const assert = require('node:assert/strict');

async function runMusicTabSmoke(browser) {
  const folder = 'application/vnd.google-apps.folder';
  const item = (id, name, mimeType=folder) => ({id,name,mimeType});
  const root = '16_EzGLQ5Jrea56Ru_RrO6EsF46GCUYWs';
  const songs = {
    'song-first': ['11111111-1111-1111-1111-111111111111', 'First song lyrics'],
    'song-second': ['22222222-2222-2222-2222-222222222222', 'Second song lyrics']
  };
  const list = {
    [root]: [item('album-first','First Album'),item('album-second','Second Album'),item('album-empty','No Audio Album'),
      ...Array.from({length:8},(_,n)=>item('album-fill-'+n,'Placeholder Album '+n))],
    'album-first': [item('cover-first','cover.svg','image/svg+xml'),item('song-unavailable','01 Unavailable Song'),item('song-first','First Song')],
    'album-second': [item('song-second','Second Song')],
    'album-empty': [item('song-empty','Unavailable Song')],
    ...Object.fromEntries(Object.keys(songs).map(id=>[id,[item(id+'-suno','suno.txt','text/plain'),item(id+'-lyrics','Lyrics.txt','text/plain')]]))
  };
  for (const width of [390, 1440]) {
    const context = await browser.newContext({viewport:{width,height:880},serviceWorkers:'block'});
    try {
      const page = await context.newPage();
      const errors = [];
      let authCount = 0;
      let mediaOpens = 0;
      let unavailableChecks = 0;
      page.on('pageerror', error => errors.push(error.message));
      await page.exposeFunction('recordMusicSignIn', () => authCount++);
      await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
        contentType:'application/javascript',
        body:`window.google={accounts:{oauth2:{initTokenClient(config){return {requestAccessToken(){window.recordMusicSignIn();queueMicrotask(()=>config.callback({access_token:'mock-music-token',expires_in:3600,scope:config.scope}))}}}}}};`
      }));
      await page.route('https://www.googleapis.com/drive/v3/**', route => {
        const url = new URL(route.request().url());
        assert.equal(route.request().headers().authorization,'Bearer mock-music-token');
        const parent = url.searchParams.get('q')?.match(/'([^']+)' in parents/)?.[1];
        if(parent==='song-unavailable'){unavailableChecks++;return route.fulfill({status:403,json:{error:'Fixture has no access'}})}
        if(parent) return route.fulfill({ json:{files:list[parent] || []} });
        const id = url.pathname.split('/').at(-1);
        if(id==='cover-first') return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="teal"/></svg>'});
        for(const [song,[uuid,lyrics]] of Object.entries(songs)){
          if(id===song+'-suno') return route.fulfill({contentType:'text/plain',body:'https://suno.com/song/'+uuid});
          if(id===song+'-lyrics') return route.fulfill({contentType:'text/plain',body:lyrics});
        }
        return route.fulfill({json:{user:{emailAddress:'music@example.test'}}});
      });
      await page.route('https://suno.com/embed/**',route=>{mediaOpens++;return route.fulfill({contentType:'text/html',body:'Mock song player'});});
      await page.route('https://script.google.com/a/macros/installindonesia.org/s/**',route=>route.fulfill({contentType:'text/html',body:'Eduverse sign-in fixture'}));
      await page.goto('http://127.0.0.1:8765/',{waitUntil:'domcontentloaded'});
      const nav = page.locator('#studioTabs');
      const music = nav.getByRole('button',{name:'Music',exact:true});
      const eduverse = nav.getByRole('link',{name:'Eduverse',exact:true});
      assert.equal(await page.locator('#hub #openEduverse').count(),0);
      assert.match(await eduverse.getAttribute('href'),/^https:\/\/script\.google\.com\/a\/macros\/installindonesia\.org\/s\/[^/]+\/exec$/);
      await music.click();
      assert.equal(await nav.getByRole('button',{name:'Player',exact:true}).count(),0);
      assert.equal(await music.getAttribute('aria-current'),'true');
      const browse = page.locator('#player #changeSong');
      await browse.click();
      assert.equal(await browse.getAttribute('aria-expanded'),'true');
      assert.equal(await page.locator('#player #library').isVisible(),true);
      await page.locator('#lhsDriveSignIn').click();
      await page.getByRole('button',{name:'First Album'}).click();
      assert.equal(mediaOpens,0,'Selecting an album must not open playback');
      await page.getByRole('button',{name:'Putar First Song',exact:true}).click();
      await page.locator('#trackLyrics').getByText('First song lyrics',{exact:true}).waitFor();
      assert.equal(await browse.getAttribute('aria-expanded'),'false');
      assert.equal(await music.getAttribute('aria-current'),'true');
      const firstFrame = await page.locator('#sunoFrame').getAttribute('src');
      assert.match(firstFrame,/11111111/);
      const strip=page.locator('#musicAlbumStrip');
      await strip.waitFor();
      assert.equal(await strip.locator('li').count(),11);
      await page.waitForFunction(()=>{const img=document.querySelector('#musicAlbumStrip img');return img?.src.startsWith('blob:')&&img.naturalWidth===48});
      assert.match(await page.getByRole('button',{name:'Browse No Audio Album',exact:true}).locator('img').getAttribute('src'),/icon\.svg$/);
      await page.getByRole('button',{name:'Next albums',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('musicAlbumStrip').scrollLeft>25);
      await page.getByRole('button',{name:'Previous albums',exact:true}).click();
      await page.waitForFunction(()=>document.getElementById('musicAlbumStrip').scrollLeft<2);
      await page.getByRole('button',{name:'Play No Audio Album',exact:true}).click();
      await page.getByText('No playable tracks in No Audio Album.',{exact:true}).waitFor();
      assert.equal(await page.locator('#sunoFrame').getAttribute('src'),firstFrame);
      await page.getByRole('button',{name:'Browse Second Album',exact:true}).click();
      await page.getByRole('button',{name:'Putar Second Song',exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.lhsCurrentAlbumId),'album-first');
      assert.ok(await page.evaluate(()=>window.lhsAlbumQueue.some(track=>track.id==='song-first')));
      assert.equal(await page.locator('#playingTitle').textContent(),'First Song');
      assert.equal(await page.locator('#trackLyrics').textContent(),'First song lyrics');
      await page.getByRole('button',{name:'Putar Second Song',exact:true}).click();
      await page.locator('#trackLyrics').getByText('Second song lyrics',{exact:true}).waitFor();
      assert.match(await page.locator('#sunoFrame').getAttribute('src'),/22222222/);
      assert.equal(await browse.getAttribute('aria-expanded'),'false');
      assert.equal(await music.getAttribute('aria-current'),'true');
      const priorUnavailableChecks = unavailableChecks;
      await page.getByRole('button',{name:'Play First Album',exact:true}).click();
      await page.locator('#trackLyrics').getByText('First song lyrics',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.lhsCurrentAlbumId),'album-first');
      assert.ok(unavailableChecks>priorUnavailableChecks,'Play must skip first unavailable track before choosing the next accessible source');
      assert.equal(authCount,1,'Changing albums in Music must reuse the same Drive sign-in');
      await eduverse.click();
      await page.getByText('Eduverse sign-in fixture').waitFor();
      assert.deepEqual(errors,[]);
      console.log(`PASS Music ${width}px: single tab, no autoplay on album selection, in-player browsing, preserved lyrics, one sign-in`);
    } finally { await context.close(); }
  }
}
module.exports = { runMusicTabSmoke };
