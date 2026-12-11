import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const bin=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch(bin?{executablePath:bin}:{});
const base=process.env.LIVING_BOOK_URL||'http://127.0.0.1:4173/';
const ids=['act1','act2','voices-of-dawn-s02'];
try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
  const failures=[];
  page.on('pageerror',e=>failures.push(e.message));
  let driveRequests=0;
  await page.route('https://www.googleapis.com/**',r=>{driveRequests++;return r.abort()});
  await page.goto(base);
  const home=page.getByRole('link',{name:'Back to LHS Home',exact:true});
  await home.waitFor();
  assert.equal(await home.getAttribute('href'),'../');
  assert.equal(await home.getAttribute('target'),'_top');
  const coverImages=ids.map(id=>page.locator('#epubBookCard-'+id+' .epub-cover-image'));
  for(const cover of coverImages){await cover.waitFor({state:'attached'});assert.equal(await cover.evaluate(async i=>{await i.decode();return i.naturalWidth>0}),true)}
  const bookshelf=page.getByRole('button',{name:'Bookshelf',exact:true});
  await bookshelf.click();
  const spines=[];
  for(const id of ids){
    const image=page.locator('#epubBookCard-'+id+'[data-original-spine-ready] .lhs-original-spine');
    await image.waitFor();
    spines.push(await image.getAttribute('src'));
    assert.equal(await image.evaluate(i=>i.complete&&i.naturalHeight>0),true);
  }
  assert.match(spines[0],/\/assets\/season1-spine\.svg$/);
  assert.equal(spines[1],spines[0]);
  assert.match(spines[2],/\/assets\/season2-spine\.svg$/);
  assert.ok(spines.every(src=>new URL(src).origin===new URL(base).origin));
  assert.equal(driveRequests,0,'Artwork must load without Drive requests in a signed-out browser');
  for(const width of [320,390,1440]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  }
  await page.getByRole('button',{name:'Covers',exact:true}).click();
  await page.locator('.lhs-original-spine').first().waitFor({state:'detached'});
  await bookshelf.click();
  await page.locator('#epubBookCard-voices-of-dawn-s02 .lhs-original-spine').waitFor();
  await page.locator('#epubBookCard-voices-of-dawn-s02').click();
  await page.locator('#epubReader [data-epub-status]').waitFor();
  assert.match(await page.locator('#epubReader [data-epub-status]').textContent(),/Google|access|sign in/i,'Signed-out users must not open the private EPUB');
  assert.equal(driveRequests,0);
  assert.deepEqual(failures,[]);
  console.log('PASS: public front covers, two original public spines, no Drive requests, private EPUB still gated, Home visible');
}finally{await browser.close();}
