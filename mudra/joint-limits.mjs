// Conservative controls for this model, not a clinical range-of-motion scale.
// Zero is the rig's straight/rest setting. Backward bend is intentionally disabled.
export const digits=Object.freeze(['thumb','index','middle','ring','little']);
const make=(labels,limits)=>Object.freeze(labels.map((label,i)=>Object.freeze({label,min:0,max:limits[i]})));
const thumb=make(['Base (CMC)','Knuckle (MCP)','Tip (IP)'],[45,55,70]);
const finger=make(['Knuckle (MCP)','Middle (PIP)','Tip (DIP)'],[85,95,70]);
export const spreadLimit=Object.freeze({min:-45,max:45});
export const limitsFor=digit=>digit==='thumb'?thumb:finger;
const clamp=(value,{min,max})=>Number.isFinite(value)?Math.min(max,Math.max(min,value)):0;
export function enforceFingerLimits(pose){
  let adjusted=0;
  for(const side of ['leftHand','rightHand']){
    const hand=pose[side];
    if(!hand||typeof hand!=='object'||Array.isArray(hand))throw new Error('Missing hand transforms');
    const source=hand.fingers;
    hand.fingers=Object.fromEntries(digits.map(digit=>{
      const old=source?.[digit];
      const spread=clamp(old?.spread,spreadLimit);
      const flex=limitsFor(digit).map((limit,i)=>clamp(old?.flex?.[i],limit));
      if(spread!==old?.spread||flex.some((v,i)=>v!==old?.flex?.[i])||old?.flex?.length!==3)adjusted++;
      return [digit,{spread,flex}];
    }));
  }
  pose.flexConvention='palm-v1';
  return adjusted;
}
