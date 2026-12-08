const seasonOne = '#epubBookCard-act1, #epubBookCard-act2';
const aftermath = '#epubBookCard-voices-of-dawn-s02';
const selector = seasonOne + ', ' + aftermath;
export function mountShelfSpines({root=document.querySelector('#library'),load,loadAftermath,release}) {
  if(!root||typeof load!=='function'||typeof release!=='function')return {refresh(){},clear(){}};
  const doc=root.ownerDocument;
  if(!doc.getElementById('lhs-shelf-spines-style')){
    const style=doc.createElement('style');
    style.id='lhs-shelf-spines-style';
    style.textContent='#library .lhs-original-spine{display:none}#library[data-shelf-view=bookshelf] .lhs-original-spine{display:block;width:34px;height:185px;object-fit:cover;object-position:center;flex:none;border-radius:3px 4px 4px 3px;box-shadow:3px 3px 6px #050c08}#library[data-shelf-view=bookshelf] .book-card[data-original-spine-ready] .card-info strong{width:auto;height:auto;padding:0;border:0;background:none;box-shadow:none;font-size:12px;writing-mode:horizontal-tb;white-space:normal;overflow-wrap:anywhere;color:#f7e9bb} .lhs-spine-note{font-size:11px;color:#b7c5b8;margin:2px 0 8px}';
    doc.head.append(style);
  }
  const hint=doc.createElement('p');
  hint.className='lhs-spine-note';hint.hidden=true;hint.setAttribute('role','status');
  const controls=root.querySelector('.shelf-controls');
  controls?.after(hint);
  let generation=0;
  const urls=new Set();
  const onBookshelf=()=>root.dataset.shelfView==='bookshelf';
  function clear() {
    generation++;
    for(const card of root.querySelectorAll(selector)){
      card.removeAttribute('data-original-spine-ready');
      card.querySelector('.lhs-original-spine')?.remove();
    }
    for(const url of urls)release(url);
    urls.clear();
    hint.hidden=true;hint.textContent='';
  }
  async function populate(ticket,fetchSpine,cards,announceFailure=false) {
    if(typeof fetchSpine!=='function')return;
    let url;
    try {
      url=await fetchSpine();
      if(!url)return;
      if(ticket!==generation||!onBookshelf()){release(url);return;}
      urls.add(url);
      const images=[...root.querySelectorAll(cards)].map(card=>{
        const img=doc.createElement('img');
        img.className='lhs-original-spine';
        img.alt='';
        img.decoding='async';
        return {card,img};
      });
      for(const {img} of images)img.src=url;
      await Promise.all(images.map(({img})=>img.decode()));
      if(ticket!==generation||!onBookshelf())return;
      for(const {card,img} of images){
        card.prepend(img);
        card.dataset.originalSpineReady='';
      }
    } catch(error) {
      if(urls.delete(url))release(url);
      if(!announceFailure||ticket!==generation||!onBookshelf())return;
      hint.hidden=false;
      hint.textContent=error?.code==='AUTH_REQUIRED' && !error.status
        ? 'Connect Google Drive to show the original Voices of Dawn spine.'
        : 'The original Voices of Dawn spine is unavailable for this Google Drive session.';
    }
  }
  async function refresh() {
    clear();
    if(!onBookshelf())return;
    const ticket=generation;
    await Promise.all([
      populate(ticket,load,seasonOne,true),
      populate(ticket,loadAftermath,aftermath)
    ]);
  }
  const observer=new doc.defaultView.MutationObserver(refresh);
  observer.observe(root,{attributes:true,attributeFilter:['data-shelf-view']});
  void refresh();
  return {refresh,clear,disconnect(){observer.disconnect();clear();hint.remove();}};
}
