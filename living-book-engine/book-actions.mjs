const glyphs = {
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/>',
  removeOffline: '<path d="M4 4v12a3 3 0 0 0 3 3h4m9-10V7a3 3 0 0 0-3-3H4m0 11h6m-2 4-1 2m7-7 6 6m0-6-6 6"/>'
};

export function createBookAction(action, label, onClick) {
  const glyph = glyphs[action];
  if (!glyph) throw new Error('Unsupported book action.');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'epub-book-action';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">' + glyph + '</svg>';
  if (onClick) button.addEventListener('click', onClick);
  return button;
}
