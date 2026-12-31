import { resolveSeason1Registry } from './season1-registry.mjs?v=s1-multilingual-1';
import { getEpubDownloadManager } from './epub-download-manager.mjs?v=download-3';
import { mountEpubDownloadHeader } from './epub-download-header.mjs?v=download-3';
import { applySeason1FinalTitle, readerAccessibleTitle } from './season1-presentation.mjs?v=s1-final-title-1';
import { migrateAct2MultilingualState } from './act2-multilingual-state.mjs?v=act2-multilingual-1';
import { bindR6Language, applyR6ShelfLanguage } from './r6-language-sync.mjs?v=s1-multilingual-1';
import { resolveLegacyAnchor, resolveLegacyBookmark } from './r6-legacy-anchors.mjs?v=r6-release-1';
import { isPrivateSeasonBook, isAct2PrivateBook, resolveAct2Registry, lookupPrivateAct2Registry, verifyAct2Bytes } from './season2-act2.mjs?v=act2-multilingual-1';
import { chapterKey } from './chapter-experience.mjs?v=2';
import { createBookAction } from './book-actions.mjs?v=1';
import { createDriveAuthorization } from './drive-auth.mjs';
import { season2Book } from './season2-book.mjs?v=r6-release-1';
import { EPUB_BOOKS, publishedBooks } from './published-books.mjs?v=s1-multilingual-1';
import { resolveSeason2Registry } from './season2-registry.mjs?v=r6-release-1';
import { mountShelfSpines } from './shelf-spines.mjs?v=public-art-2';
import { mountShelfControls } from './shelf-controls.mjs?v=language-filter-1';
import { boundedEpubEntries, createMyBooksStore, guardEpubZip, mountMyBooks, shareDriveBook, showShareLink } from './my-books.mjs?v=s1-multilingual-1';

let activeBook = EPUB_BOOKS.act1;
let accountProfiles=new Map(), profileAccount='';
function accountBook(book,accountId=profileAccount){
  const current=accountId&&accountId===profileAccount&&accountProfiles.get(book.id);
  return current?{...book,title:current.title,language:current.language,year:current.year,genres:current.genres,
    experience:current.experience,accountId,profileApplied:true}:book;
}
function showBookProfiles(profiles,accountId){
  accountProfiles=profiles;profileAccount=accountId;
  for(const book of publishedBooks){
    const current=accountBook(book);
    const wrapper=document.getElementById('epubBookCard-'+book.id+'-wrap');
    const card=wrapper?.querySelector('.book-card');
    if(!wrapper||!card)continue;
    Object.assign(wrapper.dataset,{bookTitle:current.title,bookLanguage:current.language||'',bookLanguages:Array.isArray(current.supportedLanguages)?current.supportedLanguages.join(';'):'',bookYear:current.year||'',bookGenres:current.genres||''});
    card.querySelector('strong').textContent=current.title;
    card.title=current.title;
  }
}
// Leave existing Season I keys untouched. Never migrate the shared pilot record.
const privateReadingKey = (kind, book = activeBook) =>
  book.verifiedRelease && book.accountId ? 'lhs.epub.season1.' + kind + '.' + JSON.stringify([book.bookKey,book.accountId]) : isPrivateSeasonBook(book) && book.cacheKey ? 'lhs.epub.season2.' + kind + '.' + book.cacheKey : null;
const positionKey = () => activeBook.personal ? 'lhs.epub.myBooks.position.' + activeBook.bookKey : (isPrivateSeasonBook(activeBook)||activeBook.verifiedRelease) ? privateReadingKey('position')
  : 'lhs.epub.position.' + activeBook.bookKey + '.html-v2';
function readReadingState(key, fallback) {
  if (!key) return fallback;
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; }
  catch { return fallback; }
}
function writeReadingState(key, value) {
  if (!key) return false;
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}
const JSZIP_URL = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
const $ = (selector, root = document) => root.querySelector(selector);

const style = document.createElement('style');
style.textContent = [
  '@media(max-width:600px){.epub-view .epub-stage{padding-top:52px}}',
  '#library>.app-footer{position:static;margin:24px 0 72px}#library{padding-bottom:1px}',
  '.my-books{margin-top:24px}.my-books button,.my-books-share button{border:1px solid #647366;background:#24382e;color:#fff4de;border-radius:8px;padding:7px 11px;min-height:36px;cursor:pointer}',
  '.my-books-share{border:1px solid #607669;border-radius:14px;background:#192923;color:#fff4de;padding:20px;width:min(520px,90vw);max-height:84vh;overflow:auto}.my-books-share::backdrop{background:#0c1713b8}',
  '.my-books-share label{display:grid;gap:4px;margin:8px 0;min-width:0}.my-books-share input{box-sizing:border-box;max-width:100%;width:100%;background:#101d18;color:#fff4de;border:1px solid #6f887b;border-radius:6px;padding:8px}',
  '.my-books-share img{width:90px;height:auto;display:block}.my-books-share img[hidden]{display:none}.my-books-share h2{margin:0 0 10px}.my-books-share [data-mb-list]{max-height:180px;overflow:auto;display:grid;gap:4px}',
  '.mb-actions,.mb-book-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.mb-book-row{border-bottom:1px solid #56665d;padding:8px 0}.my-books .mb-book{flex:1 1 220px;display:flex;gap:10px;align-items:center;text-align:left;padding:7px;min-width:0}.mb-book .card-info{overflow-wrap:anywhere}',
  '.mb-thumbnail{flex:0 0 52px;width:52px;height:70px;object-fit:contain;display:grid;place-items:center;background:#273b31;border-radius:5px}',
  '.epub-shelf-card .card-cover{background:#17243b;color:#fff8e8}',
  '.epub-shelf-card .epub-cover-image{position:absolute;inset:0;width:100%;height:100%;display:block;object-fit:cover}',
  '.epub-shelf-card .card-cover:after{z-index:1}',
  '.epub-shelf-card .card-cover:after{content:"";position:absolute;inset:9px;border:1px solid rgba(239,218,169,.55);pointer-events:none}',
  '.epub-shelf-card .card-info{align-self:center}',
  '.epub-card-wrap{width:100%;border-bottom:1px solid rgba(232,228,217,.12);min-width:0}',
  '.epub-card-wrap .book-card{border-bottom:0;padding-bottom:7px}',
  '.epub-book-actions{display:flex;align-items:center;gap:8px;margin:0 0 12px 133px}.epub-book-action,.my-books .epub-book-action{display:inline-grid;place-items:center;width:42px;height:42px;min-width:42px;min-height:42px;padding:0;border:1px solid #607366;border-radius:8px;background:#22372d;color:#f1dcb4}.epub-book-action:hover{background:#344b3f}.epub-book-action:disabled{opacity:.5;cursor:wait}.epub-book-action:focus-visible{outline:2px solid #f0cd8e;outline-offset:2px}',
  '@media(max-width:760px){.epub-book-actions{margin-left:105px}}',
  '.epub-view{position:fixed;inset:0;z-index:1000;background:#111b19;color:#f3eddf;display:grid;grid-template-rows:minmax(0,1fr) auto auto;font-family:Georgia,"Times New Roman",serif}',
  '.epub-view[hidden]{display:none}',
  '.epub-view:fullscreen{width:100vw;height:100vh;height:100dvh;inset:0;background:#111b19}',
  '.epub-view:fullscreen .epub-stage{padding:0}',
  '.epub-view:fullscreen .epub-content{width:100%;max-width:none;box-shadow:none}',
  '.epub-fullscreen-message{position:absolute;bottom:8px;left:50%;transform:translateX(-50%);z-index:3;background:#263630;color:#f3eddf;padding:8px 12px;border-radius:6px;font:13px system-ui,sans-serif;text-align:center}',
  '.epub-fullscreen-message[hidden]{display:none}',
  '.epub-toolbar{display:flex;align-items:center;gap:12px;padding:12px clamp(12px,3vw,28px);background:#182522;border-bottom:1px solid #394640;min-width:0}',
  '.epub-toolbar button,.epub-controls button,.epub-toolbar select{font:inherit;color:inherit;background:#263630;border:1px solid #4b5b52;border-radius:8px;padding:9px 12px;cursor:pointer}',
  '.epub-toolbar button:hover,.epub-controls button:hover{background:#35483f}',
  '.epub-title{min-width:0;flex:1;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:clamp(14px,2vw,18px)}',
  '.epub-toc{max-width:min(32vw,300px);font-size:14px}',
  '.epub-stage{position:relative;min-height:0;display:grid;place-items:center;padding:10px}',
  '.epub-visual-ambience{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:1;contain:paint}',
  '.epub-visual-ambience[hidden]{display:none}',
  '.epub-ambience-particle{position:absolute;pointer-events:none;will-change:transform,opacity}',
  '.epub-ambience-leaf{top:-24px;width:13px;height:21px;border-radius:90% 0 90% 0;background:linear-gradient(145deg,#b98746 0%,#ddb86d 48%,#748450 100%);opacity:.62;transform-origin:center;animation:epub-leaf-drift var(--drift-time) var(--drift-delay) linear infinite}',
  '.epub-ambience-leaf:after{content:"";position:absolute;left:48%;top:2px;width:1px;height:16px;background:rgba(240,222,180,.7);transform:rotate(18deg)}',
  '@keyframes epub-leaf-drift{0%{transform:translate3d(0,-5vh,0) rotate(0deg);opacity:0}12%{opacity:.62}50%{transform:translate3d(var(--drift-x),52vh,0) rotate(210deg);opacity:.55}88%{opacity:.45}100%{transform:translate3d(var(--drift-x),112vh,0) rotate(420deg);opacity:0}}',
  '.epub-ambience-side-leaf{top:0;font-size:20px;opacity:.58;animation:epub-side-drift var(--drift-time) var(--drift-delay) linear infinite}',
  '@keyframes epub-side-drift{0%{transform:translate3d(-12vw,0,0) rotate(-18deg);opacity:0}15%{opacity:.58}85%{opacity:.5}100%{transform:translate3d(112vw,var(--drift-y),0) rotate(28deg);opacity:0}}',
  '.epub-ambience-raindrop{top:-28px;width:1.5px;height:var(--rain-length);background:linear-gradient(transparent,rgba(183,211,224,.55));transform:rotate(17deg);animation:epub-rain var(--drift-time) var(--drift-delay) linear infinite}',
  '@keyframes epub-rain{0%{transform:translate3d(0,-4vh,0) rotate(17deg);opacity:0}10%{opacity:.55}100%{transform:translate3d(-7vw,108vh,0) rotate(17deg);opacity:.25}}',
  '.epub-ambience-petal{top:-26px;font-size:19px;color:#f4c7ce;opacity:.64;animation:epub-petal var(--drift-time) var(--drift-delay) linear infinite}',
  '@keyframes epub-petal{0%{transform:translate3d(0,-4vh,0) rotate(0deg);opacity:0}12%{opacity:.65}50%{transform:translate3d(var(--drift-x),48vh,0) rotate(140deg)}100%{transform:translate3d(calc(var(--drift-x) * -1),108vh,0) rotate(300deg);opacity:0}}',
  '.epub-ambience-ember{top:102%;width:4px;height:4px;border-radius:50%;background:#f6c77a;box-shadow:0 0 8px 3px rgba(255,169,74,.4);opacity:.65;animation:epub-ember var(--drift-time) var(--drift-delay) ease-out infinite}',
  '@keyframes epub-ember{0%{transform:translate3d(0,0,0) scale(.5);opacity:0}18%{opacity:.7}100%{transform:translate3d(var(--drift-x),-112vh,0) scale(1.3);opacity:0}}',
  '.epub-ambience-mist{top:var(--mist-top);width:var(--mist-width);height:102px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(127,150,154,.52) 0%,rgba(150,169,170,.38) 40%,rgba(174,188,186,.18) 68%,transparent 80%);filter:blur(13px);opacity:.68;animation:epub-mist var(--drift-time) var(--drift-delay) ease-in-out infinite alternate}',
  '@keyframes epub-mist{0%{transform:translate3d(-20vw,-8px,0) scale(.94);opacity:.42}50%{transform:translate3d(0,5px,0) scale(1.06);opacity:.84}100%{transform:translate3d(24vw,-4px,0) scale(1);opacity:.58}}',
  '.epub-ambience-lantern{top:var(--light-top);width:7px;height:7px;border-radius:50%;background:rgba(255,220,145,.86);box-shadow:0 0 12px 5px rgba(255,195,93,.42);animation:epub-lantern var(--drift-time) var(--drift-delay) ease-in-out infinite}',
  '@keyframes epub-lantern{0%{transform:translate3d(0,18px,0) scale(.6);opacity:0}35%{opacity:.85}100%{transform:translate3d(var(--drift-x),-56px,0) scale(1.15);opacity:0}}',
  '.epub-ambience-smoke{top:var(--smoke-top);width:var(--smoke-width);height:84px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(99,107,105,.24),rgba(129,137,133,.13) 48%,transparent 76%);filter:blur(17px);opacity:.48;animation:epub-smoke var(--drift-time) var(--drift-delay) ease-in-out infinite alternate}',
  '@keyframes epub-smoke{0%{transform:translate3d(-12vw,8px,0) scale(.9);opacity:.24}100%{transform:translate3d(20vw,-8px,0) scale(1.12);opacity:.55}}',
  '.epub-ambience-ripple{top:var(--ripple-top);width:var(--ripple-width);height:2px;border-radius:50%;background:linear-gradient(90deg,transparent,rgba(119,175,192,.62),rgba(196,225,226,.78),transparent);filter:blur(.35px);animation:epub-ripple var(--drift-time) var(--drift-delay) ease-in-out infinite}',
  '@keyframes epub-ripple{0%{transform:translate3d(-12vw,0,0) scaleX(.65);opacity:0}25%{opacity:.62}100%{transform:translate3d(18vw,8px,0) scaleX(1.35);opacity:0}}',
  '.epub-ambience-dawn-glow{top:var(--glow-top);width:var(--glow-width);height:76px;border-radius:50%;background:radial-gradient(ellipse,rgba(246,211,145,.34),rgba(244,220,169,.13) 48%,transparent 76%);filter:blur(14px);animation:epub-dawn-glow var(--drift-time) var(--drift-delay) ease-in-out infinite alternate}',
  '@keyframes epub-dawn-glow{0%{transform:translate3d(-12vw,6px,0) scale(.9);opacity:.3}100%{transform:translate3d(16vw,-4px,0) scale(1.12);opacity:.72}}',
  '.epub-ambience-ash{top:-12px;width:var(--ash-size);height:var(--ash-size);border-radius:50%;background:rgba(190,187,177,.72);animation:epub-ash var(--drift-time) var(--drift-delay) linear infinite}',
  '@keyframes epub-ash{0%{transform:translate3d(0,-4vh,0);opacity:0}15%{opacity:.55}100%{transform:translate3d(var(--drift-x),108vh,0);opacity:0}}',
  '.epub-ambience-storm-cloud{top:var(--cloud-top);width:var(--cloud-width);height:124px;border-radius:50%;background:radial-gradient(ellipse,rgba(59,72,82,.38),rgba(81,96,105,.23) 48%,transparent 78%);filter:blur(21px);opacity:.42;animation:epub-storm-cloud var(--drift-time) var(--drift-delay) ease-in-out infinite alternate}',
  '@keyframes epub-storm-cloud{0%{transform:translate3d(-14vw,0,0) scale(.92);opacity:.28}100%{transform:translate3d(18vw,10px,0) scale(1.08);opacity:.56}}',
  '.epub-ambience-lightning{top:var(--lightning-top);width:3px;height:48vh;background:linear-gradient(rgba(219,239,255,.9),rgba(192,222,244,.36) 45%,transparent);filter:drop-shadow(0 0 8px rgba(191,223,248,.8));clip-path:polygon(46% 0,100% 0,57% 37%,88% 37%,14% 100%,39% 48%,8% 48%);opacity:0;animation:epub-lightning var(--drift-time) var(--drift-delay) steps(1,end) infinite}',
  '@keyframes epub-lightning{0%,68%,100%{opacity:0}69%{opacity:.75}71%{opacity:.12}73%{opacity:.9}76%{opacity:0}}',
  '.epub-ambience-crossing-spark{top:36%;width:var(--spark-size);height:2px;border-radius:50%;background:linear-gradient(90deg,transparent,#ffe6ae,rgba(255,180,92,.75),transparent);box-shadow:0 0 9px rgba(255,190,110,.65);transform:rotate(var(--spark-angle));animation:epub-crossing-spark var(--drift-time) var(--drift-delay) ease-out infinite}',
  '@keyframes epub-crossing-spark{0%{transform:translate3d(-8vw,-10vh,0) rotate(var(--spark-angle)) scaleX(.3);opacity:0}18%{opacity:.85}100%{transform:translate3d(16vw,38vh,0) rotate(var(--spark-angle)) scaleX(1.2);opacity:0}}',
  '.epub-ambience-gallery-glint{top:var(--glint-top);width:3px;height:3px;border-radius:50%;background:rgba(255,226,162,.9);box-shadow:0 0 8px 3px rgba(255,217,142,.4);animation:epub-gallery-glint var(--drift-time) var(--drift-delay) ease-in-out infinite}',
  '@keyframes epub-gallery-glint{0%,100%{transform:translate3d(0,5px,0) scale(.55);opacity:.08}50%{transform:translate3d(var(--drift-x),-8px,0) scale(1.3);opacity:.78}}',
  '.epub-ambience-wind-dust{top:var(--dust-top);width:var(--dust-size);height:var(--dust-size);border-radius:50%;background:rgba(224,210,178,.58);filter:blur(.5px);animation:epub-wind-dust var(--drift-time) var(--drift-delay) linear infinite}',
  '@keyframes epub-wind-dust{0%{transform:translate3d(-8vw,0,0);opacity:0}15%{opacity:.55}100%{transform:translate3d(108vw,-22px,0);opacity:0}}',
  '.epub-ambience-torch-flicker{top:var(--torch-top);width:var(--torch-width);height:var(--torch-height);border-radius:50%;background:radial-gradient(ellipse,rgba(255,176,74,.24),rgba(255,197,111,.1) 45%,transparent 74%);filter:blur(12px);animation:epub-torch-flicker var(--drift-time) var(--drift-delay) ease-in-out infinite alternate}',
  '@keyframes epub-torch-flicker{0%{transform:scale(.88);opacity:.18}32%{opacity:.5}47%{opacity:.24}72%{transform:scale(1.1);opacity:.62}100%{opacity:.32}}',
  '.epub-ambience-shadow-pass{top:var(--shadow-top);width:58vw;height:150px;border-radius:50%;background:radial-gradient(ellipse,rgba(28,37,40,.32),rgba(43,52,54,.18) 48%,transparent 76%);filter:blur(18px);animation:epub-shadow-pass var(--drift-time) var(--drift-delay) ease-in-out infinite}',
  '@keyframes epub-shadow-pass{0%{transform:translate3d(-70vw,0,0) scale(.9);opacity:0}24%{opacity:.52}76%{opacity:.48}100%{transform:translate3d(120vw,10px,0) scale(1.1);opacity:0}}',
  '@media(prefers-reduced-motion:reduce){.epub-ambience-particle{animation:none!important}.epub-ambience-leaf,.epub-ambience-side-leaf,.epub-ambience-petal{top:46%;opacity:.28}.epub-ambience-raindrop{top:42%;opacity:.18}.epub-ambience-ember{top:50%;opacity:.22}.epub-ambience-mist{opacity:.58;filter:blur(13px)}.epub-ambience-storm-cloud{opacity:.22}.epub-ambience-lightning{opacity:.08}.epub-ambience-crossing-spark,.epub-ambience-ash{opacity:.22}.epub-ambience-gallery-glint,.epub-ambience-wind-dust{opacity:.25}.epub-ambience-torch-flicker{opacity:.22}.epub-ambience-shadow-pass{opacity:.12}}',
  '.epub-ambience-toggle{flex:0 0 42px;width:42px;height:42px;padding:0!important;font:20px/1 system-ui,sans-serif!important}',
  '.epub-ambience-panel{position:absolute;right:max(10px,env(safe-area-inset-right));bottom:calc(62px + env(safe-area-inset-bottom));z-index:7;display:grid;gap:10px;min-width:min(250px,calc(100vw - 28px));padding:12px;background:#182522;border:1px solid #59675f;border-radius:10px;box-shadow:0 5px 22px #0008;font:13px system-ui,sans-serif}',
  '.epub-ambience-panel[hidden]{display:none}',
  '.epub-ambience-panel label{display:flex;align-items:center;justify-content:space-between;gap:12px;color:#eadfca}',
  '.epub-ambience-panel input{width:18px;height:18px;accent-color:#d4b879}',
  '.epub-ambience-panel select{max-width:150px;padding:7px;background:#263630;color:#f3eddf;border:1px solid #4b5b52;border-radius:6px;font:12px system-ui,sans-serif}',
  '.epub-ambience-note{margin:0;color:#c8c1b3;font:11px/1.45 system-ui,sans-serif}',
  '@media(max-width:390px){.epub-ambience-toggle{flex-basis:34px;width:34px;height:38px;font-size:18px!important}.epub-ambience-panel{right:4px;bottom:calc(54px + env(safe-area-inset-bottom))}}',
  '@media(prefers-reduced-motion:reduce){.epub-ambience-leaf{animation:none!important;top:var(--rest-top);opacity:.58}}',
  '.epub-content{width:min(100%,1050px);height:100%;min-height:0;background:#f4eddd;color:#211f1a;box-shadow:0 12px 50px #0008;overflow:hidden}',
  '.epub-frame{display:block;width:100%;height:100%;border:0;background:#f4eddd;overscroll-behavior:contain}',
  '.epub-status{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:28px;color:#eadfca;background:#111b19e8;z-index:2;font:16px/1.5 system-ui,sans-serif}',
  '.epub-status[hidden]{display:none}',
  '[data-epub-bookmark]{position:absolute;z-index:2;top:8px;right:8px;min-width:44px;min-height:44px;border:1px solid #4b5b52;border-radius:8px;background:#263630;color:#f3eddf;font-size:22px;cursor:pointer}',
  '[data-epub-bookmark][hidden]{display:none}',
  '[data-epub-restore-legacy]{position:absolute;z-index:2;top:8px;right:60px;min-height:44px;min-width:44px;border:1px solid #4b5b52;border-radius:8px;background:#263630;color:#f3eddf;font-size:22px;cursor:pointer}',
  '[data-epub-restore-legacy][hidden]{display:none}',

  '.epub-status progress{width:min(76vw,360px);height:10px;accent-color:#d4b879;border:0;border-radius:999px;overflow:hidden}',
  '.epub-download-detail{font:13px/1.4 system-ui,sans-serif;color:#c8c1b3}',
  '.epub-controls{display:flex;align-items:center;justify-content:center;gap:18px;padding:10px 14px max(10px,env(safe-area-inset-bottom));background:#182522;border-top:1px solid #394640;font:14px system-ui,sans-serif}',
  '.epub-location{min-width:110px;text-align:center;color:#c8c1b3}',
  '.epub-toolbar{display:none}',
  '@media(max-width:520px){.epub-view[data-private-edition] .epub-controls{flex-wrap:wrap}}',
  '.epub-controls{gap:clamp(3px,1vw,10px);flex-wrap:nowrap;min-width:0;padding:8px max(6px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(6px,env(safe-area-inset-left))}',
  '.epub-controls button,.epub-toc-button{display:grid;place-items:center;flex:0 0 42px;width:42px;height:42px;padding:0;border:1px solid #4b5b52;border-radius:8px;background:#263630;color:inherit;font:20px/1 system-ui,sans-serif;cursor:pointer}',
  '.epub-toc-button{position:relative;overflow:hidden}',
  '.epub-toc-button select{position:absolute;inset:0;width:100%;height:100%;max-width:none;opacity:0;cursor:pointer;font-size:16px}',
  '.epub-toc-button:focus-within{outline:2px solid #d4b879;outline-offset:2px}',
  '.epub-location{flex:0 1 70px;min-width:38px;white-space:nowrap;text-align:center;font:12px system-ui,sans-serif}',
  '.epub-controls .epub-toc{max-width:min(30vw,240px);font:inherit;color:inherit;background:#263630;border:1px solid #4b5b52;border-radius:8px;padding:9px 10px}',
  '.epub-reconnect{margin-left:8px}',
  '@media(max-width:600px){.epub-view .epub-stage{padding:0}.epub-content{width:100%;box-shadow:none}.epub-controls button,.epub-toc-button{padding:0}.epub-location{min-width:38px;font-size:11px}}',
  '@media(prefers-reduced-motion:reduce){.epub-view *{scroll-behavior:auto!important}}',
  '.epub-scroll-speed{flex:0 0 48px;width:48px;height:42px;padding:0 2px;background:#263630;color:inherit;border:1px solid #4b5b52;border-radius:8px;text-align:center;font:11px system-ui,sans-serif}',
  '.epub-font-toggle{flex:0 0 42px;width:42px;height:42px;padding:0!important;font:600 15px system-ui,sans-serif!important}',
  '.epub-font-panel{position:absolute;right:max(10px,env(safe-area-inset-right));bottom:calc(62px + env(safe-area-inset-bottom));z-index:5;display:flex;align-items:center;gap:8px;padding:9px;background:#182522;border:1px solid #59675f;border-radius:10px;box-shadow:0 5px 22px #0008;font:13px system-ui,sans-serif}',
  '.epub-font-panel[hidden]{display:none}',
  '.epub-font-panel button{min-width:40px;height:38px;padding:0 8px;font:600 14px system-ui,sans-serif}',
  '.epub-font-value{min-width:44px;text-align:center;color:#eadfca;font:12px system-ui,sans-serif}',
  '.epub-music-controls{display:flex;align-items:center;gap:7px;min-width:0;padding:5px 8px;background:#14211f;border-top:1px solid #394640}',
  '.epub-music-controls[hidden]{display:none}',
  '.epub-temporary-cover{position:absolute;inset:0;display:grid;place-items:center;padding:12px;text-align:center;font:600 16px/1.5 Georgia,serif;color:#e5c88d}',
  '.epub-offline-link{display:inline-block;margin:0 0 12px 133px;color:#e5c88d;font:12px system-ui,sans-serif}',
  '.epub-offline-link[hidden]{display:none}',
  '@media(max-width:760px){.epub-offline-link{margin-left:84px}}',
  '.epub-music-controls button{display:grid;place-items:center;flex:0 0 38px;width:38px;height:36px;padding:0!important;border-radius:8px;font:18px/1 system-ui,sans-serif!important}',
  '.epub-music-controls button:disabled{opacity:.4;cursor:default}',
  '.epub-music-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#eadfca;text-align:center;font:12px system-ui,sans-serif}',
  '.epub-suno-panel{position:absolute;left:8px;right:8px;bottom:calc(118px + env(safe-area-inset-bottom));z-index:6;padding:8px;background:#182522;border:1px solid #59675f;border-radius:10px;box-shadow:0 5px 24px #0009}',
  '.epub-suno-panel[hidden]{display:none}',
  '.epub-suno-head{display:flex;align-items:center;gap:8px;margin-bottom:6px;color:#eadfca;font:12px system-ui,sans-serif}',
  '.epub-suno-head span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
  '.epub-suno-head button{flex:0 0 32px;width:32px;height:30px;padding:0}',
  '.epub-suno-embed{display:block;width:100%;height:142px;border:0;border-radius:6px;background:#111b19}',
  '.epub-suno-status{margin:3px 0 0;color:#c8c1b3;font:11px/1.4 system-ui,sans-serif}',
  '@media(max-width:390px){.epub-music-controls{gap:4px;padding:4px 6px}.epub-music-controls button{flex-basis:34px;width:34px;height:34px}.epub-suno-panel{bottom:calc(112px + env(safe-area-inset-bottom))}.epub-suno-embed{height:128px}}',
  '@media(max-width:390px){.epub-controls{gap:2px;padding-left:4px;padding-right:4px}.epub-controls button,.epub-toc-button{flex-basis:34px;width:34px;height:38px;font-size:17px}.epub-font-toggle{font-size:13px!important}.epub-location{flex-basis:32px;min-width:32px;font-size:10px}.epub-scroll-speed{flex-basis:39px;width:39px;height:38px;font-size:10px}.epub-font-panel{bottom:calc(54px + env(safe-area-inset-bottom))}}',
  '@media(max-width:360px){.epub-view[data-private-edition] .epub-controls{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));justify-items:center;gap:4px}.epub-view[data-private-edition] .epub-font-panel{bottom:calc(104px + env(safe-area-inset-bottom))}}'
].join('\n');
document.head.append(style);

