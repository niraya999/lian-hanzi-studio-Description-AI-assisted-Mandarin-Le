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
    await page.route('https://www.googleapis.com/drive/v3/**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ files: [] })
    }));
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
    assert.equal(await welcome.isVisible(), false);
    assert.equal(await page.locator('#studioTabs').isVisible(), false);
    assert.equal(await page.evaluate(() => window.__oauthRequests.length), 0, 'No automatic popup');
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({width,height:844});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
    await page.setViewportSize({width:390,height:844});
    assert.equal(await publicHome.getByRole('link',{name:'Explore Living Book'}).getAttribute('href'),'./living-book-engine/');
    assert.equal(await publicHome.getByRole('link',{name:'Explore Mudra Studio'}).getAttribute('href'),'./mudra/');
    await page.locator('#lhsOpenMember').click();
    await welcome.waitFor();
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
    assert.equal(await page.evaluate(() => window.__oauthRequests[0].scope), 'https://www.googleapis.com/auth/drive.readonly');
    await page.evaluate(() => window.__oauthRequests.shift().callback({access_token:'mock-entry',expires_in:3600}));
    await welcome.waitFor({ state: 'hidden' });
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
