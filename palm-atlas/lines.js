(() => {
'use strict';
// Local, conservative contrast tracing. The guide assumes an upright, centered palm.
// These are search corridors, never marks shown as detected without image evidence.
const guides = Object.freeze({
  heart:[[.82,.41],[.74,.42],[.65,.43],[.56,.43],[.48,.41],[.41,.38],[.35,.35]],
  head:[[.27,.47],[.36,.48],[.45,.49],[.54,.51],[.63,.54],[.71,.57],[.77,.59]],
  life:[[.34,.43],[.33,.49],[.28,.55],[.27,.61],[.30,.67],[.35,.73],[.42,.77]]
});
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const guideFor=(key,hand)=>guides[key].map(([x,y])=>[hand==='left'?1-x:x,y]);

function suggestPalmLines(image, hand='right') {
  const {width:w,height:h,data}=image;
  const out=Object.fromEntries(Object.keys(guides).map(key=>[key,[]]));
  if(w<80||h<80||!data||data.length!==w*h*4)return out;
  const gray=new Float32Array(w*h);
  for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=.2126*data[j]+.7152*data[j+1]+.0722*data[j+2];
  const at=(x,y)=>gray[clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1)];
  const s=Math.min(w,h), half=clamp(Math.round(s*.045),5,22), delta=clamp(Math.round(s*.009),2,5);
  const states=Array.from({length:half*2+1},(_,i)=>i-half);
  for(const key of Object.keys(out)) {
    const guide=guideFor(key,hand).map(([x,y])=>[x*w,y*h]);
    const centers=guide.flatMap(([x,y],i)=>{
      if(i===guide.length-1)return [[x,y]];
      const [a,b]=guide[i+1];return [[x,y],[(x+a)/2,(y+b)/2]];
    });
    const bands=centers.map(([x,y],i)=>{
      const [a,b]=centers[Math.max(0,i-1)], [c,d]=centers[Math.min(centers.length-1,i+1)];
      const theta=Math.atan2(d-b,c-a), nx=-Math.sin(theta), ny=Math.cos(theta), tx=Math.cos(theta), ty=Math.sin(theta);
      return states.map(offset=>{
        const px=x+nx*offset,py=y+ny*offset;
        let score=0;
        for(const t of [-2,0,2]){
          const u=px+t*tx,v=py+t*ty;
          score+=Math.min(at(u+nx*delta,v+ny*delta),at(u-nx*delta,v-ny*delta))-at(u,v);
        }
        return {x:px/w,y:py/h,strength:score/3};
      });
    });
    let costs=bands[0].map((p,j)=>clamp(p.strength,0,35)-Math.abs(states[j])*.18);
    const parents=[];
    for(let i=1;i<bands.length;i++) {
      const next=[];
      parents[i]=[];
      for(let j=0;j<states.length;j++){
        let best=-Infinity,from=0;
        const step=Math.max(2,Math.round(half*.45));
        for(let k=Math.max(0,j-step);k<=Math.min(states.length-1,j+step);k++){
          const cost=costs[k]-Math.abs(k-j)*1.1;
          if(cost>best){best=cost;from=k;}
        }
        parents[i][j]=from;next[j]=best+clamp(bands[i][j].strength,0,35)-Math.abs(states[j])*.18;
      }
      costs=next;
    }
    const path=[];
    let j=costs.indexOf(Math.max(...costs));
    for(let i=bands.length-1;i>=0;i--){path.unshift(bands[i][j]);if(i>0)j=parents[i][j];}
    const hits=path.filter(p=>p.strength>=9).length;
    const average=path.reduce((sum,p)=>sum+clamp(p.strength,0,30),0)/path.length;
    if(hits>=Math.ceil(path.length*.69)&&average>=12&&path[0].strength>=5&&path.at(-1).strength>=5){
      out[key]=path.filter((_,i)=>i%2===0).map(({x,y})=>[x,y]);
    }
  }
  return out;
}

const api={guideFor,suggestPalmLines};
if(typeof module==='object'&&module.exports)module.exports=api;
else globalThis.PalmAtlasLines=api;
})();