function addShelfCard() {
  const shelf = $('.shelf');
  if (!shelf) return;
  // The shelf lists all editions. Drive still authorizes access to each private book.
  const books = publishedBooks;
  for (const book of books) {
    const cardId = 'epubBookCard-' + book.id;
    let card = document.getElementById(cardId);
    let wrapper = document.getElementById(cardId + '-wrap');
    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.className = 'epub-card-wrap';
      wrapper.id = cardId + '-wrap';
      Object.assign(wrapper.dataset,{bookTitle:book.title,bookLanguage:book.language || '',bookLanguages:Array.isArray(book.supportedLanguages)?book.supportedLanguages.join(';'):'',bookYear:'',bookGenres:''});
      if (!card) {
        card = document.createElement('button');
        card.type = 'button';
        card.className = 'book-card epub-shelf-card';
        card.id = cardId;
        card.setAttribute('aria-describedby', cardId + '-status');
        const cover = book.cover ? '<img class="epub-cover-image" src="./' + book.cover + '" alt="">' : '<span class="epub-temporary-cover">破曉之聲 II<br>AFTERMATH</span>';
        card.innerHTML = '<span class="card-cover" aria-hidden="true">' + cover + '<span class="card-spine"></span></span><span class="card-info"><span class="card-tag">MOBILE READING EDITION</span><strong></strong><span class="epub-card-status"></span><span class="card-meta"><span>Google Drive</span><span>·</span><span>EPUB</span></span><span class="resume-line">Open book <span aria-hidden="true">↗</span></span></span>';
      }
      wrapper.append(card);
      const actions = document.createElement('div');
      actions.className = 'epub-book-actions';
      const clearButton = createBookAction('removeOffline','Remove saved offline copy of ' + book.title);
      clearButton.addEventListener('click', async event => {
        event.stopPropagation();
        if (!window.confirm('Remove the saved offline copy of "' + book.title + '"? Other books and the reading position will stay unchanged.')) return;
        clearButton.disabled = true;
        try {
          const scopedBook = isPrivateSeasonBook(book) ? await resolvePrivateBook(book) : book;
          const removed = await clearCachedEpub(scopedBook);
          const status = document.getElementById(cardId + '-status');
          if (status) status.textContent = removed
            ? 'Offline copy removed. It will download again when opened.'
            : 'No saved offline copy was found.';
        } catch (error) {
          const status = document.getElementById(cardId + '-status');
          if (status) status.textContent = 'Could not remove the offline copy: ' + error.message;
        } finally {
          clearButton.disabled = false;
        }
      });
      const share = createBookAction('share','Share Book',async () => {
        const status = document.getElementById(cardId + '-status');
        try {
          const shareBook = book.verifiedRelease ? await resolveSeason1Registry({book,session:await privateSession()}) : isPrivateSeasonBook(book) ? await resolvePrivateBook(book) : book;
          await showShareLink(shareDriveBook(shareBook.fileId));
        } catch (error) { if (status) status.textContent = error.message; }
      });
      actions.append(share,clearButton);
      wrapper.append(actions);
      if (isPrivateSeasonBook(book)) {
        const link = document.createElement('a');
        link.className = 'epub-offline-link';
        link.hidden = true;
        link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.textContent = 'Buka PDF di Google Drive';
        wrapper.append(link);
      }
      shelf.insertBefore(wrapper, shelf.querySelector('.privacy-note'));
    }
    card = wrapper.querySelector('#' + CSS.escape(cardId));
    if (!card) continue;
    const editionLabel = card.querySelector('.card-author');
    if (editionLabel) editionLabel.textContent = book.edition;
    if (book.id===season2Book.id || book.verifiedRelease) card.querySelector('.card-tag').textContent = book.edition;
    card.querySelector('.card-info strong').textContent = book.title;
    card.querySelector('.epub-card-status').id = cardId + '-status';
    if (!card.dataset.epubOpenBound) {
      card.addEventListener('click', () => {
        if(isLoading) return;
        const concreteShelf=(book.id===season2Book.id || book.multilingual) && applyR6ShelfLanguage($('#languageSelect'), $('[data-shelf-facet="language"]')?.value, book.supportedLanguages);
        openReader(book,{shelfLocale:concreteShelf?$('#languageSelect').value:null});
      });
      card.dataset.epubOpenBound = 'true';
    }
  }
  const count = shelf.querySelector('.shelf-count');
  if (count) count.textContent = String(books.length).padStart(2, '0') + ' BOOKS';
  // Keep the separate Voices reader connect prompt for the existing browser flow.
}
function createReader() {
  let view = $('#epubReader');
  if (view) return view;
  view = document.createElement('main');
  view.id = 'epubReader';
  view.className = 'epub-view';
  view.hidden = true;
  view.innerHTML = '<section class="epub-stage"><div class="epub-content" data-epub-content><iframe class="epub-frame" data-epub-frame title="Voice of Dawn book pages" sandbox="allow-same-origin"></iframe></div><div class="epub-visual-ambience" data-vod-visual-ambience aria-hidden="true" hidden></div><div class="epub-fullscreen-message" data-epub-fullscreen-message role="status" hidden></div><div class="epub-status" data-epub-status role="status" aria-live="polite">Preparing the EPUB reader…</div></section><nav class="epub-music-controls" aria-label="Musik untuk bab ini"><button type="button" data-vod-music-prev aria-label="Track sebelumnya" title="Track sebelumnya" disabled>‹</button><span class="epub-music-label" data-vod-music-label>♫ Pilih bab untuk musik</span><button type="button" data-vod-music-next aria-label="Track berikutnya" title="Track berikutnya" disabled>›</button><button type="button" data-vod-music-play aria-label="Buka pemutar Suno" title="Buka pemutar Suno" disabled>▶</button></nav><nav class="epub-controls" aria-label="EPUB navigation"><button type="button" data-epub-back aria-label="Kembali ke rak buku" title="Kembali ke rak buku">⌂</button><button type="button" data-epub-prev aria-label="Bab sebelumnya" title="Bab sebelumnya">←</button><label class="epub-toc-button" title="Daftar isi"><span aria-hidden="true">☰</span><select class="epub-toc" data-epub-toc aria-label="Daftar isi" disabled><option>Contents</option></select></label><button type="button" class="epub-font-toggle" data-epub-font-toggle aria-label="Atur ukuran huruf" title="Atur ukuran huruf" aria-expanded="false">Aa</button><button type="button" class="epub-ambience-toggle" data-epub-ambience-toggle aria-label="Pengaturan efek visual" title="Pengaturan efek visual" aria-expanded="false">🌳</button><span class="epub-location" data-epub-location aria-label="Posisi bab">—</span><button type="button" data-epub-autoscroll aria-label="Mulai scroll otomatis" title="Mulai scroll otomatis" aria-pressed="false">▶</button><select class="epub-scroll-speed" data-epub-scroll-speed aria-label="Kecepatan scroll otomatis" title="Kecepatan scroll otomatis"><option value="0.025">0.025×</option><option value="0.05" selected>0.05×</option><option value="0.075">0.075×</option><option value="0.1">0.1×</option><option value="0.125">0.125×</option><option value="0.15">0.15×</option><option value="0.175">0.175×</option><option value="0.2">0.2×</option><option value="0.225">0.225×</option><option value="0.25">0.25×</option></select><button type="button" data-epub-next aria-label="Bab berikutnya" title="Bab berikutnya">→</button><button type="button" data-epub-fullscreen aria-label="Layar penuh" title="Layar penuh" aria-pressed="false">⛶</button></nav><button type="button" data-chapter-music style="position:absolute;z-index:6;bottom:78px;left:12px;max-width:min(80%,360px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap" hidden></button><div class="epub-suno-panel" data-chapter-music-panel hidden><audio style="width:100%" controls preload="none" hidden></audio><iframe class="epub-suno-embed" title="Chapter soundtrack" allow="encrypted-media" referrerpolicy="no-referrer" hidden></iframe><p class="epub-suno-status" role="status"></p></div><div class="epub-suno-panel" data-vod-suno-panel hidden><div class="epub-suno-head"><span data-vod-suno-title>Pemutar Suno</span><button type="button" data-vod-suno-close aria-label="Tutup pemutar Suno" title="Tutup pemutar Suno">×</button></div><iframe class="epub-suno-embed" data-vod-suno-embed title="Suno music player" allow="autoplay; encrypted-media; clipboard-write" referrerpolicy="strict-origin-when-cross-origin"></iframe><p class="epub-suno-status" data-vod-suno-status>Player Suno siap.</p></div><div class="epub-ambience-panel" data-epub-ambience-panel hidden role="group" aria-label="Pengaturan efek visual"><label><span>Efek visual</span><input type="checkbox" data-epub-ambience-enabled checked></label><label><span>Durasi efek</span><select data-epub-ambience-duration aria-label="Durasi efek"><option value="0">Selama bab</option><option value="10">10 detik</option><option value="20">20 detik</option><option value="30">30 detik</option><option value="60">60 detik</option></select></label><p class="epub-ambience-note" data-epub-ambience-note>Memeriksa efek untuk bab ini…</p></div><div class="epub-font-panel" data-epub-font-panel hidden role="group" aria-label="Ukuran huruf"><button type="button" data-epub-font-down aria-label="Kecilkan huruf" title="Kecilkan huruf">A−</button><button type="button" class="epub-font-value" data-epub-font-reset aria-label="Kembalikan ukuran huruf ke 18 piksel" title="Kembalikan ke 18 piksel">18 px</button><button type="button" data-epub-font-up aria-label="Besarkan huruf" title="Besarkan huruf">A+</button></div>';
  document.body.append(view);
  const bookmark = document.createElement('button');
  bookmark.type = 'button';
  bookmark.dataset.epubBookmark = '';
  bookmark.hidden = true;
  bookmark.addEventListener('click', () => {
    const key = privateReadingKey('bookmarks');
    const id = epubToc[epubTocIndex]?.id;
    if (!key || !id || !epubFrame) return;
    const ids = readSeason2Bookmarks();
    const next = ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id];
    if (writeReadingState(key, next)) syncSeason2Bookmarks();
  });
  view.querySelector('.epub-stage').append(bookmark);
  const restoreLegacy = document.createElement('button');
  restoreLegacy.type = 'button'; restoreLegacy.dataset.epubRestoreLegacy = '';
  restoreLegacy.hidden = true;
  restoreLegacy.textContent = '↶';
  restoreLegacy.title = 'Restore the last chapter from this device’s previous Season I edition';
  restoreLegacy.setAttribute('aria-label', restoreLegacy.title);
  view.querySelector('.epub-stage').append(restoreLegacy);

  view.querySelector('[data-epub-back]').addEventListener('click', closeReader);
  view.querySelector('[data-epub-fullscreen]').addEventListener('click', toggleEpubFullscreen);
  view.querySelector('[data-epub-autoscroll]').addEventListener('click', toggleAutoScroll);
  const themeButton=document.createElement('button');
  themeButton.type='button'; themeButton.dataset.epubThemeToggle=''; themeButton.textContent='◐';
  themeButton.title='Ganti tema terang atau gelap'; themeButton.setAttribute('aria-label',themeButton.title);
  view.querySelector('[data-epub-font-toggle]').after(themeButton);
  themeButton.addEventListener('click',()=>{
    const current=epubFrame?.contentDocument?.documentElement;
    if(!current) return;
    const dark=current.dataset.readingTheme!=='dark';
    current.dataset.readingTheme=dark?'dark':'light';
    try {localStorage.setItem('lhs.epub.privateTheme',current.dataset.readingTheme);} catch {}
    themeButton.setAttribute('aria-pressed',String(dark));
  });
  view.querySelector('[data-epub-font-toggle]').addEventListener('click', () => { const panel = view.querySelector('[data-epub-font-panel]'); panel.hidden = !panel.hidden; view.querySelector('[data-epub-font-toggle]').setAttribute('aria-expanded', String(!panel.hidden)); });
  view.querySelector('[data-epub-ambience-enabled]').checked = vodVisualEffectsEnabled;
  view.querySelector('[data-epub-ambience-duration]').value = String(vodVisualEffectDuration);
  view.querySelector('[data-epub-ambience-enabled]').addEventListener('change', updateVodVisualSettings);
  view.querySelector('[data-epub-ambience-duration]').addEventListener('change', updateVodVisualSettings);
  view.querySelector('[data-epub-ambience-toggle]').addEventListener('click', () => {
    const panel = view.querySelector('[data-epub-ambience-panel]');
    panel.hidden = !panel.hidden;
    view.querySelector('[data-epub-ambience-toggle]').setAttribute('aria-expanded', String(!panel.hidden));
    view.querySelector('[data-epub-font-panel]').hidden = true;
    view.querySelector('[data-epub-font-toggle]').setAttribute('aria-expanded', 'false');
    updateVodVisualDescription(vodVisualChapter ?? 0);
  });
  view.querySelector('[data-epub-font-down]').addEventListener('click', () => changeEpubFontSize(-1));
  view.querySelector('[data-epub-font-up]').addEventListener('click', () => changeEpubFontSize(1));
  view.querySelector('[data-epub-font-reset]').addEventListener('click', () => setEpubFontSize(18));
  view.querySelector('[data-vod-music-prev]').addEventListener('click', () => changeVodMusicTrack(-1));
  view.querySelector('[data-vod-music-next]').addEventListener('click', () => changeVodMusicTrack(1));
  view.querySelector('[data-vod-music-play]').addEventListener('click', toggleVodSunoPlayer);
  view.querySelector('[data-vod-suno-close]').setAttribute('aria-label', 'Minimalkan pemutar Suno');
  view.querySelector('[data-vod-suno-close]').setAttribute('title', 'Minimalkan pemutar Suno');
  view.querySelector('[data-vod-suno-close]').addEventListener('click', () => minimizeVodSunoPlayer());
  document.addEventListener('fullscreenchange', syncEpubFullscreen);
  view.querySelector('[data-epub-prev]').addEventListener('click', () => navigateEpubStep(-1));
  view.querySelector('[data-epub-next]').addEventListener('click', () => navigateEpubStep(1));
  view.querySelector('[data-epub-toc]').addEventListener('change', event => {
    if (event.target.value) navigateEpub(event.target.value);
  });
  view.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') { event.preventDefault(); navigateEpubStep(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigateEpubStep(-1); }
    if (event.key === 'Escape') { event.preventDefault(); closeReader(); }
  });
  return view;
}

