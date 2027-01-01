import {createHash} from 'node:crypto';
import {copyFile, mkdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const output=process.argv[2]&&path.resolve(process.argv[2]);
if(!output||output===root)throw Error('Provide a separate build output directory.');
const source=path.join(root,'palm-atlas');
const hashes=JSON.parse(await readFile(path.join(source,'vendor/integrity.json'),'utf8'));
const files=['index.html','atlas.css','atlas.js','lines.js','launch.js',
  'vendor/vision.js','vendor/hand_landmarker.task',
  'vendor/wasm/vision_wasm_nosimd_internal.js','vendor/wasm/vision_wasm_nosimd_internal.wasm','vendor/LICENSE.txt'];
for(const [file,expected] of Object.entries(hashes)){
  const bytes=await readFile(path.join(source,'vendor',file));
  if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error('Palm Atlas integrity: '+file);
}
for(const file of files){
  const dest=path.join(output,'palm-atlas',file);
  await mkdir(path.dirname(dest),{recursive:true});
  await copyFile(path.join(source,file),dest);
}
await copyFile(path.join(root,'_headers'),path.join(output,'_headers'));
