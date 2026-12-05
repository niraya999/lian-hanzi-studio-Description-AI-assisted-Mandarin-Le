import { digits } from './joint-limits.mjs?v=1';

export const transitionDuration=2400;
const sides=['leftHand','rightHand'];
const axes=['x','y','z'];
const ease=t=>t*t*(3-2*t);
const lerp=(a,b,t)=>a+(b-a)*t;
const shortTurn=(a,b,t)=>a+((((b-a)%360)+540)%360-180)*t;

// This is a visual preview, never a replacement for the working pose.
export function transitionFrame(start,end,progress,clearance=0){
  if(progress<=0)return start;
  if(progress>=1)return end;
  const t=ease(progress);
  const opening=clearance*Math.sin(Math.PI*progress)**2;
  const frame={};
  for(const [i,side] of sides.entries()){
    const a=start[side],b=end[side];
    frame[side]={
      position:Object.fromEntries(axes.map(k=>[k,lerp(a.position[k],b.position[k],t)+(k==='x'?(i===0?opening:-opening):0)])),
      rotation:Object.fromEntries(axes.map(k=>[k,shortTurn(a.rotation[k],b.rotation[k],t)])),
      fingers:Object.fromEntries(digits.map(d=>[d,{
        spread:lerp(a.fingers[d].spread,b.fingers[d].spread,t),
        flex:a.fingers[d].flex.map((v,j)=>lerp(v,b.fingers[d].flex[j],t))
      }]))
    };
  }
  return frame;
}

export function motionProgress(elapsed){
  // Keep the initial gesture visible before the hands move.
  const hold=240;
  return Math.max(0,Math.min(1,(elapsed-hold)/(transitionDuration-hold)));
}

export function sameGesture(a,b){
  return sides.every(side=>{
    const h=a[side],k=b[side];
    return axes.every(key=>Math.abs(h.position[key]-k.position[key])<1e-7&&Math.abs(shortTurn(h.rotation[key],k.rotation[key],1)-h.rotation[key])<1e-7)
      &&digits.every(d=>Math.abs(h.fingers[d].spread-k.fingers[d].spread)<1e-7&&h.fingers[d].flex.every((v,i)=>Math.abs(v-k.fingers[d].flex[i])<1e-7));
  });
}

// Prefer the smallest useful hand separation. Sparse preview samples reduce
// obvious crossings but cannot guarantee a collision-free animation.
export function chooseClearance(crosses){
  let best=0, score=Infinity;
  for(const clearance of [0,.095,.17]){
    let n=0;
    for(const p of [.13,.25,.38,.50,.62,.75,.87,.95]){
      if(crosses(p,clearance))n++;
      if(n>=score)break;
    }
    if(n<score){best=clearance;score=n;}
    if(score===0)break;
  }
  return best;
}
