const SELECTOR = '.epub-card-wrap[data-book-title], .mb-book-row[data-book-title]';
const UNKNOWN = 'Not specified';
// Keep primary choices visible even before a matching edition is released.
const primaryLanguages = ['id', 'zh-Hant', 'en'];
const views = [['list', 'List'], ['covers', 'Covers'], ['bookshelf', 'Bookshelf']];
const facets = [['year', 'Published Year'], ['genre', 'Genre'], ['language', 'Language']];
const collator = new Intl.Collator(undefined, {numeric:true, sensitivity:'base'});
const viewKey = 'lhs.livingBook.shelfView.v1';
function normalizeLanguage(value) {
  const tag=String(value||'').trim().replaceAll('_','-');
  if (!tag || /^(?:und(?:-.*)?|unknown|not specified)$/i.test(tag)) return '';
  if (/^(?:id(?:-.*)?|in(?:-.*)?|ind|indonesian|bahasa indonesia)$/i.test(tag)) return 'id';
  if (/^(?:en(?:-.*)?|eng|english)$/i.test(tag)) return 'en';
  if (/^(?:zh-Hant(?:-.*)?|zh-TW|zh-HK|zh-MO)$/i.test(tag)) return 'zh-Hant';
  try { return Intl.getCanonicalLocales(tag)[0] || ''; } catch { return tag; }
}

const css = `
.shelf-controls{max-width:760px;display:flex;justify-content:space-between;align-items:end;gap:10px 14px;flex-wrap:wrap;padding:13px 0 5px;color:var(--ink,#e8e4d9)}
#library .shelf-controls + .shelf{margin-top:18px!important}
.shelf-controls fieldset{border:0;margin:0;padding:0;min-width:0}
.shelf-controls legend,.shelf-controls label>span{font-size:11px;font-weight:600;color:#c5d0c2;display:block;margin-bottom:4px}
.shelf-controls__filters{display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap;width:100%}
.shelf-controls__filters label{flex:1 1 98px;min-width:0}.shelf-controls select{width:100%;max-width:100%;text-overflow:ellipsis}
.shelf-controls select,.shelf-controls button{padding:6px 9px;min-height:34px;background:#1e3028;color:#f4ecda;border:1px solid #687567;border-radius:7px;font-size:12px}
.shelf-controls__views{display:flex;gap:4px;flex-wrap:wrap}
.shelf-controls__views button[aria-pressed=true]{color:#1a261d;background:#dfc290;border-color:#dfc290;font-weight:700}
.shelf-controls__status{font-size:11px;color:#a9b7aa;margin:0 0 1px;min-height:18px}
.shelf-controls__status[data-empty=true]{color:#f1d5a6}
.shelf-controls select:focus-visible,.shelf-controls button:focus-visible{outline:2px solid #f2cd90;outline-offset:2px}
#library[data-shelf-view=covers] .shelf,
#library[data-shelf-view=bookshelf] .shelf{display:grid;align-items:start;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(125px,100%),1fr))}
#library[data-shelf-view=bookshelf] .shelf{grid-template-columns:repeat(auto-fill,minmax(min(116px,100%),1fr));gap:8px}
#library[data-shelf-view=covers] .shelf > :not(.epub-card-wrap),
#library[data-shelf-view=bookshelf] .shelf > :not(.epub-card-wrap){grid-column:1/-1}
#library[data-shelf-view=covers] [data-mb-items],
#library[data-shelf-view=bookshelf] [data-mb-items]{display:grid;grid-template-columns:subgrid;grid-column:1/-1;gap:inherit}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) :is(.epub-card-wrap,.mb-book-row){display:flex;flex-direction:column;align-items:stretch;justify-content:start;gap:4px;min-width:0;padding:0 4px 7px;border:1px solid #a5b49d22;border-radius:7px;background:#15241d70}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) :is(.epub-shelf-card,.mb-book){order:-1;display:flex;flex:initial;flex-direction:column;gap:8px;align-items:center;width:100%;min-width:0;height:auto;margin:0;padding:9px 4px;text-align:center;position:relative;border:0}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) :is(.epub-offline-link){align-self:stretch;order:1;min-height:30px;white-space:normal;overflow-wrap:anywhere;margin:0;padding:3px 4px;font-size:11px}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) .epub-book-actions{margin:0;justify-content:center;order:1}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) .mb-book-row > .epub-book-action{align-self:center;order:1}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) .card-info{min-width:0;width:100%;align-items:center;gap:4px}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) .card-info strong{font-size:15px;line-height:1.2;overflow-wrap:anywhere}
#library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) .card-info :is(.card-tag,.card-meta,.resume-line){display:none}
#library[data-shelf-view=covers] :is(.card-cover,.mb-thumbnail){display:grid;place-items:center;flex:none;margin:0;width:min(96px,100%);height:auto;aspect-ratio:2/3;object-fit:cover}
#library[data-shelf-view=bookshelf] :is(.card-cover,.mb-thumbnail){display:none}
#library[data-shelf-view=bookshelf] :is(.epub-shelf-card,.mb-book){background:linear-gradient(180deg,transparent calc(100% - 10px),#38291e calc(100% - 10px),#936943 100%);padding-bottom:10px}
#library[data-shelf-view=bookshelf] .card-info strong{width:min(48px,100%);height:185px;padding:8px 4px;border:1px solid #d2b67a6e;border-radius:3px 4px 4px 3px;color:#f7e9bb;background:linear-gradient(90deg,#1a251e,#3f5543 45%,#17271e);box-shadow:inset 3px 0 3px #0008,3px 3px 6px #050c08}
#library[data-shelf-view=bookshelf] .epub-card-wrap:nth-of-type(3n+1) .card-info strong{background:linear-gradient(90deg,#172331,#41536a 45%,#192530)}
#library[data-shelf-view=bookshelf] .epub-card-wrap:nth-of-type(3n) .card-info strong{background:linear-gradient(90deg,#271918,#6b3932 45%,#2f1b1d)}
#library[data-shelf-view=bookshelf] .card-info strong{writing-mode:vertical-rl;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;text-align:center}
#library[data-shelf-view=bookshelf] .card-info>span:not(.epub-card-status),#library[data-shelf-view=bookshelf] .epub-card-status:empty{display:none}
@supports not (grid-template-columns:subgrid){
  #library:is([data-shelf-view=covers],[data-shelf-view=bookshelf]) [data-mb-items]{grid-template-columns:repeat(auto-fill,minmax(min(125px,100%),1fr))}
}
@media(max-width:410px){.shelf-controls__filters{gap:5px}.shelf-controls select,.shelf-controls button{padding-inline:5px}.shelf-controls__filters label{flex-basis:78px}}
`;

