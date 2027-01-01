(() => {
'use strict';
// Palm coordinates: index knuckle at x=.25, little knuckle at x=.75,
// knuckle row at y=.40, wrist at y=.80. The frame follows the detected hand.
const guides=Object.freeze({
  heart:[[.75,.44],[.68,.45],[.59,.45],[.50,.44],[.41,.43],[.33,.42],[.27,.43]],
  head:[[.28,.49],[.37,.51],[.47,.53],[.57,.55],[.67,.58],[.76,.61]],
  life:[[.30,.46],[.35,.51],[.40,.56],[.44,.62],[.46,.68],[.48,.74],[.50,.79]]
});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function palmFrame(landmarks,w,h){
  if(!Array.isArray(landmarks)||landmarks.length!==21||w<80||h<80)return null;
  if(landmarks.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)||!Number.isFinite(p.z)))return null;
  const p=landmarks.map(v=>({x:v.x*w,y:v.y*h}));
  if([0,2,5,9,13,17].some(i=>p[i].x<0||p[i].x>w||p[i].y<0||p[i].y>h))return null;
  const index=p[5],pinky=p[17],wrist=p[0],center={x:(index.x+pinky.x)/2,y:(index.y+pinky.y)/2};
  const u={x:pinky.x-index.x,y:pinky.y-index.y},v={x:wrist.x-center.x,y:wrist.y-center.y};
  const width=Math.hypot(u.x,u.y),length=Math.hypot(v.x,v.y),det=u.x*v.y-u.y*v.x;
  if(width<40||length/width<.48||length/width>2.2||Math.abs(det)/(width*length)<.65)return null;
  // Require an open hand. Finger tips should extend beyond their proximal joints.
  let extended=0;
  for(const [m,pip,tip] of [[5,6,8],[9,10,12],[13,14,16],[17,18,20]])
    if(distance(p[tip],wrist)>distance(p[pip],wrist)*1.08&&distance(p[tip],p[m])>width*.28)extended++;
  if(extended<3)return null;
  const project=([x,y])=>({x:center.x+((x-.5)/.5)*u.x+((y-.4)/.4)*v.x,
    y:center.y+((x-.5)/.5)*u.y+((y-.4)/.4)*v.y});
  return {project,width};
}
function suggestPalmLines(image,landmarks){
  const empty=()=>({heart:[],head:[],life:[]});
  const {width:w,height:h,data}=image||{};
  if(!Number.isInteger(w)||!Number.isInteger(h)||!data||data.length!==w*h*4)return empty();
  const frame=palmFrame(landmarks,w,h);
  if(!frame)return empty();
  const gray=new Float32Array(w*h);
  for(let i=0,j=0;i<gray.length;i++,j+=4)gray[i]=.2126*data[j]+.7152*data[j+1]+.0722*data[j+2];
  function sample(x,y){
    if(x<1||y<1||x>=w-1||y>=h-1)return NaN;
    const a=Math.floor(x),b=Math.floor(y),dx=x-a,dy=y-b,i=b*w+a;
    return (gray[i]*(1-dx)+gray[i+1]*dx)*(1-dy)+(gray[i+w]*(1-dx)+gray[i+w+1]*dx)*dy;
  }
  const deltas=[.009,.018,.032].map(x=>clamp(frame.width*x,1.5,12)),range=frame.width*.10,steps=25;
  function trace(guide){
    const nodes=guide.flatMap((q,i)=>i===guide.length-1?[q]:[q,[(q[0]+guide[i+1][0])/2,(q[1]+guide[i+1][1])/2]]).map(frame.project);
    const bands=nodes.map((p,i)=>{
      const a=nodes[Math.max(0,i-1)],b=nodes[Math.min(nodes.length-1,i+1)];
      const len=Math.hypot(b.x-a.x,b.y-a.y),tx=(b.x-a.x)/len,ty=(b.y-a.y)/len,nx=-ty,ny=tx;
      return Array.from({length:steps},(_,j)=>{
        const offset=(j/(steps-1)*2-1)*range,x=p.x+nx*offset,y=p.y+ny*offset;
        let strength=0;
        for(const along of [-1,0,1]){
          const xx=x+tx*along,yy=y+ty*along,c=sample(xx,yy);
          const ridge=Math.max(...deltas.map(delta=>Math.min(
            sample(xx+nx*delta,yy+ny*delta),sample(xx-nx*delta,yy-ny*delta))-c-delta*.12));
          strength+=ridge;
        }
        return {x,y,offset,strength:strength/3};
      });
    });
    let scores=bands[0].map(p=>Number.isFinite(p.strength)?clamp(p.strength,-8,24)-Math.abs(p.offset)/range*1.2:-Infinity);
    const parents=[];
    for(let i=1;i<bands.length;i++){
      const next=[];parents[i]=[];
      for(let j=0;j<steps;j++){
        let best=-Infinity,from=0;
        for(let k=Math.max(0,j-2);k<=Math.min(steps-1,j+2);k++){
          const s=scores[k]-Math.abs(k-j)*.8;
          if(s>best){best=s;from=k;}
        }
        const p=bands[i][j];
        parents[i][j]=from;next[j]=Number.isFinite(p.strength)?best+clamp(p.strength,-8,24)-Math.abs(p.offset)/range*1.2:-Infinity;
      }
      scores=next;
    }
    let j=scores.indexOf(Math.max(...scores));if(j<0)return [];
    const path=[];
    for(let i=bands.length-1;i>=0;i--){path.unshift(bands[i][j]);if(i>0)j=parents[i][j];}
    // Trim unsupported endpoints instead of extending a crease beyond visible evidence.
    let left=0,right=0;
    while(path.length&&path[0].strength<2&&left<2){path.shift();left++;}
    while(path.length&&path.at(-1).strength<2&&right<2){path.pop();right++;}
    if(path.length<nodes.length*.75)return [];
    const hits=path.filter(p=>p.strength>=5).length;
    const avg=path.reduce((s,p)=>s+clamp(p.strength,0,24),0)/path.length;
    const thirds=[0,1,2].map(k=>{const part=path.slice(Math.floor(k*path.length/3),Math.floor((k+1)*path.length/3));return part.reduce((a,p)=>a+clamp(p.strength,0,24),0)/part.length;});
    if(hits<Math.ceil(path.length*.62)||avg<7||Math.min(...thirds)<3||path[0].strength<2||path.at(-1).strength<2)return [];
    return path.filter((_,i)=>i%2===0||i===path.length-1).map(p=>[p.x/w,p.y/h]);
  }
  return Object.fromEntries(Object.entries(guides).map(([key,guide])=>[key,trace(guide)]));
}
const api={guides,palmFrame,suggestPalmLines};
if(typeof module==='object'&&module.exports)module.exports=api;
else globalThis.PalmAtlasLines=api;
})();