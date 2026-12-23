// Reader-only language bridge. The approved EPUB bytes remain unchanged.
const toMode=Object.freeze({en:'en',id:'id','zh-Hant':'zh'});
const toLocale=Object.freeze({en:'en',id:'id',zh:'zh-Hant'});
export function bindR6Language(doc, selector) {
  if (!doc || !selector || !doc.querySelector('.r6-languages input.r6-lang-zh')) return ()=>{};
  function syncFromHeader() {
    const mode=toMode[selector.value];
    if(!mode) return;
    const checked=doc.querySelector('.r6-languages input:checked');
    if(checked?.value===mode) return;
    const choice=doc.querySelector('.r6-languages input.r6-lang-'+mode);
    if(choice) choice.checked=true;
  }
  function syncFromBook(event) {
    const radio=event.target;
    if(!radio?.matches('.r6-languages input[type="radio"]') || !radio.checked) return;
    const locale=toLocale[radio.value];
    // Pinyin and All are reading modes; the interface locale stays unchanged.
    if(locale && selector.value!==locale) {
      selector.value=locale;
      selector.dispatchEvent(new Event('change',{bubbles:true}));
    }
  }
  selector.addEventListener('change',syncFromHeader);
  doc.addEventListener('change',syncFromBook);
  syncFromHeader();
  return ()=>{selector.removeEventListener('change',syncFromHeader);doc.removeEventListener('change',syncFromBook)};
}
