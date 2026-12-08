import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { guardEpubZip } from '../my-books.mjs';

const fixture=new JSZip();
fixture.file('mimetype','application/epub+zip');
fixture.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
fixture.file('EPUB/book.opf','<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>My fixture</dc:title><dc:language>zh-Hant</dc:language></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="c" href="cover.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="a"/></spine></package>');
fixture.file('EPUB/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Sample</title></head><body><h1>Chapter 1</h1><p>Private test paragraph.</p><script>throw Error("script should be removed");</script><img src="https://example.invalid/beacon" /></body></html>');
fixture.file('EPUB/cover.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAA8AQMAAAAud2qjAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURWYgMv///+CXbLQAAAABYktHRAH/Ai3eAAAAB3RJTUUH6gwIADIspOdvOAAAAA1JREFUGNNjYBgF9AAAAWgAAdm2FbQAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTItMDhUMDA6NTA6NDQrMDA6MDAd/xghAAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTEyLTA4VDAwOjUwOjQ0KzAwOjAwbKKgnQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMi0wOFQwMDo1MDo0NCswMDowMDu3gUIAAAAASUVORK5CYII=','base64'));
const bytes=await fixture.generateAsync({type:'nodebuffer'});
guardEpubZip(Uint8Array.from(bytes).buffer);
assert.throws(()=>guardEpubZip(new ArrayBuffer(24)),/Unsupported/);
const bin=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch(bin?{executablePath:bin}:{});
const base=process.env.LIVING_BOOK_URL||'http://127.0.0.1:4173/';
const saved=[];
let deny=false, leakedRequest=0;
const id='fixture-file-01';
const md={id,name:'Fixture.epub',mimeType:'application/epub+zip',size:String(bytes.length),trashed:false,capabilities:{canDownload:true}};
const require=createRequire(import.meta.url);
async function device(who) {
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 await page.addInitScript(account=>{
   const broker=()=>({token:account,expires:Date.now()+600000});
   window.lhsDriveBroker={getAccessToken:async()=>broker(),requestAccessToken:async()=>broker()};
 },who);
 await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',r=>r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'}));
 await page.route('https://example.invalid/**',r=>{leakedRequest++;return r.abort();});
 await page.route('https://www.googleapis.com/**',route=>{
   const req=route.request(),u=new URL(req.url()),account=req.headers().authorization?.split(' ')[1];
   if(u.pathname.endsWith('/about'))return route.fulfill({json:{user:{permissionId:account}}});
   if(u.pathname.startsWith('/upload/')) {
     assert.equal(account,'owner-one');
     const parts=req.postData().split('\r\n\r\n');
     const info=JSON.parse(parts[1].split('\r\n--')[0]);
     const record=JSON.parse(parts[2].split('\r\n--')[0]);
     assert.equal(info.appProperties.lhsEpub,id);
     assert.equal(record.title,'My edited title');
     assert.match(record.cover,/^data:image\/jpeg;base64,/);
     saved.push({account,info,record});
     return route.fulfill({json:{id:'catalog-0001'}});
   }
   if(u.pathname.endsWith('/catalog-0001')) {
     return account==='owner-one'?route.fulfill({json:saved[0].record}):route.fulfill({status:403,body:''});
   }
   if(u.pathname.endsWith('/'+id)) {
     if(deny)return route.fulfill({status:403,body:''});
     return u.searchParams.get('alt')==='media'?route.fulfill({body:bytes,contentType:'application/epub+zip'}):route.fulfill({json:md});
   }
   if(u.pathname.endsWith('/files')) {
     if((u.searchParams.get('q')||'').includes('lhsKind'))return route.fulfill({json:{files:account==='owner-one'&&saved.length?[{id:'catalog-0001',mimeType:'application/json',ownedByMe:true,shared:false,size:'500',appProperties:{lhsEpub:id}}]:[]}});
     return route.fulfill({json:{files:[md]}});
   }
   return route.fulfill({status:404,body:''});
 });
 await page.goto(base);
 return page;
}
try {
 const a=await device('owner-one');
 await a.getByRole('button',{name:'＋ Add Book',exact:true}).click();
 await a.getByRole('button',{name:'Fixture.epub',exact:true}).click();
 await a.getByLabel('Book title').waitFor();
 assert.equal(await a.getByLabel('Book title').inputValue(),'My fixture');
 assert.equal(await a.getByLabel('Language',{exact:true}).inputValue(),'zh-Hant');
 await a.getByLabel('Book title').fill('My edited title');
 await a.getByRole('button',{name:'Add to Shelf',exact:true}).click();
 await a.getByRole('button',{name:/My edited title/}).waitFor();
 const b=await device('owner-one');
 await b.getByRole('button',{name:/My edited title/}).waitFor();
 await b.locator('.my-books').getByRole('button',{name:'Share Book',exact:true}).click();
 assert.equal(await b.getByLabel('Book link').inputValue(),'https://drive.google.com/file/d/'+id+'/view');
 await b.getByRole('button',{name:'Close',exact:true}).click();
 await b.getByRole('button',{name:/My edited title/}).click();
 await b.frameLocator('[data-epub-frame]').getByText('Private test paragraph.').waitFor();
 assert.equal(leakedRequest,0);
 assert.equal(await b.locator('#epubReader .epub-music-controls').isVisible(),false);
 await b.locator('#epubReader [data-epub-back]').click();
 deny=true;
 await b.getByRole('button',{name:/My edited title/}).click();
 await b.getByText('Google Drive denied access.',{exact:false}).first().waitFor();
 assert.equal(await b.locator('[data-epub-frame]').getAttribute('srcdoc'), '');
 const c=await device('owner-two');
 await c.getByText('No books yet.',{exact:false}).waitFor();
 assert.equal(await c.getByRole('button',{name:/My edited title/}).count(),0);
 assert.equal(saved.length,1);
 console.log('PASS: add EPUB + metadata/cover, private cross-device shelf, Share link, safe reader, revoked access, account separation');
}finally{await browser.close();}
