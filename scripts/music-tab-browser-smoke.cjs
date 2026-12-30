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
      ...Array.from({length:18},(_,n)=>item('album-fill-'+n,'Placeholder Album '+n))],
    'album-first': [item('cover-first','cover.svg','image/svg+xml'),item('song-unavailable','01 Unavailable Song'),item('song-first','First Song')],
    'album-second': [item('song-second','Second Song')],
    'album-empty': [item('song-empty','Unavailable Song')],
    ...Object.fromEntries(Object.keys(songs).map(id=>[id,[item(id+'-suno','suno.txt','text/plain'),item(id+'-lyrics','Lyrics.txt','text/plain')]]))
  };
  async function assertCentered(page){
    const rects=await page.evaluate(()=>{
      const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,width:r.width}};
      return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,main:box(matchMedia('(orientation:landscape) and (min-width:720px)').matches?'player':'playerMain'),header:box('studioAutoHeader')};
    });
    for(const panel of [rects.main,rects.header]){
      assert.ok(panel.width>100 && Math.abs(panel.x+panel.width/2-rects.viewport/2)<2,JSON.stringify(rects));
    }
    assert.ok(Math.abs(rects.main.width-rects.header.width)<2,'Music and header should share the same column');
    assert.equal(rects.scrollWidth,rects.viewport);
  }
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
      // This music-continuity fixture represents an already verified member.
      // The navigation guard checks the server status before opening Eduverse.
      let memberAuthenticated=false;
      await context.route('**/api/member-session',route=>route.fulfill({json:{ready:true,authenticated:memberAuthenticated,expires:memberAuthenticated?Math.floor(Date.now()/1000)+3600:0}}));
      await context.route('**/api/member-session/drive-login',route=>{memberAuthenticated=true;return route.fulfill({json:{authenticated:true,expires:Math.floor(Date.now()/1000)+3600}})});
      await context.route('**/eduverse/',route=>route.fulfill({contentType:'text/html',body:'<a id="homeLink" href="../?memberPilot=1#member">LHS Home</a><p>Eduverse sign-in fixture</p>'}));
      await page.goto(process.env.LHS_TEST_BASE_URL||'http://127.0.0.1:8765/',{waitUntil:'domcontentloaded'});
      await page.locator('#lhsOpenMember').click();
      await page.locator('#lhsWelcomeGoogle').click();
      await page.locator('#studioTabs').waitFor();
      const nav = page.locator('#studioTabs');
      const music = nav.getByRole('button',{name:'Music',exact:true});
      const eduverse = nav.getByRole('link',{name:'Eduverse',exact:true});
      assert.equal(await page.locator('#hub #openEduverse').count(),0);
      assert.equal(await eduverse.getAttribute('href'),'./eduverse/');
      await music.click();
      assert.equal(await nav.getByRole('button',{name:'Player',exact:true}).count(),0);
      assert.equal(await music.getAttribute('aria-current'),'true');
      const browse = page.locator('#player #changeSong');
      await assertCentered(page);
      if(width===1440){
        await page.setViewportSize({width:844,height:390});
        await assertCentered(page);
        await page.setViewportSize({width,height:880});
      }
      await browse.click();
      await assertCentered(page);
      assert.equal(await browse.getAttribute('aria-expanded'),'true');
      assert.equal(await page.locator('#player #library').isVisible(),true);
      assert.equal(await page.locator('#player').getByRole('button',{name:/Buddhist Studio/i}).count(),0);
      assert.equal(await nav.getByRole('button',{name:'Deity Studio',exact:true}).isVisible(),true);
      await page.getByRole('button',{name:'First Album'}).click();
      assert.equal(mediaOpens,0,'Selecting an album must not open playback');
      await page.getByRole('button',{name:'Putar First Song',exact:true}).click();
      await page.locator('#trackLyrics').getByText('First song lyrics',{exact:true}).waitFor();
      assert.equal(await browse.getAttribute('aria-expanded'),'false');
      assert.equal(await music.getAttribute('aria-current'),'true');
      if(width===1440){
        const player=await page.locator('#playerMain .music-playback').boundingBox();
        const albums=await page.locator('#player .music-discovery').boundingBox();
        const area=await page.locator('#player').boundingBox();
        assert.ok(Math.abs(albums.width-area.width)<2&&albums.y+albums.height<=player.y+1,'Albums use a full row above playback and lyrics');
        const lyrics=await page.locator('#lyricsPanel').boundingBox();
        assert.ok(lyrics.x>=player.x+player.width,'Lyrics and player should use two columns when both are visible');
      }
      const firstFrame = await page.locator('#sunoFrame').getAttribute('src');
      assert.match(firstFrame,/11111111/);
      const strip=page.locator('#musicAlbumStrip');
      await strip.waitFor();
      assert.equal(await strip.locator('li').count(),21);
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
      const dock=page.locator('#lhsMusicDock');
      await nav.getByRole('button',{name:'Home',exact:true}).click();
      await dock.waitFor();
      const suno=page.locator('#sunoFrame');
      const sid=await suno.getAttribute('src');
      const iframe=await suno.elementHandle();
      const iframeContext=await iframe.contentFrame();
      await iframeContext.evaluate(()=>{window.fixtureContinuity='same frame';});
      const show=dock.getByRole('button',{name:'Show Suno player'});
      await show.click();
      assert.equal(await suno.evaluate(el=>Number(getComputedStyle(el).opacity)),1);
      await dock.getByRole('button',{name:'Hide Suno player'}).click();
      await nav.getByRole('button',{name:'Deity Studio',exact:true}).click();
      await dock.waitFor();
      assert.equal(await suno.getAttribute('src'),sid);
      assert.equal(await iframeContext.evaluate(()=>window.fixtureContinuity),'same frame','Changing tab did not reload Suno');
      await eduverse.click();
      const school=page.frameLocator('#eduverseWorkspaceFrame');
      await school.getByText('Eduverse sign-in fixture').waitFor();
      assert.match(page.url(),/#member$/,'Eduverse left LHS open');
      assert.equal(context.pages().length,1,'Eduverse stays in the existing tab');
      assert.equal(await iframeContext.evaluate(()=>window.fixtureContinuity),'same frame','Opening Eduverse did not reload Suno');
      await school.locator('#homeLink').click();
      await dock.getByRole('button',{name:'Open Music'}).click();
      await dock.waitFor({state:'hidden'});
      assert.equal(await iframeContext.evaluate(()=>window.fixtureContinuity),'same frame','Returning to Music did not reload Suno');
      await page.evaluate(async()=>{
        const count=8*8000,buffer=new ArrayBuffer(44+count*2),v=new DataView(buffer);
        const put=(p,s)=>[...s].forEach((c,i)=>v.setUint8(p+i,c.charCodeAt(0)));
        put(0,'RIFF');v.setUint32(4,36+count*2,true);put(8,'WAVE');put(12,'fmt ');
        v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,8000,true);
        v.setUint32(28,16000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);put(36,'data');v.setUint32(40,count*2,true);
        await window.setupNativeTrack(async()=>new Blob([buffer],{type:'audio/wav'}),'fixture-native','Fixture Native',1,()=>true,'');
      });
      const native=page.locator('#nativeTrackAudio');
      await nav.getByRole('button',{name:'Home',exact:true}).click();
      await dock.waitFor();
      await page.waitForFunction(()=>document.getElementById('nativeTrackAudio').currentTime>0);
      const before=await native.evaluate(el=>({src:el.src,time:el.currentTime}));
      await nav.getByRole('button',{name:'Deity Studio',exact:true}).click();
      await page.waitForFunction(t=>document.getElementById('nativeTrackAudio').currentTime>t,before.time);
      assert.equal(await native.evaluate(el=>el.src),before.src,'Native audio retains its source and timestamp across tabs');
      await dock.getByRole('button',{name:'Pause music'}).click();
      assert.equal(await native.evaluate(el=>el.paused),true);
      await dock.getByRole('button',{name:'Play music'}).click();
      await page.waitForFunction(()=>!document.getElementById('nativeTrackAudio').paused);
      await dock.getByRole('button',{name:'Stop music'}).click();
      await dock.waitFor({state:'hidden'});
      assert.equal(await native.getAttribute('src'),null);
      await eduverse.click();
      await page.frameLocator('#eduverseWorkspaceFrame').getByText('Eduverse sign-in fixture').waitFor();
      assert.deepEqual(errors,[]);
      console.log(`PASS Music ${width}px: single tab, no autoplay on album selection, in-player browsing, preserved lyrics, one sign-in`);
    } finally { await context.close(); }
  }
}
module.exports = { runMusicTabSmoke };
