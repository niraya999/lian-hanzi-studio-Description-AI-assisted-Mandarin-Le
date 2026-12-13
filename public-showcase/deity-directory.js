(() => {
  const search = document.getElementById('publicDeitySearch');
  const grid = document.getElementById('publicDeityGrid');
  if (!search || !grid) return;
  const count = document.getElementById('publicDeityCount');
  const empty = document.getElementById('publicDeityEmpty');
  const fold = value => value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en');
  const items = [...grid.children].map(node => ({node, key: fold(node.textContent)}));
  function filter() {
    const terms = fold(search.value).trim().split(/\s+/).filter(Boolean);
    let visible = 0;
    for (const {node, key} of items) {
      node.hidden = !terms.every(term => key.includes(term));
      if (!node.hidden) visible++;
    }
    count.textContent = terms.length ? visible + ' of ' + items.length + ' entries' : items.length + ' entries';
    empty.hidden = visible !== 0;
  }
  const detail = document.getElementById('publicDeityDetail');
  const title = document.getElementById('publicDeityTitle');
  const openMember = document.getElementById('publicDeityOpenMember');
  grid.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || !grid.contains(button)) return;
    title.textContent = button.dataset.entryName || button.textContent.trim();
    detail.querySelector('p').textContent = grid.closest('#lhsTvCatalog')
      ? 'Public directory. For private artwork, open Settings → My Drive.'
      : 'Artwork and references for this entry are in the Member Area.';
    detail.showModal();
  });
  openMember.addEventListener('click', () => {
    window.lhsPublicDeitySelection = title.textContent;
    detail.close();
    location.hash = 'member';
  });
  search.addEventListener('input', filter);
  search.closest('.ink-directory-toolbar').hidden = false;
  filter();
})();
