(() => {
  if (window.lhsTvFocus) return;
  const sections = new Set(['music','deity-library','living-book']);
  const root = () => document.querySelector('dialog[open]') ||
      (location.pathname==='/tv-member/' ? document.querySelector('main') : null) ||
      (location.hash==='#member' ? (document.documentElement.dataset.lhsView==='login' ? document.getElementById('lhsWelcome') : Array.from(document.querySelectorAll('body > section:not([hidden])')).find(e=>e.getClientRects().length)) : null) ||
      document.getElementById(sections.has(location.hash.slice(1)) ? location.hash.slice(1) : 'music');
  const style = document.createElement('style');
  style.textContent = `
    #lhsOpenMember, #publicDeityOpenMember, #lhsPublic a[href="#member"],
    #lhsPublic a[href^="./living-book-engine/"] {display:none!important}
    #lhsPublic :is(a,button,input,select,summary):focus-visible {outline:3px solid #ffdc81!important;outline-offset:4px!important}
    @media(prefers-reduced-motion:no-preference){html{scroll-behavior:auto!important}}
  `;
  document.head.append(style);
  const candidates = () => Array.from(root()?.querySelectorAll(
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),summary,[tabindex="0"]') || [])
      .filter(e => !e.closest('[hidden],[inert]') && e.getClientRects().length &&
                   getComputedStyle(e).visibility !== 'hidden');
  function focus(e) {
    if (e) { e.focus({preventScroll:true}); e.scrollIntoView({block:'nearest',inline:'nearest'}); }
  }
  window.lhsTvFocus = () => focus(candidates()[0]);
  window.lhsTvCloseDialog = () => {
    const d=document.querySelector('dialog[open]');
    if (!d) return false;
    d.close(); return true;
  };
  document.addEventListener('click', ev => {
    const a=ev.target.closest?.('a[href]');
    if (!a) return;
    const url=new URL(a.href,location.href);
    if(url.origin===location.origin&&((url.pathname==='/tv-member/'&&!url.searchParams.has('pair'))||(url.pathname==='/'&&url.hash==='#member')))return;
    if (url.origin!==location.origin || url.pathname!==location.pathname ||
        (url.hash && !sections.has(url.hash.slice(1)) && url.hash!=='#lhsPublicTitle')) {
      ev.preventDefault();
    }
  }, true);
  document.addEventListener('keydown', ev => {
    if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(ev.key)) return;
    const current=document.activeElement;
    // Keep native select and text editing usable with the TV keyboard.
    if (current.matches('input,select,textarea,[contenteditable="true"]')) return;
    const all=candidates();
    const box=current.getBoundingClientRect();
    if (!all.includes(current)) { if(all.length){ev.preventDefault();focus(all[0]);}return; }
    const vertical=ev.key==='ArrowUp'||ev.key==='ArrowDown';
    const sign=(ev.key==='ArrowDown'||ev.key==='ArrowRight')?1:-1;
    const center=rect=>[(rect.left+rect.right)/2,(rect.top+rect.bottom)/2];
    const [x,y]=center(box);
    let best=null,rank=Infinity;
    for(const item of all){
      if(item===current) continue;
      const [cx,cy]=center(item.getBoundingClientRect());
      const main=(vertical?cy-y:cx-x)*sign;
      const cross=Math.abs(vertical?cx-x:cy-y);
      const score=main+cross*3;
      if(main>4&&score<rank){rank=score;best=item;}
    }
    ev.preventDefault();ev.stopPropagation();
    if(best) focus(best);
    else if(vertical) window.scrollBy(0,sign*Math.round(window.innerHeight*0.62));
  },true);
})();
