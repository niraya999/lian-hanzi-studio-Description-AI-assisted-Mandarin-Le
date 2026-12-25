import test from 'node:test';
import assert from 'node:assert/strict';
import {bindR6Language,applyR6ShelfLanguage} from '../living-book-engine/r6-language-sync.mjs';
const modes=['zh','pinyin','en','id','all'];
function fixture(locale='id',initial='zh'){
 const selector=new EventTarget(); selector.value=locale;
 const doc=new EventTarget(); let chosen=initial;
 const radios=Object.fromEntries(modes.map(value=>[value,{value,get checked(){return chosen===value},set checked(v){if(v)chosen=value},matches:s=>s==='.r6-languages input[type="radio"]'}]));
 doc.querySelector=s=>s==='.r6-languages input:checked'?radios[chosen]:radios[s.replace('.r6-languages input.r6-lang-','')]||null;
 return {doc,selector,mode:()=>chosen,select(mode){radios[mode].checked=true;const e=new Event('change');Object.defineProperty(e,'target',{value:radios[mode]});doc.dispatchEvent(e);},header(value){selector.value=value;selector.dispatchEvent(new Event('change'));}};
}
function store(map,key,shelfLocale){return {readMode:()=>map.get(key),writeMode:m=>map.set(key,m),defaultLocale:'id',shelfLocale};}
test('all five selected modes reopen with scoped state; locale modes synchronize header',()=>{
 const map=new Map(),key='fictional-book-A:owner-A';
 for(const mode of modes){let x=fixture('en');let unbind=bindR6Language(x.doc,x.selector,store(map,key));x.select(mode);assert.equal(map.get(key),mode);unbind();
 x=fixture('en');unbind=bindR6Language(x.doc,x.selector,store(map,key));assert.equal(x.mode(),mode);assert.equal(x.selector.value,({zh:'zh-Hant',en:'en',id:'id'})[mode]||'id');unbind();}
});
test('concrete shelf filter overrides remembered all, unsupported/no filter preserves',()=>{
 const map=new Map([['a','all']]);let x=fixture();assert.equal(applyR6ShelfLanguage(x.selector,'v:en',['id','en','zh-Hant']),true);
 let unbind=bindR6Language(x.doc,x.selector,store(map,'a',x.selector.value));assert.equal(x.mode(),'en');assert.equal(map.get('a'),'en');unbind();
 x=fixture();assert.equal(applyR6ShelfLanguage(x.selector,'all',['id','en','zh-Hant']),false);unbind=bindR6Language(x.doc,x.selector,store(map,'a'));assert.equal(x.mode(),'en');unbind();
 x=fixture();assert.equal(applyR6ShelfLanguage(x.selector,'v:fr',['id','en','zh-Hant']),false);
});
test('book and owner isolation, new scope does not inherit header or legacy mode; invalid stored values ignored',()=>{
 const map=new Map([['bookA:ownerA','all'],['unscoped-legacy','pinyin'],['bookC:ownerA','__proto__']]);for(const key of ['bookB:ownerA','bookA:ownerB','bookC:ownerA']){let x=fixture('zh-Hant');const unbind=bindR6Language(x.doc,x.selector,store(map,key));assert.equal(x.mode(),'id');assert.equal(x.selector.value,'id');assert.equal(map.get(key),'id');unbind();}
 assert.equal(map.get('bookA:ownerA'),'all');assert.equal(map.get('unscoped-legacy'),'pinyin');
});
test('legacy S2/default bridge keeps prior header behavior, no scoped reads or writes; clean unbind',()=>{
 let x=fixture('en');let unbind=bindR6Language(x.doc,x.selector);assert.equal(x.mode(),'en');x.select('all');assert.equal(x.selector.value,'en');x.header('id');assert.equal(x.mode(),'id');unbind();x.header('zh-Hant');assert.equal(x.mode(),'id');
 x=fixture('en');const map=new Map();unbind=bindR6Language(x.doc,x.selector,store(map,'fictional'));unbind();x.select('all');assert.equal(map.get('fictional'),'id');
});
