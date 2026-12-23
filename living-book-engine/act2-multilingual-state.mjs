// Preserve both historical Act II book IDs and account-scoped reading history.
const legacyKeys=new Set(['vod-s02-act2-id','vod-s02-act2-zh']);
export function migrateAct2MultilingualState(storage,currentCacheKey,validTocIds){
  let current;
  try{current=JSON.parse(currentCacheKey)}catch{return {migrated:false}}
  if(!Array.isArray(current)||current.length!==3||!legacyKeys.has(current[0])||!current[1]||!current[2])return {migrated:false};
  const prefix='lhs.epub.season2.',position=prefix+'position.',bookmarks=prefix+'bookmarks.';
  const currentPos=position+currentCacheKey,currentBm=bookmarks+currentCacheKey;
  const valid=new Set(validTocIds);
  const oldPositions=[],oldBookmarks=new Set();
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    const p=key?.startsWith(position)?position:key?.startsWith(bookmarks)?bookmarks:null;
    if(!p)continue;
    try{
      const k=JSON.parse(key.slice(p.length));
      if(!Array.isArray(k)||k.length!==3||!legacyKeys.has(k[0])||k[1]!==current[1]||JSON.stringify(k)===currentCacheKey)continue;
      const v=JSON.parse(storage.getItem(key));
      if(p===position&&v&&valid.has(v.id))oldPositions.push({id:v.id,savedAt:Number(v.savedAt)||0,sourceEdition:k[0]});
      if(p===bookmarks&&Array.isArray(v))for(const id of v)if(valid.has(id))oldBookmarks.add(id);
    }catch{}
  }
  let migrated=false;
  if(!storage.getItem(currentPos)&&oldPositions.length){
    oldPositions.sort((a,b)=>b.savedAt-a.savedAt||a.sourceEdition.localeCompare(b.sourceEdition));
    // When the old edition has no stable paragraph anchor, only its chapter is verifiable.
    storage.setItem(currentPos,JSON.stringify({...oldPositions[0],top:0,migrationPrecision:'chapter'}));migrated=true;
  }
  if(!storage.getItem(currentBm)&&oldBookmarks.size){storage.setItem(currentBm,JSON.stringify([...oldBookmarks]));migrated=true;}
  return {migrated,oldPositions:oldPositions.length,oldBookmarks:oldBookmarks.size};
}