let epubFrame = null;
let stopPositionVisibilityTracking = () => {};
let unbindR6Language = () => {};
let autoScrollFrame = null;
let autoScrollLastTimestamp = null;
let autoScrollPosition = 0;
let stopAutoScrollWatch = () => {};
let flushEpubScroll = () => {};
let cancelEpubScroll = () => {};
let epubObjectUrls = [];
let epubToc = [];
let epubTocIndex = 0;
const EPUB_FONT_KEY = 'lhs.epub.fontSize.v1';
let epubFontBaseSize = (() => { try { const value = Number(localStorage.getItem(EPUB_FONT_KEY)); return value >= 14 && value <= 30 ? value : 18; } catch { return 18; } })();
const epubFontOverrides = new WeakMap();
let isLoading = false;
let openGeneration = 0;
const auth = createDriveAuthorization();
const downloads = getEpubDownloadManager(window);
mountEpubDownloadHeader(window);

function setStatus(message, options = {}) {
  const view = createReader();
  const status = view.querySelector('[data-epub-status]');
  status.replaceChildren();
  const text = document.createElement('span');
  text.textContent = message;
  status.append(text);
  if (options.progress) {
    const meter = document.createElement('progress');
    meter.max = 100;
    if (Number.isFinite(options.progress.percent)) meter.value = options.progress.percent;
    else meter.removeAttribute('value');
    meter.setAttribute('aria-label', 'EPUB download progress');
    status.append(meter);
    if (options.progress.detail) {
      const detail = document.createElement('span');
      detail.className = 'epub-download-detail';
      detail.textContent = options.progress.detail;
      status.append(detail);
    }
  }
  if (options.retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'epub-reconnect';
    button.textContent = options.retry;
    button.addEventListener('click', options.onRetry, { once: true });
    status.append(button);
  }
  status.hidden = false;
}

function clearStatus() {
  const status = $('#epubReader [data-epub-status]');
  if (status) status.hidden = true;
}

function showOnlyEpub() {
  $('#library').hidden = true;
  $('#reader').hidden = true;
  const voices = $('#voicesReader');
  if (voices) voices.hidden = true;
  createReader().hidden = false;
}

function stopAutoScroll() {
  if (autoScrollFrame !== null) {
    cancelAnimationFrame(autoScrollFrame);
    autoScrollFrame = null;
  }
  autoScrollLastTimestamp = null;
  stopAutoScrollWatch();
  stopAutoScrollWatch = () => {};
  flushEpubScroll();
  const surface = epubFrame?.contentDocument?.getElementById('epub-scroll-surface');
  if (surface) surface.style.removeProperty('transform');
  const button = $('#epubReader [data-epub-autoscroll]');
  if (button) {
    button.textContent = '▶';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', 'Mulai scroll otomatis');
    button.title = 'Mulai scroll otomatis';
  }
}

function startAutoScroll() {
  stopAutoScroll();
  const frame = epubFrame;
  if (!frame?.contentWindow || !frame.contentDocument) return;
  const button = $('#epubReader [data-epub-autoscroll]');
  if (button) {
    button.textContent = 'Ⅱ';
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('aria-label', 'Jeda scroll otomatis');
    button.title = 'Jeda scroll otomatis';
  }
  const doc = frame.contentDocument;
  const speedControl = $('#epubReader [data-epub-scroll-speed]');
  doc.documentElement.style.setProperty('scroll-behavior', 'auto', 'important');
  if (doc.body) doc.body.style.setProperty('scroll-behavior', 'auto', 'important');
  autoScrollLastTimestamp = null;
  autoScrollPosition = frame.contentWindow.scrollY;
  let lastNativeTop = frame.contentWindow.scrollY;
  const win = frame.contentWindow;
  let maxTop = 0;
  const measure = () => {
    maxTop = Math.max(0, Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight || 0) - win.innerHeight);
  };
  measure();
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  if (doc.body) observer?.observe(doc.body);
  win.addEventListener('resize', measure);
  stopAutoScrollWatch = () => { observer?.disconnect(); win.removeEventListener('resize', measure); };
  const tick = timestamp => {
    const win = frame.contentWindow;
    const currentDoc = frame.contentDocument;
    if (epubFrame !== frame || !win || !currentDoc) {
      stopAutoScroll();
      return;
    }
    if (autoScrollLastTimestamp === null) autoScrollLastTimestamp = timestamp;
    const elapsed = Math.min((timestamp - autoScrollLastTimestamp) / 1000, 0.05);
    autoScrollLastTimestamp = timestamp;
    if (win.scrollY >= maxTop - 1) {
      stopAutoScroll();
      return;
    }
    const pixelsPerSecond = 400 * (Number(speedControl?.value) || 0.1);
    if (Math.abs(win.scrollY - lastNativeTop) > 2) {
      autoScrollPosition = win.scrollY;
    }
    autoScrollPosition = Math.min(maxTop, autoScrollPosition + pixelsPerSecond * elapsed);
    const nativeTop = Math.min(maxTop, Math.floor(autoScrollPosition));
    if (nativeTop !== lastNativeTop) {
      win.scrollTo(0, nativeTop);
      lastNativeTop = nativeTop;
    }
    // Native scrolling avoids promoting the entire EPUB to a changing layer.
    if (autoScrollPosition >= maxTop - 1) {
      stopAutoScroll();
      return;
    }
    autoScrollFrame = requestAnimationFrame(tick);
  };
  autoScrollFrame = requestAnimationFrame(tick);
}

function toggleAutoScroll() {
  if (autoScrollFrame !== null) stopAutoScroll();
  else startAutoScroll();
}

function setEpubFontSize(size) {
  epubFontBaseSize = Math.max(14, Math.min(30, Math.round(size)));
  try { localStorage.setItem(EPUB_FONT_KEY, String(epubFontBaseSize)); } catch {}
  applyEpubFontSize();
}
function changeEpubFontSize(delta) { setEpubFontSize(epubFontBaseSize + delta); }
// Capture original typography before applying any changes. Walk text nodes instead
// of repeatedly reading textContent on every ancestor of a large single spine.
async function prepareEpubFontScale(doc, saved) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const seen = new Set(), entries = [], sizes = new Map();
  let node, work = 0, deadline = performance.now() + 12;
  while ((node = walker.nextNode())) {
    const element = node.parentElement;
    if (element?.style && !seen.has(element) && /\S/.test(node.data) &&
        !element.closest('script,style,noscript')) {
      seen.add(element);
      const size = Number.parseFloat(doc.defaultView.getComputedStyle(element).fontSize);
      if (Number.isFinite(size) && size > 0) {
        if (!sizes.has(size)) sizes.set(size, String(sizes.size));
        entries.push({element, size, group:sizes.get(size),
          inline:element.style.getPropertyValue('font-size'),
          priority:element.style.getPropertyPriority('font-size')});
      }
    }
    if (++work % 400 === 0 && performance.now() > deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (epubFrame?.contentDocument !== doc) return false;
      deadline = performance.now() + 12;
    }
  }
  // No style writes occur until all original computed sizes have been read.
  for (let i = 0; i < entries.length; i++) {
    const item = entries[i];
    item.element.setAttribute('data-lhs-reader-font-base', item.group);
    if (i && i % 500 === 0 && performance.now() > deadline) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (epubFrame?.contentDocument !== doc) return false;
      deadline = performance.now() + 12;
    }
  }
  const style = doc.createElement('style');
  style.textContent = Array.from(sizes, ([size, group]) =>
    '[data-lhs-reader-font-base="' + group + '"]{font-size:calc(var(--lhs-reader-font-scale, 1) * ' + size + 'px)!important}'
  ).join('\n');
  doc.head.append(style);
  style.disabled = true;
  Object.assign(saved, {important:entries.filter(item => item.priority === 'important'), style, ready:true, applied:false});
  return true;
}
// Font reflow is transient. Keep a live DOM anchor rather than a fraction of a
// potentially very large multilingual group. Never persist these node references.
let fontViewportReflow = null;
function captureFontViewport(doc, win) {
  const current = doc.getElementById(epubToc[epubTocIndex]?.id || '');
  const currentRect = current?.getBoundingClientRect();
  // A TOC jump lands on the heading. Preserve its offset even when whitespace
  // above it belongs to the previous chapter.
  if (currentRect?.height > 0 && currentRect.top >= -2 && currentRect.top <= 64)
    return {node:current, y:currentRect.top, kind:'element'};
  const x = Math.max(1, Math.min(win.innerWidth - 2, Math.round(win.innerWidth * 0.25)));
  for (const y of [8, 24, 48, 80, 120]) {
    // A caret over an illustration may resolve to a distant heading. Anchor
    // the visible image itself instead, at the same point within the image.
    const hit = doc.elementFromPoint?.(x, y)?.closest('img,svg');
    const imageRect = hit?.getBoundingClientRect();
    if (imageRect?.height > 0 && imageRect.top <= y && imageRect.bottom > y)
      return {node:hit, fraction:(y - imageRect.top) / imageRect.height, y, kind:'image'};
    const caret = doc.caretRangeFromPoint?.(x, y);
    const node = caret?.startContainer;
    if (node?.nodeType !== 3 || !node.length || !node.parentElement?.getClientRects().length) continue;
    const offset = Math.min(caret.startOffset, node.length - 1);
    const range = doc.createRange();
    range.setStart(node, offset); range.setEnd(node, offset + 1);
    const rect = range.getBoundingClientRect();
    if (rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight &&
        y >= rect.top - 12 && y <= rect.bottom + 12)
      return {node, offset, y:rect.top, kind:'text'};
  }
  return {top:win.scrollY, kind:'scroll'};
}
function restoreFontViewport(doc, win, anchor) {
  if (!anchor) return;
  if (anchor.kind === 'scroll' || !anchor.node?.isConnected || anchor.node.ownerDocument !== doc) {
    if (Number.isFinite(anchor.top)) win.scrollTo({top:anchor.top, behavior:'instant'});
    return;
  }
  let rect;
  if (anchor.kind === 'text') {
    if (anchor.offset >= anchor.node.length) return;
    const range = doc.createRange();
    range.setStart(anchor.node, anchor.offset); range.setEnd(anchor.node, anchor.offset + 1);
    rect = range.getBoundingClientRect();
  } else rect = anchor.node.getBoundingClientRect();
  const point = rect.top + (anchor.kind === 'image' ? anchor.fraction * rect.height : 0);
  if (rect.height > 0 && Math.abs(point - anchor.y) > 1)
    win.scrollTo({top:Math.max(0, win.scrollY + point - anchor.y), behavior:'instant'});
}
let epubFontRequest = 0;
async function applyEpubFontSize() {
  const request = ++epubFontRequest;
  const doc = epubFrame?.contentDocument;
  if (!doc?.documentElement || !doc.body) return;
  const actualSize = epubFontBaseSize + (document.fullscreenElement === $('#epubReader') ? 2 : 0);
  const value = $('#epubReader [data-epub-font-reset]');
  if (value) {
    value.textContent = epubFontBaseSize + ' px';
    value.setAttribute('aria-label', 'Kembalikan ukuran huruf ke 18 piksel; ukuran saat ini ' + epubFontBaseSize + ' piksel');
  }
  let saved = epubFontOverrides.get(doc);
  if (actualSize === 18 && !saved?.applied) {
    // A reset can supersede an in-flight first preparation.
    if (fontViewportReflow?.doc === doc) fontViewportReflow = null;
    return;
  }
  const win = epubFrame.contentWindow;
  if (!win) return;
  // Capture before preparation yields. Attribute insertion and image/layout
  // updates can move the viewport while the first font change is preparing.
  const pending = fontViewportReflow?.doc === doc ? fontViewportReflow : {
    doc, anchor:captureFontViewport(doc, win)
  };
  pending.request = request;
  fontViewportReflow = pending;
  if (!saved) {
    saved = {};
    epubFontOverrides.set(doc, saved);
    saved.preparing = prepareEpubFontScale(doc, saved).catch(() => {
      epubFontOverrides.delete(doc);
      return false;
    });
  }
  if (!saved.ready && !await saved.preparing) {
    if (fontViewportReflow === pending && pending.request === request) fontViewportReflow = null;
    return;
  }
  if (request !== epubFontRequest || epubFrame?.contentDocument !== doc || !saved.ready) return;
  // Explicit scrolling or navigation cancels the old anchor. Capture the
  // current viewport instead of pulling the reader back to the old location.
  const anchor = fontViewportReflow?.doc === doc ? fontViewportReflow.anchor : captureFontViewport(doc, win);
  const reflow = {doc, anchor, request};
  fontViewportReflow = reflow;
  if (actualSize === 18) {
    saved.style.disabled = true;
    doc.documentElement.style.removeProperty('--lhs-reader-font-scale');
    for (const item of saved.important) {
      item.element.style.setProperty('font-size', item.inline, item.priority);
    }
    saved.applied = false;
  } else {
    // Stylesheet rules cannot override inline !important. Preserve and restore
    // those declarations; ordinary inline styles remain untouched.
    if (!saved.applied) for (const item of saved.important)
      item.element.style.setProperty('font-size', 'calc(var(--lhs-reader-font-scale, 1) * ' + item.size + 'px)', 'important');
    doc.documentElement.style.setProperty('--lhs-reader-font-scale', String(actualSize / 18));
    saved.style.disabled = false;
    saved.applied = true;
  }
  // Ignore intermediate scroll events so they cannot overwrite the saved chapter.
  restoreFontViewport(doc, win, anchor);
  requestAnimationFrame(() => {
    if (fontViewportReflow !== reflow || epubFrame?.contentDocument !== doc) return;
    restoreFontViewport(doc, win, anchor);
    requestAnimationFrame(() => {
      if (fontViewportReflow !== reflow) return;
      restoreFontViewport(doc, win, anchor);
      fontViewportReflow = null;
    });
  });
}

