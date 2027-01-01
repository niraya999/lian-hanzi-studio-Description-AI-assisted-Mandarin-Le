import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir, readFile, realpath, lstat, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const palmPin='4a558a140f109b15e9f591a40de33fffbc0ffe36';
export const baselinePin=Object.freeze({
  version:'21309f60-7bba-4b13-96c5-72889fa73cbd',
  deployment:'7d873605-dae8-41fc-ac68-64fef7d87038',
  root:'a976bc387b3b387ff20f31d1ea5e09ce3fa85ba0811d785dd5080b92a5177cdc',
  servedRoot:'f6d1d9f286085fcfe72435e071b056e15f7ccfa166c393ad939b7e7c5b7ae995'
});
export const palmFiles=[
  'index.html','atlas.css','atlas.js','lines.js','launch.js',
  'vendor/vision.js','vendor/hand_landmarker.task','vendor/wasm/vision_wasm_nosimd_internal.js',
  'vendor/wasm/vision_wasm_nosimd_internal.wasm','vendor/LICENSE.txt'
];
const check=(ok,code)=>{if(!ok)throw Error(code);};
export const sha=b=>createHash('sha256').update(b).digest('hex');
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const types={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',mjs:'application/javascript; charset=utf-8',
  css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',wasm:'application/wasm',
  task:'application/octet-stream',svg:'image/svg+xml',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',
  png:'image/png',gif:'image/gif',ico:'image/x-icon',glb:'application/octet-stream',woff:'font/woff',txt:'text/plain; charset=utf-8',webmanifest:'application/manifest+json',
  tsv:'text/tab-separated-values; charset=utf-8',woff2:'font/woff2',b64:'text/plain; charset=utf-8'};
