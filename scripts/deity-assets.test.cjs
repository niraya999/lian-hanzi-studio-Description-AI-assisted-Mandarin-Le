const {test}=require('node:test'),assert=require('node:assert/strict');const model=require('../bcs/deity-assets.js');
const folder=(id,name)=>({id,name,mimeType:model.FOLDER});
const asset=(id,name,mimeType)=>({id,name,mimeType});
const image=(id,name)=>asset(id,name,'image/png');
test('Root excludes application and mudra project folders; duplicate deity names retain distinct IDs',()=>{
 const a=model.orderedDeityFolders([folder('x','Mahāśrī'),folder('y','Mahaśrī'),folder('work','LHS Vajra Mudra 3D'),folder('test','Testing'),folder('app','App Data'),asset('doc','Dharma text','application/vnd.google-apps.document')]);
 assert.equal(a.length,2);assert.deepEqual(a.map(x=>x.id),['x','y']);assert.deepEqual(a.map(x=>x.collectionNumber),[1,2]);assert.ok(a.every(x=>x.collectionCount===2));
});
test('Canonical BCS folder schema loads actual files including nested assets and duplicate source folders',async()=>{
 const data={root:[folder('char','Character'),folder('raw','Raw'),folder('kb','Knowledge Base'),folder('src1','Source'),folder('src2','Source'),folder('lyrics','Lyrics'),folder('teaser','Teaser'),folder('mv','Music Video'),folder('music','Music'),folder('caption','Caption'),asset('map','Canvas - Buddhist Content Map','application/vnd.google-apps.presentation')],char:[image('hero','cover.png')],raw:[folder('nested','Original')],nested:[image('ref','source.png')],kb:[asset('k','Dharma knowledge','application/vnd.google-apps.document')],src1:[asset('a','Reference A','text/plain')],src2:[asset('b','Reference B','application/vnd.google-apps.document')],lyrics:[asset('l','Lyrics','application/vnd.google-apps.document')],teaser:[asset('t','Teaser.mp4','video/mp4')],mv:[],music:[asset('m','Music.mp3','audio/mpeg')],caption:[asset('c','Caption','text/plain')]};
 const calls=[];const r=await model.collect(folder('root','Green Tara'),{list:async id=>{calls.push(id);return data[id]||[]}});
 assert.equal(r.total,10);assert.equal(r.groups.source.length,2);assert.equal(r.groups.raw[0].id,'ref');assert.deepEqual(r.groups.raw[0].path,['Raw','Original']);
 assert.equal(r.groups['music-video'].length,0);assert.equal(model.preferredArtwork(r.groups).id,'hero');assert.equal(r.groups.map.length,1);assert.ok(Object.values(r.groups).flat().every(f=>f.mimeType!==model.FOLDER));assert.equal(calls.length,new Set(calls).size);
});
test('Missing groups are empty; inaccessible groups and truncated traversal are distinguished from no content',async()=>{
 const data={root:[folder('broken','Knowledge Base'),folder('deep','Raw')],deep:[folder('one','Nested')],one:[image('x','X.png')]};
 const r=await model.collect(folder('root','Maha Cundi'),{list:async id=>{if(id==='broken')throw Error('403');return data[id]||[]}},{maxDepth:1});
 assert.equal(r.total,0);assert.equal(r.issues[0].section,'knowledge');assert.equal(r.truncated,true);assert.equal(r.rootError,undefined);
 const empty=await model.collect(folder('root','Empty'),{list:async()=>[]});assert.equal(empty.total,0);assert.equal(empty.issues.length,0);assert.equal(model.preferredArtwork(empty.groups),null);
});
test('Read is bounded and cancels when the user leaves the collection',async()=>{
 let alive=true;
 const r=await model.collect(folder('root','Tara'),{list:async id=>{if(id==='x')alive=false;return id==='root'?[folder('x','Character')]:[image('a','one.png')]}},{alive:()=>alive});
 assert.equal(r.cancelled,true);assert.equal(r.total,0);
});
