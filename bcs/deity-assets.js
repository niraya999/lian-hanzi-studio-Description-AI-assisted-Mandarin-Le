/* Private Drive catalog. Roles are derived from the existing BCS folder schema;
 * files remain at their original Drive IDs and no source is modified. */
(function(root){
'use strict';
const FOLDER='application/vnd.google-apps.folder';
const normalize=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const exclusion=new Set(['app data','music albums','dharma knowledge','testing','lhs vajra mudra 3d']);
const roles=[
 ['character','Character artwork','✦',['character','characters','realistic image','main character','character artwork']],
 ['raw','Raw & reference images','▧',['raw','raw image','raw images','raw visuals']],
 ['storyboard','Storyboard','▤',['storyboard','storyboards']],
 ['teaser','Teaser','▶',['teaser','video teaser','teaser 9 16']],
 ['music-video','Music video','▶',['music video','music videos']],
 ['music','Music','♫',['music','mp3','music mp3','audio']],
 ['lyrics','Lyrics','詞',['lyrics','lyric','music lyrics']],
 ['knowledge','Dharma knowledge','經',['knowledge base','knowledge','dharma knowledge']],
 ['source','Sources & references','書',['source','sources','references','research']],
 ['caption','Caption','文',['caption','captions','tiktok summary']],
 ['map','Content map','▦',['content map','canvas']],
 ['other','Other assets','◈',[]]
].map(([id,label,icon,aliases])=>({id,label,icon,aliases}));
const roleMap=new Map(roles.flatMap(r=>r.aliases.map(a=>[normalize(a),r.id])));
const roleOfFolder=name=>roleMap.get(normalize(name))||null;
const directRole=f=>{
 const n=normalize(f.name),m=f.mimeType||'';
 if(m==='application/vnd.google-apps.presentation'&&/\b(canvas|content map)\b/.test(n))return'map';
 if(m.startsWith('image/'))return'character';
 if(m.startsWith('audio/'))return'music';
 if(m.startsWith('video/'))return /\bteaser\b/.test(n)?'teaser':'music-video';
 if(/\blyrics?\b/.test(n))return'lyrics';
 if(/\b(knowledge|dharma)\b/.test(n))return'knowledge';
 if(/\b(post|caption)\b/.test(n))return'caption';
 return'other';
};
function isDeityFolder(f){return !!f&&f.mimeType===FOLDER&&!exclusion.has(normalize(f.name));}
function coverCandidates(items){
 const images=items.filter(f=>f.mimeType?.startsWith('image/'));
 const preferred=images.find(f=>/cover|thumb|poster|front|artwork/i.test(f.name||''));
 return preferred||images[0]||null;
}
function orderedDeityFolders(files){
 const folders=files.filter(isDeityFolder).sort((a,b)=>normalize(a.name).localeCompare(normalize(b.name))||String(a.id).localeCompare(String(b.id)));
 const counts=new Map(),seen=new Map();
 for(const item of folders){const k=normalize(item.name);counts.set(k,(counts.get(k)||0)+1)}
 return folders.map(f=>{const k=normalize(f.name),number=(seen.get(k)||0)+1;seen.set(k,number);return {...f,collectionNumber:number,collectionCount:counts.get(k)}});
}
async function collect(rootFolder,drive,{initialItems,alive=()=>true,maxDepth=3,maxFolders=60,maxFiles=400,parallel=4}={}){
 const groups=Object.fromEntries(roles.map(r=>[r.id,[]])),visited=new Set([rootFolder.id]),seen=new Set(),issues=[];
 let inspectedFolders=0,truncated=false,cancelled=false;
 const append=(f,role,path)=>{
  if(seen.has(f.id))return;
  if(seen.size>=maxFiles){truncated=true;return;}
  seen.add(f.id);groups[role||directRole(f)].push({...f,section:role||directRole(f),path:[...path]});
 };
 const queue=[];
 function accept(items,role,path,depth){
  for(const f of items){
   if(!alive()){cancelled=true;return;}
   if(!f?.id||!f.name)continue;
   if(f.mimeType===FOLDER){
    if(visited.has(f.id))continue;
    if(depth>=maxDepth||visited.size>=maxFolders){truncated=true;continue;}
    visited.add(f.id);
    const nextRole=role&&role!=='other'?role:roleOfFolder(f.name)||'other';
    queue.push({folder:f,role:nextRole,path:[...path,f.name],depth:depth+1});
   }else append(f,role,path);
  }
 }
 let top;
 try{top=initialItems||await drive.list(rootFolder.id);}
 catch{issues.push({section:'root',path:[],message:'Could not load deity metadata.'});return {groups,total:0,issues,truncated,cancelled,inspectedFolders,rootError:true};}
 if(!alive())return {groups,total:0,issues,truncated,cancelled:true,inspectedFolders};
 accept(top,null,[],0);
 while(queue.length&&!cancelled){
  if(!alive()){cancelled=true;break;}
  const batch=queue.splice(0,parallel);
  const results=await Promise.all(batch.map(async task=>{
   try{return {task,items:await drive.list(task.folder.id)}}
   catch{return {task,error:true}}
  }));
  if(!alive()){cancelled=true;break;}
  for(const r of results){inspectedFolders++;if(r.error)issues.push({section:r.task.role,path:r.task.path,message:'Could not read this asset group.'});else accept(r.items,r.task.role,r.task.path,r.task.depth);}
 }
 for(const group of Object.values(groups))group.sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
 return {groups,total:seen.size,issues,truncated,cancelled,inspectedFolders};
}
function preferredArtwork(groups){return coverCandidates(groups.character||[])||coverCandidates(groups.raw||[])||coverCandidates(groups.storyboard||[]);}
const api=Object.freeze({FOLDER,roles,normalize,isDeityFolder,orderedDeityFolders,roleOfFolder,collect,preferredArtwork,coverCandidates});
root.lhsDeityAssets=api;
if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
