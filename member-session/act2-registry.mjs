// Read-only lookup for two explicitly provisioned private registries.
// The caller's existing Drive grant is checked by Google, never substituted.
const bindings = Object.freeze({
  'vod-s02-act2-zh': 'ACT2_ZH_REGISTRY_ID',
  'vod-s02-act2-id': 'ACT2_ID_REGISTRY_ID',
});
const fileId = /^[A-Za-z0-9_-]{10,128}$/;
const bearer = /^Bearer [A-Za-z0-9._~+\/=\-]{8,4096}$/;

export async function act2Registry(req, data, env, reply, googleFetch = fetch) {
  if (!Object.hasOwn(bindings, data.bookId)) return reply(404,{error:'BOOK'});
  const id=env[bindings[data.bookId]];
  if (!fileId.test(id||'')) return reply(503,{error:'UNAVAILABLE'});
  const authorization=req.headers.get('authorization')||'';
  if (!bearer.test(authorization)) return reply(401,{error:'SIGN_IN'});
  const meta=await googleFetch('https://www.googleapis.com/drive/v3/files/'+id+'?fields=id,mimeType,trashed',{
    headers:{Authorization:authorization},redirect:'manual',cache:'no-store',
    signal:AbortSignal.timeout(5000)
  });
  if ([401,403,404].includes(meta.status)) return reply(404,{error:'NOT_FOUND'});
  if (!meta.ok) return reply(503,{error:'UNAVAILABLE'});
  const item=await meta.json();
  if (item.id!==id || item.mimeType!=='application/json' || item.trashed!==false) return reply(404,{error:'NOT_FOUND'});
  return reply(200,{registryId:id});
}
