import {digits,limitsFor,spreadLimit} from './joint-limits.mjs?v=1';

export const hands=['leftHand','rightHand'];
const sum=o=>Object.values(o).reduce((s,v)=>s+v,0);
export const counts=r=>({between:sum(r.between),within:hands.reduce((n,h)=>n+sum(r.within[h]),0)});
export const total=r=>{const s=counts(r);return s.between+s.within;};
const thumb=(key)=>key.split(':').includes('thumb');

export function eligibleControls(pose,report){
  const per=Object.fromEntries(hands.map(h=>[h,{}]));
  for(const [k,n] of Object.entries(report.between)){
    const ids=k.split(':');hands.forEach((h,i)=>{const f=ids[i];per[h][f]=(per[h][f]||0)+n;});
  }
  for(const h of hands)for(const [k,n] of Object.entries(report.within[h])){
    for(const f of k.split(':'))per[h][f]=(per[h][f]||0)+2*n;
  }
  // For a folded gesture keep its upright fingers unless only those are involved.
  const folded=hands.some(h=>digits.some(f=>per[h][f]&&foldAmount(pose[h].fingers[f])>63));
  return hands.flatMap(h=>digits.filter(f=>f!=='thumb'&&per[h][f]&&(!folded||foldAmount(pose[h].fingers[f])>50))
    .sort((a,b)=>per[h][b]-per[h][a]).map(f=>[h,f]));
}

const foldAmount=f=>f.flex[0]+f.flex[1]+f.flex[2];
// A collision-only solution must not unwrap the curled fingers into the air.
const preservesFold=(before,after)=>foldAmount(before)<=63||
  foldAmount(after)>=Math.max(55,foldAmount(before)*.76);

export function localAcceptance(original,next,controls){
  const a=counts(original),b=counts(next);
  if(b.between>a.between||b.within>a.within||total(next)>=total(original))return false;
  const affected=(hand,digit)=>controls.some(([h,f])=>h===hand&&f===digit);
  if(Object.entries(next.between).some(([key,n])=>{
    const [l,r]=key.split(':');
    const old=original.between[key]||0;
    return n>old&&(thumb(key)||(!affected('leftHand',l)&&!affected('rightHand',r)));
  }))return false;
  for(const h of hands)if(Object.entries(next.within[h]).some(([key,n])=>
    n>(original.within[h][key]||0)&&(thumb(key)||!key.split(':').some(f=>affected(h,f)))))return false;
  return true;
}

export function* jointTrials(start,center,controls,step){
  for(const [hand,f] of controls)for(const k of ['spread',0,1,2])for(const sign of [1,-1]){
    const c=center[hand].fingers[f],a=start[hand].fingers[f],read=v=>k==='spread'?v.spread:v.flex[k];
    const cap=k==='spread'?30:42,range=k==='spread'?spreadLimit:limitsFor(f)[k];
    const value=Math.max(range.min,read(a)-cap,Math.min(range.max,read(a)+cap,read(c)+step*sign));
    if(value===read(c))continue;
    const q=structuredClone(center),v=q[hand].fingers[f];
    if(k==='spread')v.spread=value;else v.flex[k]=value;
    // Keep the originally folded fingers folded.
    if(!preservesFold(a,v))continue;
    yield q;
  }
}

// A simultaneous fold can free interlocked tips where moving either joint
// alone is blocked. The same relative proposals apply to any colliding pair.
export function* weaveTrials(center,controls,report){
  const has=(h,f)=>controls.some(([hand,digit])=>h===hand&&f===digit);
  const affected=digits.filter(f=>report.between[f+':'+f]&&hands.every(h=>has(h,f)));
  const deflect=(f,d,ds,df)=>{
    d.spread=Math.max(spreadLimit.min,Math.min(spreadLimit.max,d.spread+ds));
    d.flex=d.flex.map((v,k)=>Math.max(0,Math.min(limitsFor(f)[k].max,v+df[k])));
  };
  for(const primary of affected){
    const secondary=affected.filter(f=>f!==primary);
    for(const outer of hands)for(const dir of [1,-1])for(const strength of [.47,.36,.58]){
      const inner=hands.find(h=>h!==outer);
      for(const pair of [...secondary,null]){
        const q=structuredClone(center);
        const outerFold=q[outer].fingers[primary],innerFold=q[inner].fingers[primary];
        deflect(primary,outerFold,dir*18*strength,[-11,-.62*outerFold.flex[1],-13].map(x=>x*strength));
        deflect(primary,innerFold,dir*2*strength,[-10,7,7].map(x=>x*strength));
        if(pair){
          deflect(pair,q[outer].fingers[pair],0,[0,14,2].map(x=>x*strength));
          deflect(pair,q[inner].fingers[pair],0,[4,-15,10].map(x=>x*strength));
        }
        if(hands.every(h=>[primary,...(pair?[pair]:[])].every(f=>preservesFold(center[h].fingers[f],q[h].fingers[f]))))yield q;
      }
    }
  }
}
