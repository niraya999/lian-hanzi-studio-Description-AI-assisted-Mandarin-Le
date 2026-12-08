// Private, declarative chapter settings. EPUB-supplied JavaScript is never run.
export const effects = Object.freeze({
  rain:'Rain', 'wind-leaves':'Falling leaves', petals:'Flower petals',
  mist:'Mist', 'warm-lights':'Warm lights', 'water-ripples':'Water ripples'
});
const rules = [
  ['rain', /(?:\b(?:rain(?:ing|drops?)?|hujan|gerimis)\b|下雨|雨滴|細雨)/giu],
  ['wind-leaves', /(?:\b(?:falling leaves|autumn leaves|daun berguguran|daun gugur|angin bertiup)\b|落葉|秋風)/giu],
  ['petals', /(?:\b(?:petals?|kelopak bunga)\b|花瓣|落花)/giu],
  ['mist', /(?:\b(?:mist|fog|kabut)\b|薄霧|濃霧|霧氣)/giu],
  ['warm-lights', /(?:\b(?:lanterns?|candlelight|lentera|pelita)\b|燈籠|燭光)/giu],
  ['water-ripples', /(?:\b(?:ripples?|river|riak|sungai)\b|河水|漣漪)/giu]
];
export function suggestEffect(label, excerpt) {
  const normalized = value => String(value || '').normalize('NFKC');
  const scores = rules.map(([id,re])=>[id,
    3 * [...normalized(label).matchAll(re)].length + [...normalized(excerpt).slice(0,6500).matchAll(re)].length]);
  scores.sort((a,b)=>b[1]-a[1]);
  return scores[0][1]>=2 && scores[0][1]>scores[1][1] ? scores[0][0] : '';
}
export function chapterTarget(base,href) {
  try {
    const u=new URL(href,'https://epub.invalid/'+base);
    if(u.origin!=='https://epub.invalid' || u.username || u.password) return null;
    const path=decodeURIComponent(u.pathname.slice(1)), fragment=decodeURIComponent(u.hash.slice(1));
    if(!path || /[\u0000-\u001f\u007f]/u.test(path+fragment))return null;
    return {path,fragment,key:chapterKey(path,fragment)};
  } catch { return null; }
}
export const chapterKey=(path,fragment='')=>JSON.stringify([path,fragment]);
const driveId=/^[\w-]{5,180}$/;
export function cleanExperience(value) {
  if(!Array.isArray(value))return [];
  const used=new Set();
  return value.slice(0,120).flatMap(x=>{
    if(typeof x?.key!=='string'||x.key.length>360||used.has(x.key))return [];
    try {
      const tuple=JSON.parse(x.key);
      if(!Array.isArray(tuple)||tuple.length!==2||typeof tuple[0]!=='string'||!tuple[0]||typeof tuple[1]!=='string'||chapterKey(...tuple)!==x.key)return [];
    }catch{return [];}
    used.add(x.key);
    const effect=x.effect==='off'||Object.hasOwn(effects,x.effect)?x.effect:'';
    const m=x.music;
    const music=typeof m?.albumId==='string'&&typeof m?.trackId==='string'&&driveId.test(m.albumId)&&driveId.test(m.trackId)
      ?{albumId:m.albumId,trackId:m.trackId,label:String(m.label??'').slice(0,150)}:null;
    const mute=x.mute===true&&!music;
    return effect||music||mute?[{key:x.key,effect,music,...(mute?{mute:true}:{})}]:[];
  });
}
export function previewEffect(layer,id) {
  layer.replaceChildren();
  layer.hidden=!Object.hasOwn(effects,id);
  if(layer.hidden)return;
  layer.style.cssText='position:relative;overflow:hidden;height:88px;border-radius:8px;background:#263a46;margin-top:8px';
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const variants={rain:['╎','#b5d4ee'], 'wind-leaves':['🍂','#e5b278'], petals:['✿','#f1b7cf'], mist:['◌','#d4ddeb'], 'warm-lights':['✦','#ffe1a2'], 'water-ripples':['≈','#b7e5ed']};
  const [symbol,color]=variants[id];
  for(let i=0;i<12;i++){
    const node=document.createElement('span');
    node.textContent=symbol;node.setAttribute('aria-hidden','true');
    node.style.cssText='position:absolute;left:'+((i*19)%94)+'%;top:'+((i*17)%80)+'%;color:'+color;
    layer.append(node);
    if(!reduce && node.animate)node.animate([{transform:'translate(-10px,-20px)',opacity:.2},{transform:'translate(22px,45px)',opacity:.85}],{duration:850+i*115,iterations:Infinity});
  }
}
