// Find a small relative translation that separates the hand surfaces, without
// editing either wrist rotation or any finger articulation.
const axes=['x','y','z'];
const positionLimit=1.5;
const weights=[1,1.75,1.24]; // Prefer not to change the height of one hand relative to the other.
const grid=[-1,0,1].flatMap(x=>[-1,0,1].flatMap(y=>[-1,0,1].map(z=>[x,y,z]))).filter(v=>v.some(Boolean));

function unit(v){
  const l=Math.hypot(...v);return l>1e-7?v.map(x=>x/l):null;
}
function distribute(pose,relative){
  const a=pose.leftHand.position,b=pose.rightHand.position,l={},r={};
  for(let i=0;i<axes.length;i++){
    const k=axes[i],d=relative[i];
    const lower=Math.max(-positionLimit-a[k],-positionLimit-b[k]-d);
    const upper=Math.min(positionLimit-a[k],positionLimit-b[k]-d);
    if(!Number.isFinite(lower)||!Number.isFinite(upper)||lower>upper)return null;
    const move=Math.min(upper,Math.max(lower,-d/2));
    l[k]=a[k]+move;r[k]=b[k]+move+d;
  }
  return [l,r];
}

export function* scanOverlapRepair(pose,intersects,maxMove=Infinity){
  if(!intersects([0,0,0]))return {status:'clean'};
  const a=pose.leftHand.position,b=pose.rightHand.position;
  const outward=unit(axes.map(k=>b[k]-a[k]))||[-1,0,0];
  const dirs=[outward,...grid.map(unit)].map(v=>v.map(x=>+x.toFixed(6)));
  const unique=dirs.filter((v,i)=>i===dirs.findIndex(d=>d.every((x,j)=>x===v[j])));
  const byCost=unique.map(v=>({unit:v,ratio:Math.hypot(...v.map((x,i)=>x*weights[i]))}));
  function candidate(d,cost){
    const rel=d.unit.map(x=>x*cost/d.ratio);
    const placement=distribute(pose,rel);
    if(!placement)return null;
    const moved=Math.max(Math.hypot(...axes.map(k=>placement[0][k]-a[k])),Math.hypot(...axes.map(k=>placement[1][k]-b[k])));
    return moved<=maxMove&&!intersects(rel)?{placement,rel,cost}:null;
  }
  let prior=0;
  for(const cost of [.012,.024,.043,.069,.10,.14,.19,.25,.33,.43,.56,.72,.92,1.17,1.47,1.85,2.35,2.95,3.75]){
    if(cost>maxMove*4)break;
    let best=null;
    for(const d of byCost){
      yield;
      let found=candidate(d,cost);if(!found)continue;
      let low=prior,high=cost;
      for(let i=0;i<8;i++){
        yield;
        const mid=(low+high)/2,tryPose=candidate(d,mid);
        if(tryPose){high=mid;found=tryPose;}else low=mid;
      }
      // Give the surfaces a tiny numerical margin if there is room to do so.
      found=candidate(d,found.cost+.0008)||found;
      if(!best||found.cost<best.cost)best=found;
    }
    if(best){
      const next=structuredClone(pose);
      [next.leftHand.position,next.rightHand.position]=best.placement;
      const maxMove=Math.max(...[next.leftHand,next.rightHand].map((h,i)=>Math.hypot(...axes.map(k=>h.position[k]-[a,b][i][k]))));
      return {status:'fixed',pose:next,maxMove};
    }
    prior=cost;
  }
  return {status:'blocked'};
}

export function findOverlapRepair(...args){
  const scan=scanOverlapRepair(...args);
  let step;do{step=scan.next()}while(!step.done);
  return step.value;
}
