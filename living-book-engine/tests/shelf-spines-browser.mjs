import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile} from 'node:fs/promises';
const manifest=JSON.parse(await readFile(new URL('../voices-of-dawn-manifest.json',import.meta.url),'utf8'));
const fileId=manifest.assets.spine;
const bin=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch(bin?{executablePath:bin}:{});
const base=process.env.LIVING_BOOK_URL||'http://127.0.0.1:4173/';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACIAAAC5AQMAAAB3KH8BAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURRIpQP///7wCKQUAAAABYktHRAH/Ai3eAAAAB3RJTUUH6gwIAQcSxnXaEgAAABJJREFUOMtjYBgFo2AUjAJqAgAEVgABoMmnxwAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0xMi0wOFQwMTowNzoxOCswMDowMNyiEo8AAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMTItMDhUMDE6MDc6MTgrMDA6MDCt/6ozAAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTEyLTA4VDAxOjA3OjE4KzAwOjAw+uqL7AAAAABJRU5ErkJggg==','base64');
let media=0,aftermathMedia=0,requests=0;
const privateSpine='fixture-registered-s2-spine';
const epubMd5='a'.repeat(32);
async function tab(signed,allow) {
 const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'});
 if(signed)await page.addInitScript(()=>{
  window.shelfSigned=true;
  window.lhsDriveBroker={getAccessToken:async()=>window.shelfSigned?{token:'test-owner',expires:Date.now()+300000}:null};
 });
 await page.route('https://www.googleapis.com/**',route=>{
  const r=route.request(),u=new URL(r.url());
  if(u.pathname.endsWith('/about'))return route.fulfill({json:{user:{permissionId:'test-owner'}}});
  if(u.pathname.endsWith('/'+fileId)){
   requests++;
   assert.equal(r.headers().authorization,'Bearer test-owner');
   if(!allow)return route.fulfill({status:403,body:''});
   if(u.searchParams.get('alt')==='media'){
    media++;
    return route.fulfill({contentType:'image/png',body:png});
   }
   return route.fulfill({json:{id:fileId,mimeType:'image/png',md5Checksum:'spine-fixture'}});
  }
  if(u.pathname.endsWith('/'+privateSpine)){
   requests++;
   assert.equal(r.headers().authorization,'Bearer test-owner');
   if(!allow)return route.fulfill({status:403,body:''});
   if(u.searchParams.get('alt')==='media'){
    aftermathMedia++;
    return route.fulfill({contentType:'image/png',body:png});
   }
   return route.fulfill({json:{id:privateSpine,mimeType:'image/png',md5Checksum:'s2-spine-fixture'}});
  }
  if(u.pathname.endsWith('/fixture-private-registry'))return route.fulfill({json:{schemaVersion:1,bookId:'voices-of-dawn-s02',edition:'act1-id-v1',epubFileId:'fixture-s2-epub',epubMd5,spineFileId:privateSpine}});
  if(u.pathname.endsWith('/fixture-s2-epub')){
   assert.equal(u.searchParams.get('alt'),null,'Bookshelf must not download the novel');
   return route.fulfill({json:{id:'fixture-s2-epub',mimeType:'application/epub+zip',md5Checksum:epubMd5}});
  }
  if(u.pathname.endsWith('/files'))return route.fulfill({json:{files:(u.searchParams.get('q')||'').includes('Private-Registry')?[{id:'fixture-private-registry'}]:[]}});
  return route.fulfill({status:404,body:''});
 });
 await page.goto(base);
 await page.locator('#epubBookCard-act1').waitFor();
 return page;
}
try{
 const user=await tab(true,true);
 assert.equal(requests,0);
 await user.getByRole('button',{name:'Bookshelf',exact:true}).click();
 await user.locator('#epubBookCard-act1[data-original-spine-ready]').waitFor();
 assert.equal(await user.locator('#epubBookCard-act2 .lhs-original-spine').count(),1);
 await user.locator('#epubBookCard-voices-of-dawn-s02[data-original-spine-ready]').waitFor();
 assert.equal(aftermathMedia,1);
 assert.equal(media,1);
 const image=user.locator('#epubBookCard-act1 .lhs-original-spine');
 assert.equal(await image.evaluate(img=>img.complete&&img.naturalHeight>0),true);
 const url=await image.getAttribute('src');
 const s2Url=await user.locator('#epubBookCard-voices-of-dawn-s02 .lhs-original-spine').getAttribute('src');
 assert.notEqual(url,s2Url,'Each season should use its own artwork.');
 await user.evaluate(()=>{window.shelfSigned=false;window.postMessage({type:'lhs-drive-disconnected'},location.origin);});
 await user.waitForFunction(()=>!document.querySelector('.lhs-original-spine'));
 assert.equal(await user.evaluate(async u=>{try{await fetch(u);return false;}catch{return true;}},url),true);
 await user.close();
 const anonymous=await tab(false,false);
 const before=requests;
 await anonymous.getByRole('button',{name:'Bookshelf',exact:true}).click();
 await anonymous.getByText('Connect Google Drive to show the original Voices of Dawn spine.',{exact:true}).waitFor();
 assert.equal(requests,before);
 await anonymous.close();
 const denied=await tab(true,false);
 await denied.getByRole('button',{name:'Bookshelf',exact:true}).click();
 await denied.getByText('The original Voices of Dawn spine is unavailable for this Google Drive session.',{exact:true}).waitFor();
 assert.equal(await denied.locator('.lhs-original-spine').count(),0);
 assert.equal(media,1);
 assert.equal(aftermathMedia,1);
 console.log('PASS: distinct authenticated Season I and Season II artwork from their registries, logout, anonymous and denied access');
}finally{await browser.close();}