function syncEpubFullscreen() {
  const view = $('#epubReader');
  if (!view) return;
  const active = document.fullscreenElement === view;
  const button = view.querySelector('[data-epub-fullscreen]');
  button.textContent = active ? '⛶' : '⛶';
  button.setAttribute('aria-pressed', String(active));
  button.setAttribute('aria-label', active ? 'Keluar layar penuh' : 'Layar penuh');
  button.title = active ? 'Keluar layar penuh' : 'Layar penuh';
  applyEpubFontSize();
}

async function toggleEpubFullscreen() {
  const view = $('#epubReader');
  const message = view.querySelector('[data-epub-fullscreen-message]');
  message.hidden = true;
  try {
    if (document.fullscreenElement === view) {
      await document.exitFullscreen();
    } else if (view.requestFullscreen && document.fullscreenEnabled) {
      await view.requestFullscreen();
    } else {
      throw new Error('Fullscreen unavailable');
    }
  } catch (error) {
    message.textContent = 'Layar penuh tidak tersedia di browser ini.';
    message.hidden = false;
    clearTimeout(view.fullscreenMessageTimer);
    view.fullscreenMessageTimer = setTimeout(() => { message.hidden = true; }, 4000);
  }
  syncEpubFullscreen();
}

function readSeason2Bookmarks() {
  const saved = readReadingState(privateReadingKey('bookmarks'), []);
  return Array.isArray(saved) ? saved : [];
}

function syncSeason2Bookmarks() {
  const control = $('#epubReader [data-epub-bookmark]');
  if (!control) return;
  const id = epubToc[epubTocIndex]?.id;
  const ids = readSeason2Bookmarks();
  const saved = !!id && ids.includes(id);
  control.hidden = !privateReadingKey('bookmarks') || !id;
  control.textContent = saved ? '★' : '☆';
  control.title = saved ? 'Hapus penanda bab' : 'Tandai bab';
  control.setAttribute('aria-label', control.title);
  control.setAttribute('aria-pressed', String(saved));
  for (const option of $('#epubReader [data-epub-toc]').options) {
    const entry = epubToc.find(item => item.id === option.value);
    if (entry) option.textContent = (ids.includes(entry.id) ? '★ ' : '') + entry.label;
  }
}

function closeReader() {
  flushEpubScroll();
  cancelEpubScroll();
  lastProgressDocument = null;
  lastProgressIndex = -1;
  fontViewportReflow = null;
  stopPositionVisibilityTracking();
  stopPositionVisibilityTracking = () => {};
  downloads.cancelForeground();
  ++openGeneration;
  isLoading = false;
  unbindR6Language(); unbindR6Language = () => {};
  const view = $('#epubReader');
  if (!view) return;
  if (document.fullscreenElement === view) document.exitFullscreen().catch(() => {});
  stopVodSunoPlayer();
  stopPersonalMusic();
  stopAutoScroll();
  flushEpubScroll = () => {};
  cancelEpubScroll = () => {};
  if (epubFrame) epubFrame.srcdoc = '';
  epubFrame = null;
  for (const url of epubObjectUrls) URL.revokeObjectURL(url);
  epubObjectUrls = [];
  epubToc = [];
  syncSeason2Bookmarks();
  view.hidden = true;
  $('#library').hidden = false;
  if (activeBook.personal) personalFocus?.focus();
  else document.querySelector('#epubBookCard-' + activeBook.id)?.focus();
}

function loadExternalScript(src, globalName, label) {
  if (globalThis[globalName]) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => globalThis[globalName] ? resolve() : reject(new Error(label + ' library did not initialize.'));
    script.onerror = () => reject(new Error('Could not load ' + label + '. Check your internet connection and try again.'));
    document.head.append(script);
  });
}

async function loadEpubScript() {
  if (globalThis.JSZip) return;
  if (globalThis.__lhsEpubScriptPromise) return globalThis.__lhsEpubScriptPromise;
  globalThis.__lhsEpubScriptPromise = loadExternalScript(JSZIP_URL, 'JSZip', 'JSZip').catch(error => {
    globalThis.__lhsEpubScriptPromise = null;
    throw error;
  });
  return globalThis.__lhsEpubScriptPromise;
}

const EPUB_DB = 'lhs-epub-offline-v1';
const EPUB_STORE = 'books';

const registryPreferenceKey = (accountId, book=season2Book) => JSON.stringify(book.id === season2Book.id ? ['lhs.s02.r6PrivateRegistry', accountId] : ['lhs.s02.act2.privateRegistry', accountId, book.id, ...(book.multilingual?['multilingual-v1']:[])]);
async function privateSession(allowPrompt = true) {
  let session;
  // Re-read the broker session so an account switch cannot reuse a previous identity.
  auth.clear();
  try { session = await auth.getAccessToken(); }
  catch (error) { if (!allowPrompt || error.code !== 'AUTH_REQUIRED') throw error; session = await auth.connect(); }
  return session;
}
async function resolvePrivateBookState(book=season2Book,{allowPrompt=true,session:provided}={}) {
  const session = provided || await privateSession(allowPrompt);
  let registryId = '';
  try { registryId = localStorage.getItem(registryPreferenceKey(session.accountId,book)) || ''; } catch {}
  const registry = book.id === season2Book.id ? await resolveSeason2Registry({ session, registryId }) : await resolveAct2Registry({book,session,registryId,lookupPrivate:lookupPrivateAct2Registry});
  return { session, book: { ...book, fileId: registry.epubFileId, pdfFileId: registry.pdfFileId || '', spineFileId: registry.spineFileId, sha256: registry.sha256,
    cacheKey: JSON.stringify([book.bookKey, registry.accountId, registry.version]) } };
}
function showRegistryRecovery(book, view, message) {
  const options = {
    retry: 'Pilih file registri',
    onRetry: async () => {
      const input = window.prompt('Tempel tautan file registri privat Season II dari Google Drive:');
      if (input === null) { setStatus(message, options); return; }
      try {
        const match = input.trim().match(/^(?:https:\/\/drive\.google\.com\/file\/d\/)?([A-Za-z0-9_-]+)(?:\/.*)?$/);
        if (!match) throw new Error('Tautan registri tidak valid.');
        const session = await privateSession(false);
        if(book.id === season2Book.id) await resolveSeason2Registry({ session, registryId: match[1] });
        else await resolveAct2Registry({book,session,registryId:match[1]});
        if (view.hidden || activeBook.id !== book.id) return;
        if ((await privateSession(false)).accountId !== session.accountId) throw new Error('Akun Google berubah. Buka buku lagi.');
        if (view.hidden || activeBook.id !== book.id) return;
        localStorage.setItem(registryPreferenceKey(session.accountId,book), match[1]);
        void openReader(book);
      } catch (error) {
        if (!view.hidden && activeBook.id === book.id) setStatus(error.message, options);
      }
    }
  };
  setStatus(message, options);
}

async function resolvePrivateBook(book=season2Book) {
  return (await resolvePrivateBookState(book)).book;
}

function openEpubCache() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new Error('IndexedDB is unavailable.'));
    const request = indexedDB.open(EPUB_DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(EPUB_STORE)) {
        request.result.createObjectStore(EPUB_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open EPUB cache.'));
  });
}

async function readCachedEpub(book) {
  const db = await openEpubCache();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(EPUB_STORE, 'readonly').objectStore(EPUB_STORE).get(book.cacheKey || book.bookKey);
      request.onsuccess = () => resolve(request.result?.fileId === book.fileId ? request.result : null);
      request.onerror = () => reject(request.error || new Error('Could not read EPUB cache.'));
    });
  } finally { db.close(); }
}

async function clearCachedEpub(book) {
  const db = await openEpubCache();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(EPUB_STORE, 'readwrite');
      const request = tx.objectStore(EPUB_STORE).openCursor();
      let removed = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (book.verifiedRelease ? cursor.value?.key === (book.cacheKey || book.bookKey) : isPrivateSeasonBook(book) ? cursor.value?.key === book.cacheKey : cursor.value?.fileId === book.fileId) {
          cursor.delete();
          removed += 1;
        }
        cursor.continue();
      };
      request.onerror = () => reject(request.error || new Error('Could not read the EPUB cache.'));
      tx.oncomplete = () => resolve(removed);
      tx.onerror = () => reject(tx.error || new Error('Could not clear the EPUB cache.'));
      tx.onabort = () => reject(tx.error || new Error('The EPUB cache removal was cancelled.'));
    });
  } finally { db.close(); }
}

async function saveCachedEpub(bytes, book) {
  const db = await openEpubCache();
  try {
    await new Promise((resolve, reject) => {
      const request = db.transaction(EPUB_STORE, 'readwrite').objectStore(EPUB_STORE).put({
        key: book.cacheKey || book.bookKey, fileId: book.fileId, bytes, savedAt: Date.now()
      });
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error || new Error('Could not save EPUB cache.'));
    });
  } finally { db.close(); }
}

async function loadEpubBytes(book, onProgress, initialAccountId, foregroundActive) {
  // Only legacy public editions retain the existing offline cache. Private,
  // verified and personal books are always scoped to the current Drive session.
  const legacy = !book.personal && !book.verifiedRelease && !isPrivateSeasonBook(book);
  if (legacy) {
    try {
      const cached = await readCachedEpub(book);
      if (cached?.bytes) { onProgress?.({phase:'device'}); return {bytes:cached.bytes,source:'device'}; }
    } catch { /* Continue to the authenticated download. */ }
  }
  if (!book.fileId) throw new Error('The EPUB reference is unavailable.');
  const accountId = initialAccountId || (await privateSession()).accountId;
  if (!accountId || (book.accountId && book.accountId !== accountId))
    throw Object.assign(new Error('Your Google Drive account changed.'),{code:'AUTH_REQUIRED'});
  const validate = async current => {
    if (current.accountId !== accountId) throw new Error('Account changed');
    if (book.verifiedRelease) {
      const resolved = await resolveSeason1Registry({book,session:current});
      if (resolved.fileId !== book.fileId || resolved.sha256 !== book.sha256) throw new Error('Release changed');
    } else if (isPrivateSeasonBook(book)) {
      const resolved = await resolvePrivateBookState(book,{session:current});
      if (resolved.book.fileId !== book.fileId || resolved.book.sha256 !== book.sha256) throw new Error('Release changed');
    }
  };
  const spec = Object.freeze({
    accountId, fileId:book.fileId, sha256:book.sha256,
    maxBytes:book.personal ? 96*1024*1024 : undefined, allowLegacyMime:Boolean(book.personal),
    allowForeground:!book.personal && (Boolean(book.verifiedRelease) || isPrivateSeasonBook(book)),
    foregroundActive, authorize:()=>privateSession(false), validate, onProgress
  });
  const bytes = await downloads.request(spec);
  if (legacy) {
    try { await saveCachedEpub(bytes,book); return {bytes,source:'downloaded',confirm:()=>downloads.confirm(spec,bytes)}; } catch {}
  }
  return {bytes,source:'online',confirm:()=>downloads.confirm(spec,bytes),release:()=>downloads.release(bytes)};
}

function xmlDocument(source, label) {
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('The EPUB ' + label + ' is not valid XML.');
  return doc;
}

function elementsByLocalName(root, name) {
  return Array.from(root.getElementsByTagName('*')).filter(node => node.localName === name);
}

