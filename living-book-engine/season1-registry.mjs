// Only metadata already approved for publication belongs in the public shell.
// Drive file IDs and permissions are resolved from a private Drive registry.
export const S1_RELEASES = Object.freeze({
  act1:Object.freeze({name:'LHS-VoiceOfDawn-S01-ActI-Multilingual-Release-v0.4.json', commitment:'47d147beff99e2857397469367981819bae9808f93dc791e642bf32cec8e76ae'}),
  act2:Object.freeze({name:'LHS-VoiceOfDawn-S01-ActII-Multilingual-Release-v0.4.json', commitment:'29d2a55b3c6b046d0730c7a572313995ce6ea01c536bf76eac1975947e2e7dcf'})
});
const DRIVE='https://www.googleapis.com/drive/v3/files';
const validId=id=>typeof id==='string' && /^[A-Za-z0-9_-]{10,180}$/.test(id);
async function releaseCommitment(identifier,sha256) {
  const bytes=new TextEncoder().encode(JSON.stringify([identifier,sha256]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export function createSeason1RegistryResolver(releases=S1_RELEASES) {
return async function resolveSeason1Registry({book, session, fetchImpl=fetch}) {
  const expected=Object.hasOwn(releases,book?.id)?releases[book.id]:null;
  if (!expected || !book.verifiedRelease) throw new Error('Unknown Season I release');
  if (!session?.token || !session?.accountId) throw Object.assign(new Error('Drive authorization required'),{code:'AUTH_REQUIRED'});
  async function read(url) {
    const r=await fetchImpl(url,{headers:{Authorization:'Bearer '+session.token},cache:'no-store',redirect:'error'});
    if (r.status===401) throw Object.assign(new Error('Drive authorization expired'),{code:'AUTH_REQUIRED'});
    if(!r.ok) throw new Error('Season I release access denied or unavailable ('+r.status+')');
    return r.json();
  }
  const q=new URLSearchParams({q:"name = '"+expected.name+"' and mimeType = 'application/json' and trashed = false",fields:'nextPageToken,files(id,name,mimeType,trashed)',pageSize:'2',spaces:'drive'});
  const found=await read(DRIVE+'?'+q);
  if(found.nextPageToken || found.files?.length!==1) throw new Error('Season I release registry unavailable or ambiguous');
  const f=found.files[0];
  if(!validId(f.id)||f.name!==expected.name||f.mimeType!=='application/json'||f.trashed!==false) throw new Error('Invalid Season I release registry identity');
  const registry=await read(DRIVE+'/'+encodeURIComponent(f.id)+'?alt=media');
  if(registry.schemaVersion!==1 || registry.bookId!==book.id || registry.version!=='0.4' || registry.releaseStatus!=='OWNER_APPROVED' || registry.publication!=='RELEASED' || registry.stagingOnly!==false || typeof registry.epubIdentifier!=='string' || registry.epubIdentifier.length>256 || !/^[a-f0-9]{64}$/.test(registry.sha256||'') || await releaseCommitment(registry.epubIdentifier,registry.sha256)!==expected.commitment || !validId(registry.epubFileId) || !/^[a-f0-9]{32}$/.test(registry.epubMd5||'') || !Array.isArray(registry.supportedLanguages) || registry.supportedLanguages.length!==3 || !['zh-Hant','en','id'].every(l=>registry.supportedLanguages.includes(l))) throw new Error('Invalid or unreleased Season I registry');
  const file=await read(DRIVE+'/'+encodeURIComponent(registry.epubFileId)+'?fields=id,mimeType,md5Checksum,sha256Checksum,trashed');
  if(file.id!==registry.epubFileId || file.mimeType!=='application/epub+zip' || file.trashed!==false || file.md5Checksum!==registry.epubMd5 || file.sha256Checksum!==registry.sha256) throw new Error('Season I EPUB changed or has invalid identity');
  return {fileId:file.id,sha256:registry.sha256,epubIdentifier:registry.epubIdentifier,accountId:session.accountId};
}
}
export const resolveSeason1Registry=createSeason1RegistryResolver();
