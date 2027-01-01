const test=require('node:test'),assert=require('node:assert/strict');
const {guides,palmFrame,suggestPalmLines}=require('./lines.js');
const base=[
  [.50,.82],[.36,.66],[.25,.54],[.19,.43],[.13,.32],
  [.32,.40],[.31,.29],[.30,.21],[.29,.12],
  [.44,.38],[.44,.25],[.44,.16],[.44,.07],
  [.56,.40],[.57,.28],[.58,.19],[.59,.11],
  [.68,.46],[.70,.36],[.72,.29],[.74,.23]
];
function fixture({angle=0,mirror=false,scale=1,dx=0,dy=0,light=false,marks=true}={}){
  const w=640,h=640,c=Math.cos(angle),s=Math.sin(angle);
  const landmarks=base.map(([x,y])=>{
    x=(x-.5)*(mirror?-1:1)*scale;y=(y-.5)*scale;
    return {x:.5+dx+c*x-s*y,y:.5+dy+s*x+c*y,z:0};
  });
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4,v=165+(light?Math.round(35*x/w+20*y/h):0);
    data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
  }
  const f=palmFrame(landmarks,w,h);
  if(marks&&f)for(const guide of Object.values(guides)){
    const points=guide.map(f.project);
    for(let j=1;j<points.length;j++){
      const a=points[j-1],b=points[j],n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)*2);
      for(let t=0;t<=n;t++){
        const x=Math.round(a.x+(b.x-a.x)*t/n),y=Math.round(a.y+(b.y-a.y)*t/n);
        for(let yy=-1;yy<=1;yy++)for(let xx=-1;xx<=1;xx++){
          if(x+xx<0||x+xx>=w||y+yy<0||y+yy>=h)continue;
          const i=((y+yy)*w+x+xx)*4;data[i]=data[i+1]=data[i+2]=92;
        }
      }
    }
  }
  return {width:w,height:h,data,landmarks};
}
test('aligns actual contrast paths under rotation, reflection, scale and translation',()=>{
  for(const opts of [{},{angle:Math.PI/2},{angle:-.65,mirror:true},{scale:.78,dx:.08,dy:-.05,light:true}]){
    const im=fixture(opts),frame=palmFrame(im.landmarks,im.width,im.height);
    assert.ok(frame);
    const found=suggestPalmLines(im,im.landmarks);
    for(const key of Object.keys(guides))assert.ok(found[key].length>=6,JSON.stringify({opts,key}));
  }
});
test('does not invent lines on flat images, illumination gradients or a broad shadow',()=>{
  for(const light of [false,true]){
    const im=fixture({marks:false,light});
    assert.deepEqual(suggestPalmLines(im,im.landmarks),{heart:[],head:[],life:[]});
    for(let y=0;y<im.height;y++)for(let x=0;x<im.width;x++){
      const i=(y*im.width+x)*4;im.data[i]=im.data[i+1]=im.data[i+2]=y<300?205:125;
    }
    assert.deepEqual(suggestPalmLines(im,im.landmarks),{heart:[],head:[],life:[]});
  }
});
test('rejects absent, invalid, cropped and closed landmarks',()=>{
  const im=fixture();
  for(const pts of [null,[],im.landmarks.slice(1),im.landmarks.map((p,i)=>i===0?{...p,x:-1}:p),im.landmarks.map((p,i)=>[8,12,16,20].includes(i)?im.landmarks[0]:p)]){
    assert.equal(palmFrame(pts,im.width,im.height),null);
    assert.deepEqual(suggestPalmLines(im,pts),{heart:[],head:[],life:[]});
  }
  assert.deepEqual(suggestPalmLines({width:0,height:0},im.landmarks),{heart:[],head:[],life:[]});
});
