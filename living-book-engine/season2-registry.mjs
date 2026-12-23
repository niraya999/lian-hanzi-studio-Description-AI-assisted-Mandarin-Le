// Discover the owner's private registry only through the existing authenticated Drive session.
export const REGISTRY_NAME = 'LHS-VoiceOfDawn-S02-ActI-Multilingual-R6-v4.7-Private-Registry-v2.json';
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
function registryLinkRequired(message) {
  const error = new Error(message);
  error.code = 'REGISTRY_LINK_REQUIRED';
  return error;
}

export async function resolveSeason2Registry({ session, registryId = '', fetchImpl = fetch }) {
  if (!session?.token || !session?.accountId) {
    const e = new Error('Connect Google Drive to open Season II.'); e.code = 'AUTH_REQUIRED'; throw e;
  }
  const headers = { Authorization: `Bearer ${session.token}` };
  async function read(url, isRegistryFile = false) {
    const response = await fetchImpl(url, { headers, cache: 'no-store' });
    if (response.status === 401 || response.status === 403) {
      const e = new Error('Google Drive authorization is missing or access to the private book was denied.'); e.code = 'AUTH_REQUIRED'; e.status = response.status; throw e;
    }
    if (isRegistryFile && response.status === 404) throw registryLinkRequired('The saved Drive registry was not found.');
    if (!response.ok) throw new Error(`Private registry request failed (${response.status}).`);
    return response.json();
  }
  if (registryId) {
    if (!/^[A-Za-z0-9_-]+$/.test(registryId)) throw new Error('The private registry reference is invalid.');
    const meta = await read(`${DRIVE}/${encodeURIComponent(registryId)}?fields=id%2Cname%2CmimeType%2Ctrashed`, true);
    if (meta.id !== registryId || meta.name !== REGISTRY_NAME || meta.mimeType !== 'application/json' || meta.trashed) throw registryLinkRequired('The selected file is not the Season II private registry.');
  } else {
    const query = new URLSearchParams({ q: `name = '${REGISTRY_NAME}' and mimeType = 'application/json' and trashed = false`, fields: 'nextPageToken,files(id)', pageSize: '2', spaces: 'drive' });
    const found = await read(`${DRIVE}?${query}`);
    if (found.nextPageToken || !Array.isArray(found.files) || found.files.length !== 1 || !found.files[0].id) {
      throw registryLinkRequired('The private Season II registry was not found uniquely. You can choose the registry from Drive.');
    }
    registryId = found.files[0].id;
  }
  const registry = await read(`${DRIVE}/${encodeURIComponent(registryId)}?alt=media`, true);
  if (registry.schemaVersion !== 1 || registry.bookId !== 'voices-of-dawn-s02' || registry.edition !== 'act1-multilingual-r6-v4.7' || registry.releaseStatus !== 'OWNER_APPROVED' || registry.stagingOnly !== false || registry.epubIdentifier !== 'urn:vod:s02:act1:multilingual:r6-v4.7' || !/^[a-f0-9]{64}$/.test(registry.epubSha256 || '') ||
      !/^[A-Za-z0-9_-]+$/.test(registry.epubFileId || '') || !/^[a-f0-9]{32}$/.test(registry.epubMd5 || '') ||
      (registry.pdfFileId && !/^[A-Za-z0-9_-]+$/.test(registry.pdfFileId))) {
    throw new Error('The private Season II registry has an unsupported or invalid format.');
  }
  // Do this even for cached EPUB bytes, so revoked access cannot be bypassed by a stale cache.
  const params = new URLSearchParams({ fields: 'id,mimeType,md5Checksum,sha256Checksum,trashed', supportsAllDrives: 'true' });
  const metadata = await read(`${DRIVE}/${encodeURIComponent(registry.epubFileId)}?${params}`);
  if (metadata.id !== registry.epubFileId || metadata.mimeType !== 'application/epub+zip' || metadata.trashed || metadata.md5Checksum !== registry.epubMd5 || metadata.sha256Checksum !== registry.epubSha256) {
    throw new Error('The Season II EPUB no longer matches its registered approved version.');
  }
  const result = { epubFileId: registry.epubFileId, pdfFileId: registry.pdfFileId || '', version: registry.epubMd5, sha256: registry.epubSha256, accountId: session.accountId };
  // An absent or invalid optional spine never blocks the approved reading edition.
  if (typeof registry.spineFileId === 'string' && /^[A-Za-z0-9_-]{5,180}$/.test(registry.spineFileId)) result.spineFileId = registry.spineFileId;
  return result;
}