export function mountShelfControls({root = document.querySelector('#library')} = {}) {
  if (!root) return null;
  if (root.__lhsShelfControls) return root.__lhsShelfControls;
  const doc = root.ownerDocument;
  const section = root.querySelector('.shelf');
  if (!section) return null;
  if (!doc.getElementById('lhs-shelf-controls-style')) {
    const style = doc.createElement('style'); style.id = 'lhs-shelf-controls-style'; style.textContent = css; doc.head.append(style);
  }
  const controls = doc.createElement('div');
  controls.className = 'shelf-controls';
  controls.setAttribute('role', 'region');
  controls.setAttribute('aria-label','Shelf filters and view');
  controls.innerHTML = '<div class="shelf-controls__filters"></div><fieldset><legend>View</legend><div class="shelf-controls__views"></div></fieldset><p class="shelf-controls__status" role="status"></p>';
  section.before(controls);
  const filters = new Map();
  for (const [facet,label] of facets) {
    const wrapper = doc.createElement('label'), caption = doc.createElement('span'), select = doc.createElement('select');
    caption.textContent = label; select.dataset.shelfFacet = facet; select.setAttribute('aria-label',label); wrapper.append(caption,select);
    controls.querySelector('.shelf-controls__filters').append(wrapper);
    filters.set(facet,select); select.addEventListener('change', apply);
  }
  let currentView = 'list';
  try { const saved = doc.defaultView.localStorage.getItem(viewKey); if (views.some(([id])=>id===saved)) currentView = saved; } catch {}
  const viewButtons = new Map();
  for (const [id,label] of views) {
    const button=doc.createElement('button'); button.type='button'; button.textContent=label;
    button.addEventListener('click',()=>setView(id,true));
    controls.querySelector('.shelf-controls__views').append(button); viewButtons.set(id,button);
  }
  const originals = new WeakMap();
  const status = controls.querySelector('.shelf-controls__status');
  function setView(id, persist=false) {
    root.dataset.shelfView = id;
    for (const [key,button] of viewButtons) button.setAttribute('aria-pressed',String(id===key));
    if (persist) try { doc.defaultView.localStorage.setItem(viewKey,id); } catch {}
  }
  function values(card,facet) {
    const str = facet==='genre' ? card.dataset.bookGenres : facet==='year' ? card.dataset.bookYear : card.dataset.bookLanguage;
    if (facet==='language') {
      const supported=String(card.dataset.bookLanguages || '').split(';').map(normalizeLanguage).filter(Boolean);
      return [...new Set(supported.length?supported:[normalizeLanguage(str)].filter(Boolean))];
    }
    return String(str || '').split(facet==='genre'?';':'\u0000').map(x=>x.trim()).filter(x=>x && (facet!=='year'||/^\d{4}$/.test(x)));
  }
  function languageLabel(value) {
    if (value==='id') return 'Bahasa Indonesia';
    try { const names = new Intl.DisplayNames(['en'],{type:'language',fallback:'none'}); return names.of(value) || value; }
    catch { return value; }
  }
  function apply() {
    const cards=Array.from(root.querySelectorAll(SELECTOR));
    let shown=0;
    for (const card of cards) {
      const isMatch=Array.from(filters).every(([facet,select])=>{
        if(select.selectedIndex<=0)return true;
        const data=values(card,facet);
        return select.value==='missing' ? data.length===0 : data.includes(select.value.slice(2));
      });
      card.hidden=Boolean(originals.get(card))||!isMatch;
      if(!card.hidden)shown++;
    }
    status.dataset.empty=String(shown===0&&cards.length>0);
    status.textContent = cards.length===0?'No books available.':shown===0?'No books match these filters.':shown===cards.length?`${shown} ${shown===1?'book':'books'}`:`${shown} of ${cards.length} books`;
  }
  function refresh() {
    const cards=Array.from(root.querySelectorAll(SELECTOR));
    for(const card of cards) {
      if(!originals.has(card))originals.set(card,card.hidden);
      const button=card.querySelector('.book-card');
      if(button && button.dataset.shelfTitle !== card.dataset.bookTitle) {
        button.dataset.shelfTitle=card.dataset.bookTitle;
        if(!button.hasAttribute('title'))button.title=card.dataset.bookTitle;
      }
    }
    for (const [facet,select] of filters) {
      const prev=select.value, unique=new Set(facet==='language'?primaryLanguages:[]);
      let missing=false;
      for(const card of cards) {
        const data=values(card,facet);
        if(!data.length)missing=true;
        for(const value of data)unique.add(value);
      }
      const all=doc.createElement('option');all.value='';all.textContent='All';
      const option=(value,text)=>{const el=doc.createElement('option');el.value=value;el.textContent=text;return el;};
      const listed=[...unique].sort((a,b)=>facet==='year'?b.localeCompare(a):collator.compare(facet==='language'?languageLabel(a):a,facet==='language'?languageLabel(b):b));
      select.replaceChildren(all, ...listed.map(x=>option('v:'+x,facet==='language'?languageLabel(x):x)), ...(missing?[option('missing',UNKNOWN)]:[]));
      if(Array.from(select.options).some(o=>o.value===prev))select.value=prev;
    }
    apply();
  }
  const observer = new doc.defaultView.MutationObserver(records => {
    if (records.some(record => !controls.contains(record.target) && (record.type === 'attributes' || Array.from(record.addedNodes).concat(Array.from(record.removedNodes)).some(node=>node.nodeType === 1 && (node.matches(SELECTOR)||node.querySelector(SELECTOR)))))) refresh();
  });
  setView(currentView);
  refresh();
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-book-title','data-book-language','data-book-languages','data-book-year','data-book-genres']});
  const api={refresh,disconnect(){observer.disconnect();controls.remove();delete root.dataset.shelfView;for(const card of root.querySelectorAll(SELECTOR))card.hidden=Boolean(originals.get(card));delete root.__lhsShelfControls;}};
  root.__lhsShelfControls=api;
  return api;
}
