// Private Act II editions. Drive ACLs and checksums are checked on every open.
export const act2PrivateBooks = Object.freeze([
  Object.freeze({id:'vod-s02-act2-zh',bookKey:'vod-s02-act2-zh',title:'破曉之聲 II・餘波 — Act II',edition:'ACT II · 繁體中文',language:'zh-Hant',cover:'assets/S2-Act2-ZH-Cover.webp',registryName:'LHS-VoiceOfDawn-S02-ActII-zh-Hant-Final-Registry-v1.json',locale:'zh-Hant'}),
  Object.freeze({id:'vod-s02-act2-id',bookKey:'vod-s02-act2-id',title:'Voice of Dawn II — Aftermath · Act II',edition:'ACT II · BAHASA INDONESIA',language:'id-ID',cover:'assets/S2-Act2-ID-Cover.webp',registryName:'LHS-VoiceOfDawn-S02-ActII-id-Final-Registry-v1.json',locale:'id-ID'})
]);
export const act2MultilingualBook = Object.freeze({...act2PrivateBooks[1], edition:'ACT II · MULTILINGUAL',language:'id',supportedLanguages:Object.freeze(['zh-Hant','en','id']),multilingual:true,registryName:'LHS-VoiceOfDawn-S02-ActII-Multilingual-Final-Registry-v1.json'});
export function isAct2PrivateBook(book) {
  return act2PrivateBooks.some(b=>b.id===book?.id);
}
export function isPrivateSeasonBook(book) {
  return book?.id === 'voices-of-dawn-s02' || act2PrivateBooks.some(b=>b.id===book?.id);
}
export async function lookupPrivateAct2Registry(book, session) {
  if(book?.multilingual) return ''; // Legacy endpoint only knows the historical standalone registries.
  try {
    const response=await fetch('/api/member-session/act2-registry',{
      method:'POST',cache:'no-store',credentials:'omit',redirect:'error',
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},
      body:JSON.stringify({bookId:book.id}),signal:AbortSignal.timeout(6500)
    });
    if (!response.ok) return '';
    const {registryId}=await response.json();
    return /^[A-Za-z0-9_-]{10,128}$/.test(registryId||'') ? registryId : '';
  } catch { return ''; }
}

export async function resolveAct2Registry({book,session,registryId='',fetchImpl=fetch, lookupPrivate}) {
  if (!act2PrivateBooks.some(b=>b.id===book?.id)) throw new Error('Unknown edition');
  const failAuth=()=>Object.assign(new Error('Drive authorization required'),{code:'AUTH_REQUIRED'});
  const needLink=()=>Object.assign(new Error('Private Act II registry not found uniquely'),{code:'REGISTRY_LINK_REQUIRED'});
  if(!session?.token || !session?.accountId) throw failAuth();
  const base='https://www.googleapis.com/drive/v3/files';
  async function read(url) {
    const res=await fetchImpl(url,{headers:{Authorization:'Bearer '+session.token},cache:'no-store'});
    if(res.status===401||res.status===403) throw failAuth();
    if(res.status===404) throw needLink();
    if(!res.ok) throw new Error('Drive request failed ('+res.status+')');
    return res.json();
  }
  if(registryId && !/^[A-Za-z0-9_-]+$/.test(registryId)) throw needLink();
  if(!registryId) {
    const q=new URLSearchParams({q:"name = '"+book.registryName+"' and mimeType = 'application/json' and trashed = false",fields:'nextPageToken,files(id)',pageSize:'2',spaces:'drive'});
    const found=await read(base+'?'+q);
    if(!found.nextPageToken && found.files?.length===1) registryId=found.files[0].id;
    else if (lookupPrivate) registryId=await lookupPrivate(book,session);
    if(!/^[A-Za-z0-9_-]+$/.test(registryId||'')) throw needLink();
  }
  const meta=await read(base+'/'+registryId+'?fields=id,name,mimeType,trashed');
  if(meta.id!==registryId || meta.name!==book.registryName || meta.mimeType!=='application/json' || meta.trashed) throw needLink();
  const reg=await read(base+'/'+registryId+'?alt=media');
  if(book.multilingual && (reg.epubIdentifier!=='urn:vod:s02:act2:multilingual:v1.0' || reg.sha256!=='d5b55c1a29bb1a2d50733b5219ebe49fa8bdc9a0ccb4bb74e5e40407f99475b6' || reg.publication!=='RELEASED' || !Array.isArray(reg.supportedLanguages) || !['id','en','zh-Hant'].every(l=>reg.supportedLanguages.includes(l)) || !Array.isArray(reg.legacyBookIds) || !['vod-s02-act2-id','vod-s02-act2-zh'].every(id=>reg.legacyBookIds.includes(id)))) throw new Error('Invalid Act II multilingual release registry');
  if(reg.releaseStatus!=='OWNER_APPROVED') throw new Error('Act II edition awaits Owner approval');
  if(reg.schemaVersion!==1 || reg.bookId!==book.id || reg.locale!==book.locale || !/^[A-Za-z0-9_-]+$/.test(reg.epubFileId||'') || !/^[a-f0-9]{32}$/.test(reg.epubMd5||'') || !/^[a-f0-9]{64}$/.test(reg.sha256||'')) throw new Error('Invalid Act II registry');
  const epub=await read(base+'/'+reg.epubFileId+'?fields=id,mimeType,md5Checksum,trashed');
  if(epub.id!==reg.epubFileId || epub.mimeType!=='application/epub+zip' || epub.md5Checksum!==reg.epubMd5 || epub.trashed) throw new Error('Act II EPUB changed');
  return {epubFileId:reg.epubFileId,version:reg.epubMd5,sha256:reg.sha256,accountId:session.accountId};
}

export async function verifyAct2Bytes(bytes, expected) {
  if (!/^[a-f0-9]{64}$/.test(expected||'')) throw new Error('Missing Act II checksum');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const actual = Array.from(new Uint8Array(digest), b=>b.toString(16).padStart(2,'0')).join('');
  if (actual!==expected) throw new Error('Act II EPUB checksum mismatch');
}
