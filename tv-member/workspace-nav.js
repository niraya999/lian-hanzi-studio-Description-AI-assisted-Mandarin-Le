(() => {
  'use strict';
  if(new URLSearchParams(location.search).get('tvMember')!=='1')return;
  const doc=document.documentElement;
  const nav=document.getElementById('studioTabs');
  const header=document.getElementById('studioAutoHeader');
  if(!nav||!header)return;
  header.parentNode.insertBefore(nav,header);
  doc.dataset.lhsTvNav='1';
  const by=id=>document.getElementById(id);
  const member=()=>doc.dataset.lhsView==='member'&&location.hash==='#member';
  const routes={'living-book':'living-book',library:'music',bcs:'deity-library'};
  const host=document.createElement('section');
  host.id='lhsTvCatalog';host.hidden=true;
  nav.after(host);
  const sections=Object.fromEntries(Object.values(routes).map(id=>{
    const el=by(id), marker=document.createComment('TV catalog position');
    el.before(marker);
    return [id,{el,marker}];
  }));
  // Decorative initials identify entries without implying private portraits are public.
  by('publicDeityGrid').querySelectorAll('button').forEach((button,index)=>{
    const name=button.textContent.trim();
    const seal=document.createElement('span');seal.className='tv-deity-seal';seal.setAttribute('aria-hidden','true');
    seal.dataset.ink=String(index%4);seal.textContent=Array.from(name)[0];
    const label=document.createElement('span');label.className='tv-deity-name';label.textContent=name;
    const arrow=button.querySelector('svg');
    button.dataset.entryName=name;button.setAttribute('aria-label',name);
    button.replaceChildren(seal,label);
    if(arrow){arrow.setAttribute('aria-hidden','true');button.append(arrow);}
  });
  const baseShow=window.showTab;
  const settingsTab=document.createElement('button');
  settingsTab.type='button';settingsTab.dataset.tab='settings';settingsTab.setAttribute('aria-label','Settings');
  settingsTab.innerHTML='<span aria-hidden="true">⚙</span><span class="studio-tab-label">Settings</span>';
  nav.append(settingsTab);
  const deity=nav.querySelector('[data-tab="bcs"]');
  deity.title='Deity Library';deity.setAttribute('aria-label','Deity Library');
  deity.querySelector('.studio-tab-label').textContent='Deity Library';
  nav.querySelector('[data-tab="library"]').setAttribute('aria-controls','music');
  nav.querySelector('[data-tab="living-book"]').setAttribute('aria-controls','living-book');
  deity.setAttribute('aria-controls','deity-library');
  settingsTab.setAttribute('aria-controls','settings');
  const driveEntry=by('lhsDriveEntry'), driveGroup=by('rememberDrive').closest('details');
  driveGroup.open=false;
  driveGroup.querySelector('summary span:nth-child(2)').textContent='My Drive';
  driveGroup.querySelector('.settings-group-body').prepend(driveEntry);
  by('lhsDriveEntryTitle').textContent='Connect Google Drive';
  const privateButtons=document.createElement('div');
  privateButtons.hidden=true;
  driveGroup.querySelector('.settings-group-body').append(privateButtons);
  for(const [tab,label,icon] of [['bcs','My Deity Collection','蓮'],['library','My Music','♪'],['living-book','My Books','▤']]){
    const button=document.createElement('button');
    button.type='button';button.className='icon-action';button.title=label;button.setAttribute('aria-label',label);
    const symbol=document.createElement('span');symbol.setAttribute('aria-hidden','true');symbol.textContent=icon;
    button.append(symbol,document.createTextNode(' '+label));
    button.onclick=()=>{
      if(!member()||!driveEntry.hidden)return;
      window.lhsPublicDeitySelection='';
      show(tab,{privateView:true});
    };
    privateButtons.append(button);
  }
  const syncDrive=()=>{privateButtons.hidden=!driveEntry.hidden;};
  new MutationObserver(syncDrive).observe(driveEntry,{attributes:true,attributeFilter:['hidden']});
  syncDrive();
  function place(id){
    for(const [key,{el,marker}] of Object.entries(sections)){
      if(key===id&&el.parentNode!==host)host.append(el);
      else if(key!==id&&el.parentNode===host)marker.after(el);
    }
    host.hidden=!id;
    if(id)host.setAttribute('aria-labelledby',sections[id].el.getAttribute('aria-labelledby'));
  }
  function show(tab,{privateView=false}={}){
    const id=member()&&!privateView?routes[tab]:null;
    const active=nav.querySelector('[data-tab="'+(privateView?'settings':tab)+'"]');
    // Change the actual workspace route first, then display its public TV equivalent.
    baseShow(id?'hub':tab,{announce:false});
    place(id);
    if(id)by('hub').hidden=true;
    nav.querySelectorAll('button[data-tab]').forEach(b=>b.setAttribute('aria-current',String(b===active)));
    if(tab!=='settings')driveGroup.open=false;
  }
  for(const button of nav.querySelectorAll('button[data-tab]'))button.onclick=()=>show(button.dataset.tab);
  by('openSettings').onclick=()=>show('settings');
  window.lhsTvCatalog={
    music(title){
      show('library');
      const album=by('guestAlbum');
      const choice=title&&Array.from(album.options).find(opt=>opt.textContent.trim()===title);
      if(choice&&album.value!==choice.value){album.value=choice.value;album.dispatchEvent(new Event('change'));}
      focus(album);
    },
    deity(title){
      show('bcs');
      const search=by('publicDeitySearch');
      search.value='';search.dispatchEvent(new Event('input'));
      const entry=title&&Array.from(by('publicDeityGrid').querySelectorAll('button')).find(b=>(b.dataset.entryName||b.textContent.trim())===title);
      if(entry){entry.focus();entry.click();}
      else focus(by('publicDeityGrid').querySelector('button')||search);
    },
    book(id){
      show('living-book');
      const panel={act1:'ink-preview-act-i',act2:'ink-preview-act-ii',season2:'ink-preview-aftermath'}[id];
      const button=panel&&host.querySelector('button[aria-controls="'+panel+'"]');
      if(button&&!button.hidden){if(button.getAttribute('aria-expanded')!=='true')button.click();focus(button);}
    }
  };
  const sel='button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]';
  const visible=el=>el.getClientRects().length&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility!=='hidden';
  const menu=()=>Array.from(nav.querySelectorAll('button[data-tab]')).filter(visible);
  const selected=()=>menu().find(el=>el.getAttribute('aria-current')==='true')||menu()[0];
  const controls=()=>Array.from(document.querySelectorAll('body > section:not([hidden])')).flatMap(section=>Array.from(section.querySelectorAll(sel))).filter(el=>el.tabIndex>=0&&visible(el));
  const focus=el=>{if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});}};
  const active=()=>doc.dataset.lhsView==='member'&&location.hash==='#member'&&!document.querySelector('dialog[open]');
  let wasMember=false;
  const sync=()=>{
    const now=member();
    if(!now&&wasMember){place(null);driveGroup.open=false;}
    if(now&&!wasMember){show('hub');requestAnimationFrame(()=>{if(active())focus(selected());});}
    wasMember=now;
  };
  new MutationObserver(sync).observe(doc,{attributes:true,attributeFilter:['data-lhs-view']});
  window.addEventListener('hashchange',sync);
  sync();
  // Window capture runs before the arrow handlers injected by existing TV APKs.
  window.addEventListener('keydown',ev=>{
    if(!active()||ev.defaultPrevented||ev.ctrlKey||ev.altKey||ev.metaKey)return;
    const at=document.activeElement, items=menu(), i=items.indexOf(at);
    const key=ev.key;
    let target=null, handled=false;
    if(i>=0){
      if(key==='ArrowLeft'||key==='ArrowRight'){
        target=items[i+(key==='ArrowRight'?1:-1)]||at;handled=true;
      } else if(key==='ArrowDown'){
        target=controls()[0];handled=true;
      } else if(key==='ArrowUp'){
        handled=true;
      } else if(key==='Enter'||key==='Accept'||key==='Select'||(key==='Unidentified'&&(ev.keyCode===13||ev.keyCode===23))){
        handled=true;
        if(!ev.repeat)at.click();
      }
    } else if(key==='ArrowUp'&&!at.matches('input,select,textarea,[contenteditable="true"]')){
      const itemsBelow=controls();
      if(itemsBelow.includes(at)){
        const y=at.getBoundingClientRect().top;
        if(!itemsBelow.some(el=>el!==at&&el.getBoundingClientRect().top<y-5)){
          target=selected();handled=true;
        }
      }
    }
    if(handled){ev.preventDefault();ev.stopImmediatePropagation();focus(target);}
  },true);
})();
