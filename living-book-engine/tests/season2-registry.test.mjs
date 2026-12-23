import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveSeason2Registry, REGISTRY_NAME } from '../season2-registry.mjs';
const session = { token: 'mock-token', accountId: 'mock-account' };
const md5 = 'a'.repeat(32);
const sha256='b'.repeat(64);
const registry = { schemaVersion: 1, bookId: 'voices-of-dawn-s02', edition: 'act1-multilingual-r6-v4.7', releaseStatus:'OWNER_APPROVED', stagingOnly:false, epubIdentifier:'urn:vod:s02:act1:multilingual:r6-v4.7', epubSha256:sha256, epubFileId: 'mock-epub', epubMd5: md5 };
function mock({ list = { files: [{ id: 'mock-registry' }] }, content = registry, meta = { id: 'mock-epub', mimeType: 'application/epub+zip', md5Checksum: md5, sha256Checksum:sha256 }, status = 200 } = {}) {
  return async (url, opts) => {
    assert.equal(opts.headers.Authorization, 'Bearer mock-token');
    if (status !== 200) return new Response('', { status });
    const payload = url.includes('/mock-registry?') ? content : url.includes('/mock-epub?') ? meta : list;
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}
test('resolves an approved, account-scoped Drive registry', async () => {
  const result = await resolveSeason2Registry({ session, fetchImpl: mock() });
  assert.deepEqual(result, { epubFileId: 'mock-epub', pdfFileId: '', version: md5, sha256, accountId: 'mock-account' });
});
test('rejects missing, ambiguous, invalid, changed, or unauthorized registries', async () => {
  await assert.rejects(resolveSeason2Registry({ session, fetchImpl: mock({ list: { files: [] } }) }), /not found uniquely/);
  await assert.rejects(resolveSeason2Registry({ session, fetchImpl: mock({ list: { files: [{ id:'a' }, { id:'b' }] } }) }), /not found uniquely/);
  await assert.rejects(resolveSeason2Registry({ session, fetchImpl: mock({ content: { ...registry, bookId: 'other' } }) }), /invalid format/);
  await assert.rejects(resolveSeason2Registry({ session, fetchImpl: mock({ meta: { id: 'mock-epub', mimeType: 'application/epub+zip', md5Checksum: 'b'.repeat(32) } }) }), /no longer matches/);
  for (const invalid of [{...registry,stagingOnly:true},{...registry,releaseStatus:'DRAFT'},{...registry,epubIdentifier:'urn:vod:s02:r6:fixture'},{...registry,epubSha256:'c'.repeat(64)}]) await assert.rejects(resolveSeason2Registry({session,fetchImpl:mock({content:invalid})}));
  await assert.rejects(resolveSeason2Registry({ session, fetchImpl: mock({ status: 403 }) }), e => e.code === 'AUTH_REQUIRED' && e.status === 403);
});
test('manual registry selection validates the actual Drive file before reading it', async () => {
  const fetchImpl = async url => {
    if (url.includes('/mock-registry?fields=')) return Response.json({ id: 'mock-registry', name: REGISTRY_NAME, mimeType: 'application/json', trashed: false });
    if (url.includes('/mock-registry?alt=')) return Response.json(registry);
    if (url.includes('/mock-epub?')) return Response.json({ id: 'mock-epub', mimeType: 'application/epub+zip', md5Checksum: md5, sha256Checksum:sha256 });
    throw new Error('unexpected URL');
  };
  assert.equal((await resolveSeason2Registry({ session, registryId: 'mock-registry', fetchImpl })).epubFileId, 'mock-epub');
  await assert.rejects(resolveSeason2Registry({ session, registryId: '../invalid', fetchImpl }), /reference is invalid/);
});

test('private spine is optional and does not affect EPUB authorization or version', async () => {
  const valid = await resolveSeason2Registry({ session, fetchImpl: mock({content:{...registry,spineFileId:'fixture-spine'}}) });
  assert.equal(valid.spineFileId,'fixture-spine');
  assert.equal(valid.version,md5);
  const invalid = await resolveSeason2Registry({ session, fetchImpl: mock({content:{...registry,spineFileId:'../bad'}}) });
  assert.equal(invalid.spineFileId,undefined);
  assert.equal(invalid.epubFileId,'mock-epub');
});
