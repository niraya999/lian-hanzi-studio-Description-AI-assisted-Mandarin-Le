import {Line3,Vector3} from 'three';

// Ignore exact surface contact and sub-pixel crossings. The normalized model
// is ~1.42 units long. 0.001 is about 0.07% of its length.
export const skinTolerance=.001;
export function crossingClassifier(tolerance=skinTolerance){
  const na=new Vector3(),nb=new Vector3(),line=new Line3();
  function straddles(a,n,p){
    const origin=n.dot(p);
    const x=n.dot(a.a)-origin,y=n.dot(a.b)-origin,z=n.dot(a.c)-origin;
    return Math.min(x,y,z)<-tolerance&&Math.max(x,y,z)>tolerance;
  }
  return (a,b)=>{
    a.getNormal(na);b.getNormal(nb);
    if(!straddles(a,nb,b.a)||!straddles(b,na,a.a))return false;
    return a.intersectsTriangle(b,line,true)&&line.distanceSq()>tolerance*tolerance;
  };
}
