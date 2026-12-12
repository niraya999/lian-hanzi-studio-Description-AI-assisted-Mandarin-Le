const test=require('node:test'), assert=require('node:assert/strict');
const {guideFor,suggestPalmLines}=require('./lines.js');
function fixture(key,hand='right'){
  const width=400,height=520,data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<data.length;i+=4){data[i]=data[i+1]=data[i+2]=183;data[i+3]=255;}
  if(key){
    const nodes=guideFor(key,hand).map(([x,y])=>[Math.round(x*width),Math.round(y*height)]);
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
