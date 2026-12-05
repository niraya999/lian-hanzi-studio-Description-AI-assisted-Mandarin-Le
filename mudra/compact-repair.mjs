export const maxCompactMove=.109;
const axes=['x','y','z'];
const hands=['leftHand','rightHand'];
const maxPosition=1.5;
const tuckProfiles=[[.14,.9684,.8857],[.30,.958,.9714],[.14,.79,.9286],[.40,.926,.8571]];
// Pose-independent compact starts. Use the contact report to select already-
// curled, crossing digits. The original gesture determines all other digits.
export function* compactSeeds(start,folded,limitsFor){
  const a=start.leftHand.position,b=start.rightHand.position;
  const vector=axes.map(k=>a[k]-b[k]);
  const length=Math.hypot(...vector);
  const direction=length>.005?vector.map(x=>x/length):[1,0,0];
  const sign=direction[0]<0?-1:1;
  for(const distance of [.109,.092,.067,.038,0]){
    for(const profile of tuckProfiles)for(const yaw of [-2,0,8,-12]){
      const q=structuredClone(start);
      let inBounds=true;
      for(const [i,side] of hands.entries()){
        const s=i===0?1:-1;
        const qHand=q[side];
        axes.forEach((axis,k)=>{
          qHand.position[axis]+=s*distance*direction[k];
          inBounds&&=Math.abs(qHand.position[axis])<=maxPosition;
        });
        qHand.rotation.y=Math.max(-90,Math.min(90,qHand.rotation.y+yaw*s*sign));
        for(const digit of folded[side]){
          const l=limitsFor(digit);
          qHand.fingers[digit].flex=[Math.round(l[0].max*profile[0]),
            Math.round(l[1].max*profile[1]),Math.round(l[2].max*profile[2])];
        }
      }
      if(inBounds)yield q;
    }
  }
}
