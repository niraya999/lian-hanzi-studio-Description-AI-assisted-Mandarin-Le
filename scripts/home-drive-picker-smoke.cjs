const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block'
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: ''
    }));
    let driveReads = 0;
    await page.route('https://www.googleapis.com/drive/v3/**', route => {
      driveReads++;
      const q=new URL(route.request().url()).searchParams.get('q')||'';
      if(q.includes('16E4O7n0oVTVOXqXg4ff_Vz6TxK-qdJv1')) return route.fulfill({status:200,json:{files:[{id:'fixture-green-tara',name:'Green Tara',mimeType:'application/vnd.google-apps.folder'}]}});
      if(q.includes('fixture-green-tara')) return route.fulfill({status:200,json:{files:[{id:'fixture-art',name:'Example cover.webp',mimeType:'image/webp'}]}});
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({files:[]})});
    });
    await page.addInitScript(() => {
      window.__oauthRequests = [];
      window.__installMockGIS = () => {
        window.google = { accounts: { oauth2: {
          initTokenClient: config => ({
            requestAccessToken: () => window.__oauthRequests.push(config)
          })
        } } };
      };
    });

    await page.goto('http://127.0.0.1:8765/', { waitUntil: 'domcontentloaded' });
    const welcome = page.locator('#lhsWelcome');
    const publicHome = page.locator('#lhsPublic');
    const google = welcome.getByRole('button', { name: 'Sign in with Google' });
    await publicHome.waitFor();
    assert.equal(await publicHome.locator('.ink-footer > span').textContent(),'Lian Universe');
    assert.equal(await publicHome.locator('.lhs-public-brand').textContent(),'Lian Hanzi Studio');
    assert.equal(await welcome.isVisible(), false);
    assert.equal(await page.locator('#studioTabs').isVisible(), false);
    assert.equal(await page.evaluate(() => window.__oauthRequests.length), 0, 'No automatic popup');
    await page.evaluate(() => {
      window.__louSpeech = [];
      window.lhsMandarinVoice.speak = (text, {owner}={}) => {window.__louSpeech.push({type:'speak',owner,text});return true;};
      window.lhsMandarinVoice.cancel = owner => window.__louSpeech.push({type:'cancel',owner});
    });
    const living=publicHome.locator('#living-book');
    assert.ok(await living.evaluate(e=>e.getBoundingClientRect().top>=innerHeight-1),'Living Book starts below the first screen');
    assert.equal(await living.getAttribute('data-reveal'),'pending','Section waits for scroll');
    const rain=publicHome.locator('.ink-hero #inkHeroRain');
    assert.equal(await rain.count(),1,'Rain is scoped to the public hero');
    await page.waitForFunction(()=>document.getElementById('inkHeroRain').dataset.running==='true');
    const pine=publicHome.locator('.ink-hero .ink-pine-wind').first();
    const title=publicHome.getByRole('heading',{name:'Where ink meets dawn.',exact:true});
    assert.equal(await publicHome.locator('.ink-hero .ink-pine-wind').count(),36);
    assert.equal(await pine.evaluate(e=>getComputedStyle(e).animationName),'ink-pine-gust');
    assert.equal(await title.evaluate(e=>getComputedStyle(e).animationName),'ink-title-gust');
    const flock=publicHome.locator('.ink-hero .ink-bird-flock');
    assert.equal(await flock.count(),1);
    assert.equal(await publicHome.locator('.ink-bird-wing').count(),0,'No animated wing poses');
    assert.equal(await flock.evaluate(e=>getComputedStyle(e).animationName),'ink-flock-crossing');
    const crossing=await flock.evaluate(el=>{
      const flight=el.getAnimations()[0], viewport=el.ownerSVGElement.getBoundingClientRect();
      flight.pause();flight.effect.updateTiming({delay:0});
      const sample=t=>{flight.currentTime=t;const r=el.getBoundingClientRect();return [r.left,r.right];};
      return {left:viewport.left,right:viewport.right,enter:sample(0),middle:sample(17000),exit:sample(29990),loop:sample(30005)};
    });
    assert.ok(crossing.enter[1]<crossing.left&&crossing.middle[0]>crossing.left&&crossing.middle[1]<crossing.right&&crossing.exit[0]>crossing.right&&crossing.loop[1]<crossing.left,'Flock glides across and wraps offscreen');
    const titleShift=await title.evaluate(el=>{const gust=el.getAnimations()[0];gust.pause();gust.currentTime=2185;return Math.abs(new DOMMatrix(getComputedStyle(el).transform).m41);});
    assert.ok(titleShift>=5,'Visible title gust must move at least 5px');
    for(const animated of [pine]){
      const transform=await animated.evaluate(el=>{const wind=el.getAnimations()[0];wind.pause();wind.currentTime=4350;return getComputedStyle(el).transform;});
      assert.notEqual(transform,'none');
      assert.notEqual(transform,'matrix(1, 0, 0, 1, 0, 0)','Actual wind gust moves the element');
    }
    await publicHome.getByRole('button',{name:'Pause rain',exact:true}).click();
    assert.equal(await pine.evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.equal(await title.evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.equal(await flock.evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.equal(await rain.getAttribute('data-running'),'false');
    await publicHome.getByRole('button',{name:'Play rain',exact:true}).click();
    assert.equal(await rain.getAttribute('data-running'),'true');
    await living.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.getElementById('living-book').dataset.reveal==='shown');
    await page.waitForFunction(()=>getComputedStyle(document.getElementById('living-book')).opacity==='1');
    await page.waitForFunction(()=>!!document.getElementById('living-book').style.getPropertyValue('--chapter-shift'));
    const firstArt=publicHome.locator('#living-book .ink-book').first();
    assert.equal(await firstArt.locator('.ink-book-art figure img').count(),2);
    const position=async fraction=>firstArt.evaluate((card,fraction)=>{
      scrollTo(0,card.getBoundingClientRect().top+scrollY-innerHeight*fraction);
    },fraction);
    await position(.77);
    await page.waitForFunction(()=>Math.abs(document.querySelector('#living-book .ink-book').getBoundingClientRect().top/innerHeight-.77)<.05);
    await page.waitForFunction(()=>Number.parseFloat(document.querySelector('#living-book .ink-book').style.getPropertyValue('--book-drift'))>3);
    const initialDrift=await firstArt.evaluate(card=>Number.parseFloat(card.style.getPropertyValue('--book-drift')));
    await position(.24);
    await page.waitForFunction(()=>Number.parseFloat(document.querySelector('#living-book .ink-book').style.getPropertyValue('--book-drift'))<0);
    const nextDrift=await firstArt.evaluate(card=>Number.parseFloat(card.style.getPropertyValue('--book-drift')));
    assert.ok(initialDrift-nextDrift>=9,'Book cover depth changes visibly during ordinary scroll');
    assert.equal(await firstArt.locator(':scope > div:nth-child(2)').evaluate(el=>getComputedStyle(el).translate),'none','Synopsis never gets a scroll transform');
    assert.equal(await publicHome.locator('#music').evaluate(el=>el.querySelector('.ink-book-art')===null),true);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>document.getElementById('inkHeroRain').dataset.running==='false');
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('#living-book figure')).translate === 'none');
    await page.clock.install();
    for (const [width,height] of [[320,568],[390,844],[568,320],[844,390],[1440,900]]) {
      await page.setViewportSize({width,height});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `Public page overflows at ${width}×${height}`);
      assert.ok(await living.evaluate(e=>e.getBoundingClientRect().top+scrollY>=innerHeight-1),`Hero covers the first screen at ${width}×${height}`);
      assert.equal(await publicHome.getByRole('link',{name:'Member Area',exact:true}).isVisible(),true);
    }
    await page.setViewportSize({width:390,height:844});
    const heroStyle=await publicHome.locator('.ink-hero').evaluate(el=>getComputedStyle(el).backgroundImage);
    assert.match(heroStyle,/ink-pass\.svg/);
    const heroArt=await page.request.get(new URL(heroStyle.match(/url\("([^"]+)"\)/)[1]).href);
    assert.equal(heroArt.ok(),true);
    await publicHome.getByRole('link',{name:'Explore Living Book'}).click();
    assert.equal(new URL(page.url()).hash,'#living-book');
    assert.equal(await publicHome.locator('#living-book article').count(),3);
    assert.equal(await publicHome.locator('#living-book a:not(.ink-member-reader):not(.ink-act2-member[href="#member"]), #living-book button:not(.ink-volume-toggle)').count(),0,'Public shelf must not expose private reader actions');
    for (const image of await publicHome.locator('#living-book img').all()) {
      const url=await image.evaluate(el=>el.src);
      assert.equal((await page.request.get(url)).ok(),true);
    }
    const volume=publicHome.getByRole('button',{name:'Preview Voices of Dawn, Act I',exact:true});
    const firstPaper=publicHome.locator('#ink-preview-act-i');
    const spine=volume.locator('.ink-volume-spine');
    const spineFit=await spine.evaluate(el=>{
      const style=getComputedStyle(el),raw=el.closest('.ink-book').querySelector('.ink-spine');
      const [width,height]=style.backgroundSize.split(' ').map(parseFloat);
      return {source:style.backgroundImage.includes(raw.src),width,height,center:style.backgroundPosition,depth:parseFloat(style.width)};
    });
    assert.equal(spineFit.source,true,'The model uses the original spine art');
    assert.ok(spineFit.width>=365&&spineFit.width<=385,'Crop the black margins of the 360px spine image');
    assert.equal(spineFit.height,100);
    assert.equal(spineFit.center,'50% 50%');
    assert.ok(spineFit.depth>=12);
    const pose=()=>volume.locator('.ink-volume').evaluate(el=>getComputedStyle(el).transform);
    const closed=await pose();
    assert.equal(await firstPaper.isVisible(),false);
    await volume.click();
    assert.equal(await volume.getAttribute('aria-expanded'),'true');
    assert.notEqual(await pose(),closed,'Volume rotates toward its cover');
    assert.equal(await firstPaper.isVisible(),true);
    assert.match(await firstPaper.innerText(),/Qinglin Village at First Light/);
    const publicReader=firstPaper.locator('.ink-open-reader');
    await publicReader.locator('p').first().waitFor();
    assert.ok(await publicReader.locator('p').count()>100);
    assert.ok(await publicReader.locator('figure').count()>3);
    assert.equal(await firstPaper.locator('.ink-locked-toc li').count(),11);
    assert.equal(await firstPaper.locator('.ink-locked-toc li p').count(),0);
    assert.equal(await firstPaper.evaluate(el=>el.parentElement.classList.contains('ink-books')),true);
    assert.equal(await firstPaper.locator('.ink-preview-body').evaluate(el=>el.scrollHeight>el.clientHeight),true);
    const shelfLanguage=publicHome.locator('#inkBookLanguage');
    assert.equal(await shelfLanguage.inputValue(),'en');
    await shelfLanguage.selectOption('zh-Hant');
    assert.match(await firstPaper.innerText(),/青林村的晨光/);
    await shelfLanguage.selectOption('id');
    assert.match(await firstPaper.innerText(),/Cahaya Pagi di Desa Qinglin/);
    await shelfLanguage.selectOption('en');
    assert.equal(await firstPaper.evaluate(el=>getComputedStyle(el).animationName),'none','Reduced motion reveals an instant readable preview');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const second=publicHome.getByRole('button',{name:'Preview Voices of Dawn, Act II',exact:true});
    await second.click();
    assert.equal(await firstPaper.isVisible(),false,'Opening another volume closes the first leaf');
    assert.equal(await publicHome.locator('#ink-preview-act-ii').isVisible(),true);
    await second.press('Escape');
    assert.equal(await second.getAttribute('aria-expanded'),'false');
    assert.equal(await publicHome.locator('#ink-preview-act-ii').isVisible(),false);
    await publicHome.getByRole('navigation',{name:'Public collections'}).getByRole('link',{name:'Music'}).click();
    assert.equal(new URL(page.url()).hash,'#music');
    assert.equal(await publicHome.locator('#music a[href^="https://suno.com/album/"]').count(),16);
    assert.equal(await publicHome.locator('#guestAlbum option').count(),16);
    assert.equal(await publicHome.locator('#guestTrack option').count(),11);
    assert.equal(await publicHome.locator('#guestMusic iframe, #guestMusic audio, #guestMusic [download]').count(),0);
    await publicHome.locator('#guestTrack').selectOption('5');
    await publicHome.getByText('Lyrics · Pinyin · English',{exact:true}).click();
    assert.equal(await publicHome.locator('#guestLyricsLines p[lang="en"]').count(),60);
    await publicHome.getByRole('button',{name:'Load selected track'}).click();
    assert.equal(await publicHome.locator('#guestMusic iframe').getAttribute('src'),'https://suno.com/embed/ce4f6639-34e8-4e72-803d-993bccc6335c');
    assert.equal(await publicHome.locator('#guestMusic [download], #guestMusic audio').count(),0);
    assert.equal(await publicHome.getByRole('link',{name:'Open track on Suno'}).getAttribute('href'),'https://suno.com/song/ce4f6639-34e8-4e72-803d-993bccc6335c');
    await publicHome.locator('#guestAlbum').selectOption('2');
    assert.equal(await publicHome.locator('#guestTrack option').count(),7);
    assert.equal(await publicHome.locator('#guestMusic iframe').count(),0);
    assert.equal(await publicHome.locator('#guestLyrics').isVisible(),false);
    const albumTrackCounts=[11,8,7,8,14,4,16,12,12,1,8,1,11,14,6,14];
    for(const [i,count] of albumTrackCounts.entries()){
      await publicHome.locator('#guestAlbum').selectOption(String(i));
      assert.equal(await publicHome.locator('#guestTrack option').count(),count);
    }
    assert.equal(await publicHome.locator('#guestTrack option').first().textContent(),'楊枝淨水 Yáng zhī jìng shuǐ');
    await publicHome.getByRole('navigation',{name:'Public collections'}).getByRole('link',{name:'Deity Library'}).click();
    assert.equal(new URL(page.url()).hash,'#deity-library');
    assert.equal(await publicHome.locator('#publicDeityGrid li').count(),66);
    const tk=publicHome.getByRole('link',{name:'Browse @lian_x1n on TikTok'});
    assert.equal(await tk.getAttribute('href'),'https://www.tiktok.com/@lian_x1n');
    assert.equal(await tk.getAttribute('target'),'_blank');
    assert.equal(await publicHome.locator('#deity-library iframe, #deity-library video, #deity-library script').count(),0);
    const searchDeity=publicHome.getByRole('searchbox',{name:'Search Deity Library'});
    await searchDeity.fill('aksobhya');
    assert.deepEqual(await publicHome.locator('#publicDeityGrid li:visible').allTextContents(),['Akṣobhya']);
    await searchDeity.fill('green tara');
    assert.deepEqual(await publicHome.locator('#publicDeityGrid li:visible').allTextContents(),['Green Tara']);
    await publicHome.getByRole('button',{name:'Green Tara',exact:true}).click();
    const deityDetails=publicHome.getByRole('dialog',{name:'Green Tara'});
    await deityDetails.waitFor();
    await deityDetails.getByRole('button',{name:'Close Deity details'}).click();
    await deityDetails.waitFor({state:'hidden'});
    await searchDeity.fill('no-unlisted-deity');
    assert.equal(await publicHome.locator('#publicDeityEmpty').isVisible(),true);
    await searchDeity.fill('');
    assert.equal(await publicHome.locator('#publicDeityGrid li:visible').count(),66);
    assert.equal(await publicHome.locator('a[href*="drive.google"],a[href*="googleapis"]').count(),0);
    assert.equal(driveReads,0,'Public catalogue must not read Drive');
    await page.clock.runFor(11_000);
    assert.equal(await page.evaluate(() => window.__louSpeech.filter(e=>e.type==='speak').length),0,'Public navigation must not start Kura Lou');
    assert.equal(await page.locator('.kuraIdleLine').count(),0);
    const mudraTab=publicHome.getByRole('navigation',{name:'Public collections'}).getByRole('link',{name:'Mudra 3D Studio',exact:true});
    assert.equal(await mudraTab.getAttribute('href'),'./mudra/');
    assert.equal(await publicHome.locator('#deity-library a[href="./mudra/"]').count(),0);
    const mudraPage=await page.request.get(new URL('./mudra/',page.url()).href);
    assert.equal(mudraPage.ok(),true);
    assert.match(await mudraPage.text(),/<title>[^<]*Mudra/i);
    await publicHome.getByRole('button',{name:'Green Tara',exact:true}).click();
    await deityDetails.getByRole('button',{name:'Open in Member Area'}).click();
    await welcome.waitFor();
    assert.equal(await welcome.locator('.ink-binding i').count(),5);
    assert.match(await welcome.evaluate(el=>getComputedStyle(el).backgroundImage),/ink-pass\.svg/);
    for(const [width,height] of [[320,568],[390,844],[568,320],[844,390],[1440,900]]){
      await page.setViewportSize({width,height});
      await google.scrollIntoViewIfNeeded();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.ok((await google.boundingBox()).height>=44,'Google sign-in must remain tappable');
    }
    await page.setViewportSize({width:390,height:844});
    assert.equal(await publicHome.isVisible(), false);
    assert.equal(await page.locator('#studioTabs').isVisible(), false);
    await google.click();
    await page.waitForFunction(()=>document.querySelector('#lhsWelcomeStatus').textContent.includes('not ready'));
    await page.evaluate(() => window.__installMockGIS());
    await google.click();
    assert.equal(await google.isDisabled(), true);
    await page.evaluate(() => window.__oauthRequests.shift().callback({ error: 'access_denied' }));
    await page.waitForFunction(()=>document.querySelector('#lhsWelcomeStatus').textContent.includes('did not finish'));
    assert.equal(await page.locator('#studioTabs').isVisible(), false);
    await google.click();
    assert.equal(await page.evaluate(() => window.__oauthRequests[0].scope), 'https://www.googleapis.com/auth/drive.readonly openid email');
    await page.evaluate(() => window.__oauthRequests.shift().callback({access_token:'mock-entry',expires_in:3600,scope:'https://www.googleapis.com/auth/drive.readonly openid email'}));
    await welcome.waitFor({ state: 'hidden' });
    await page.locator('#studioTabs').waitFor();
    await page.locator('#bcsGallery').getByRole('heading',{name:'Green Tara',exact:true,level:2}).waitFor();
    await page.locator('#bcsGallery').getByRole('button',{name:'Example cover.webp'}).waitFor();
    await page.locator('#studioTabs').getByRole('button',{name:'Home',exact:true}).click();
    const musicNav=page.locator('#studioTabs').getByRole('button',{name:'Music',exact:true});
    const musicMain=page.locator('#playerMain');
    await musicNav.click();
    await musicMain.waitFor();
    const discovery=musicMain.locator('.music-discovery');
    assert.equal(await discovery.evaluate(el=>getComputedStyle(el).display),'contents','Portrait keeps the original Music flow');
    for(const [width,height] of [[844,390],[1440,900]]){
      await page.setViewportSize({width,height});
      await page.locator('#changeSong').click();
      await page.locator('#library').waitFor();
      const [browseBox,playBox,mainBox]=await Promise.all([discovery.boundingBox(),musicMain.locator('.music-playback').boundingBox(),page.locator('#player').boundingBox()]);
      assert.ok(browseBox.y+browseBox.height<=playBox.y+1,'Playback is below the full-width album browser');
      assert.ok(mainBox.width>=width*.86&&Math.abs(browseBox.width-mainBox.width)<2,'Browse uses the full Music width in landscape');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Landscape has no page-level horizontal overflow');
      await page.locator('#changeSong').click();
      await page.locator('#library').waitFor({state:'hidden'});
    }
    await page.setViewportSize({width:390,height:844});
    assert.equal(await discovery.evaluate(el=>getComputedStyle(el).display),'contents','Rotating back restores portrait layout');
    await page.locator('#studioTabs').getByRole('button',{name:'Home',exact:true}).click();
    await page.locator('#openLearn').click();
    await page.locator('#learn').waitFor();
    assert.equal(await page.evaluate(() => window.__louSpeech.some(e=>e.type==='speak'&&e.owner==='kura-lou'&&e.text==='每日一詞')),true,'Kura Lou still announces tabs in Member Area');
    await page.locator('#studioTabs').getByRole('button',{name:'Home',exact:true}).click();
    await page.locator('#lhsBackToWebsite').click();
    await publicHome.waitFor();
    assert.equal(await page.evaluate(() => window.__louSpeech.at(-1)?.type), 'cancel','Leaving Member Area cancels Kura Lou speech');
    const speechCount=await page.evaluate(() => window.__louSpeech.filter(e=>e.type==='speak').length);
    await page.clock.runFor(11_000);
    assert.equal(await page.evaluate(() => window.__louSpeech.filter(e=>e.type==='speak').length),speechCount,'Public page does not restart chatter');
    await page.locator('#lhsOpenMember').click();
    await page.locator('#studioTabs').waitFor();
    await page.locator('#openLearn').click();
    await page.locator('#learn').waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('#learn').waitFor();
    await welcome.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.__oauthRequests.length), 0, 'Valid session survives reload');
    await page.locator('#studioTabs').getByRole('button', {name:'Home',exact:true}).click();
    await page.locator('#lhsBackToWebsite').click();
    await publicHome.waitFor();
    await page.locator('#lhsOpenMember').click();
    await page.locator('#studioTabs').waitFor();
    assert.equal(await page.evaluate(() => window.__oauthRequests.length), 0, 'Re-entry reuses valid session');
    await page.locator('#lhsBackToWebsite').click();
    await publicHome.waitFor();
    await publicHome.getByRole('button',{name:'Green Tara',exact:true}).click();
    await deityDetails.getByRole('button',{name:'Open in Member Area'}).click();
    const bcs=page.locator('#bcsGallery');
    await bcs.getByRole('heading',{name:'Green Tara',exact:true,level:2}).waitFor();
    await bcs.getByRole('button',{name:'Example cover.webp'}).waitFor();
    await page.locator('#studioTabs').getByRole('button',{name:'Home',exact:true}).click();
    const settings = page.locator('.hub-card-dialog');
    await page.locator('#hub .hub-card-more').first().click();
    await settings.waitFor({ state: 'visible' });
    await settings.getByText('Drive browser ready (build 12)').waitFor();

    const browse = settings.getByRole('button', { name: 'Browse Google Drive' });
    const status = settings.locator('[role="status"]');

    await browse.click();
    const picker = page.locator('#driveLogoDialog');
    await picker.waitFor({ state: 'visible' });
    await page.locator('#closeDriveLogo').click();
    await settings.waitFor({ state: 'visible' });
    assert.match(await status.textContent(), /Drive picker opened|Google sign-in started|Google connected/);

    await page.evaluate(() => window.lhsDriveBroker.logout());
    await welcome.waitFor();
    assert.equal(await page.locator('#studioTabs').isVisible(), false);
    await page.locator('#lhsWelcomeBack').click();
    await publicHome.waitFor();
    assert.equal(await page.evaluate(() => window.lhsDriveBroker.connected()), false);
    assert.deepEqual(pageErrors, [], 'Unexpected browser JavaScript errors');
    await page.screenshot({ path: '/tmp/lhs-home-drive-picker-mobile.png', fullPage: true });
    await context.close();
    console.log('Home Browse, GIS unavailable, OAuth failure/success, modal open/return, and retry passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

