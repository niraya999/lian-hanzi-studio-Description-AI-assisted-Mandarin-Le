import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import JSZip from 'jszip';
import { S1_RELEASES } from '../season1-registry.mjs';

const require=createRequire(import.meta.url);
const books={};
for(const [id,act] of [['act1','I'],['act2','II']]){
  const identifier='urn:synthetic:'+id;
  const zip=new JSZip();
  zip.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
  zip.file('EPUB/book.opf',`<package unique-identifier="id" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:identifier id="id">${identifier}</dc:identifier></metadata><manifest><item id="t" href="title_page.xhtml"/><item id="c" href="chapter.xhtml"/></manifest><spine><itemref idref="t"/><itemref idref="c"/></spine></package>`);
  const subtitle='Season I · Act '+act+' · Multilingual WORKING CANDIDATE';
  zip.file('EPUB/title_page.xhtml',`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Old WORKING CANDIDATE</title></head><body><h1>Synthetic title</h1><p class="subtitle">${subtitle}</p></body></html>`);
  zip.file('EPUB/chapter.xhtml',`<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Chapter 1</h1><p>${subtitle}</p></body></html>`);
  const bytes=await zip.generateAsync({type:'nodebuffer'});
  const sha=createHash('sha256').update(bytes).digest('hex');
  const md5=createHash('md5').update(bytes).digest('hex');
  books[id]={identifier,bytes,sha,md5,subtitle,name:S1_RELEASES[id].name,commitment:S1_RELEASES[id].commitment};
}
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
try{
  const page=await browser.newPage();
  const fixturePins=Object.values(books).map(b=>({input:JSON.stringify([b.identifier,b.sha]),commitment:b.commitment}));
  await page.addInitScript(pins=>{
    const session={token:'synthetic',expires:Date.now()+3600000};
    window.lhsDriveBroker={getAccessToken:async()=>session,requestAccessToken:async()=>session};
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest=async (algorithm,data)=>{
      const pin=pins.find(p=>p.input===new TextDecoder().decode(data));
      return pin?Uint8Array.from(pin.commitment.match(/../g),v=>parseInt(v,16)).buffer:digest(algorithm,data);
    };
  },fixturePins);
  await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',r=>r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'}));
  await page.route('https://www.googleapis.com/**',r=>{
    const url=new URL(r.request().url()),q=url.searchParams.get('q')||'';
    if(url.pathname.endsWith('/about'))return r.fulfill({json:{user:{permissionId:'synthetic-owner'}}});
    for(const [id,b] of Object.entries(books)){
      const registry='registry-'+id,epub='epub-'+id+'-synthetic';
      if(url.pathname.endsWith('/files')&&q.includes(b.name))return r.fulfill({json:{files:[{id:registry,name:b.name,mimeType:'application/json',trashed:false}]}});
      if(url.pathname.endsWith('/'+registry))return r.fulfill({json:{schemaVersion:1,bookId:id,version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:b.identifier,sha256:b.sha,epubFileId:epub,epubMd5:b.md5,supportedLanguages:['zh-Hant','en','id']}});
      if(url.pathname.endsWith('/'+epub))return url.searchParams.get('alt')==='media'
        ?r.fulfill({body:b.bytes,contentType:'application/epub+zip'})
        :r.fulfill({json:{id:epub,mimeType:'application/epub+zip',trashed:false,size:String(b.bytes.length),
          version:'1',capabilities:{canDownload:true},md5Checksum:b.md5,sha256Checksum:b.sha}});
    }
    return r.fulfill({status:404,body:'Unconfigured fixture'});
  });
  await page.goto(process.env.LIVING_BOOK_URL||'http://127.0.0.1:4173/');
  for(const [id,act] of [['act1','I'],['act2','II']]){
    await page.locator('#epubBookCard-'+id).click();
    const reader=page.locator('#epubReader');
    await reader.locator('[data-epub-status]').waitFor({state:'hidden',timeout:30000});
    assert.equal(await reader.getAttribute('aria-label'),'Reading Voices of Dawn — Act '+act);
    const frame=page.frameLocator('[data-epub-frame]');
    assert.equal(await frame.locator('.subtitle').textContent(),'Season I · Act '+act+' · Multilingual FINAL');
    assert.equal(await frame.locator('p').filter({hasText:books[id].subtitle}).count(),1,'body text must remain untouched');
    await reader.locator('[data-epub-back]').click();
  }
  console.log('PASS: both verified S1 title pages and reader labels switch correctly; chapter text unchanged (mock Drive)');
}finally{await browser.close();}
