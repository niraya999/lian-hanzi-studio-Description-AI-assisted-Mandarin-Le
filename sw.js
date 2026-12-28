const C='lhs-shell-v292';
const VENDOR='lhs-vendor-v1';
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
  './','./index.html','./lhs-eduverse-workspace.js?v=1','./member-session-ui.js?v=eduverse-workspace-1','./public-showcase/wuxia.css?v=tv-public-20261212','./public-showcase/hero-rain.js?v=7','./public-showcase/deity-directory.js?v=tv-readability-20261213','./public-showcase/guest-music.js?v=2','./public-showcase/ink-pass.svg','./mandarin-voice.js?v=2','./word-of-the-day.js?v=067','./verified-words.js?v=065','./kura-lou/launcher.js?v=15','./kura-lou/launcher.css?v=6','./kura-lou/poses/rest.webp','./kura-lou/poses/cheer.webp?v=4','./kura-lou/poses/answered.webp?v=4','./kura-lou/poses/thinking.webp?v=4','./kura-lou/poses/wag.webp?v=4','./icon.svg','./landscape.svg','./manifest.webmanifest','./home-card-images.js?v=14',
  './lcf/index.html','./lcf/app.js','./lcf/style.css','./lcf/articles.json','./bcs/bcs-native.js?v=2.3','./bcs/deity-assets.js?v=1','./bcs/deity-gallery.js?v=3','./mudra/deity-drafts.js?v=2','./mudra/data/DI_MU_MUDRA_DRAFT_V0.1.json',
  './audio-recording-ui.js?v=1','./audio-recording-engine.mjs','./living-book-engine/index.html','./living-book-engine/styles.css?v=public-spines-1',
  './living-book-engine/epub-download-bootstrap.mjs?v=download-3','./living-book-engine/epub-download-header.mjs?v=download-3','./living-book-engine/epub-download-manager.mjs?v=download-3',
  './living-book-engine/r6-language-sync.mjs?v=s1-multilingual-1','./living-book-engine/season1-registry.mjs?v=s1-multilingual-1','./living-book-engine/season1-presentation.mjs?v=s1-final-title-1','./living-book-engine/r6-legacy-anchors.mjs?v=r6-release-1','./living-book-engine/reader.mjs','./living-book-engine/voices-reader.mjs?v=phase1-audiobook-8','./living-book-engine/epub-reader.mjs?v=render-font-2','./vod-track-gates.js?v=1',
  './living-book-engine/assets/season1-spine.svg','./living-book-engine/assets/season2-spine.svg','./living-book-engine/assets/act1-cover.jpg','./living-book-engine/assets/act2-cover.jpg','./living-book-engine/assets/season2-cover.jpg',
  './living-book-engine/engine.mjs','./living-book-engine/storage.mjs','./living-book-engine/audiobook.mjs','./living-book-engine/chapter-document.mjs',
  './living-book-engine/book-actions.mjs?v=1','./living-book-engine/published-books.mjs?v=s1-multilingual-1','./living-book-engine/my-books.mjs?v=s1-multilingual-1','./living-book-engine/my-books-settings.mjs?v=s1-multilingual-1','./living-book-engine/chapter-experience.mjs?v=2','./living-book-engine/shelf-controls.mjs?v=language-filter-1','./living-book-engine/shelf-spines.mjs?v=public-art-2','./living-book-engine/season2-book.mjs?v=r6-release-1','./living-book-engine/season2-registry.mjs?v=r6-release-1','./living-book-engine/drive-assets.mjs','./living-book-engine/drive-auth.mjs','./living-book-engine/prologue-document.mjs','./living-book-engine/voices-preview.mjs',
  './living-book-engine/book-manifest.json','./living-book-engine/voices-of-dawn-manifest.json','./living-book-engine/content/voices-of-dawn-asset-registry.json',
  './living-book-engine/assets/dusk-path.svg','./living-book-engine/assets/river-bridge.svg','./living-book-engine/assets/window-home.svg',
  './audio-capture.worklet.js','./mp3-encoder.worker.js','./vendor/audio/lamejs.iife.js','./vendor/audio/LGPL-3.0.txt'
];
self.addEventListener('install',event=>{
  self.skipWaiting();
  event.waitUntil(caches.open(C).then(cache=>cache.addAll(APP_URLS)));
});
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>(key.startsWith('lhs-shell-')&&key!==C)||(key.startsWith('lhs-vendor-')&&key!==VENDOR)).map(key=>caches.delete(key))
)).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET') return;
  const url=new URL(request.url);
  if(VENDOR_URLS.includes(url.href)){
    event.respondWith((async()=>{
      const cache=await caches.open(VENDOR);
      try{
        const response=await fetch(request);
        if(response.ok||response.type==='opaque') await cache.put(request,response.clone()).catch(()=>{});
        return response;
      }catch(error){ return await cache.match(request)||Response.error(); }
    })());
    return;
  }
  if(url.origin!==self.location.origin) return;
  if(url.pathname==='/api/hanzi-translate') return;
  if(/^\/api\/member-session(?:\/|$)/.test(url.pathname)) return;
  // Eduverse will serve teacher-only content; never store those responses in the PWA cache.
  if(/^\/(?:api\/)?eduverse(?:\/|$)/.test(url.pathname)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(C);
    if(request.mode==='navigate'){
      try{
        const response=await fetch(request,{cache:'no-store'});
        if(response.ok) await cache.put(request,response.clone()).catch(()=>{});
        return response;
      }catch(error){ return await cache.match(request)||await cache.match('./index.html')||Response.error(); }
    }
    try{
      const response=await fetch(request,{cache:'no-store'});
      if(response.ok) await cache.put(request,response.clone()).catch(()=>{});
      return response;
    }catch(error){ return await cache.match(request)||Response.error(); }
  })());
});
