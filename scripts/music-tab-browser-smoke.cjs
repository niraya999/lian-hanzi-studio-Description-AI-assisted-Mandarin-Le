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
    [root]: [item('album-first','First Album'),item('album-second','Second Album')],
    'album-first': [item('song-first','First Song')],
    'album-second': [item('song-second','Second Song')],
    ...Object.fromEntries(Object.keys(songs).map(id=>[id,[item(id+'-suno','suno.txt','text/plain'),item(id+'-lyrics','Lyrics.txt','text/plain')]]))
  };
  for (const width of [390, 1440]) {
    const context = await browser.newContext({viewport:{width,height:880},serviceWorkers:'block'});
    try {
      const page = await context.newPage();
      const errors = [];
      let authCount = 0;
      let mediaOpens = 0;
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
        if(parent) return route.fulfill({ json:{files:list[parent] || []} });
        const id = url.pathname.split('/').at(-1);
        for(const [song,[uuid,lyrics]] of Object.entries(songs)){
          if(id===song+'-suno') return route.fulfill({contentType:'text/plain',body:'https://suno.com/song/'+uuid});
          if(id===song+'-lyrics') return route.fulfill({contentType:'text/plain',body:lyrics});
        }
        return route.fulfill({json:{user:{emailAddress:'music@example.test'}}});
      });
      await page.route('https://suno.com/embed/**',route=>{mediaOpens++;return route.fulfill({contentType:'text/html',body:'Mock song player'});});
      await page.goto('http://127.0.0.1:8765/',{waitUntil:'domcontentloaded'});
      const nav = page.locator('#studioTabs');
      const music = nav.getByRole('button',{name:'Music',exact:true});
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
      await browse.click();
      await page.getByRole('button',{name:'Putar First Song',exact:true}).waitFor();
      assert.equal(await page.locator('#sunoFrame').getAttribute('src'),firstFrame);
      await page.getByRole('button',{name:'‹ All albums',exact:true}).click();
      await page.getByRole('button',{name:'Second Album'}).click();
      assert.equal(await page.locator('#playingTitle').textContent(),'First Song');
      assert.equal(await page.locator('#trackLyrics').textContent(),'First song lyrics');
      await page.getByRole('button',{name:'Putar Second Song',exact:true}).click();
      await page.locator('#trackLyrics').getByText('Second song lyrics',{exact:true}).waitFor();
      assert.match(await page.locator('#sunoFrame').getAttribute('src'),/22222222/);
      assert.equal(await browse.getAttribute('aria-expanded'),'false');
      assert.equal(await music.getAttribute('aria-current'),'true');
      assert.equal(authCount,1,'Changing albums in Music must reuse the same Drive sign-in');
      assert.deepEqual(errors,[]);
      console.log(`PASS Music ${width}px: single tab, no autoplay on album selection, in-player browsing, preserved lyrics, one sign-in`);
    } finally { await context.close(); }
  }
}
module.exports = { runMusicTabSmoke };
