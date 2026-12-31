import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { guardEpubZip } from '../my-books.mjs';
import { S1_RELEASES } from '../season1-registry.mjs';

const fixture=new JSZip();
fixture.file('mimetype','application/epub+zip');
fixture.file('META-INF/container.xml','<container><rootfiles><rootfile full-path="EPUB/book.opf"/></rootfiles></container>');
fixture.file('EPUB/book.opf','<package xmlns:dc="http://purl.org/dc/elements/1.1/" unique-identifier="bookid"><metadata><dc:identifier id="bookid">urn:synthetic:act1</dc:identifier><dc:title>My fixture</dc:title><dc:language>zh-Hant</dc:language><dc:date>2024-03-18</dc:date><dc:subject>Fantasy</dc:subject></metadata><manifest><item id="a" href="chapter.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="c" href="cover.png" media-type="image/png" properties="cover-image"/></manifest><spine><itemref idref="a"/></spine></package>');
fixture.file('EPUB/nav.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><body><nav><a href="chapter.xhtml#first">Chapter 1</a><a href="chapter.xhtml#second">Chapter 2</a><a href="chapter.xhtml#third">Chapter 3</a></nav></body></html>');
fixture.file('EPUB/chapter.xhtml','<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Sample</title></head><body><h1 id="first">Chapter 1</h1><p>Private test paragraph. Rain fell all night. The rain grew louder.</p><h1 id="second">Chapter 2</h1><p>They waited quietly.</p><h1 id="third">Chapter 3</h1><p>Petals came loose. Petals filled the courtyard.</p><script>throw Error("script should be removed");</script><img src="https://example.invalid/beacon" /></body></html>');
fixture.file('EPUB/cover.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACgAAAA8AQMAAAAud2qjAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURWYgMv///+CXbLQAAAABYktHRAH/Ai3eAAAAB3RJTUUH6gwIADIspOdvOAAAAA1JREFUGNNjYBgF9AAAAWgAAdm2FbQAAAAldEVYdGRhdGU6Y3JlYXRlADIwMjYtMTItMDhUMDA6NTA6NDQrMDA6MDAd/xghAAAAJXRFWHRkYXRlOm1vZGlmeQAyMDI2LTEyLTA4VDAwOjUwOjQ0KzAwOjAwbKKgnQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMi0wOFQwMDo1MDo0NCswMDowMDu3gUIAAAAASUVORK5CYII=','base64'));
const bytes=await fixture.generateAsync({type:'nodebuffer'});
const fixtureSha=createHash('sha256').update(bytes).digest('hex');
guardEpubZip(Uint8Array.from(bytes).buffer);
assert.throws(()=>guardEpubZip(new ArrayBuffer(24)),/Unsupported/);
const bin=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser=await chromium.launch(bin?{executablePath:bin}:{});
const base=process.env.LHS_SETTINGS_TEST_URL||'http://127.0.0.1:4174/';
const saved=[];
const profiles=[];
let patches=0, rejectEdit=false;
let deny=false, leakedRequest=0;
const id='fixture-file-01';
const publishedId='mock-s1-epub';
const md={id,name:'Fixture.epub',mimeType:'application/epub+zip',size:String(bytes.length),version:'1',sha256Checksum:fixtureSha,trashed:false,capabilities:{canDownload:true}};
const require=createRequire(import.meta.url);
async function device(who) {
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 const page=await context.newPage();
 await page.addInitScript(account=>{
   if(window!==window.top)return;
   // Fixture for the existing same-tab Google session; all Drive requests are mocked below.
   sessionStorage.setItem('lhs.drive.session.v1',JSON.stringify({token:account,expires:Date.now()+600000,upload:false,subjectVersion:1,clientId:'405638478714-hikhdrp7r0ebg35an8asc41guqc014ep.apps.googleusercontent.com'}));
   Object.defineProperty(window,'lhsMusicForBooks',{configurable:true,get:()=>({
     albums:async()=>[{id:'album-001',name:'Fixture Album'}],
     tracks:async id=>id==='album-001'?[{id:'track-001',name:'Fixture Track'}]:[],
     resolve:async (album,track,token)=>{
       if(album!=='album-001'||track!=='track-001'||token!=='owner-one')throw Error('Music denied');
       return {audioId:'music-audio-001'};
     }
   }),set(){}});
   const broker=()=>({token:account,expires:Date.now()+600000});
   Object.defineProperty(window,'lhsDriveBroker',{configurable:true,
     get:()=>({getAccessToken:async()=>broker(),requestAccessToken:async()=>broker(),connected:()=>true,identity:async()=>account}),set(){}});
 },who);
 // Synthetic registry commitment for the published-book editing flow only.
 await page.addInitScript(({commitment,fixtureSha})=>{
   const original=crypto.subtle.digest.bind(crypto.subtle);
   crypto.subtle.digest=async (algorithm,data)=>{
     if(new TextDecoder().decode(data)===JSON.stringify(['urn:synthetic:act1',fixtureSha]))
       return Uint8Array.from(commitment.match(/../g),v=>parseInt(v,16)).buffer;
     return original(algorithm,data);
   };
 },{commitment:S1_RELEASES.act1.commitment,fixtureSha});
 await page.route('https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',r=>r.fulfill({path:require.resolve('jszip/dist/jszip.min.js'),contentType:'text/javascript'}));
 await page.route('https://example.invalid/**',r=>{leakedRequest++;return r.abort();});
 await page.route('https://www.googleapis.com/**',route=>{
   const req=route.request(),u=new URL(req.url()),account=req.headers().authorization?.split(' ')[1];
   if(u.pathname.endsWith('/music-audio-001'))return account==='owner-one'?route.fulfill({body:Buffer.from([73,68,51,4,0,0,0,0,0,0]),contentType:'audio/mpeg'}):route.fulfill({status:403,body:''});
   if(u.pathname.endsWith('/about'))return route.fulfill({json:{user:{permissionId:account}}});
   const query=u.searchParams.get('q')||'';
   if(u.pathname.endsWith('/files') && query.includes(S1_RELEASES.act1.name))
     return route.fulfill({json:{files:[{id:'mock-s1-registry',name:S1_RELEASES.act1.name,mimeType:'application/json',trashed:false}]}});
   if(u.pathname.endsWith('/mock-s1-registry'))
     return route.fulfill({json:{schemaVersion:1,bookId:'act1',version:'0.4',releaseStatus:'OWNER_APPROVED',publication:'RELEASED',stagingOnly:false,epubIdentifier:'urn:synthetic:act1',sha256:fixtureSha,epubFileId:publishedId,epubMd5:'a'.repeat(32),supportedLanguages:['zh-Hant','en','id']}});
   if(u.pathname.startsWith('/upload/')) {
     assert.equal(account,'owner-one');
     if(req.method()==='PATCH'){
       assert.match(u.pathname,/\/catalog-0001$/);
       const record=req.postDataJSON();
       assert.equal(record.fileId,id);
       assert.equal(record.title,'My edited title');
       assert.equal(record.year,'2025');
       assert.equal(record.experience.find(x=>JSON.parse(x.key)[1]==='first').effect,'petals');
       saved[0].record=record;
       patches++;
       return route.fulfill({json:{id:'catalog-0001'}});
     }
     const parts=req.postData().split('\r\n\r\n');
     const info=JSON.parse(parts[1].split('\r\n--')[0]);
     const record=JSON.parse(parts[2].split('\r\n--')[0]);
     if(info.appProperties.lhsKind==='book-profile-v1'){
       assert.equal(info.appProperties.lhsBook,'act1');
       assert.equal(record.publishedId,'act1');
       assert.equal(record.fileId,undefined);
       assert.equal(record.title,'My Act I label');
       assert.equal(record.experience.find(x=>JSON.parse(x.key)[1]==='first').effect,'mist');
       profiles.push({record,info});
       return route.fulfill({json:{id:'profile-0001'}});
     }
     assert.equal(info.appProperties.lhsEpub,id);
     assert.equal(record.title,'My edited title');
     assert.equal(record.year,'2024');
     assert.equal(record.genres,'Fantasy');
     assert.equal(record.experience.length,2);
     assert.deepEqual(record.experience.find(x=>JSON.parse(x.key)[1]==='first'),{key:'["EPUB/chapter.xhtml","first"]',effect:'rain',music:{albumId:'album-001',trackId:'track-001',label:'Fixture Track'}});
     assert.equal(record.experience.find(x=>JSON.parse(x.key)[1]==='third').effect,'mist');
     assert.match(record.cover,/^data:image\/jpeg;base64,/);
     saved.push({account,info,record});
     return route.fulfill({json:{id:'catalog-0001'}});
   }
   if(u.pathname.endsWith('/catalog-0001')) {
     if(account!=='owner-one')return route.fulfill({status:403,body:''});
     if(u.searchParams.get('alt')==='media')return route.fulfill({json:saved[0].record});
     return route.fulfill({json:{id:'catalog-0001',mimeType:'application/json',ownedByMe:true,shared:rejectEdit,size:'1200',appProperties:saved[0].info.appProperties}});
   }
   if(u.pathname.endsWith('/profile-0001'))return account==='owner-one'?route.fulfill({json:profiles[0].record}):route.fulfill({status:403,body:''});
   if(u.pathname.endsWith('/'+publishedId))return account==='owner-one'
     ?u.searchParams.get('alt')==='media'?route.fulfill({body:bytes,contentType:'application/epub+zip'}):route.fulfill({json:{...md,id:publishedId,md5Checksum:'a'.repeat(32),sha256Checksum:fixtureSha}})
     :route.fulfill({status:403,body:''});
   if(u.pathname.endsWith('/'+id)) {
     if(deny)return route.fulfill({status:403,body:''});
     return u.searchParams.get('alt')==='media'?route.fulfill({body:bytes,contentType:'application/epub+zip'}):route.fulfill({json:md});
   }
   if(u.pathname.endsWith('/files')) {
     if((u.searchParams.get('q')||'').includes('book-profile-v1'))return route.fulfill({json:{files:account==='owner-one'&&profiles.length?[{id:'profile-0001',mimeType:'application/json',ownedByMe:true,shared:false,size:'500',appProperties:profiles[0].info.appProperties}]:[]}});
     if((u.searchParams.get('q')||'').includes('lhsKind'))return route.fulfill({json:{files:account==='owner-one'&&saved.length?[{id:'catalog-0001',mimeType:'application/json',ownedByMe:true,shared:false,size:'500',appProperties:{lhsEpub:id}}]:[]}});
     return route.fulfill({json:{files:[md]}});
   }
   return route.fulfill({status:404,body:''});
 });
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.getByRole('link',{name:'Member Area',exact:true}).click();
 await page.locator('html[data-lhs-view="member"]').waitFor({state:'attached'});
 return page;
}
const topNav=page=>page.locator('#studioTabs');
const reader=page=>page.frameLocator('#livingBookFrame');
async function openShelf(page) {
 await topNav(page).getByRole('button',{name:'Living Book',exact:true}).click();
 const frame=reader(page);
 await frame.getByRole('heading',{name:'My Books',exact:true}).waitFor();
 return frame;
}
try {
 const a=await device('owner-one');
 const initial=await openShelf(a);
 assert.equal(await initial.getByRole('button',{name:'＋ Add Book',exact:true}).count(),0);
 const bookLang=initial.getByLabel('Language',{exact:true});
 await bookLang.selectOption({label:'Bahasa Indonesia'});
 for(const bid of ['act1','act2'])
   assert.equal(await initial.locator('#epubBookCard-'+bid+'-wrap').isVisible(),true);
 assert.equal(await bookLang.getByRole('option',{name:'Not specified',exact:true}).count(),0);
 await bookLang.selectOption('');
 await topNav(a).getByRole('button',{name:'Home',exact:true}).click();
 await a.locator('#openSettings').click();
 await a.locator('#settings').getByRole('button',{name:'＋ Add Book',exact:true}).click();
 await a.getByRole('button',{name:'Fixture.epub',exact:true}).click();
 await a.getByLabel('Book title').waitFor();
 assert.equal(await a.getByLabel('Book title').inputValue(),'My fixture');
 assert.equal(await a.getByLabel('Language',{exact:true}).inputValue(),'zh-Hant');
 assert.equal(await a.getByLabel('Published year').inputValue(),'2024');
 assert.equal(await a.getByLabel('Genre',{exact:true}).inputValue(),'Fantasy');
 await a.getByText('Chapter Experience',{exact:true}).click();
 await a.getByLabel('Chapter',{exact:true}).selectOption({label:'Chapter 3'});
 await a.getByLabel('Visual effect').selectOption('mist');
 await a.getByRole('button',{name:'Auto-assign animations'}).click();
 assert.equal(await a.getByLabel('Visual effect').inputValue(),'mist');
 await a.getByLabel('Chapter',{exact:true}).selectOption({label:'Chapter 2'});
 assert.equal(await a.getByLabel('Visual effect').inputValue(),'');
 await a.getByLabel('Chapter',{exact:true}).selectOption({label:'Chapter 1'});
 assert.equal(await a.getByLabel('Visual effect').inputValue(),'rain');
 await a.getByRole('button',{name:'Preview effect'}).click();
 assert.equal(await a.locator('[data-mb-visual]').isVisible(),true);
 await a.getByLabel('Music album',{exact:true}).selectOption({label:'Fixture Album'});
 await a.getByLabel('Track',{exact:true}).selectOption({label:'Fixture Track'});
 await a.getByLabel('Book title').fill('My edited title');
 await a.getByRole('button',{name:'Add to Shelf',exact:true}).click();
 await a.getByText('Book added. Open Living Book to read it.',{exact:true}).waitFor();
 const first=await openShelf(a);
 await first.getByRole('button',{name:/My edited title/}).waitFor();
 await first.getByLabel('Published Year',{exact:true}).selectOption({label:'2024'});
 await first.getByLabel('Genre',{exact:true}).selectOption({label:'Fantasy'});
 assert.equal(await first.locator('#epubBookCard-act1-wrap').isVisible(),false);
 await first.getByRole('button',{name:'Bookshelf',exact:true}).click();
 assert.equal(await first.locator('#library').getAttribute('data-shelf-view'),'bookshelf');
 assert.equal(await first.getByRole('button',{name:/My edited title/}).isVisible(),true);
 await first.getByRole('button',{name:'List',exact:true}).click();
 const b=await device('owner-one');
 const second=await openShelf(b);
 await second.getByRole('button',{name:/My edited title/}).waitFor();
 const personalShare=second.locator('.my-books').getByRole('button',{name:'Share Book',exact:true});
 assert.equal((await personalShare.textContent()).trim(),'');
 assert.equal(await personalShare.locator('svg').count(),1);
 await personalShare.click();
 assert.equal(await second.getByLabel('Book link').inputValue(),'https://drive.google.com/file/d/'+id+'/view');
 await second.getByRole('button',{name:'Close',exact:true}).click();
 await second.getByRole('button',{name:/My edited title/}).click();
 await second.frameLocator('[data-epub-frame]').getByText('Private test paragraph.',{exact:false}).waitFor({timeout:8000}).catch(async error=>{console.error(await second.locator('body').innerText());throw error;});
 const toc=second.locator('[data-epub-toc]');
 await toc.selectOption({label:'Chapter 1'});
 await second.locator('[data-vod-visual-ambience][data-effect="rain"]').waitFor();
 const music=second.getByRole('button',{name:/Fixture Track/});
 await music.click();
 await second.locator('[data-chapter-music-panel] audio[src^="blob:"]').waitFor();
 await toc.selectOption({label:'Chapter 2'});
 assert.equal(await music.isVisible(),false);
 assert.equal(await second.locator('[data-chapter-music-panel] audio').getAttribute('src'),null);
 await toc.selectOption({label:'Chapter 3'});
 await second.locator('[data-vod-visual-ambience][data-effect="mist"]').waitFor();
 assert.equal(leakedRequest,0);
 assert.equal(await second.locator('#epubReader .epub-music-controls').isVisible(),false);
 await second.locator('#epubReader [data-epub-back]').click();
 await topNav(a).getByRole('button',{name:'Home',exact:true}).click();
 await a.locator('#openSettings').click();
 const manage=a.locator('#settings').getByRole('button',{name:'Manage Books'});
 await manage.click();
 await a.getByRole('button',{name:'Edit My edited title',exact:true}).click();
 await a.getByLabel('Published year').fill('2025');
 await a.getByText('Chapter Experience',{exact:true}).click();
 assert.equal(await a.getByLabel('Visual effect',{exact:true}).inputValue(),'rain');
 await a.getByLabel('Visual effect',{exact:true}).selectOption('petals');
 rejectEdit=true;
 await a.getByRole('button',{name:'Save changes',exact:true}).click();
 await a.getByText('This file is not a private settings record you can edit.').waitFor();
 assert.equal(patches,0);
 rejectEdit=false;
 await a.getByRole('button',{name:'Save changes',exact:true}).click();
 await a.getByText('Book settings saved.',{exact:true}).waitFor();
 assert.equal(patches,1);
 await manage.click();
 await a.getByRole('button',{name:'Edit Voices of Dawn — Act I',exact:true}).click();
 await a.getByLabel('Book title').fill('My Act I label');
 await a.getByText('Chapter Experience',{exact:true}).click();
 await a.getByLabel('Visual effect',{exact:true}).selectOption('mist');
 await a.getByRole('button',{name:'Save changes',exact:true}).click();
 await a.getByText('Book settings saved.',{exact:true}).waitFor();
 assert.equal(profiles.length,1);
 const updated=await openShelf(a);
 await updated.getByLabel('Published Year',{exact:true}).selectOption('');
 await updated.getByLabel('Genre',{exact:true}).selectOption('');
 await updated.getByRole('button',{name:/My Act I label/}).waitFor();
 await updated.getByRole('button',{name:/My Act I label/}).click();
 await updated.locator('[data-epub-toc]').selectOption({label:'Chapter 1'});
 await updated.locator('[data-vod-visual-ambience][data-effect="mist"]').waitFor();
 await updated.locator('#epubReader [data-epub-back]').press('Enter');
 await updated.getByRole('button',{name:/My edited title/}).click();
 await updated.locator('[data-epub-toc]').selectOption({label:'Chapter 1'});
 await updated.locator('[data-vod-visual-ambience][data-effect="petals"]').waitFor();
 deny=true;
 await second.getByRole('button',{name:/My edited title/}).click();
 await second.getByText('Drive access changed. Reconnect and reopen the book.',{exact:false}).first().waitFor();
 assert.equal(await second.locator('[data-epub-frame]').getAttribute('srcdoc'), '');
 const c=await device('owner-two');
 const other=await openShelf(c);
 await other.getByText('No books yet.',{exact:false}).waitFor();
 assert.equal(await other.getByRole('button',{name:/My edited title/}).count(),0);
 assert.equal(await other.getByRole('button',{name:/My Act I label/}).count(),0);
 assert.equal(saved.length,1);
 console.log('PASS: Add Book only in Home Settings, updated shelf, cross-device read, Share and account isolation');
}finally{await browser.close();}