export function mime(p){const type=types[path.posix.extname(p).slice(1).toLowerCase()];check(!!type,'ASSET_MIME');return type;}
export function safePath(p){
  check(typeof p==='string'&&/^\/[A-Za-z0-9_./-]+$/.test(p)&&!p.includes('//')&&
    !p.split('/').slice(1).some(s=>!s||s==='.'||s==='..'||s.startsWith('.'))&&
    !/^\/(?:api|qa|__[^/]*|scripts|tests|member-session)(?:\/|$)/i.test(p)&&
    !/\.(?:sql|env|pem|key|map|md|cjs|toml|ya?ml)$/i.test(p)&&p!=='/_headers','ASSET_PATH');
  return p;
}
export function readCandidate(){
  const git=(...args)=>execFileSync('git',args,{maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
  check(git('rev-parse',palmPin+'^{commit}').toString().trim()===palmPin,'CANDIDATE_COMMIT');
  const read=p=>git('show',palmPin+':'+p);
  const files=new Map(palmFiles.map(p=>['/palm-atlas/'+p,read('palm-atlas/'+p)]));
  const integrity=JSON.parse(read('palm-atlas/vendor/integrity.json'));
  for(const [p,h] of Object.entries(integrity)){
    check(hex(h)&&sha(files.get('/palm-atlas/vendor/'+p)??Buffer.alloc(0))===h,'VENDOR_HASH');
  }
  return files;
}
// A manifest is trusted only when its exact bytes match an independently
// attested pin for the currently serving version. A preview ZIP is not a receipt.
export function verifyBaseline(manifestBytes,files,headers,manifestHash,pin=baselinePin,redirects=null){
  check(hex(manifestHash)&&sha(manifestBytes)===manifestHash,'MANIFEST_PIN');
  const m=JSON.parse(manifestBytes);
  check(m.schema===1&&m.complete===true&&m.version===pin.version&&
    m.deployment===pin.deployment&&hex(m.headersSha256)&&sha(headers)===m.headersSha256&&
    (redirects?hex(m.redirectsSha256)&&sha(redirects)===m.redirectsSha256:m.redirectsSha256===null),'BASELINE_RECEIPT');
  check(m.files&&typeof m.files==='object'&&!Array.isArray(m.files),'MANIFEST');
  const entries=Object.entries(m.files);
  check(entries.length>=5&&entries.length===files.size,'BASELINE_COUNT');
  for(const [p,v] of entries){
    safePath(p);const b=files.get(p);
    check(Buffer.isBuffer(b)&&b.length<=25*1024*1024&&v&&hex(v.sha256)&&
      v.size===b.length&&sha(b)===v.sha256,'BASELINE_FILE');
  }
  for(const p of ['/index.html','/sw.js','/member-session-ui.js','/living-book-engine/index.html',
    '/living-book-engine/epub-reader.mjs'])check(files.has(p),'BASELINE_REQUIRED');
  check(sha(files.get('/index.html'))===pin.root,'ROOT_PIN');
  return m;
}
export function makePlan(manifestBytes,files,headers,manifestHash,candidate,pin=baselinePin,redirects=null){
  verifyBaseline(manifestBytes,files,headers,manifestHash,pin,redirects);
  check(candidate instanceof Map&&candidate.size===palmFiles.length,'CANDIDATE_FILES');
  const output=new Map(files);
  const root=files.get('/index.html').toString('utf8'),old='palm-atlas/launch.js?v=1';
  check(Buffer.from(root).equals(files.get('/index.html'))&&root.includes('id="openPalmAtlas"')&&root.split(old).length===2&&!root.includes('palm-atlas/launch.js?v=2'),'ROOT_CONTRACT');
  check(files.has('/palm-atlas/launch.js'),'BASELINE_LAUNCH');
  // The staging Worker pins the original HTML bytes. Keep them unchanged.
  const previousLaunchSha256=sha(files.get('/palm-atlas/launch.js'));
  for(const p of palmFiles){
    const key='/palm-atlas/'+p,b=candidate.get(key);
    check(Buffer.isBuffer(b)&&b.length>0&&b.length<=25*1024*1024,'CANDIDATE_FILES');
    output.set(key,b);
  }
  const h=headers.toString('utf8');
  check(!/palm-atlas|access-control-allow-origin/i.test(h),'HEADERS_CONFLICT');
  const nextHeaders=Buffer.from(h.replace(/\s*$/,'')+'\n\n/palm-atlas/vendor/*\n  Access-Control-Allow-Origin: *\n\n/palm-atlas/launch.js\n  Cache-Control: no-store\n');
  const manifest={},byHash=new Map(),uploadIndex={};
  for(const [p,b] of [...output].sort(([a],[b])=>a.localeCompare(b))){
    safePath(p);
    // Cloudflare accepts 2–32 hex characters. Keep full SHA-256 in the
    // independent receipt; reject any truncated-hash collision.
    const digest=sha(b),extension=path.posix.extname(p).toLowerCase(),hash=sha(Buffer.concat([b,Buffer.from(extension)])).slice(0,32);
    check(!byHash.has(hash)||sha(byHash.get(hash))===digest,'HASH_COLLISION');
    manifest[p]={hash,size:b.length};byHash.set(hash,b);uploadIndex[hash]={path:p,contentType:mime(p)};
  }
  const receipt={schema:1,candidate:palmPin,baselineVersion:pin.version,baselineDeployment:pin.deployment,previousLaunchSha256,
    headersSha256:sha(nextHeaders),redirectsSha256:redirects?sha(redirects):null,
    files:Object.fromEntries([...output].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,b])=>[p,{sha256:sha(b),size:b.length,contentType:mime(p)}]))};
  return {files:output,headers:nextHeaders,redirects,manifest,byHash,uploadIndex,receipt,sourceManifestSha256:manifestHash};
}
export async function loadPlan(dir,pin){
  const [bytes,files,headers,redirects]=await readBaseline(dir,pin);
  return makePlan(bytes,files,headers,pin,readCandidate(),baselinePin,redirects);
}
async function readBaseline(dir,pin){
  const base=await realpath(dir);
  async function read(rel){
    const target=path.join(base,...rel.split('/'));
    const stat=await lstat(target),resolved=await realpath(target);
    check(stat.isFile()&&!stat.isSymbolicLink()&&resolved.startsWith(base+path.sep),'BASELINE_LINK');
    return readFile(resolved);
  }
  const bytes=await read('manifest.json');check(sha(bytes)===pin,'MANIFEST_PIN');
  const m=JSON.parse(bytes);
  check(m.files&&typeof m.files==='object'&&!Array.isArray(m.files),'MANIFEST');
  check(Object.keys(m.files).length<=20000,'MANIFEST');
  const files=new Map();
  for(const p of Object.keys(m.files)){safePath(p);files.set(p,await read('site'+p));}
  return [bytes,files,await read('_headers'),m.redirectsSha256===null?null:await read('_redirects')];
}
// Local preparation only. No Cloudflare API, credentials or deployment path.
async function main(){
  const [dir,pin,out]=process.argv.slice(2);
  check(dir&&hex(pin)&&out,'USAGE');
  const plan=await loadPlan(dir,pin);
  const dest=path.resolve(out);
  check(dest!==path.resolve(dir)&&!dest.startsWith(path.resolve(dir)+path.sep),'OUTPUT_DIR');
  await mkdir(dest,{recursive:false});
  for(const [p,b] of plan.files){
    const f=path.join(dest,'site',...p.slice(1).split('/'));
    await mkdir(path.dirname(f),{recursive:true});await writeFile(f,b,{flag:'wx'});
  }
  await writeFile(path.join(dest,'_headers'),plan.headers,{flag:'wx'});
  if(plan.redirects)await writeFile(path.join(dest,'_redirects'),plan.redirects,{flag:'wx'});
  await writeFile(path.join(dest,'site-receipt.json'),JSON.stringify(plan.receipt),{flag:'wx'});
  await writeFile(path.join(dest,'upload-manifest.json'),JSON.stringify({manifest:plan.manifest}),{flag:'wx'});
  await writeFile(path.join(dest,'upload-index.json'),JSON.stringify(plan.uploadIndex),{flag:'wx'});
  console.log(JSON.stringify({stage:'local-plan-pass',files:plan.files.size,
    manifestSha256:sha(Buffer.from(JSON.stringify(plan.manifest))),siteReceiptSha256:sha(JSON.stringify(plan.receipt)),candidate:palmPin}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)
  main().catch(()=>{console.error('PALM_PLAN_BLOCKED');process.exitCode=1;});
