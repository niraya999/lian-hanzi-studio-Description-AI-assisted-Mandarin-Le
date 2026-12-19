import {chromium} from 'playwright';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,headless:true,args:['--no-sandbox']});
const base=process.env.FIXTURE_ROOT;
try {
 for(const viewport of [{width:390,height:844},{width:1440,height:900},{width:1920,height:1080}]){
  const context=await browser.newContext({viewport,serviceWorkers:'block'});
  const page=await context.newPage(); const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.lhsDriveBroker={getAccessToken:async()=>({token:'mock',expires:Date.now()+3600000}),requestAccessToken:async()=>({token:'mock',expires:Date.now()+3600000})}});
  await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',r=>r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'}));
  await page.route('https://www.googleapis.com/**',async route=>{
   const req=route.request(),u=new URL(req.url()),q=u.searchParams.get('q')||'';
   if(u.pathname.endsWith('/about'))return route.fulfill({json:{user:{permissionId:'fixture-account'}}});
   if(q){let lang=q.includes('zh-Hant')?'zh':'id';return route.fulfill({json:{files:[{id:'reg-'+lang}]}});}
   const reg=u.pathname.match(/\/reg-(zh|id)$/);
   if(reg){let l=reg[1],book= l==='zh'?'vod-s02-act2-zh':'vod-s02-act2-id', locale=l==='zh'?'zh-Hant':'id-ID';
    if(u.searchParams.get('alt')==='media')return route.fulfill({json:{schemaVersion:1,releaseStatus:'OWNER_APPROVED',bookId:book,locale,epubFileId:'epub-'+l,epubMd5:'a'.repeat(32),sha256:createHash('sha256').update(readFileSync(base+'/'+(l==='zh'?'tc':'id')+'-v0.2-staging.epub')).digest('hex')}});
    return route.fulfill({json:{id:'reg-'+l,name:'LHS-VoiceOfDawn-S02-ActII-'+(l==='zh'?'zh-Hant':'id')+'-Final-Registry-v1.json',mimeType:'application/json'}});
   }
   const ep=u.pathname.match(/\/epub-(zh|id)$/);
   if(ep){if(u.searchParams.get('alt')==='media')return route.fulfill({path:base+'/'+(ep[1]==='zh'?'tc':'id')+'-v0.2-staging.epub',contentType:'application/epub+zip'});return route.fulfill({json:{id:'epub-'+ep[1],mimeType:'application/epub+zip',md5Checksum:'a'.repeat(32)}});}
   return route.fulfill({status:404,body:'fixture missing'});
  });
  await page.goto('http://127.0.0.1:4173/living-book-engine/?act2Staging=1');
  for(const id of ['vod-s02-act2-zh','vod-s02-act2-id']){
   await page.locator('#epubBookCard-'+id).click();
   await page.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
   const toc=page.locator('#epubReader [data-epub-toc]');
   const options=await toc.locator('option').count();assert.ok(options>=8,'All chapters and contents present');
   await toc.selectOption({index:options-1});
   const html=page.locator('#epubReader iframe[data-epub-frame]').contentFrame().locator('html');
   const previousTheme=await html.getAttribute('data-reading-theme');
   await page.locator('#epubReader [data-epub-theme-toggle]').click();
   assert.notEqual(await html.getAttribute('data-reading-theme'),previousTheme);
   if(!(await page.locator('#epubReader [data-epub-font-panel]').isVisible())) await page.locator('#epubReader [data-epub-font-toggle]').click();
   await page.locator('#epubReader [data-epub-font-up]').click();
   await page.locator('#epubReader [data-epub-back]').click();
   await page.locator('#epubBookCard-'+id).click();
   await page.locator('#epubReader [data-epub-status]').waitFor({state:'hidden',timeout:120000});
   assert.equal(await toc.evaluate(e=>e.selectedIndex),options-1,'Resume stays with edition');
   await page.locator('#epubReader [data-epub-back]').click();
  }
  assert.deepEqual(errors,[]);console.log('PASS mocked Drive',viewport.width,viewport.height,'both editions, TOC, theme, font, resume');
  await context.close();
 }
} finally {await browser.close();}
