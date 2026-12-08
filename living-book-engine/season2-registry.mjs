// Discover the owner's private registry only through the existing authenticated Drive session.
export const REGISTRY_NAME = 'LHS-VoiceOfDawn-S02-ActI-Private-Registry-v1.json';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';

export async function resolveSeason2Registry({ session, registryId = '', fetchImpl = fetch }) {
  if (!session?.token || !session?.accountId) {
    const e = new Error('Connect Google Drive to open Season II.'); e.code = 'AUTH_REQUIRED'; throw e;
  }
  const headers = { Authorization: `Bearer ${session.token}` };
  async function read(url) {
    const response = await fetchImpl(url, { headers, cache: 'no-store' });
    if (response.status === 401 || response.status === 403) {
      const e = new Error('Google Drive authorization is missing or access to the private book was denied.'); e.code = 'AUTH_REQUIRED'; e.status = response.status; throw e;
    }
    if (!response.ok) throw new Error(`Private registry request failed (${response.status}).`);
    return response.json();
  }
  if (registryId) {
    if (!/^[A-Za-z0-9_-]+$/.test(registryId)) throw new Error('The private registry reference is invalid.');
    const meta = await read(`${DRIVE}/${encodeURIComponent(registryId)}?fields=id%2Cname%2CmimeType%2Ctrashed`);
    if (meta.id !== registryId || meta.name !== REGISTRY_NAME || meta.mimeType !== 'application/json' || meta.trashed) throw new Error('The selected file is not the Season II private registry.');
  } else {
    const query = new URLSearchParams({ q: `name = '${REGISTRY_NAME}' and mimeType = 'application/json' and trashed = false`, fields: 'nextPageToken,files(id)', pageSize: '2', spaces: 'drive' });
    const found = await read(`${DRIVE}?${query}`);
    if (found.nextPageToken || !Array.isArray(found.files) || found.files.length !== 1 || !found.files[0].id) {
      throw new Error('The private Season II registry was not found uniquely. Use the registry registration button on the bookshelf.');
    }
    registryId = found.files[0].id;
  }
  const registry = await read(`${DRIVE}/${encodeURIComponent(registryId)}?alt=media`);
  if (registry.schemaVersion !== 1 || registry.bookId !== 'voices-of-dawn-s02' || registry.edition !== 'act1-id-v1' ||
      !/^[A-Za-z0-9_-]+$/.test(registry.epubFileId || '') || !/^[a-f0-9]{32}$/.test(registry.epubMd5 || '') ||
      (registry.pdfFileId && !/^[A-Za-z0-9_-]+$/.test(registry.pdfFileId))) {
    throw new Error('The private Season II registry has an unsupported or invalid format.');
  }
  // Do this even for cached EPUB bytes, so revoked access cannot be bypassed by a stale cache.
  const params = new URLSearchParams({ fields: 'id,mimeType,md5Checksum', supportsAllDrives: 'true' });
  const metadata = await read(`${DRIVE}/${encodeURIComponent(registry.epubFileId)}?${params}`);
  if (metadata.id !== registry.epubFileId || metadata.mimeType !== 'application/epub+zip' || metadata.md5Checksum !== registry.epubMd5) {
    throw new Error('The Season II EPUB no longer matches its registered approved version.');
  }
  const result = { epubFileId: registry.epubFileId, pdfFileId: registry.pdfFileId || '', version: registry.epubMd5, accountId: session.accountId };
  // An absent or invalid optional spine never blocks the approved reading edition.
  if (typeof registry.spineFileId === 'string' && /^[A-Za-z0-9_-]{5,180}$/.test(registry.spineFileId)) result.spineFileId = registry.spineFileId;
  return result;
}
