// Reader-only language bridge. The approved EPUB bytes remain unchanged.
const toMode=Object.freeze({en:'en',id:'id','zh-Hant':'zh'});
const toLocale=Object.freeze({en:'en',id:'id',zh:'zh-Hant'});
// The shelf language is an explicit reading choice when opening a multilingual edition.
export function applyR6ShelfLanguage(selector, shelfValue, supportedLanguages) {
  const locale=typeof shelfValue==='string' && shelfValue.startsWith('v:') ? shelfValue.slice(2) : '';
  if(!selector || !Object.hasOwn(toMode,locale) || !Array.isArray(supportedLanguages) || !supportedLanguages.includes(locale)) return false;
  if(selector.value!==locale) {
    selector.value=locale;
    selector.dispatchEvent(new Event('change',{bubbles:true}));
  }
  return true;
}
export function bindR6Language(doc, selector, options = {}) {
  if (!doc || !selector || !doc.querySelector('.r6-languages input.r6-lang-zh')) return ()=>{};
  const modeAllowed = mode => ['zh','pinyin','en','id','all'].includes(mode);
  const remember = mode => { if(modeAllowed(mode)) options.writeMode?.(mode); };
  function choose(mode) {
    if(!modeAllowed(mode)) return false;
    const choice=doc.querySelector('.r6-languages input.r6-lang-'+mode);
    if(!choice || choice.value!==mode) return false;
    choice.checked=true;
    return true;
  }
  function syncFromHeader() {
    const mode=toMode[selector.value];
    if(!mode) return;
    const checked=doc.querySelector('.r6-languages input:checked');
    if(checked?.value!==mode && !choose(mode)) return;
    remember(mode);
  }
  function syncFromBook(event) {
    const radio=event.target;
    if(!radio?.matches('.r6-languages input[type="radio"]') || !radio.checked || !modeAllowed(radio.value)) return;
    remember(radio.value);
    const locale=toLocale[radio.value];
    // Pinyin and All are reading modes; the interface locale stays unchanged.
    if(locale && selector.value!==locale) {
      selector.value=locale;
      selector.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }
  // Initial state is scoped only when the caller supplies a verified owner/book key.
  // Restore the header before adding our listener so All/Pinyin cannot be converted to a locale.
  const scoped=typeof options.readMode==='function' && typeof options.writeMode==='function';
  const explicit=Object.hasOwn(toMode,options.shelfLocale) ? options.shelfLocale : null;
  const fallback=Object.hasOwn(toMode,options.defaultLocale) ? options.defaultLocale : 'id';
  const saved=scoped && !explicit ? options.readMode() : null;
  function setHeader(locale) {
    if(selector.value===locale) return;
    selector.value=locale;
    selector.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(scoped) {
    if(explicit) {
      setHeader(explicit);
      syncFromHeader();
    } else if(modeAllowed(saved) && choose(saved)) {
      setHeader(toLocale[saved] || fallback);
      choose(saved);
    } else {
      setHeader(fallback);
      syncFromHeader();
    }
  } else syncFromHeader();
  selector.addEventListener('change',syncFromHeader);
  doc.addEventListener('change',syncFromBook);
  return ()=>{selector.removeEventListener('change',syncFromHeader);doc.removeEventListener('change',syncFromBook)};
}
