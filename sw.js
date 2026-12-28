const C='lhs-shell-v293';
const VENDOR='lhs-vendor-v2';
const VENDOR_URLS=[
  'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js'
];
const APP_URLS=[
  './writing/writing.css?v=7','./writing/writing.mjs?v=8','./writing/studio.mjs?v=3','./writing/dictionary-starter.txt?v=1','./writing/input.mjs?v=3','./writing/pinyin-lexicon.tsv?v=1','./writing/starter-strokes.json?v=1','./vendor/hanzi/hanzi-writer-3.7.3.min.js',
  './public-showcase/act2-art.css?v=1',
  './living-book-engine/assets/S2-Act2-ZH-Cover.webp','./living-book-engine/assets/S2-Act2-ID-Cover.webp',
  './living-book-engine/assets/S2-Act2-ZH-Spine.svg','./living-book-engine/assets/S2-Act2-ID-Spine.svg',
  './living-book-engine/season2-act2.mjs?v=act2-multilingual-1','./living-book-engine/act2-multilingual-state.mjs?v=act2-multilingual-1',
  './tv-member/workspace-nav.css?v=tv-readability-20261213','./tv-member/workspace-nav.js?v=tv-readability-20261213','./tv-member/poster-home.js?v=tv-public-20261212',
  './','./index.html','./lhs-eduverse-workspace.js?v=1','./member-session-ui.js?v=eduverse-workspace-2','./public-showcase/wuxia.css?v=tv-public-20261212','./public-showcase/hero-rain.js?v=7','./public-showcase/deity-directory.js?v=tv-readability-20261213','./public-showcase/guest-music.js?v=2','./public-showcase/ink-pass.svg','./mandarin-voice.js?v=2','./word-of-the-day.js?v=067','./verified-words.js?v=065','./kura-lou/launcher.js?v=15','./kura-lou/launcher.css?v=6','./kura-lou/poses/rest.webp','./kura-lou/poses/cheer.webp?v=4','./kura-lou/poses/answered.webp?v=4','./kura-lou/poses/thinking.webp?v=4','./kura-lou/poses/wag.webp?v=4','./icon.svg','./landscape.svg','./manifest.webmanifest','./home-card-images.js?v=14',
  './lcf/index.html','./lcf/app.js','./lcf/style.css','./lcf/articles.json','./bcs/bcs-native.js?v=2.3','./bcs/deity-assets.js?v=1','./bcs/deity-gallery.js?v=4','./mudra/deity-drafts.js?v=2','./mudra/data/DI_MU_MUDRA_DRAFT_V0.1.json',
  './audio-recording-ui.js?v=1','./audio-recording-engine.mjs','./living-book-engine/index.html','./living-book-engine/styles.css?v=public-spines-1',
  './living-book-engine/epub-download-bootstrap.mjs?v=download-3','./living-book-engine/epub-download-header.mjs?v=download-3','./living-book-engine/epub-download-manager.mjs?v=download-3',
  './living-book-engine/r6-language-sync.mjs?v=s1-multilingual-1','./living-book-engine/season1-registry.mjs?v=s1-multilingual-1','./living-book-engine/season1-presentation.mjs?v=s1-final-title-1','./living-book-engine/r6-legacy-anchors.mjs?v=r6-release-1','./living-book-engine/reader.mjs','./living-book-engine/voices-reader.mjs?v=phase1-audiobook-8','./living-book-engine/epub-reader.mjs?v=render-font-3','./vod-track-gates.js?v=1',
  './living-book-engine/assets/season1-spine.svg','./living-book-engine/assets/season2-spine.svg','./living-book-engine/assets/act1-cover.jpg','./living-book-engine/assets/act2-cover.jpg','./living-book-engine/assets/season2-cover.jpg',
  './living-book-engine/engine.mjs','./living-book-engine/storage.mjs','./living-book-engine/audiobook.mjs','./living-book-engine/chapter-document.mjs',
  './living-book-engine/book-actions.mjs?v=1','./living-book-engine/published-books.mjs?v=s1-multilingual-1','./living-book-engine/my-books.mjs?v=s1-multilingual-1','./living-book-engine/my-books-settings.mjs?v=s1-multilingual-1','./living-book-engine/chapter-experience.mjs?v=2','./living-book-engine/shelf-controls.mjs?v=language-filter-1','./living-book-engine/shelf-spines.mjs?v=public-art-2','./living-book-engine/season2-book.mjs?v=r6-release-1','./living-book-engine/season2-registry.mjs?v=r6-release-1','./living-book-engine/drive-assets.mjs','./living-book-engine/drive-auth.mjs','./living-book-engine/prologue-document.mjs','./living-book-engine/voices-preview.mjs',
  './living-book-engine/book-manifest.json','./living-book-engine/voices-of-dawn-manifest.json','./living-book-engine/content/voices-of-dawn-asset-registry.json',
  './living-book-engine/assets/dusk-path.svg','./living-book-engine/assets/river-bridge.svg','./living-book-engine/assets/window-home.svg',
  './audio-capture.worklet.js','./mp3-encoder.worker.js','./vendor/audio/lamejs.iife.js','./vendor/audio/LGPL-3.0.txt'
];
// Cache only explicitly listed public files, fetched without credentials.
// Never use a navigation or an arbitrary same-origin response as a cache entry.
const publicURLs=new Set(APP_URLS.map(path=>new URL(path,self.registration.scope).href));
const vendorURLs=new Set(VENDOR_URLS);
let cacheEpoch=0;
function publicRequest(request){
  if(request.method!=='GET'||request.headers.has('authorization')||request.headers.has('range')) return false;
  const url=new URL(request.url);
  if(url.username||url.password) return false;
  if(url.origin===self.location.origin&&/^\/(?:api|eduverse)(?:\/|$)/i.test(url.pathname)) return false;
  return publicURLs.has(url.href)||vendorURLs.has(url.href);
}
function cacheable(response,request){
  if(!response.ok||response.redirected||response.type==='opaque'||response.type==='opaqueredirect') return false;
  if(response.url&&response.url!==request.url) return false;
  const control=response.headers.get('cache-control')||'';
  const vary=response.headers.get('vary')||'';
  return !/(?:^|,)\s*(?:private|no-store)(?:\s|,|=|$)/i.test(control)
    && !/(?:^|,)\s*(?:\*|authorization|cookie)(?:\s|,|$)/i.test(vary)
    && !response.headers.has('set-cookie');
}
async function publicFetch(request){
  const response=await fetch(request,{cache:'no-store',credentials:'omit'});
  return response;
}
async function publicCached(request,name){
  const epoch=cacheEpoch;
  const cache=await caches.open(name);
  try{
    const response=await publicFetch(request);
    if(epoch===cacheEpoch&&cacheable(response,request)) await cache.put(request,response.clone()).catch(()=>{});
    return response;
  }catch{ return await cache.match(request)||Response.error(); }
}
async function purgePrivate(){
  ++cacheEpoch;
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name==='lhs-bcs-thumbnails-v1'||name.startsWith('lhs-shell-')&&name!==C).map(name=>caches.delete(name)));
  if(names.includes(C)){
    const cache=await caches.open(C);
    await Promise.all((await cache.keys()).filter(request=>!publicRequest(request)).map(request=>cache.delete(request)));
  }
}
self.addEventListener('install',event=>{
  self.skipWaiting();
  event.waitUntil((async()=>{
    const cache=await caches.open(C);
    await Promise.all([...publicURLs].map(async url=>{
      const request=new Request(url,{credentials:'omit'});
      const response=await publicFetch(request);
      if(!response.ok) throw new Error('Public shell asset unavailable');
      if(publicRequest(request)&&cacheable(response,request)) await cache.put(request,response);
    }));
  })());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await purgePrivate();
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith('lhs-vendor-')&&name!==VENDOR).map(name=>caches.delete(name)));
  await self.clients.claim();
})()));
self.addEventListener('message',event=>{
  if(event.data?.type==='LHS_PURGE_PRIVATE_CACHE') event.waitUntil(purgePrivate());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(!publicRequest(request)) return;
  if(request.mode==='navigate'){
    // A navigation may carry a session. Never put its response in CacheStorage.
    event.respondWith((async()=>{
      try{return await fetch(request,{cache:'no-store'});}
      catch{
        const cache=await caches.open(C);
        return await cache.match(new URL('./index.html',self.registration.scope).href)||Response.error();
      }
    })());
    return;
  }
  event.respondWith(publicCached(request,vendorURLs.has(request.url)?VENDOR:C));
});