function zipPath(basePath, href) {
  const url = new URL(href, 'https://epub.invalid/' + basePath);
  return decodeURIComponent(url.pathname.replace(/^\//, ''));
}

function epubMime(path) {
  const ext = (path.split('.').pop() || '').toLowerCase();
  return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', woff: 'font/woff', woff2: 'font/woff2', otf: 'font/otf', ttf: 'font/ttf' })[ext] || 'application/octet-stream';
}

async function loadEpubHtml(bytes, onProgress, { privateEdition = false, personal = false, mappedEdition = false } = {}) {
  const unpacked = await globalThis.JSZip.loadAsync(bytes);
  const zip = personal ? boundedEpubEntries(unpacked) : unpacked;
  const containerFile = zip.file('META-INF/container.xml');
  if (!containerFile) throw new Error('The EPUB package file is missing.');
  const container = xmlDocument(await containerFile.async('text'), 'container');
  const rootfile = elementsByLocalName(container, 'rootfile')[0];
  if (!rootfile) throw new Error('The EPUB has no package document.');
  const opfPath = zipPath('', rootfile.getAttribute('full-path') || '');
  const opfFile = zip.file(opfPath);
  if (!opfFile) throw new Error('The EPUB package document could not be found.');
  const opf = xmlDocument(await opfFile.async('text'), 'package');
  if (activeBook.id===season2Book.id) {
    const uid=opf.documentElement.getAttribute('unique-identifier');
    const identifier=elementsByLocalName(opf,'identifier').find(node=>node.getAttribute('id')===uid)?.textContent?.trim();
    if(identifier!=='urn:vod:s02:act1:multilingual:r6-v4.7') throw new Error('Season II Act I EPUB identity mismatch');
  }
  if(activeBook.multilingual){const uid=opf.documentElement.getAttribute('unique-identifier');const identity=elementsByLocalName(opf,'identifier').find(n=>n.getAttribute('id')===uid)?.textContent?.trim();if(identity!==(activeBook.epubIdentifier||'urn:vod:s02:act2:multilingual:v1.0'))throw new Error('EPUB edition identity mismatch');}
  const manifest = elementsByLocalName(opf, 'item');
  const spine = elementsByLocalName(opf, 'itemref');
  const itemById = new Map(manifest.map(item => [item.getAttribute('id'), item]));
  const navItem = manifest.find(item => (item.getAttribute('properties') || '').split(/\s+/).includes('nav'));
  const spineItems = spine.map(ref => itemById.get(ref.getAttribute('idref')))
    .filter(item => item && /\.(xhtml|html?)$/i.test(item.getAttribute('href') || ''))
    .filter(item => item !== navItem);
  if (!spineItems.length) throw new Error('The EPUB has no readable chapter text.');

  const pages = [];
  const pageByPath = new Map();
  for (let index = 0; index < spineItems.length; index++) {
    const item = spineItems[index];
    const path = zipPath(opfPath, item.getAttribute('href'));
    const file = zip.file(path);
    if (!file) throw new Error('An EPUB chapter file could not be found: ' + (item.getAttribute('href') || 'chapter'));
    const pageText = await file.async('text');
    if (personal && /<!DOCTYPE/i.test(pageText)) {
      // Do not permit entity declarations in a user-supplied book.
      if (/<!ENTITY/i.test(pageText)) throw new Error('The EPUB chapter uses unsupported XML entities.');
    }
    const doc = new DOMParser().parseFromString(pageText, 'application/xhtml+xml');
    if (doc.querySelector('parsererror')) throw new Error('An EPUB chapter could not be parsed.');
    const sectionId = index === 0 && /title_page/i.test(path) ? 'title-page' : 'epub-spine-' + index;
    const page = { path, doc, sectionId, ids: new Map(), index };
    pages.push(page);
    pageByPath.set(path, page);
  }

  const objectUrls = [];
  for (const page of pages) {
    const doc = page.doc;
    doc.querySelectorAll('script, iframe, object, embed').forEach(node => node.remove());
    if (privateEdition) doc.querySelectorAll('base, meta[http-equiv], form').forEach(node => node.remove());
    if (personal) {
      doc.querySelectorAll('foreignObject, link, video, audio, source, use').forEach(node => node.remove());
      for (const node of doc.querySelectorAll('*')) {
        for (const attr of Array.from(node.attributes)) {
          if (/^on/i.test(attr.name) || attr.name==='srcset' || attr.name==='xlink:href' ||
              (attr.name==='src' && (/^(?!data:image\/(?:png|jpeg|webp|gif);base64,)[a-z][a-z0-9+.-]*:/i.test(attr.value.trim()) || attr.value.trim().startsWith('//')))) node.removeAttributeNode(attr);
        }
      }
    }
    for (const node of doc.querySelectorAll('[id]')) {
      const original = node.id;
      const rewritten = page.sectionId + '--' + original;
      page.ids.set(original, rewritten);
      node.id = rewritten;
    }
    for (const anchor of doc.querySelectorAll('a[href]')) {
      const href = anchor.getAttribute('href') || '';
      if (privateEdition && !href.trim().startsWith('#')) anchor.removeAttribute('href');
      if (/^(https?:|mailto:|tel:|data:|blob:|javascript:)/i.test(href)) {
        if (/^\s*javascript:/i.test(href)) anchor.removeAttribute('href');
        continue;
      }
      const url = new URL(href, 'https://epub.invalid/' + page.path);
      const targetPath = decodeURIComponent(url.pathname.replace(/^\//, ''));
      const targetPage = pageByPath.get(targetPath);
      if (!targetPage || (privateEdition && url.origin !== 'https://epub.invalid')) continue;
      let targetId = targetPage.sectionId;
      if (url.hash) {
        let originalId = url.hash.slice(1);
        try { originalId = decodeURIComponent(originalId); } catch {}
        targetId = targetPage.ids.get(originalId) || targetId;
      }
      anchor.setAttribute('href', '#' + targetId);
    }

    const assets = Array.from(doc.querySelectorAll('[src], link[href]'));
    for (const node of assets) {
      const attribute = node.hasAttribute('src') ? 'src' : (node.localName === 'link' ? 'href' : null);
      if (!attribute) continue;
      if (node.localName === 'img') { node.setAttribute('loading', 'lazy'); node.setAttribute('decoding', 'async'); }
      const ref = node.getAttribute(attribute);
      if (!ref || /^(data:|blob:|https?:|#)/i.test(ref)) continue;
      const assetPath = zipPath(page.path, ref);
      const asset = zip.file(assetPath);
      if (!asset) { node.removeAttribute(attribute); continue; }
      const blob = await asset.async('blob');
      const url = URL.createObjectURL(new Blob([blob], { type: epubMime(assetPath) }));
      objectUrls.push(url);
      node.setAttribute(attribute, url);

    }
    doc.querySelectorAll('link[rel~="stylesheet"]').forEach(node => node.remove());
    onProgress?.({
      phase: 'prepare',
      percent: Math.round((page.index + 1) / pages.length * 100),
      detail: 'Preparing chapter ' + (page.index + 1) + ' of ' + pages.length
    });
  }

  const navDoc = navItem
    ? xmlDocument(await zip.file(zipPath(opfPath, navItem.getAttribute('href')))?.async('text') || '', 'navigation')
    : null;
  const nav = navDoc && (Array.from(navDoc.querySelectorAll('nav')).find(node =>
    node.getAttribute('epub:type') === 'toc' || node.getAttributeNS('http://www.idpf.org/2007/ops', 'type') === 'toc'
  ) || navDoc.querySelector('nav'));
  const tocEntries = [];
  for (const anchor of nav ? nav.querySelectorAll('a[href]') : []) {
    const href = anchor.getAttribute('href') || '';
    const url = new URL(href, 'https://epub.invalid/' + (navItem ? zipPath(opfPath, navItem.getAttribute('href')) : opfPath));
    const targetPath = decodeURIComponent(url.pathname.replace(/^\//, ''));
    const targetPage = pageByPath.get(targetPath);
    if (!targetPage || (personal && url.origin !== 'https://epub.invalid')) continue;
    let targetId = targetPage.sectionId, fragment = '';
    if (url.hash) {
      let originalId = url.hash.slice(1);
      try { originalId = decodeURIComponent(originalId); } catch {}
      const anchorId = targetPage.ids.get(originalId);
      if (anchorId) { targetId = anchorId; fragment = originalId; }
      else if (personal) continue;
    }
    if (!personal || !tocEntries.some(x=>x.id===targetId))
      tocEntries.push({ id: targetId, label: anchor.textContent.trim() || 'Chapter', experienceKey:chapterKey(targetPath,fragment), labels:activeBook.multilingual?{id:anchor.getAttribute('data-title-id'),en:anchor.getAttribute('data-title-en'),zh:anchor.getAttribute('data-title-zh')}:undefined });
  }
  if (!tocEntries.length) {
    for (const page of (personal || mappedEdition ? pages : pages.slice(1))) {
      const heading = page.doc.querySelector('h1,h2,h3');
      if (heading) tocEntries.push({ id: page.sectionId, label: heading.textContent.trim() || 'Chapter', experienceKey:chapterKey(page.path) });
    }
  }

  const content = pages[0].doc;
  const body = content.body || content.documentElement.appendChild(content.createElement('body'));
  const originalNodes = Array.from(body.childNodes).map(node => node.cloneNode(true));
  body.replaceChildren();
  const titlePage = content.createElement('section');
  titlePage.id = pages[0].sectionId;
  titlePage.className = 'epub-title-page';
  titlePage.append(...originalNodes);
  // The downloaded bytes and package identity have already been verified.
  applySeason1FinalTitle(titlePage, activeBook);
  body.append(titlePage);

  const contents = content.createElement('nav');
  contents.id = 'epub-contents';
  contents.setAttribute('aria-label', 'Table of contents');
  contents.className = 'epub-toc-page';
  const heading = content.createElement('h1');
  heading.textContent = 'Daftar Isi';
  contents.append(heading);
  const list = content.createElement('ol');
  for (const item of tocEntries) {
    const li = content.createElement('li');
    const link = content.createElement('a');
    link.setAttribute('href', '#' + item.id);
    link.textContent = item.label;
    li.append(link);
    list.append(li);
  }
  contents.append(list);
  if (activeBook.verifiedRelease && pages.length===1) {const cover=titlePage.querySelector('.vod-cover'); if(cover){(titlePage.querySelector('.r6-languages')||cover).after(contents);}else body.append(contents);}
  else if (personal) body.prepend(contents);
  else body.append(contents);

  for (const page of pages.slice(1)) {
    const section = content.createElement('section');
    section.id = page.sectionId;
    section.className = 'epub-spine-section';
    for (const child of Array.from(page.doc.body?.childNodes || [])) section.append(child.cloneNode(true));
    body.append(section);
  }

  const scrollSurface = content.createElement('div');
  scrollSurface.id = 'epub-scroll-surface';
  scrollSurface.append(...Array.from(body.childNodes));
  body.append(scrollSurface);

  const head = content.querySelector('head') || content.documentElement.insertBefore(content.createElement('head'), body);
  if (privateEdition) {
    const csp = content.createElement('meta');
    csp.setAttribute('http-equiv', 'Content-Security-Policy');
    csp.setAttribute('content', "default-src 'none'; img-src blob: data:; style-src 'unsafe-inline'; font-src blob: data:; base-uri 'none'; form-action 'none'");
    head.prepend(csp);
  }
  for (const page of pages.slice(1)) {
    page.doc.querySelectorAll('head style').forEach(styleNode => head.append(styleNode.cloneNode(true)));
  }
  const style = content.createElement('style');
  style.textContent = 'html,body{box-sizing:border-box;width:100%!important;max-width:100%!important;height:auto!important;min-height:100%;margin:0!important;overflow-x:hidden!important;overflow-y:auto!important;opacity:1!important;visibility:visible!important;background:#f4eddd!important;color:#211f1a!important}*,*:before,*:after{box-sizing:border-box!important;max-width:100%!important;page-break-before:auto!important;page-break-after:auto!important;break-before:auto!important;break-after:auto!important}body{padding:clamp(20px,5vw,64px)!important;font:var(--epub-reader-font-size,18px)/1.75 Georgia,"Times New Roman",serif!important}body>*{visibility:visible!important;opacity:1!important}p,h1,h2,h3,li{color:#211f1a!important}img,svg{display:block;max-width:100%!important;height:auto!important;object-fit:contain;margin:1.2em auto}a{color:inherit}#epub-contents{margin:0 0 2em;padding:0 0 1em;border-bottom:1px solid #aaa}#epub-contents ol{padding-left:1.5em}#epub-contents li{margin:.55em 0}';
  // Allow even the last short chapter to reach the scroll-tracking marker.
  if (personal || mappedEdition || activeBook.verifiedRelease) style.textContent += '#epub-scroll-surface{padding-bottom:80vh}';
  head.append(style);
  const epubToc = [{ id: 'epub-contents', label: 'Daftar Isi' }, ...tocEntries];
  const title = content.querySelector('title')?.textContent.trim() || 'Voices of Dawn';
  return {
    html: '<!doctype html>\n' + new XMLSerializer().serializeToString(content),
    toc: epubToc,
    objectUrls,
    contentPath: pages[0].path,
    title
  };
}

function parseVodChapterLabel(label) {
  const value = String(label || '');
  if (/\b(?:casts?|character\s+gallery|cast\s+gallery|人物誌|人物志|角色介紹|角色介绍)\b/i.test(value)) return 'casts';
  if (/\b(?:epilogue|afterword)\b|尾聲|尾声|後記|后记/i.test(value)) return 'epilogue';
  const arabic = value.match(/\b(?:chapter|bab)\s*0*(\d{1,2})\b/i);
  if (arabic) return Number(arabic[1]);
  const chinese = value.match(/第([一二三四五六七八九十]+)章/);
  if (!chinese) return 0;
  const digits = { 一:1, 二:2, 三:3, 四:4, 五:5, 六:6, 七:7, 八:8, 九:9 };
  const raw = chinese[1];
  const tenAt = raw.indexOf('十');
  if (tenAt < 0) return digits[raw] || 0;
  const tens = tenAt === 0 ? 1 : (digits[raw.slice(0, tenAt)] || 0);
  const ones = raw.slice(tenAt + 1);
  return tens * 10 + (ones ? (digits[ones] || 0) : 0);
}
function recordVodChapterProgress(chapter) {
  if (!Number.isInteger(chapter) || chapter < 1 || chapter > 16) return;
  const key = 'lhs.vod.music.chapterProgress.v1';
  try {
    const previous = Number(localStorage.getItem(key)) || 0;
    if (chapter > previous) localStorage.setItem(key, String(chapter));
  } catch {}
}
// The LHS shell hides the whole living-book iframe when another tab is selected.
// Inner view.hidden alone cannot detect that state. Hidden geometry is not a reading position.
function readerSurfaceVisible(view) {
  if (!view || view.hidden || document.visibilityState === 'hidden') return false;
  try {
    const host = window.frameElement;
    if (host) {
      const rect = host.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }
  } catch { return false; }
  return true;
}

let lastProgressDocument = null, lastProgressIndex = -1;
function updateVodChapterProgressFromScroll() {
  if (!readerSurfaceVisible($('#epubReader'))) return;
  const win = epubFrame?.contentWindow;
  const doc = epubFrame?.contentDocument;
  if (!win || !doc || !epubToc.length) return;
  const marker = win.scrollY + (activeBook.personal||activeBook.experience?.length ? 4 : Math.max(24, win.innerHeight * 0.18));
  let currentIndex = -1, currentTop = -Infinity;
  for (let index = 0; index < epubToc.length; index++) {
    const node = doc.getElementById(epubToc[index].id);
    if (!node) continue;
    const top = node.getBoundingClientRect().top + win.scrollY;
    if (top <= marker && top >= currentTop) { currentTop = top; currentIndex = index; }
  }
  if (currentIndex < 0) return;
  const changed = epubTocIndex !== currentIndex;
  epubTocIndex = currentIndex;
  if (!changed && lastProgressDocument === doc && lastProgressIndex === currentIndex) return;
  lastProgressDocument = doc;
  lastProgressIndex = currentIndex;
  const entry = epubToc[currentIndex];
  const chapter = parseVodChapterLabel(entry?.label);
  if (chapter && !activeBook.personal && !isPrivateSeasonBook(activeBook)) recordVodChapterProgress(chapter);
  syncVodMusicForChapter(chapter, entry);
  const toc = $('#epubReader [data-epub-toc]');
  if (toc && entry) toc.value = entry.id;
  $('#epubReader [data-epub-location]').textContent = (epubTocIndex + 1) + ' / ' + Math.max(1, epubToc.length);
}

const VOD_MUSIC_TRACKS = {
  t01: { id: '1CAS8IeC8aIbzCSqyx-_JC-w9MtFFAXNX', title: 'Track 01 · 逆風而行', embedId: '93099986-8a09-46f1-bd90-85eba4f61dfb', unlock: 1 },
  t02: { id: '1MGFrsxdbbilAB373q8_E5VEn2vbsdkgR', title: 'Track 02 · 天際之外', embedId: '56e720a2-0409-49e2-9f1d-4227239b5a50', unlock: 2 },
  t03: { id: '1lNVv6GRKkcMmdDufMrFEWX9HYnFm4f6h', title: 'Track 03 · 無畏的誓言', embedId: '9d16ca79-c24f-4ce5-805a-11f55df01053', unlock: 5 },
  t04: { id: '1XDc2OW-uvaqNYTU7nZVZfdC6n-dTZQMp', title: 'Track 04 · 與你同行', embedId: '22bf3d9f-cc81-4ade-84e2-bde2a93a5df4', unlock: 7 },
  t05: { id: '1DBjvzVFRg-gXWbnJH3vmNqbmN205HmL7', title: 'Track 05 · 星火不滅', embedId: '14ab17b5-63ca-440c-801f-83975f249b85', unlock: 8 },
  t06: { id: '1rNZalOtXpmocWjep7sTXNLBUfoJwumLr', title: 'Track 06 · 最後的約定', embedId: '23a528c7-7545-46da-83ee-5dabffe2db7a', unlock: 9 },
  t07: { id: '1wpWv0lExELPwK27r6ejl7ioh7TnOr5-p', title: 'Track 07 · 來不及告別', embedId: 'dd214685-88b2-410d-a062-5c1fa2a07775', unlock: 10 },
  finale: { id: '1T-WhjPbXKQTyqlTW0knyCLQ8Z6h68TFw', title: 'Act I Finale · 無聲的誓言', embedId: '3a4100cb-851f-4f9e-b132-bf61b1797ed7', unlock: 10 },
  opening: { id: '1gz3mVoUyTqQqUXiR6BPGYRVV-pOIcdS1', title: 'Act II Opening · 重披戰甲', embedId: 'e9ad0f77-4e5e-4dc5-9329-a8394c219e5d', unlock: 11 },
  t08: { id: '1udFhsZYHPtkjO7qAk74FEqw-U7BUcmgB', title: 'Track 08 · 向苦而行', embedId: '146e4fc3-eee1-433c-9bba-60f55c03e090', unlock: 12 },
  t09: { id: '1Aj6jH0__St862-C3WrR3_7vjK8YAwn83', title: 'Track 09 · 同行之人', embedId: '19e00385-d3ad-4934-8f72-4f31f411a439', unlock: 13 },
  t10: { id: '1yLPEkFwDbwZ_FUEZFXLp3N1VGzdKacI0', title: 'Track 10 · 世界依舊', embedId: 'a840c16d-f869-457e-b077-2517e959feaa', unlock: 14 },
  t11: { id: '1vcAvzVn6GxKoZJFqz2OAlrqejki9l5XH', title: 'Track 11 · 不屈之心', embedId: 'b649e71a-d5fc-4b6d-93d8-9de26b7ed474', unlock: 15 },
  t12: { id: '1FvEUVDwh1zfQtPEyusWil5KyKkQ0L1jy', title: 'Track 12 · 不戰而勝', embedId: 'b682a556-d53d-4033-9100-1615538ecd02', unlock: 16 },
  closing: { id: '1yx1s79EfrbMbXrt4DP1SKRBJHkWgNKwv', title: 'Act II Closing · 歸途', embedId: 'ef444026-0e99-4f53-98b0-f1244bf520b7', unlock: 16 }
};
const VOD_CHAPTER_MUSIC = {
  act1: { 1:['t01'], 2:['t01','t02'], 3:['t02'], 4:['t02'], 5:['t03'], 6:['t03'], 7:['t04'], 8:['t05'], 9:['t06'], 10:['t07'], casts:['finale'], epilogue:['finale'] },
  act2: { 11:['finale','opening'], 12:['t08'], 13:['t08','t09'], 14:['t10'], 15:['t11'], 16:['t12','closing'], epilogue:['closing'] }
};
const VOD_VISUAL_AMBIENCE = {
  // Interpretive overlays follow chapter atmosphere; they do not add story events or canon weather.
  act1: {
    1: 'wind-leaves',
    2: 'wind-sideways',
    3: 'rain',
    4: 'petals',
    5: 'embers',
    6: 'mist',
    7: 'wind-sideways',
    8: 'warm-lights',
    9: 'distant-smoke',
    10: 'water-ripples',
    casts: 'gallery-glints',
    epilogue: 'dawn-glow'
  },
  act2: {
    11: ['distant-smoke', 'warm-lights'],
    12: ['rain', 'ash'],
    13: ['wind-sideways', 'petals', 'warm-lights'],
    14: ['storm-clouds', 'lightning', 'rain'],
    15: ['distant-smoke', 'crossing-sparks', 'embers'],
    16: ['water-ripples', 'petals', 'dawn-glow'],
    epilogue: ['wind-dust', 'torch-flicker', 'shadow-pass']
  }
};
const VOD_VISUAL_EFFECT_DETAILS = {
  'wind-leaves': { name: 'Daun berguguran', description: 'Daun bergerak turun perlahan di sisi halaman.' },
  'wind-sideways': { name: 'Angin menyamping', description: 'Daun melintas ke samping, seolah ditiup angin.' },
  rain: { name: 'Hujan', description: 'Tetes hujan tipis bergerak diagonal melewati layar.' },
  petals: { name: 'Kelopak bunga', description: 'Kelopak melayang turun dengan gerak lembut.' },
  embers: { name: 'Bara bercahaya', description: 'Titik-titik cahaya kecil naik perlahan seperti bara.' },
  mist: { name: 'Kabut tipis', description: 'Lapisan kabut tebal bergerak melintasi halaman.' },
  'warm-lights': { name: 'Cahaya hangat', description: 'Titik cahaya lembut berpendar dan naik perlahan, terinspirasi lampu yang kembali menyala.' },
  'distant-smoke': { name: 'Asap di kejauhan', description: 'Sapuan asap tipis bergerak perlahan di bagian atas layar.' },
  'water-ripples': { name: 'Arus sungai', description: 'Garis riak air melintas perlahan di bagian bawah layar.' },
  'dawn-glow': { name: 'Semburat cahaya', description: 'Pendar cahaya hangat bergerak lembut sebagai penutup.' },
  ash: { name: 'Abu tertiup', description: 'Partikel abu halus melayang turun dan terseret ke samping.' },
  'storm-clouds': { name: 'Awan badai', description: 'Lapisan awan gelap bergerak perlahan di latar.' },
  lightning: { name: 'Kilat jauh', description: 'Cahaya kilat singkat menyala jauh di balik awan.' },
  'crossing-sparks': { name: 'Percik bersilang', description: 'Garis cahaya kecil melintas dan berpapasan dengan kilau bara.' },
  'gallery-glints': { name: 'Kilau galeri', description: 'Kilau kecil bergerak perlahan di tepi halaman agar tidak menutupi potret.' },
  'wind-dust': { name: 'Debu tertiup angin', description: 'Debu halus melintas menyamping seperti angin di lereng.' },
  'torch-flicker': { name: 'Cahaya obor', description: 'Pendar hangat berdenyut lembut seperti cahaya obor di lorong.' },
  'shadow-pass': { name: 'Bayangan melintas', description: 'Bayangan besar menyapu halaman perlahan, memberi nuansa lorong gelap.' }
};
const VOD_VISUAL_ENABLED_KEY = 'lhs.epub.visualAmbience.enabled.v1';
const VOD_VISUAL_DURATION_KEY = 'lhs.epub.visualAmbience.duration.v1';
let vodVisualEffectsEnabled = (() => { try { return localStorage.getItem(VOD_VISUAL_ENABLED_KEY) !== 'false'; } catch { return true; } })();
let vodVisualEffectDuration = (() => { try { const value = Number(localStorage.getItem(VOD_VISUAL_DURATION_KEY)); return [0,10,20,30,60].includes(value) ? value : 0; } catch { return 0; } })();
let vodVisualChapter = null;
let vodVisualExpiredChapter = null;
let vodVisualEffectTimer = null;

let vodMusicChapter = 0;
let vodMusicTracks = [];
let vodMusicTrackIndex = 0;
let vodMusicLoadEpoch = 0;
let vodMusicLoadingTrack = null;

function renderVodMusicBar() {
  const track = vodMusicTracks[vodMusicTrackIndex];
  const label = $('#epubReader [data-vod-music-label]');
  const prev = $('#epubReader [data-vod-music-prev]');
  const next = $('#epubReader [data-vod-music-next]');
  const play = $('#epubReader [data-vod-music-play]');
  if (!label || !prev || !next || !play) return;
  if (!track) {
    label.textContent = '♫ Tidak ada track untuk bagian ini';
    prev.disabled = next.disabled = play.disabled = true;
    return;
  }
  const isLoading = vodMusicLoadingTrack === track.embedId;
  label.textContent = (isLoading ? '… Memuat · ' : '♫ ') + track.title + (vodMusicTracks.length > 1 ? ' · ' + (vodMusicTrackIndex + 1) + '/' + vodMusicTracks.length : '');
  prev.disabled = vodMusicTrackIndex <= 0;
  next.disabled = vodMusicTrackIndex >= vodMusicTracks.length - 1;
  play.disabled = false;
  const isOpen = !$('#epubReader [data-vod-suno-panel]')?.hidden;
  play.textContent = isLoading ? '…' : isOpen ? '▁' : '▶';
  const action = isOpen ? 'Minimalkan pemutar Suno' : 'Tampilkan pemutar Suno';
  play.setAttribute('aria-label', isLoading ? 'Memuat pemutar Suno' : action);
  play.title = isLoading ? 'Memuat pemutar Suno…' : action;
}
function stopVodSunoPlayer() {
  vodMusicLoadEpoch++;
  vodMusicLoadingTrack = null;
  const panel = $('#epubReader [data-vod-suno-panel]');
  const frame = $('#epubReader [data-vod-suno-embed]');
  if (frame) {
    frame.onload = null;
    frame.removeAttribute('data-vod-track-id');
    frame.src = 'about:blank';
  }
  if (panel) panel.hidden = true;
  renderVodMusicBar();
}
function minimizeVodSunoPlayer() {
  const panel = $('#epubReader [data-vod-suno-panel]');
  if (panel) panel.hidden = true;
  renderVodMusicBar();
}
function updateVodVisualDescription(chapter = vodVisualChapter) {
  const note = $('#epubReader [data-epub-ambience-note]');
  if (!note) return;
  if (!vodVisualEffectsEnabled) {
    note.textContent = 'Efek visual dinonaktifkan. Aktifkan sakelar untuk menampilkannya.';
    return;
  }
  if (chapter === null || chapter === 0 || chapter === undefined) {
    note.textContent = 'Buka salah satu bab untuk melihat efek suasana yang dipetakan.';
    return;
  }
  const configured = visualPresetFor(chapter);
  const effects = Array.isArray(configured) ? configured : configured ? [configured] : [];
  const details = effects.map(effect => VOD_VISUAL_EFFECT_DETAILS[effect]).filter(Boolean);
  if (!details.length) {
    note.textContent = activeBook.personal || isExperienceKey(chapter) ? 'No visual effect assigned to this chapter.' : 'Bab ' + chapter + ': belum ada animasi yang dipetakan.';
    return;
  }
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const status = vodVisualExpiredChapter === chapter ? ' Efek untuk bab ini sudah selesai sesuai durasi.' : '';
  const motion = reducedMotion ? ' Gerakan dikurangi mengikuti pengaturan perangkat.' : '';
  const summary = details.map(item => item.name + ': ' + item.description).join(' Kombinasi: ');
  note.textContent = (activeBook.personal || isExperienceKey(chapter) ? (epubToc.find(x=>x.experienceKey===chapter)?.label||'Chapter') : 'Bab '+chapter) + ' · ' + summary + ' Lapisan suasana ilustratif, terpisah dari musik.' + motion + status;
}
function renderVodVisualAmbience(chapter, reset = false) {
  const layer = $('#epubReader [data-vod-visual-ambience]');
  if (!layer) return;
  if (reset || chapter !== vodVisualChapter) {
    clearTimeout(vodVisualEffectTimer);
    vodVisualEffectTimer = null;
    vodVisualChapter = chapter;
    vodVisualExpiredChapter = null;
  }
  const configured = visualPresetFor(chapter);
  const effects = Array.isArray(configured) ? configured : configured ? [configured] : [];
  const effectKey = effects.join('+');
  updateVodVisualDescription(chapter);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const enabled = vodVisualEffectsEnabled && effects.length > 0 && vodVisualExpiredChapter !== chapter;
  if (!enabled) {
    layer.replaceChildren();
    layer.hidden = true;
    layer.dataset.effect = '';
    return;
  }
  if (layer.dataset.effect === effectKey && layer.childElementCount) {
    layer.hidden = false;
    return;
  }
  clearTimeout(vodVisualEffectTimer);
  layer.replaceChildren();
  const presets = {
    'wind-leaves': { className: 'leaf', count: 10, duration: [12, 18], symbols: [''] },
    'wind-sideways': { className: 'side-leaf', count: 9, duration: [8, 13], symbols: ['🍃', '🍂'] },
    rain: { className: 'raindrop', count: 34, duration: [1.5, 3.2], symbols: [''] },
    petals: { className: 'petal', count: 12, duration: [9, 16], symbols: ['🌸', '✿'] },
    embers: { className: 'ember', count: 12, duration: [5, 10], symbols: [''] },
    mist: { className: 'mist', count: 7, duration: [10, 17], symbols: [''] },
    'warm-lights': { className: 'lantern', count: 16, duration: [7, 13], symbols: [''] },
    'distant-smoke': { className: 'smoke', count: 5, duration: [14, 22], symbols: [''] },
    'water-ripples': { className: 'ripple', count: 16, duration: [4, 8], symbols: [''] },
    'dawn-glow': { className: 'dawn-glow', count: 6, duration: [12, 20], symbols: [''] },
    ash: { className: 'ash', count: 20, duration: [8, 15], symbols: [''] },
    'storm-clouds': { className: 'storm-cloud', count: 5, duration: [16, 25], symbols: [''] },
    lightning: { className: 'lightning', count: 2, duration: [7, 11], symbols: [''] },
    'crossing-sparks': { className: 'crossing-spark', count: 12, duration: [3, 6], symbols: [''] },
    'gallery-glints': { className: 'gallery-glint', count: 10, duration: [7, 14], symbols: [''] },
    'wind-dust': { className: 'wind-dust', count: 24, duration: [7, 12], symbols: [''] },
    'torch-flicker': { className: 'torch-flicker', count: 5, duration: [2.8, 5.2], symbols: [''] },
    'shadow-pass': { className: 'shadow-pass', count: 2, duration: [11, 17], symbols: [''] }
  };
  for (const effect of effects) {
    const preset = presets[effect];
    if (!preset) continue;
    for (let index = 0; index < preset.count; index++) {
      const particle = document.createElement('span');
      particle.className = 'epub-ambience-particle epub-ambience-' + preset.className;
      particle.style.left = (4 + Math.random() * 92) + '%';
      particle.style.setProperty('--drift-delay', (-Math.random() * preset.duration[1]) + 's');
      particle.style.setProperty('--drift-time', reducedMotion ? '30s' : (preset.duration[0] + Math.random() * (preset.duration[1] - preset.duration[0])) + 's');
      particle.style.setProperty('--drift-x', ((Math.random() * 2 - 1) * (effect === 'wind-sideways' ? 34 : 12)) + 'vw');
      particle.style.setProperty('--drift-y', (45 + Math.random() * 55) + 'vh');
      if (preset.symbols[0]) particle.textContent = preset.symbols[Math.floor(Math.random() * preset.symbols.length)];
      if (effect === 'rain') {
        particle.style.left = (Math.random() * 100) + '%';
        particle.style.setProperty('--rain-length', (18 + Math.random() * 20) + 'px');
      }
      if (effect === 'mist') {
        particle.style.top = (18 + index * 19) + '%';
        particle.style.setProperty('--mist-width', (34 + Math.random() * 32) + 'vw');
        particle.style.setProperty('--mist-top', (18 + index * 19) + '%');
      }
      if (effect === 'warm-lights') particle.style.setProperty('--light-top', (57 + Math.random() * 30) + '%');
      if (effect === 'distant-smoke') {
        particle.style.left = (5 + Math.random() * 35) + '%';
        particle.style.setProperty('--smoke-width', (48 + Math.random() * 40) + 'vw');
        particle.style.setProperty('--smoke-top', (15 + index * 11) + '%');
      }
      if (effect === 'water-ripples') {
        particle.style.left = (Math.random() * 75) + '%';
        particle.style.setProperty('--ripple-width', (32 + Math.random() * 48) + 'vw');
        particle.style.setProperty('--ripple-top', (70 + Math.random() * 17) + '%');
      }
      if (effect === 'dawn-glow') {
        particle.style.left = (Math.random() * 65) + '%';
        particle.style.setProperty('--glow-width', (30 + Math.random() * 40) + 'vw');
        particle.style.setProperty('--glow-top', (18 + Math.random() * 60) + '%');
      }
      if (effect === 'ash') {
        particle.style.top = (-10 + Math.random() * 30) + '%';
        particle.style.setProperty('--ash-size', (2 + Math.random() * 3) + 'px');
      }
      if (effect === 'storm-clouds') {
        particle.style.left = (Math.random() * 45) + '%';
        particle.style.setProperty('--cloud-width', (42 + Math.random() * 52) + 'vw');
        particle.style.setProperty('--cloud-top', (8 + index * 9) + '%');
      }
      if (effect === 'lightning') {
        particle.style.left = (18 + Math.random() * 64) + '%';
        particle.style.setProperty('--lightning-top', (5 + Math.random() * 14) + '%');
      }
      if (effect === 'crossing-sparks') {
        particle.style.setProperty('--spark-angle', (Math.random() * 80 - 40) + 'deg');
        particle.style.setProperty('--spark-size', (22 + Math.random() * 42) + 'px');
      }
      if (effect === 'gallery-glints') {
        particle.style.left = index % 2 ? (88 + Math.random() * 8) + '%' : (2 + Math.random() * 8) + '%';
        particle.style.setProperty('--glint-top', (8 + Math.random() * 82) + '%');
      }
      if (effect === 'wind-dust') {
        particle.style.setProperty('--dust-top', (12 + Math.random() * 78) + '%');
        particle.style.setProperty('--dust-size', (1.5 + Math.random() * 2.5) + 'px');
      }
      if (effect === 'torch-flicker') {
        particle.style.left = (8 + Math.random() * 84) + '%';
        particle.style.setProperty('--torch-top', (18 + Math.random() * 65) + '%');
        particle.style.setProperty('--torch-width', (12 + Math.random() * 18) + 'vw');
        particle.style.setProperty('--torch-height', (70 + Math.random() * 70) + 'px');
      }
      if (effect === 'shadow-pass') {
        particle.style.left = '0';
        particle.style.setProperty('--shadow-top', (16 + index * 25) + '%');
      }
      layer.append(particle);
    }
  }
  layer.dataset.effect = effectKey;
  layer.hidden = false;
  if (vodVisualEffectDuration > 0) {
    vodVisualEffectTimer = setTimeout(() => {
      if (vodVisualChapter !== chapter) return;
      vodVisualExpiredChapter = chapter;
      layer.hidden = true;
      layer.dataset.effect = '';
      updateVodVisualDescription(chapter);
    }, vodVisualEffectDuration * 1000);
  }
}
function updateVodVisualSettings() {
  const enabled = $('#epubReader [data-epub-ambience-enabled]');
  const duration = $('#epubReader [data-epub-ambience-duration]');
  const note = $('#epubReader [data-epub-ambience-note]');
  if (!enabled || !duration) return;
  vodVisualEffectsEnabled = enabled.checked;
  vodVisualEffectDuration = Number(duration.value) || 0;
  try {
    localStorage.setItem(VOD_VISUAL_ENABLED_KEY, String(vodVisualEffectsEnabled));
    localStorage.setItem(VOD_VISUAL_DURATION_KEY, String(vodVisualEffectDuration));
  } catch {}
  if (note) updateVodVisualDescription(vodVisualChapter ?? 0);
  renderVodVisualAmbience(vodVisualChapter ?? 0, true);
}
let personalMusicEpoch=0, personalMusicKey=null, personalMusicUrl=null, personalMusicAbort=null;
const personalExperience=key=>activeBook.experience?.find(item=>item.key===key);
const isExperienceKey=key=>typeof key==='string'&&key.startsWith('[');
function visualPresetFor(key){
  if(activeBook.personal||isExperienceKey(key)){
    const effect=personalExperience(key)?.effect;
    return effect==='off'?'':effect;
  }
  return VOD_VISUAL_AMBIENCE[activeBook.id]?.[key];
}
function stopPersonalMusic(){
  personalMusicEpoch++;
  personalMusicKey=null;
  personalMusicAbort?.abort();personalMusicAbort=null;
  if(personalMusicUrl)URL.revokeObjectURL(personalMusicUrl);
  personalMusicUrl=null;
  const panel=$('#epubReader [data-chapter-music-panel]');
  if(panel){panel.querySelector('audio').pause();panel.querySelector('audio').removeAttribute('src');panel.querySelector('audio').load();panel.querySelector('audio').hidden=true;panel.querySelector('iframe').removeAttribute('src');panel.querySelector('iframe').hidden=true;panel.hidden=true;}
}
async function readChapterMp3(response) {
  const limit=48*1024*1024;
  if(!response.ok||!response.body||Number(response.headers.get('Content-Length'))>limit)throw Error('This MP3 is unavailable or too large.');
  const reader=response.body.getReader(), chunks=[];
  let length=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();throw Error('This MP3 is too large.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  const blob=new Blob(chunks,{type:'audio/mpeg'});
  const h=new Uint8Array(await blob.slice(0,3).arrayBuffer());
  if(h.length<3||!((h[0]===73&&h[1]===68&&h[2]===51)||(h[0]===255&&(h[1]&224)===224)))throw Error('The track is not an MP3.');
  return blob;
}
function setPersonalMusic(entry){
  const data=personalExperience(entry?.experienceKey)?.music;
  const key=data?entry.experienceKey:null;
  if(key===personalMusicKey)return;
  stopPersonalMusic();personalMusicKey=key;
  const button=$('#epubReader [data-chapter-music]');
  if(!button)return;
  button.hidden=!data;
  button.textContent=data?'♫ '+(data.label||'Chapter soundtrack'):'';
  button.onclick=async()=>{
    if(!data)return;
    const panel=$('#epubReader [data-chapter-music-panel]');
    if(!panel.hidden){stopPersonalMusic();personalMusicKey=key;return;}
    const epoch=++personalMusicEpoch;
    const book=activeBook;
    let library;
    try{library=window.parent.lhsMusicForBooks;}catch{}
    panel.hidden=false;
    const status=panel.querySelector('[role=status]');
    status.textContent='Loading soundtrack…';
    try{
      if(!library)throw Error('Open Living Book from LHS to play linked music.');
      const ses=await privateSession(false);
      if(ses.accountId!==book.accountId)throw Error('Your Google Drive account changed.');
      const item=await library.resolve(data.albumId,data.trackId,ses.token);
      if(epoch!==personalMusicEpoch||book!==activeBook)return;
      if(item.audioId){
        const abort=new AbortController();personalMusicAbort=abort;
        const res=await fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(item.audioId)+'?alt=media&supportsAllDrives=true',{
          headers:{Authorization:'Bearer '+ses.token},signal:abort.signal,cache:'no-store'});
        const blob=await readChapterMp3(res);
        if(epoch!==personalMusicEpoch||book!==activeBook)return;
        personalMusicUrl=URL.createObjectURL(blob);
        const audio=panel.querySelector('audio');
        audio.src=personalMusicUrl;audio.hidden=false;
        // A chapter change never autoplays. The play button remains usable if
        // the browser does not retain user activation after an async fetch.
        status.textContent='Press ▶ to listen.';
        audio.play().then(()=>{if(epoch===personalMusicEpoch)status.textContent='';}).catch(()=>{});
      }else{
        const frame=panel.querySelector('iframe');
        frame.src='https://suno.com/embed/'+encodeURIComponent(item.embedId);
        frame.hidden=false;status.textContent='Press ▶ in the Suno player.';
      }
    }catch(error){if(epoch===personalMusicEpoch)status.textContent=error.message||'Soundtrack unavailable.';}
  };
}
function syncVodMusicForChapter(chapter,entry) {
  if(activeBook.personal){
    renderVodVisualAmbience(entry?.experienceKey??0);
    setPersonalMusic(entry);
    return;
  }
  const nextChapter = Number.isInteger(chapter) || chapter === 'casts' || chapter === 'epilogue' ? chapter : 0;
  const custom=personalExperience(entry?.experienceKey);
  renderVodVisualAmbience(custom?.effect?entry.experienceKey:nextChapter);
  setPersonalMusic(entry);
  const musicControls=$('#epubReader .epub-music-controls');
  if(musicControls)musicControls.hidden=isPrivateSeasonBook(activeBook)||Boolean(custom?.music||custom?.mute);
  if(custom?.music||custom?.mute){
    vodMusicTracks=[];vodMusicChapter=nextChapter;vodMusicTrackIndex=0;
    if($('#epubReader [data-vod-suno-embed]')?.getAttribute('data-vod-track-id'))stopVodSunoPlayer();
    return;
  }
  const keys = VOD_CHAPTER_MUSIC[activeBook.id]?.[nextChapter] || [];
  if (nextChapter === vodMusicChapter && keys.length === vodMusicTracks.length && keys.every((key,index) => VOD_MUSIC_TRACKS[key]?.id === vodMusicTracks[index]?.id)) {
    renderVodMusicBar();
    return;
  }
  stopVodSunoPlayer();
  vodMusicChapter = nextChapter;
  const reached = (() => { try { return Number(localStorage.getItem('lhs.vod.music.chapterProgress.v1')) || 0; } catch { return 0; } })();
  vodMusicTracks = keys.map(key => VOD_MUSIC_TRACKS[key]).filter(track => track && reached >= track.unlock);
  vodMusicTrackIndex = 0;
  renderVodMusicBar();
  if (vodMusicTracks.length) loadVodSunoTrack({ autoplay: true, reveal: false });
}
function changeVodMusicTrack(delta) {
  const nextIndex = vodMusicTrackIndex + delta;
  if (nextIndex < 0 || nextIndex >= vodMusicTracks.length) return;
  const keepOpen = !$('#epubReader [data-vod-suno-panel]')?.hidden;
  vodMusicTrackIndex = nextIndex;
  renderVodMusicBar();
  loadVodSunoTrack({ autoplay: true, reveal: keepOpen });
}
function loadVodSunoTrack({ autoplay = false, reveal = true } = {}) {
  const track = vodMusicTracks[vodMusicTrackIndex];
  if (!track) return;
  const panel = $('#epubReader [data-vod-suno-panel]');
  const frame = $('#epubReader [data-vod-suno-embed]');
  const status = $('#epubReader [data-vod-suno-status]');
  const title = $('#epubReader [data-vod-suno-title]');
  if (!panel || !frame || !status || !title) return;
  panel.hidden = !reveal;
  title.textContent = track.title;
  const currentTrackId = frame.getAttribute('data-vod-track-id');
  if (currentTrackId === track.embedId && frame.src && frame.src !== 'about:blank') {
    if (reveal) status.textContent = 'Player Suno siap. Jika belum mulai, tekan tombol ▶ pada player.';
    renderVodMusicBar();
    return;
  }
  const epoch = ++vodMusicLoadEpoch;
  vodMusicLoadingTrack = track.embedId;
  status.textContent = autoplay
    ? 'Memuat track dan mencoba autoplay. Jika belum terdengar, buka player lalu tekan ▶.'
    : 'Memuat player Suno…';
  frame.onload = () => {
    if (epoch !== vodMusicLoadEpoch || track !== vodMusicTracks[vodMusicTrackIndex]) return;
    vodMusicLoadingTrack = null;
    status.textContent = autoplay
      ? 'Autoplay dicoba. Jika audio belum mulai, tekan tombol ▶ pada player Suno.'
      : 'Player Suno siap. Tekan tombol ▶ pada player untuk mulai.';
    renderVodMusicBar();
  };
  frame.setAttribute('data-vod-track-id', track.embedId);
  frame.src = 'https://suno.com/embed/' + encodeURIComponent(track.embedId) + (autoplay ? '?autoplay=1' : '');
  renderVodMusicBar();
}
async function toggleVodSunoPlayer() {
  const panel = $('#epubReader [data-vod-suno-panel]');
  if (!panel) return;
  if (!panel.hidden) { minimizeVodSunoPlayer(); return; }
  loadVodSunoTrack({ reveal: true });
}

// Stable section anchors supplement the existing chapter and pixel position.
// Migrate only between versions of the same private book and Drive account.
// Keep the original keys intact so an earlier edition can still be opened.
function normalizeLegacyPosition(state, doc) {
  if (!state || !doc) return state;
  const anchor = state.anchor;
  const resolved = anchor && !doc.getElementById(anchor.id)
    ? resolveLegacyAnchor(anchor.id, anchor.textOffset, anchor.fraction, doc, epubToc)
    : !doc.getElementById(state.id)
      ? resolveLegacyAnchor(state.id, undefined, undefined, doc, epubToc) : null;
  return resolved ? {...state, ...resolved} : state;
}

function migrateSeason2ReadingState() {
  if (activeBook?.id !== season2Book.id || !epubFrame?.contentDocument) return;
  let current;
  try { current = JSON.parse(activeBook.cacheKey); } catch { return; }
  if (!Array.isArray(current) || current.length !== 3 || !current[0] || !current[1] || !current[2]) return;
  const doc = epubFrame.contentDocument;
  const candidates = [], versions = new Map();
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      const prefix = key?.startsWith('lhs.epub.season2.position.') ? 'lhs.epub.season2.position.' :
        key?.startsWith('lhs.epub.season2.bookmarks.') ? 'lhs.epub.season2.bookmarks.' : null;
      if (!prefix) continue;
      let version;
      try { version = JSON.parse(key.slice(prefix.length)); } catch { continue; }
      if (!Array.isArray(version) || version.length !== 3 || version[0] !== current[0] ||
          version[1] !== current[1] || version[2] === current[2]) continue;
      versions.set(JSON.stringify(version), version);
      if (prefix !== 'lhs.epub.season2.position.') continue;
      const state = normalizeLegacyPosition(readReadingState(key, null), doc);
      if (state?.id && doc.getElementById(state.id)) candidates.push({key, version, state, order:i});
    }
    candidates.sort((a,b) => (b.state.savedAt || 0) - (a.state.savedAt || 0) || b.order-a.order);
    if (!readReadingState(positionKey(), null) && candidates.length) {
      writeReadingState(positionKey(), candidates[0].state);
    }
    const bookmarkKey = privateReadingKey('bookmarks');
    const bookmarks = readReadingState(bookmarkKey, []);
    const merged = new Set(Array.isArray(bookmarks) ? bookmarks : []);
    for (const version of versions.values()) {
      const key = 'lhs.epub.season2.bookmarks.' + JSON.stringify(version);
      const previous = readReadingState(key, []);
      if (Array.isArray(previous)) for (const id of previous) {
        if (typeof id !== 'string') continue;
        const mapped = doc.getElementById(id) ? id : resolveLegacyBookmark(id, doc, epubToc);
        if (mapped) merged.add(mapped);
      }
    }
    if (merged.size) writeReadingState(bookmarkKey, Array.from(merged));
  } catch {}
}

const positionNodeCache = new WeakMap();
function captureEpubPosition(id, top) {
  const state = { id, top };
  if (isPrivateSeasonBook(activeBook)||activeBook.verifiedRelease) state.savedAt = Date.now();
  if (!isPrivateSeasonBook(activeBook)&&!activeBook.verifiedRelease) return state;
  const doc = epubFrame?.contentDocument, win = epubFrame?.contentWindow;
  if (!doc || !win) return state;
  const selector = activeBook.verifiedRelease?'.vod-group[data-source-id][id]':'section[data-kind][id]';
  let cached = positionNodeCache.get(doc);
  if (!cached || cached.selector !== selector) {
    cached = { selector, nodes: Array.from(doc.querySelectorAll(selector)) };
    positionNodeCache.set(doc, cached);
  }
  const nodes = cached.nodes;
  if (!nodes.length) return state;
  // Reading groups are emitted in document flow order. Search their geometry
  // rather than measuring every group on every scroll event.
  let low = 0, high = nodes.length - 1, node = null;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const candidate = nodes[mid];
    if (candidate.getBoundingClientRect().top <= 4) { node = candidate; low = mid + 1; }
    else high = mid - 1;
  }
  if (!node) return state;
  const rect = node.getBoundingClientRect();
  if (rect.height > 0) state.anchor = { id: node.id, fraction: Math.max(0, Math.min(1, (4 - rect.top) / rect.height)) };
  return state;
}
function restoreEpubAnchor(saved, target) {
  const doc = epubFrame?.contentDocument, win = epubFrame?.contentWindow;
  if (!doc || !win || !saved?.anchor || (!Number.isFinite(saved.anchor.fraction) && !Number.isInteger(saved.anchor.textOffset))) return false;
  const node = doc.getElementById(saved.anchor.id), startNode = doc.getElementById(target);
  if (!node?.matches(activeBook.verifiedRelease?'.vod-group[data-source-id][id]':'section[data-kind][id]') || !startNode) return false;
  const index = epubToc.findIndex(item => item.id === target);
  const endNode = doc.getElementById(epubToc[index + 1]?.id || '');
  const rect = node.getBoundingClientRect();
  const absolute = rect.top + win.scrollY;
  const start = startNode.getBoundingClientRect().top + win.scrollY;
  const end = endNode ? endNode.getBoundingClientRect().top + win.scrollY : Infinity;
  if (absolute < start - 4 || absolute >= end || rect.height <= 0) return false;
  if (Number.isInteger(saved.anchor.textOffset) && saved.anchor.language) {
    const paragraph = node.querySelector('[data-lang="' + saved.anchor.language + '"]');
    if (paragraph) {
      const utf16 = Array.from(paragraph.textContent || '').slice(0, saved.anchor.textOffset).join('').length;
      const walker = doc.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
      let textNode, remaining = utf16;
      while ((textNode = walker.nextNode())) {
        if (remaining < textNode.length) {
          const range = doc.createRange();
          range.setStart(textNode, remaining);
          range.setEnd(textNode, Math.min(textNode.length, remaining + 1));
          const point = range.getBoundingClientRect();
          if (point.height > 0) {
            win.scrollTo({top:Math.max(0, point.top + win.scrollY - 4), behavior:'instant'});
            return true;
          }
          break;
        }
        remaining -= textNode.length;
      }
    }
  }
  win.scrollTo({top: Math.max(0, absolute + Math.max(0, Math.min(1, saved.anchor.fraction || 0)) * rect.height - 4), behavior:'instant'});
  return true;
}

function navigateEpub(target, { persist = true } = {}) {
  cancelEpubScroll();
  fontViewportReflow = null;
  if (!epubFrame?.contentDocument || !epubFrame.contentWindow) return;
  const doc = epubFrame.contentDocument;
  const requested = typeof target === 'string' ? target : '';
  const entry = epubToc.find(item => item.id === requested || item.href === requested);
  let id = entry?.id || requested.split('#').pop() || requested;
  try { id = decodeURIComponent(id); } catch {}
  let node = id ? doc.getElementById(id) : null;
  if (!node && id.includes('--')) {
    const originalId = id.slice(id.indexOf('--') + 2);
    node = Array.from(doc.querySelectorAll('[id]')).find(candidate =>
      candidate.id === originalId || candidate.id.endsWith('--' + originalId)
    ) || null;
  }
  if (!node && !requested) node = doc.getElementById('title-page');
  if (!node) {
    console.warn('EPUB TOC target was not found:', requested);
    setStatus('Bagian yang dipilih tidak ditemukan di EPUB. Posisi buku tidak diubah.');
    return;
  }
  const win = epubFrame.contentWindow;
  const top = Math.max(0, node.getBoundingClientRect().top + win.scrollY);
  win.scrollTo({ top, behavior: 'instant' });
  const index = epubToc.findIndex(item => item.id === node.id);
  if (index >= 0) { epubTocIndex = index; const chapter = parseVodChapterLabel(epubToc[index]?.label); if (!activeBook.personal && !isPrivateSeasonBook(activeBook)) recordVodChapterProgress(chapter); syncVodMusicForChapter(chapter, epubToc[index]); }
  const toc = $('#epubReader [data-epub-toc]');
  if (toc && epubToc[epubTocIndex]) toc.value = epubToc[epubTocIndex].id;
  $('#epubReader [data-epub-location]').textContent = (epubTocIndex + 1) + ' / ' + Math.max(1, epubToc.length);
  syncSeason2Bookmarks();
  if (persist) writeReadingState(positionKey(), captureEpubPosition(epubToc[epubTocIndex]?.id || node.id, top));
}

function navigateEpubStep(delta) {
  if (!epubToc.length) {
    const win = epubFrame?.contentWindow;
    if (win) win.scrollBy({ top: delta * Math.max(300, win.innerHeight * 0.8), behavior: 'smooth' });
    return;
  }
  epubTocIndex = Math.max(0, Math.min(epubToc.length - 1, epubTocIndex + delta));
  navigateEpub(epubToc[epubTocIndex].id);
}

// srcdoc's load event can wait for image resources. The parsed document is
// sufficient to bind navigation; keep images lazy and do not block on them.
function mountEpubFrame(frame, html, isCurrent) {
  const previous = frame.contentDocument;
  return new Promise((resolve, reject) => {
    let poll, timeout;
    function finish(error) {
      clearInterval(poll); clearTimeout(timeout);
      frame.removeEventListener('load', check);
      if (error) reject(error); else resolve();
    }
    function check() {
      if (!isCurrent()) { finish(new Error('EPUB_OPEN_CANCELLED')); return; }
      const doc = frame.contentDocument;
      if (doc && doc !== previous && doc.readyState !== 'loading' && doc.getElementById('epub-scroll-surface')) finish();
    }
    frame.addEventListener('load', check);
    poll = setInterval(check, 50);
    timeout = setTimeout(() => finish(new Error('The EPUB content took too long to appear. Tap Try again to reload it.')), 60000);
    frame.srcdoc = html;
    check();
  });
}

async function openReader(book = EPUB_BOOKS.act1, {shelfLocale=null} = {}) {
  if (isLoading) return;
  const generation = ++openGeneration;
  activeBook = book;
  isLoading = true;
  showOnlyEpub();
  const view = createReader();
  const restoreLegacyButton=view.querySelector('[data-epub-restore-legacy]');
  restoreLegacyButton.hidden=true; restoreLegacyButton.onclick=null;
  const loadingToc=view.querySelector('[data-epub-toc]');
  loadingToc.replaceChildren(new Option('Loading chapters…',''));
  loadingToc.disabled=true;
  stopPersonalMusic();
  view.querySelector('[data-chapter-music]').hidden=true;
  const restricted = book.personal || isPrivateSeasonBook(book);
  view.toggleAttribute('data-private-edition', restricted);
  view.querySelector('.epub-music-controls').hidden = restricted;
  view.querySelector('[data-epub-frame]').title = book.personal ? 'EPUB book pages' : 'Voice of Dawn book pages';
  syncSeason2Bookmarks();
  const privatePdf = isPrivateSeasonBook(book)
    ? document.querySelector('#epubBookCard-' + CSS.escape(book.id) + '-wrap .epub-offline-link') : null;
  if (privatePdf) { privatePdf.hidden = true; privatePdf.removeAttribute('href'); }
  const cardStatus = book.personal ? $('[data-mb-state]') : $('#' + 'epubBookCard-' + activeBook.id + '-status');
  cardStatus.textContent = 'Loading EPUB…';
  setStatus('Checking for a saved EPUB on this device…');
  const updateDownloadStatus = progress => {
    if (progress.phase === 'device') { setStatus('Opening the saved EPUB from this device…'); return; }
    const connecting = progress.detail === 'Connecting to Google Drive…';
    setStatus(connecting ? 'Connecting to Google Drive…' : 'Downloading ' + activeBook.title + ' EPUB…', {
      progress: { percent: progress.percent, detail: progress.detail }
    });
  };
  try {
    let privateDownloadAccount;
    if (isPrivateSeasonBook(book)) {
      setStatus('Checking the private Season II registry and Drive access…');
      const resolved = await resolvePrivateBookState(book);
      if (view.hidden || generation !== openGeneration) return;
      activeBook = accountBook(resolved.book,resolved.session.accountId);
      privateDownloadAccount = resolved.session.accountId;
      const link = document.querySelector('#epubBookCard-' + CSS.escape(book.id) + '-wrap .epub-offline-link');
      if (link && activeBook.pdfFileId) {
        link.href = 'https://drive.google.com/file/d/' + encodeURIComponent(activeBook.pdfFileId) + '/view';
        link.hidden = false;
      }
    }
    if(book.verifiedRelease){
      const session=await privateSession();
      if(!session.accountId)throw new Error('Drive account could not be verified.');
      const resolved=await resolveSeason1Registry({book,session});
      if(view.hidden || generation !== openGeneration)return;
      activeBook={...accountBook(book,session.accountId),...resolved};
      privateDownloadAccount=session.accountId;
    }
    if(!book.verifiedRelease&&!book.personal&&!isPrivateSeasonBook(book)&&profileAccount){
      try {
        const session=await privateSession(false);
        if (generation !== openGeneration) return;
        activeBook=accountBook(book,session.accountId);
      } catch { /* Official book stays available. */ }
    }
    if (generation !== openGeneration) return;
    const downloadBook = Object.freeze({...activeBook});
    const [loaded] = await Promise.all([
      loadEpubBytes(downloadBook, progress => { if (generation === openGeneration) updateDownloadStatus(progress); }, privateDownloadAccount,
        ()=>generation === openGeneration && !view.hidden),
      loadEpubScript()
    ]);
    if (book.personal) guardEpubZip(loaded.bytes);
    // JSZip checks typed-array instances in the reader's realm. A local view
    // over the shell's buffer avoids a second full EPUB allocation.
    if (!(loaded.bytes instanceof ArrayBuffer))
      loaded.bytes = new Uint8Array(loaded.bytes);
    if (view.hidden || generation !== openGeneration) { loaded.release?.(); return; }
    setStatus(loaded.source === 'device' ? 'Preparing the saved EPUB…' : 'Download complete. Preparing the book…', {
      progress: { percent: null, detail: 'Extracting the table of contents and chapters…' }
    });
    let rendered;
    try {
    rendered = await loadEpubHtml(loaded.bytes, progress => {
      if (generation === openGeneration) setStatus('Preparing ' + activeBook.title + '…', {
        progress: { percent: progress.percent, detail: progress.detail }
      });
    }, { privateEdition: restricted || Boolean(activeBook.verifiedRelease), personal: Boolean(book.personal), mappedEdition:Boolean(activeBook.experience?.length) });
    if (loaded.confirm && generation === openGeneration) {
      try {
        await loaded.confirm();
      } catch (error) {
        for (const url of rendered.objectUrls) URL.revokeObjectURL(url);
        throw error;
      }
    }
    } finally { loaded.release?.(); }
    if (view.hidden || generation !== openGeneration) {
      for (const url of rendered.objectUrls) URL.revokeObjectURL(url);
      return;
    }
    for (const url of epubObjectUrls) URL.revokeObjectURL(url);
    epubObjectUrls = rendered.objectUrls;
    epubToc = rendered.toc;
    epubTocIndex = 0;
    epubFrame = view.querySelector('[data-epub-frame]');
    view.setAttribute('aria-label', 'Reading ' + readerAccessibleTitle(activeBook, rendered.title));
    const toc = view.querySelector('[data-epub-toc]');
    toc.replaceChildren();
    for (const item of epubToc) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.label;
      toc.append(option);
    }
    if (!epubToc.length) toc.add(new Option('Contents', ''));
    setStatus('Preparing ' + activeBook.title + '…', {progress:{percent:null,detail:'Rendering the book layout…'}});
    await mountEpubFrame(epubFrame, rendered.html, () => generation === openGeneration && !view.hidden);
    toc.disabled = !epubToc.length;
    const textLength = (epubFrame.contentDocument?.body?.textContent || '').trim().length;
    if (!textLength) throw new Error('The EPUB loaded, but its text did not render. Please tap Try again.');
    const themeButton=view.querySelector('[data-epub-theme-toggle]');
    themeButton.hidden=!restricted;
    if(restricted) {
      const doc=epubFrame.contentDocument;
      let theme='light'; try {theme=localStorage.getItem('lhs.epub.privateTheme')==='dark'?'dark':'light';} catch {}
      doc.documentElement.dataset.readingTheme=theme;
      const css=doc.createElement('style');
      css.textContent='html[data-reading-theme="dark"],html[data-reading-theme="dark"] body{background:#202321!important;color:#eee5d4!important}html[data-reading-theme="dark"] p,html[data-reading-theme="dark"] h1,html[data-reading-theme="dark"] h2,html[data-reading-theme="dark"] h3,html[data-reading-theme="dark"] li,html[data-reading-theme="dark"] a{color:#eee5d4!important}';
      doc.head.append(css);
      themeButton.setAttribute('aria-pressed',String(theme==='dark'));
    }
    unbindR6Language();
    // Opt-in only for the authenticated, verified Season I candidate. Reuse its existing identity namespace.
    const modeKey=activeBook.verifiedRelease && activeBook.multilingual && activeBook.accountId ? privateReadingKey('reading-mode') : null;
    const modeOptions=modeKey ? {shelfLocale,defaultLocale:'id',readMode:()=>readReadingState(modeKey,null),writeMode:mode=>writeReadingState(modeKey,mode)} : {};
    unbindR6Language = (activeBook.id===season2Book.id || activeBook.multilingual) ? bindR6Language(epubFrame.contentDocument, $('#languageSelect'),modeOptions) : () => {};
    if(activeBook.multilingual){
      const selector=$('#languageSelect'), unbind=unbindR6Language;
      const syncToc=()=>{
        const locale=selector.value==='zh-Hant'?'zh':selector.value;
        const doc=epubFrame.contentDocument;
        const heading=doc.querySelector('#epub-contents h1');
        const titles={en:'Table of Contents',id:'Daftar Isi',zh:'目錄'};
        if(heading)heading.textContent=titles[locale]||titles.id;
        for(const item of epubToc){
          const label=item.id==='epub-contents'?(titles[locale]||titles.id):(item.labels?.[locale]||item.label);
          const option=[...toc.options].find(x=>x.value===item.id);
          const link=[...doc.querySelectorAll('#epub-contents a')].find(x=>x.getAttribute('href')==='#'+item.id);
          if(option)option.textContent=label;
          if(link)link.textContent=label;
        }
      };
      selector.addEventListener('change',syncToc);syncToc();
      unbindR6Language=()=>{unbind();selector.removeEventListener('change',syncToc)};
    }

    if(activeBook.multilingual) epubFrame.contentDocument.addEventListener('keydown', e=>{if(e.key==='Escape' && e.target?.matches?.('.act2-vocab')){e.preventDefault();e.stopPropagation();e.target.blur();}});

    applyEpubFontSize();
    epubFrame.contentDocument.addEventListener('click', event => {
      const anchor = event.target?.closest?.('a[href^="#"]');
      if (!anchor) return;
      const rawId = anchor.getAttribute('href')?.slice(1) || '';
      let id = rawId;
      try { id = decodeURIComponent(id); } catch {}
      const entry = epubToc.find(item => item.id === id);
      if (!entry) return;
      event.preventDefault();
      navigateEpub(entry.id);
    });
    migrateSeason2ReadingState();
    if(activeBook.multilingual&&!activeBook.verifiedRelease)migrateAct2MultilingualState(localStorage,activeBook.cacheKey,epubToc.map(t=>t.id));
    const position = positionKey();
    const originalSaved = readReadingState(position, null);
    const saved = activeBook.id===season2Book.id ? normalizeLegacyPosition(originalSaved, epubFrame.contentDocument) : originalSaved;
    if (saved !== originalSaved) writeReadingState(position, saved);
    const openedFrame = epubFrame;
    let positionSuspended = !readerSurfaceVisible(view), restoreScheduled = false;
    function restorePosition(state) {
      if (openedFrame !== epubFrame || !readerSurfaceVisible(view)) return;
      const target = state?.id && epubFrame.contentDocument.getElementById(state.id) ? state.id : 'epub-contents';
      navigateEpub(target, {persist:false});
      if (target === state?.id && !restoreEpubAnchor(state, target) && state?.top > 0) {
        const win = epubFrame.contentWindow, doc = epubFrame.contentDocument;
        const entryIndex = epubToc.findIndex(item => item.id === target);
        const nextNode = doc.getElementById(epubToc[entryIndex + 1]?.id || '');
        const start = doc.getElementById(target).getBoundingClientRect().top + win.scrollY;
        const end = nextNode ? nextNode.getBoundingClientRect().top + win.scrollY : Infinity;
        if (state.top >= start - 4 && state.top < end) win.scrollTo({top:state.top, behavior:'instant'});
      }
      if (!state?.id || !epubFrame.contentDocument.getElementById(state.id)) {
        writeReadingState(position, captureEpubPosition(target, epubFrame.contentWindow.scrollY));
      }
    }
    function onVisibilityChange() {
      if (openedFrame !== epubFrame) return;
      if (!readerSurfaceVisible(view)) {
        positionSuspended = true;
        cancelEpubScroll();
        if (autoScrollFrame !== null) stopAutoScroll();
        return;
      }
      if (!positionSuspended || restoreScheduled) return;
      restoreScheduled = true;
      requestAnimationFrame(() => {
        restoreScheduled = false;
        if (openedFrame !== epubFrame || !readerSurfaceVisible(view)) return;
        restorePosition(readReadingState(position, null));
        positionSuspended = false;
        updateVodChapterProgressFromScroll();
      });
    }
    let shellDocument = null;
    try { if (window.parent !== window && window.parent.location.origin === location.origin) shellDocument = window.parent.document; } catch {}
    const onPageHide = () => flushEpubScroll();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    shellDocument?.addEventListener('lhs:tab-change', onVisibilityChange);
    stopPositionVisibilityTracking();
    stopPositionVisibilityTracking = () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      shellDocument?.removeEventListener('lhs:tab-change', onVisibilityChange);
      cancelEpubScroll();
    };
    if (!positionSuspended) restorePosition(saved);
    // Previous S1 positions used a device-wide unscoped key. Do not copy it to
    // the signed-in account automatically: another person may share this device.
    // Old absolute pixels are invalid in multilingual layout; restore the
    // corresponding stable chapter only after an explicit click, retaining the legacy key.
    if(activeBook.verifiedRelease && activeBook.accountId && ['act1','act2'].includes(activeBook.id)){
      const legacy=readReadingState('lhs.epub.position.'+activeBook.bookKey+'.html-v2',null);
      const claimedKey=privateReadingKey('legacy-position-claimed');
      const match=legacy?.id && epubToc.some(x=>x.id===legacy.id) && legacy.id!=='epub-contents';
      if(match && !readReadingState(claimedKey,false)){
        const currentBook=activeBook, legacyId=legacy.id;
        restoreLegacyButton.hidden=false;
        restoreLegacyButton.onclick=()=>{
          if(activeBook!==currentBook || !epubFrame?.contentDocument?.getElementById(legacyId))return;
          navigateEpub(legacyId);
          if(writeReadingState(claimedKey,true))restoreLegacyButton.hidden=true;
        };
      }
    }
    const openedDocument = openedFrame.contentDocument;
    // An explicit reader interaction takes precedence over a pending reflow.
    const cancelFontReflow = () => { if (fontViewportReflow?.doc === openedDocument) fontViewportReflow = null; };
    for (const type of ['wheel','touchstart','pointerdown','keydown'])
      openedDocument.addEventListener(type, cancelFontReflow, {passive:true});
    let scrollTimer = null, scrollDirty = false;
    cancelEpubScroll = () => { clearTimeout(scrollTimer); scrollTimer = null; scrollDirty = false; };
    flushEpubScroll = () => {
      clearTimeout(scrollTimer); scrollTimer = null;
      if (!scrollDirty) return;
      scrollDirty = false;
      if (openedFrame !== epubFrame || openedFrame.contentDocument !== openedDocument || fontViewportReflow?.doc === openedDocument || positionSuspended || !readerSurfaceVisible(view)) return;
      updateVodChapterProgressFromScroll();
      writeReadingState(position, captureEpubPosition(epubToc[epubTocIndex]?.id || 'epub-contents', openedFrame.contentWindow.scrollY));
    };
    openedFrame.contentWindow.addEventListener('scroll', () => {
      if (openedFrame !== epubFrame || fontViewportReflow?.doc === openedDocument || positionSuspended || document.hidden) return;
      scrollDirty = true;
      // Bound geometry and storage work while keeping the latest position on pause.
      if (scrollTimer === null) scrollTimer = setTimeout(flushEpubScroll, 180);
    }, { passive: true });
    if (!positionSuspended) updateVodChapterProgressFromScroll();
    clearStatus();
    cardStatus.textContent = loaded.source === 'device' ? (isPrivateSeasonBook(activeBook)
      ? 'Opened from this device after checking Google Drive access.' : 'Opened from this device. Available offline.') : loaded.source === 'downloaded' ? 'Saved on this device for your next visit.' : 'Opened online. Local saving is unavailable on this device.';
    const resume = document.querySelector('#epubBookCard-' + activeBook.id + ' .resume-line');
    if (resume) resume.innerHTML = 'Open book <span aria-hidden="true">↗</span>';
    view.focus?.();
  } catch (error) {
    if (generation !== openGeneration) return;
    stopPositionVisibilityTracking(); stopPositionVisibilityTracking = () => {};
    unbindR6Language(); unbindR6Language = () => {};
    if (privatePdf) { privatePdf.hidden = true; privatePdf.removeAttribute('href'); }
    for (const url of epubObjectUrls) URL.revokeObjectURL(url);
    epubObjectUrls = [];
    if (epubFrame) epubFrame.srcdoc = '';
    epubFrame = null;
    if (!view.hidden && isPrivateSeasonBook(book) && error.code === 'REGISTRY_LINK_REQUIRED') {
      showRegistryRecovery(book, view, error.message);
    } else if (!view.hidden) setStatus(error.message || 'The EPUB could not be opened.', {
      retry: error.code === 'AUTH_REQUIRED' ? 'Reconnect Google Drive' : 'Try again',
      onRetry: async () => {
        if (error.code === 'AUTH_REQUIRED') {
          try { await auth.connect({ force: true }); } catch (authError) { setStatus(authError.message); return; }
        }
        isLoading = false;
        openReader(book,{shelfLocale});
      }
    });
    cardStatus.textContent = 'Unable to open. Tap to retry.';
  } finally { if (generation === openGeneration) isLoading = false; }
}

window.addEventListener('pagehide',stopPersonalMusic);
window.addEventListener('message',event=>{
  if(event.source===window.parent&&event.origin===window.location.origin&&event.data?.type==='lhs-book-tab-hidden'){
    const key=personalMusicKey;
    stopPersonalMusic();personalMusicKey=key;
  }
});

// LHS already signals a Drive disconnect to the embedded reader.
window.addEventListener('message', event => {
  if (event.source !== window.parent || event.origin !== window.location.origin ||
      event.data?.type !== 'lhs-drive-disconnected') return;
  auth.clear();
  const link = document.querySelector('#epubBookCard-' + CSS.escape(season2Book.id) + '-wrap .epub-offline-link');
  if (link) { link.hidden = true; link.removeAttribute('href'); }
  if ((activeBook.personal || activeBook.profileApplied || activeBook.verifiedRelease || isPrivateSeasonBook(activeBook)) && !$('#epubReader')?.hidden) closeReader();
  document.querySelectorAll('.epub-offline-link').forEach(link=>{link.hidden=true;link.removeAttribute('href');});
  myBooks.reset();
});

const personalStore = createMyBooksStore();
let personalFocus = null;
addShelfCard();
const myBooks = mountMyBooks({
  shelf:$('.shelf'), getSession:privateSession, store:personalStore, onProfiles:showBookProfiles,
  openBook:(book,button)=>{personalFocus=button;openReader(book);}
});
mountShelfControls();
const shelfSpines=mountShelfSpines();
$('#lhsWebsiteHome').addEventListener('click',event=>{
  if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  try{
    if(window.parent!==window&&window.parent.location.origin===window.location.origin&&typeof window.parent.showTab==='function'){
      event.preventDefault();
      window.parent.showTab('hub');
      window.parent.document.querySelector('#studioTabs [data-tab="hub"]')?.focus();
    }
  }catch{} // Standalone and cross-origin embedding follow the normal link.
});
myBooks.refresh();
try { if (window.parent!==window) {
  for (const name of ['lhs-drive-connected','lhs-my-books-updated']) window.parent.addEventListener(name,()=>myBooks.refresh());
} } catch {}
window.addEventListener('pageshow',()=>myBooks.refresh());
window.addEventListener('pagehide',()=>shelfSpines.clear());
window.addEventListener('pageshow',event=>{if(event.persisted)shelfSpines.refresh();});
