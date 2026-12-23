import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const module = await readFile(new URL('../shelf-controls.mjs', import.meta.url));
const css = await readFile(new URL('../styles.css', import.meta.url));
const fixture = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/styles.css">
<div class="app-shell"><main id="library"><section class="shelf">
<div class="section-heading">On the shelf</div>
<div class="epub-card-wrap" data-book-title="Aftermath" data-book-year="2026" data-book-genres="Fantasy;Adventure" data-book-language="id-ID"><button class="book-card epub-shelf-card"><span class="card-cover"></span><span class="card-info"><strong>Aftermath</strong><span class="epub-card-status"></span></span></button><button class="epub-clear-cache-button">Share Book</button></div>
<div class="epub-card-wrap" data-book-title="Act I" data-book-year="" data-book-genres="" data-book-language="zh-Hant"><button class="book-card epub-shelf-card"><span class="card-cover"></span><span class="card-info"><strong>Act I</strong></span></button><button class="epub-clear-cache-button">Share Book</button></div>
</section><section class="shelf my-books"><h2>My Books</h2><div data-mb-items></div></section></main></div>
<script type="module">
import {mountShelfControls} from '/shelf-controls.mjs';
mountShelfControls();
</script>`;
const server=createServer((req,res)=>{
 if(req.url==='/shelf-controls.mjs') { res.writeHead(200,{'Content-Type':'text/javascript'});res.end(module); }
 else if(req.url==='/styles.css'){res.writeHead(200,{'Content-Type':'text/css'});res.end(css);}
 else { res.writeHead(200,{'Content-Type':'text/html'});res.end(fixture); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
 const path=process.env.PLAYWRIGHT_EXECUTABLE_PATH;
 browser=await chromium.launch(path?{executablePath:path}:{});
 const page=await browser.newPage({viewport:{width:390,height:820}});
 await page.goto('http://127.0.0.1:'+server.address().port);
 const controls=page.getByRole('region',{name:'Shelf filters and view'});
 await controls.getByRole('button',{name:'List',exact:true}).waitFor();
 const years=controls.getByLabel('Published Year'), genre=controls.getByLabel('Genre'), language=controls.getByLabel('Language');
 // English is selectable without falsely matching an Indonesian edition.
 await language.selectOption({label:'English'});
 await controls.getByText('No books match these filters.').waitFor();
 // A real multilingual book is a single card that matches its declared languages.
 await page.locator('[data-book-title="Aftermath"]').evaluate(card=>card.dataset.bookLanguages='id-ID;zh-Hant;en;en-US');
 await page.locator('[data-book-title="Aftermath"]').waitFor();
 assert.equal(await language.getByRole('option',{name:'English',exact:true}).count(),1);
 assert.equal(await page.locator('[data-book-title="Aftermath"]').count(),1);
 await language.selectOption('v:zh-Hant');
 await page.locator('[data-book-title="Aftermath"]').waitFor();
 await language.selectOption('v:id');
 await page.locator('[data-book-title="Aftermath"]').waitFor();
 await page.locator('[data-book-title="Aftermath"]').evaluate(card=>delete card.dataset.bookLanguages);
 await language.selectOption('v:en');
 await controls.getByText('No books match these filters.').waitFor();
 await language.selectOption('');
 await years.selectOption({label:'2026'});
 await page.locator('[data-book-title="Act I"]').waitFor({state:'hidden'});
 await genre.selectOption({label:'Adventure'});
 await language.selectOption({value:'v:zh-Hant'});
 await controls.getByText('No books match these filters.').waitFor();
 await language.selectOption('');
 await genre.selectOption('');
 await years.selectOption({label:'Not specified'});
 await page.locator('[data-book-title="Aftermath"]').waitFor({state:'hidden'});
 await page.locator('[data-book-title="Act I"]').waitFor();
 await years.selectOption('');
 await controls.getByRole('button',{name:'Covers',exact:true}).click();
 assert.equal(await controls.getByRole('button',{name:'Covers',exact:true}).getAttribute('aria-pressed'),'true');
 assert.equal(await page.locator('#library').getAttribute('data-shelf-view'),'covers');
 assert.equal(await page.locator('[data-book-title="Aftermath"] .card-cover').isVisible(),true);
 await controls.getByRole('button',{name:'Bookshelf',exact:true}).click();
 assert.equal(await page.locator('[data-book-title="Aftermath"] .card-cover').isVisible(),false);
 assert.equal(await page.locator('[data-book-title="Aftermath"] strong').evaluate(e=>getComputedStyle(e).writingMode),'vertical-rl');
 assert.equal(await page.locator('[data-book-title="Aftermath"]').getByRole('button',{name:'Share Book'}).isVisible(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.setViewportSize({width:1450,height:900});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.evaluate(()=>{
   const card=document.createElement('div');
   card.className='mb-book-row';
   Object.assign(card.dataset,{bookTitle:'Private EPUB',bookYear:'2025',bookGenres:'Mystery',bookLanguage:'en'});
   card.innerHTML='<button class="mb-book book-card"><span class="card-info"><strong>Private EPUB</strong></span></button><button>Share Book</button>';
   document.querySelector('[data-mb-items]').append(card);
 });
 await genre.getByRole('option',{name:'Mystery'}).waitFor({state:'attached'});
 await genre.selectOption({label:'Mystery'});
 await page.getByRole('button',{name:'Private EPUB'}).waitFor();
 await page.locator('[data-book-title="Aftermath"]').waitFor({state:'hidden'});
 await page.evaluate(()=>document.querySelector('[data-mb-items]').replaceChildren());
 await page.locator('[data-book-title="Aftermath"]').waitFor();
 assert.equal(await genre.inputValue(),'');
 await page.evaluate(()=>{
   const section=document.querySelector('[data-mb-items]');
   for(const [title,tag] of [['Imported Bahasa','Bahasa Indonesia'],['Untagged book','und'],['Imported id','id']]){
     const card=document.createElement('div');card.className='mb-book-row';
     Object.assign(card.dataset,{bookTitle:title,bookLanguage:tag});
     card.textContent=title;section.append(card);
   }
 });
 await language.selectOption({label:'Bahasa Indonesia'});
 for(const title of ['Aftermath','Imported Bahasa','Imported id'])
   assert.equal(await page.locator('[data-book-title="'+title+'"]').isVisible(),true);
 assert.equal(await language.getByRole('option',{name:'Bahasa Indonesia',exact:true}).count(),1);
 await language.selectOption({label:'Not specified'});
 assert.equal(await page.locator('[data-book-title="Untagged book"]').isVisible(),true);
 assert.equal(await page.locator('[data-book-title="Aftermath"]').isVisible(),false);

 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#library').dataset.shelfView==='bookshelf');
 await controls.getByRole('button',{name:'List',exact:true}).click();
 assert.equal(await page.locator('[data-book-title="Aftermath"] .card-cover').isVisible(),true);
 console.log('PASS: combined filters, missing tags, controlled view, working book actions, desktop/mobile, private cards added/cleared, restored view');
} finally {
 await browser?.close();
 await new Promise(resolve=>server.close(resolve));
}
