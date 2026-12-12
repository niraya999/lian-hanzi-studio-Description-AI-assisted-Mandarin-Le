(() => {
  'use strict';
  if(new URLSearchParams(location.search).get('tvMember')!=='1')return;
  const doc=document.documentElement;
  const nav=document.getElementById('studioTabs');
  const header=document.getElementById('studioAutoHeader');
  if(!nav||!header)return;
  header.parentNode.insertBefore(nav,header);
  doc.dataset.lhsTvNav='1';
  const sel='button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]';
  const visible=el=>el.getClientRects().length&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility!=='hidden';
  const menu=()=>Array.from(nav.querySelectorAll('button[data-tab]')).filter(visible);
  const selected=()=>menu().find(el=>el.getAttribute('aria-current')==='true')||menu()[0];
  const controls=()=>Array.from(document.querySelectorAll('body > section:not([hidden])')).flatMap(section=>Array.from(section.querySelectorAll(sel))).filter(el=>el.tabIndex>=0&&visible(el));
  const focus=el=>{if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});}};
  const active=()=>doc.dataset.lhsView==='member'&&location.hash==='#member'&&!document.querySelector('dialog[open]');
  let wasMember=false;
  const sync=()=>{
    const member=doc.dataset.lhsView==='member'&&location.hash==='#member';
    if(member&&!wasMember)requestAnimationFrame(()=>{if(active())focus(selected());});
    wasMember=member;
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
