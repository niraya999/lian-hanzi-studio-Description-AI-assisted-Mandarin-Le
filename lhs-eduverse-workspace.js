// Keep the LHS document (and its short-lived, authorized download manager)
// alive while using Eduverse. No EPUB bytes or credentials are persisted here.
(() => {
  'use strict';
  const start = () => {
    const frame = document.getElementById('eduverseWorkspaceFrame');
    if (!frame) return;
    const stateKey = 'lhsEduverseWorkspace';
    const workspace = document.getElementById('eduverseWorkspace');
    const header = document.getElementById('studioAutoHeader');
    const nav = document.getElementById('studioTabs');
    const dock = document.getElementById('lhsMusicDock');
    let loaded = false, opening = false;
    function fit() {
      const top = Math.max(0, header?.getBoundingClientRect().bottom || 0);
      const navRect = nav?.getBoundingClientRect();
      let bottom = nav && getComputedStyle(nav).position === 'fixed'
        ? Math.max(0, innerHeight - navRect.top) : 0;
      if (dock && !dock.hidden && getComputedStyle(dock).position === 'fixed')
        bottom = Math.max(bottom, innerHeight - dock.getBoundingClientRect().top);
      workspace.style.setProperty('--edu-top', top + 'px');
      workspace.style.setProperty('--edu-bottom', bottom + 'px');
    }
    if ('ResizeObserver' in window) {
      const sizes = new ResizeObserver(fit);
      if (header) sizes.observe(header);
      if (nav) sizes.observe(nav);
      if (dock) sizes.observe(dock);
    }
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    const ordinaryClick = e => !e.defaultPrevented && e.button === 0 &&
      !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
    function setState(active, method) {
      const state = { ...history.state };
      if (active) state[stateKey] = true;
      else delete state[stateKey];
      history[method](state, '', location.href);
    }
    function show({ record = true } = {}) {
      fit();
      if (!loaded) {
        loaded = true;
        // Replace the initial about:blank entry, not the LHS history entry.
        frame.contentWindow.location.replace(new URL('./eduverse/', document.baseURI).href);
      }
      if (record && !history.state?.[stateKey]) setState(true, 'pushState');
      opening = true;
      try { window.showTab('eduverse'); } finally { opening = false; }
    }
    frame.addEventListener('load', () => {
      try {
        const child = frame.contentWindow;
        if (child.location.origin !== location.origin ||
            !child.location.pathname.endsWith('/eduverse/')) return;
        const home = child.document.getElementById('homeLink');
        home?.addEventListener('click', e => {
          if (!ordinaryClick(e)) return;
          e.preventDefault();
          window.showTab('hub');
        });
      } catch { /* Never intercept cross-origin navigation. */ }
    });
    window.lhsOpenEduverseWorkspace = () => show();
    function unload() {
      if (!loaded) return;
      loaded = false;
      frame.contentWindow.location.replace('about:blank');
    }
    window.lhsEduverseTabChanged = tab => {
      // The private dashboard has its own lifecycle. Discard it when leaving;
      // only the LHS shell and its separately authorized transfers stay alive.
      if (tab !== 'eduverse') unload();
      if (!opening && tab !== 'eduverse' && history.state?.[stateKey])
        setState(false, 'replaceState');
    };
    window.addEventListener('popstate', e => {
      if (e.state?.[stateKey]) show({ record: false });
      else if (!document.getElementById('eduverseWorkspace').hidden) window.showTab('hub');
    });
    function clear() {
      if (!loaded) return;
      unload();
      if (!document.getElementById('eduverseWorkspace').hidden) window.showTab('hub');
    }
    document.addEventListener('lhs:member-signout', clear);
    window.addEventListener('lhs-drive-disconnected', clear);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
