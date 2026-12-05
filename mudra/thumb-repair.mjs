import { limitsFor, spreadLimit } from './joint-limits.mjs?v=1';

const hands=['leftHand','rightHand'];
const limit=(x,{min,max})=>Math.min(max,Math.max(min,x));

// Explicit thumb-only repair. The caller validates each candidate on the
// actual skinned meshes before committing. No wrist or other digit is edited.
export function* thumbCandidates(start,dense=false){
  const seen=new Set([JSON.stringify(hands.map(h=>start[h].fingers.thumb))]);
  function* propose(l,r,scale,bend=0){
    const q=structuredClone(start);
    for(const [i,h] of hands.entries()){
      const f=q[h].fingers.thumb;
      f.spread=limit(f.spread+[l,r][i],spreadLimit);
      f.flex=f.flex.map((v,k)=>limit(v*scale+(k===0?bend:0),limitsFor('thumb')[k]));
    }
    const signature=JSON.stringify(hands.map(h=>q[h].fingers.thumb));
    if(!seen.has(signature)){seen.add(signature);yield q;}
  }
  const spans=dense?[24,20,22,27,17,30,14,11,8,6,4,2]:[2,4,6,8,11,14,17,20,22,24,27,30];
  for(const degrees of spans){
    for(const sign of [-1,1]){
      for(const scale of (dense?[0,1]:[1,0]))yield* propose(sign*degrees,-sign*degrees,scale);
    }
  }
  for(const degrees of [4,8,12,16,20,24,28]){
    for(const sign of [-1,1]){
      yield* propose(sign*degrees,0,1);
      yield* propose(0,sign*degrees,1);
      yield* propose(sign*degrees,-sign*(degrees+3),0);
      yield* propose(sign*(degrees+3),-sign*degrees,0);
      yield* propose(sign*degrees,-sign*degrees,1,5);
    }
  }
}

export const isThumbPair=pair=>pair.split(':').includes('thumb');

// The repaired pair has to be clear, and the partial correction may not create
// or worsen a collision involving any other pair.
export function acceptsThumbRepair(original,next){
  return !Object.entries(next).some(([pair,count])=>
    isThumbPair(pair)?count>0:count>(original[pair]||0));
}
