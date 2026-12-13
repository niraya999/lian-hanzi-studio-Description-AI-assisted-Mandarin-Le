const test=require('node:test'), assert=require('node:assert/strict');
const {guideFor,suggestPalmLines}=require('./lines.js');
function fixture(key,hand='right', frame=[1,1,0,0]){
  const width=400,height=520,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4){data[i]=data[i+1]=data[i+2]=183;data[i+3]=255;}
  if(key){
    const [sx,sy,dx,dy]=frame;
    const nodes=guideFor(key,hand).map(([x,y])=>[Math.round(((x-.5)*sx+.5+dx)*width),Math.round(((y-.53)*sy+.53+dy)*height)]);
    for(let i=1;i<nodes.length;i++){
      const [a,b]=nodes[i-1],[c,d]=nodes[i];
      const n=Math.ceil(Math.hypot(c-a,d-b));
      for(let t=0;t<=n;t++){
        const x=Math.round(a+(c-a)*t/n),y=Math.round(b+(d-b)*t/n);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const p=((y+dy)*width+x+dx)*4;data[p]=data[p+1]=data[p+2]=109;
        }
      }
    }
  }
  return {width,height,data};
}
test('does not fabricate creases on a flat image',()=>assert.deepEqual(suggestPalmLines(fixture()),{heart:[],head:[],life:[]}));
test('traces image evidence in the correct corridor and leaves others blank',()=>{
  for(const hand of ['left','right'])for(const key of ['heart','head','life']){
    const out=suggestPalmLines(fixture(key,hand),hand);
    assert.ok(out[key].length>=6,hand+'/'+key+' was not traced');
    for(const other of Object.keys(out).filter(x=>x!==key))assert.deepEqual(out[other],[]);
    assert.ok(out[key].every(p=>p.every(n=>n>=0&&n<=1)));
  }
});
test('does not report any line for invalid dimensions',()=>assert.deepEqual(suggestPalmLines({width:0,height:0}),{heart:[],head:[],life:[]}));

test('auto-traces a palm crease displaced about 7% down without a manual crop',()=>{
  for(const hand of ['left','right']){
    const out=suggestPalmLines(fixture('heart',hand,[1,1,0,.067]),hand);
    assert.ok(out.heart.length>=6);
    out.heart.forEach(([x,y],i)=>{
      assert.ok(Math.abs(x-guideFor('heart',hand)[i][0])<.025);
      assert.ok(Math.abs(y-guideFor('heart',hand)[i][1]-.067)<.025);
    });
    assert.deepEqual(out.head,[]);
    assert.deepEqual(out.life,[]);
  }
});
test('a broad shadow edge does not count as a crease',()=>{
  const img=fixture();
  for(let y=0;y<img.height;y++)for(let x=0;x<img.width;x++){
    const i=(y*img.width+x)*4;
    img.data.fill(y < 280 ? 210 : 125,i,i+3);
  }
  assert.deepEqual(suggestPalmLines(img),{heart:[],head:[],life:[]});
});
