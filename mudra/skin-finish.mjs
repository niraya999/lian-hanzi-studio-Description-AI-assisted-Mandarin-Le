import { DataTexture, Float32BufferAttribute, RGBAFormat, RepeatWrapping, LinearMipmapLinearFilter, Vector3 } from 'three';

const cache=new WeakMap();
function poreNormals(){
  const dim=256,h=new Float32Array(dim*dim),raw=new Uint8Array(dim*dim*4);
  let seed=53842;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<h.length;i++)h[i]=(random()-.5)*.30;
  for(let k=0;k<3100;k++){
    const x=Math.floor(random()*dim),y=Math.floor(random()*dim);
    h[y*dim+x]-=.28;
  }
  const at=(x,y)=>h[(y+dim)%dim*dim+(x+dim)%dim];
  for(let y=0;y<dim;y++)for(let x=0;x<dim;x++){
    const dx=(at(x+1,y)-at(x-1,y))*.42,dy=(at(x,y+1)-at(x,y-1))*.42;
    const inv=1/Math.sqrt(1+dx*dx+dy*dy),i=(y*dim+x)*4;
    raw[i]=Math.round(127.5*(1+dx*inv));raw[i+1]=Math.round(127.5*(1+dy*inv));
    raw[i+2]=Math.round(127.5*(1+inv));raw[i+3]=255;
  }
  const tex=new DataTexture(raw,dim,dim,RGBAFormat);
  tex.name='Subtle procedural skin grain';tex.wrapS=tex.wrapT=RepeatWrapping;
  tex.generateMipmaps=true;tex.minFilter=LinearMipmapLinearFilter;tex.needsUpdate=true;
  return tex;
}
const pores=poreNormals();
const point=new Vector3(),normal=new Vector3();
const scatter=(x,y,z)=>Math.sin(6.3*x+8.7*y+5.5*z)*.61+Math.cos(10.4*x-5.1*y+7*z)*.39;
export function matteSkin(mesh){
  let geo=cache.get(mesh.geometry);
  if(!geo){
    const original=mesh.geometry;
    geo=original.clone();geo.computeBoundingBox();
    const box=geo.boundingBox,size=box.getSize(new Vector3());
    const p=geo.attributes.position,n=geo.attributes.normal,colors=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      point.fromBufferAttribute(p,i).sub(box.min).divide(size).multiplyScalar(2);
      normal.fromBufferAttribute(n,i).transformDirection(mesh.matrixWorld);
      // The rest asset has its palm below and nails above. The surface is matte,
      // with subtle low-frequency warmth and close-grained, seam-free variation.
      const palm=Math.max(0,-normal.y);
      const fine=scatter(point.x*38,point.y*38,point.z*38)*.017;
      const broad=scatter(point.x,point.y,point.z)*.048;
      const val=.825+broad+fine;
      colors[i*3]=val+.064*palm;
      colors[i*3+1]=val-.021*palm+.017*Math.sin(point.z*8+point.x);
      colors[i*3+2]=val-.022*palm;
    }
    geo.setAttribute('color',new Float32BufferAttribute(colors,3));cache.set(original,geo);
  }
  mesh.geometry=geo;
  const m=mesh.material.clone();m.vertexColors=true;m.roughness=.91;m.metalness=0;m.normalMap=pores;m.normalScale.set(.35,.35);m.needsUpdate=true;
  mesh.material=m;
}
