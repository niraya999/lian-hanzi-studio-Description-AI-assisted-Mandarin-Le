import { downloadHost, getEpubDownloadManager } from './epub-download-manager.mjs?v=download-3';

export function mountEpubDownloadHeader(win = window) {
  const host = downloadHost(win);
  if (host !== win) return;
  const doc = host.document;
  if (doc.querySelector('[data-epub-download-header]')) return;
  const manager = getEpubDownloadManager(host);
  const style = doc.createElement('style');
  style.textContent = `
    #studioAutoHeader:has(> .lhs-epub-download:not([hidden])){transform:translateY(0)}
    .lhs-epub-download{position:relative;flex:0 0 auto;min-width:0;color:#f5e8d2;font:600 13px system-ui,sans-serif}
    .lhs-epub-download[hidden],.lhs-epub-download [hidden]{display:none!important}
    .lhs-epub-download button{font:inherit;color:inherit;cursor:pointer;background:#252936;border:1px solid #555b6d;border-radius:10px;min-height:40px;padding:6px 10px}
    .lhs-epub-download button:focus-visible{outline:2px solid #ffd28b;outline-offset:2px}
    .lhs-epub-download [data-epub-download-trigger]{display:flex;align-items:center;gap:7px;box-shadow:0 3px 12px #0005}
    .lhs-epub-download svg{width:19px;height:19px;flex:none}
    .lhs-epub-download-panel{position:absolute;right:0;top:calc(100% + 6px);width:min(300px,calc(100vw - 20px));box-sizing:border-box;padding:12px;background:#191b23;border:1px solid #555b6d;border-radius:12px;box-shadow:0 6px 20px #0006}
    .lhs-epub-download-row{display:grid;gap:7px;padding:8px 0;border-top:1px solid #434856}
    .lhs-epub-download-row progress{width:100%;accent-color:#ffd28b}
    .lhs-epub-download-actions{display:flex;gap:6px;flex-wrap:wrap}
    @media(max-width:420px){.lhs-epub-download button{min-height:44px;padding:5px 7px}.lhs-epub-download-panel{width:min(270px,calc(100vw - 16px));right:-48px}.lhs-epub-download [data-epub-download-trigger]{gap:3px}.lhs-epub-download svg{width:16px;height:16px}}
    @media(prefers-reduced-motion:reduce){.lhs-epub-download *{transition:none!important}}
  `;
  doc.head.append(style);
  const root = doc.createElement('div'); root.className = 'lhs-epub-download';
  root.dataset.epubDownloadHeader = ''; root.hidden = true;
  const trigger = doc.createElement('button'); trigger.type = 'button';
  trigger.dataset.epubDownloadTrigger = ''; trigger.setAttribute('aria-expanded','false');
  trigger.setAttribute('aria-controls','lhsEpubDownloadPanel');
  trigger.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg><span></span>';
  const panel = doc.createElement('section'); panel.id = 'lhsEpubDownloadPanel';
  panel.className = 'lhs-epub-download-panel'; panel.hidden = true;
  panel.setAttribute('aria-label','EPUB downloads');
  const heading = doc.createElement('strong'); heading.textContent = 'EPUB downloads';
  const rows = doc.createElement('div'); panel.append(heading, rows); root.append(trigger,panel);
  const header = doc.getElementById('studioAutoHeader');
  if (!header) return;
  header.insertBefore(root, doc.getElementById('lhsDriveEntry')?.parentNode === header ? doc.getElementById('lhsDriveEntry') : null);
  function expanded(open) { panel.hidden = !open; trigger.setAttribute('aria-expanded',String(open)); }
  trigger.onclick = () => expanded(panel.hidden);
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { expanded(false); trigger.focus(); } });
  const rowMap = new Map();
  const labels = { checking:'Checking access', downloading:'Downloading', paused:'Paused',
    interrupted:'Interrupted', verifying:'Verifying', ready:'Ready · reopen from shelf' };
  function update(list) {
    root.hidden = !list.length;
    if (!list.length) expanded(false);
    const first = list[0], percent = j => j.total ? Math.min(100,Math.floor(j.received*100/j.total)) : null;
    const p = first && percent(first);
    trigger.querySelector('span').textContent = list.length > 1 ? 'EPUB · ' + list.length :
      first?.state === 'ready' ? 'EPUB ready' :
      p === null ? 'EPUB' : 'EPUB ' + p + '%';
    trigger.setAttribute('aria-label','EPUB downloads, ' + list.length + ' available' +
      (list.length === 1 && p !== null ? ', ' + p + ' percent' : ''));
    const ids = new Set(list.map(j=>j.id));
    for (const [id,row] of rowMap) if (!ids.has(id)) { row.remove(); rowMap.delete(id); }
    for (const j of list) {
      let row = rowMap.get(j.id);
      if (!row) { row = doc.createElement('div'); row.className='lhs-epub-download-row'; rowMap.set(j.id,row); rows.append(row); }
      const signature = j.state + ':' + (j.total ? percent(j) : '') + ':' + j.resumesBytes + ':' + j.foreground;
      if (row.dataset.signature === signature) continue;
      // Keep action buttons stable while progress changes so keyboard focus is not lost.
      if (!row.firstChild || row.dataset.state !== j.state) {
        row.replaceChildren();
        const label=doc.createElement('span'), bar=doc.createElement('progress'), actions=doc.createElement('div');
        bar.max=100; bar.setAttribute('aria-label','EPUB download progress'); actions.className='lhs-epub-download-actions';
        function button(text,action) { const b=doc.createElement('button'); b.type='button'; b.textContent=text; b.onclick=()=>manager.action(j.id,action); actions.append(b); }
        if (!j.foreground && ['checking','downloading'].includes(j.state)) button('Pause','pause');
        if (j.canResume) button(j.resumesBytes ? 'Resume' : 'Restart','resume');
        button(j.state === 'ready' ? 'Dismiss' : 'Cancel',j.state === 'ready' ? 'remove' : 'cancel'); row.append(label,bar,actions); row.dataset.state=j.state;
      }
      const [label,bar] = row.children;
      label.textContent = (j.foreground ? 'Foreground · ' : '') + labels[j.state] + (percent(j) === null ? '' : ' · ' + percent(j) + '%');
      if (percent(j) === null) bar.removeAttribute('value'); else bar.value=percent(j);
      row.dataset.signature=signature;
    }
  }
  manager.subscribe(update);
}
