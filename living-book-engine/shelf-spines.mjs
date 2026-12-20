// Public display artwork only. Never resolve Drive files or EPUB permissions here.
const artwork = [
  ['#epubBookCard-act1, #epubBookCard-act2', new URL('./assets/season1-spine.svg',import.meta.url).href],
  ['#epubBookCard-voices-of-dawn-s02', new URL('./assets/season2-spine.svg',import.meta.url).href],
  ['#epubBookCard-vod-s02-act2-zh', new URL('./assets/S2-Act2-ZH-Spine.svg',import.meta.url).href],
  ['#epubBookCard-vod-s02-act2-id', new URL('./assets/S2-Act2-ID-Spine.svg',import.meta.url).href]
];
const selector = artwork.map(([cards])=>cards).join(',');
export function mountShelfSpines({root=document.querySelector('#library')}={}) {
  if(!root)return {refresh(){},clear(){}};
  const doc=root.ownerDocument;
  if(!doc.getElementById('lhs-shelf-spines-style')){
    const style=doc.createElement('style');
    style.id='lhs-shelf-spines-style';
    style.textContent='#library .lhs-original-spine{display:none}#library[data-shelf-view=bookshelf] .lhs-original-spine{display:block;width:34px;height:185px;object-fit:cover;object-position:center;flex:none;border-radius:3px 4px 4px 3px;box-shadow:3px 3px 6px #050c08}#library[data-shelf-view=bookshelf] .book-card[data-original-spine-ready] .card-info strong{width:auto;height:auto;padding:0;border:0;background:none;box-shadow:none;font-size:12px;writing-mode:horizontal-tb;white-space:normal;overflow-wrap:anywhere;color:#f7e9bb}';
    doc.head.append(style);
  }
  let generation=0;
  function clear(){
    generation++;
    for(const card of root.querySelectorAll(selector)){
      card.removeAttribute('data-original-spine-ready');
      card.querySelector('.lhs-original-spine')?.remove();
    }
  }
  async function refresh(){
    clear();
    if(root.dataset.shelfView!=='bookshelf')return;
    const ticket=generation;
    await Promise.all(artwork.flatMap(([cards,url])=>[...root.querySelectorAll(cards)].map(async card=>{
      const img=doc.createElement('img');
      img.className='lhs-original-spine';
      img.alt='';
      img.decoding='async';
      img.src=url;
      try{await img.decode()}catch{return} // Retain the readable generated spine if the image fails.
      if(ticket!==generation||!root.contains(card))return;
      card.prepend(img);
      card.dataset.originalSpineReady='';
    })));
  }
  const observer=new doc.defaultView.MutationObserver(refresh);
  observer.observe(root,{attributes:true,attributeFilter:['data-shelf-view']});
  void refresh();
  return {refresh,clear,disconnect(){observer.disconnect();clear();}};
}
