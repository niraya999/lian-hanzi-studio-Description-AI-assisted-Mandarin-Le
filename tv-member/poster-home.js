(() => {
 'use strict';
 if(new URLSearchParams(location.search).get('tvMember')!=='1')return;
 const root=document.documentElement, hub=document.getElementById('hub'), nav=document.getElementById('studioTabs');
 if(!hub||!nav)return;
 const by=id=>document.getElementById(id);
 const node=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
 const tabs=id=>nav.querySelector('[data-tab="'+id+'"]');
 const home=node('div');home.id='lhsTvHome';home.hidden=true;
 const books=[
  {id:'act1',title:'Voices of Dawn · Act I',detail:'Season I',art:'act1-cover.jpg'},
  {id:'act2',title:'Voices of Dawn · Act II',detail:'Season I',art:'act2-cover.jpg'},
  {id:'season2',title:'Voice of Dawn II · Aftermath',detail:'Season II · Act I',art:'season2-cover.jpg'}
 ];
 const active=()=>root.dataset.lhsView==='member'&&location.hash==='#member';
 const visible=()=>active()&&!hub.hidden&&!home.hidden&&!document.querySelector('dialog[open]');
 function openBook(book){window.lhsTvCatalog?.book(book.id);}
 function findAlbum(title){window.lhsTvCatalog?.music(title);}
 function findDeity(title){window.lhsTvCatalog?.deity(title);}
 function button(title,cls,fn){
  const b=node('button',cls,title);b.type='button';b.dataset.tvCard='1';b.addEventListener('click',fn);return b;
 }
 function poster(item){
  const b=button('', 'tv-poster',item.go);
  const art=node('span','tv-poster-art '+(item.color||''),item.mark);art.setAttribute('aria-hidden','true');
  if(item.art){const img=node('img');img.src='./living-book-engine/assets/'+item.art;img.alt='';img.loading='lazy';art.append(img);}
  const copy=node('span','tv-poster-copy');copy.append(node('strong','',item.title),node('small','',item.detail));b.append(art,copy);return b;
 }
 function shelf(title,items){
  const section=node('div','tv-shelf-section'),row=node('div','tv-shelf-row');section.append(node('h3','',title),row);
  items.forEach(item=>row.append(poster(item)));return section;
 }
 const hero=node('div','tv-poster-hero');hero.dataset.tvRow='1';
 hero.append(node('span','tv-poster-kicker','LIAN UNIVERSE'),node('h2','','Voice of Dawn II'),node('p','','Aftermath · Season II'),button('Open Aftermath','tv-hero-action',()=>openBook(books[2])));
 home.append(hero);
 const add=(title,items)=>{const section=shelf(title,items);section.lastElementChild.dataset.tvRow='1';home.append(section);};
 add('Living Book',books.map(book=>({...book,go:()=>openBook(book)})));
 add('Music',[
  {title:'Browse albums',detail:'Music library',mark:'樂',go:()=>findAlbum('')},
  {title:'Voice of Dawn',detail:'Find album',mark:'♫',color:'tv-indigo',go:()=>findAlbum('Voice of Dawn')},
  {title:'Second Chance',detail:'Find album',mark:'弦',color:'tv-jade',go:()=>findAlbum('Second Chance')}
 ]);
 add('Deity',[
  {title:'Deity Library',detail:'Browse the collection',mark:'蓮',color:'tv-jade',go:()=>findDeity('')},
  {title:'Green Tara',detail:'Find in Deity Library',mark:'度',color:'tv-jade',go:()=>findDeity('Green Tara')},
  {title:'Amitabha',detail:'Find in Deity Library',mark:'光',go:()=>findDeity('Amitabha')}
 ]);
 add('Tools',[{title:'Settings',detail:'Account & preferences',mark:'⚙',color:'tv-indigo',go:()=>by('openSettings')?.click()}]);
 hub.prepend(home);
 hub.classList.add('tv-poster-ready');
 function sync(){home.hidden=!active();}
 const watch=new MutationObserver(sync);
 watch.observe(root,{attributes:true,attributeFilter:['data-lhs-view']});watch.observe(hub,{attributes:true,attributeFilter:['hidden']});
 window.addEventListener('hashchange',sync);sync();
 const focus=b=>{if(b){b.focus({preventScroll:true});b.scrollIntoView({block:'nearest',inline:'nearest'});}};
 window.addEventListener('keydown',ev=>{
  if(!visible()||ev.defaultPrevented||ev.ctrlKey||ev.altKey||ev.metaKey)return;
  const at=document.activeElement, row=at?.closest('[data-tv-row]');
  if(!home.contains(at)||!row)return;
  const rows=Array.from(home.querySelectorAll('[data-tv-row]')),r=rows.indexOf(row);
  const buttons=Array.from(row.querySelectorAll('[data-tv-card]')),c=buttons.indexOf(at);
  let target;
  switch(ev.key){
   case 'ArrowLeft': target=buttons[c-1];break;
   case 'ArrowRight': target=buttons[c+1];break;
   case 'ArrowUp': target=r>0?rows[r-1].querySelectorAll('[data-tv-card]')[Math.min(c,rows[r-1].querySelectorAll('[data-tv-card]').length-1)]:tabs('hub');break;
   case 'ArrowDown': if(rows[r+1]){const below=rows[r+1].querySelectorAll('[data-tv-card]');target=below[Math.min(c,below.length-1)];}break;
   case 'Enter':case 'Accept':case 'Select': if(!ev.repeat)at.click();break;
   default:return;
  }
  ev.preventDefault();ev.stopImmediatePropagation();focus(target);
 },true);
})();
