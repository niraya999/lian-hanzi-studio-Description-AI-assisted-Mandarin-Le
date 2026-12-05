import { crossingClassifier } from './contact-kind.mjs?v=1';
// The acceleration tree tracks the actual skinned triangle surfaces, not hand centers.
import { Box3, Matrix4, Vector3 } from 'three';
import { MeshBVH, StaticGeometryGenerator } from 'https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js';

export function buildContactGate(left,right){
  const crosses=crossingClassifier();
  const identity=new Matrix4(),translation=new Matrix4(), shifted=new Box3(),delta=new Vector3();
  function track(rig){
    const meshes=[];
    rig.asset.traverse(obj=>{if(obj.isSkinnedMesh)meshes.push(obj)});
    if(!meshes.length)throw new Error('No skin mesh for hand contact checking');
    const generator=new StaticGeometryGenerator(meshes);
    generator.attributes=['position'];
    generator.useGroups=false;
    rig.root.updateMatrixWorld(true);
    for(const mesh of meshes)mesh.skeleton.update();
    const geometry=generator.generate();
    const tree=new MeshBVH(geometry,{indirect:true});
    // The bundled hand uses one skin mesh. Use the skin weights to identify
    // the actual crossing fingers, not whichever hand happens to be selected.
    const labels=[];
    if(meshes.length===1){
      const mesh=meshes[0],index=mesh.geometry.index,si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight;
      const joints={index:'index',middle:'middle',ring:'ring',pinky:'little',thumb:'thumb'};
      const names=mesh.skeleton.bones.map(b=>joints[b.name.split('_')[0]]||'palm');
      const slot=['getX','getY','getZ','getW'];
      if(index&&si&&sw)for(let t=0;t<index.count;t+=3){
        const sums={};
        for(let j=0;j<3;j++){
          const v=index.getX(t+j);
          for(const key of slot){
            const name=names[si[key](v)]||'palm';
            sums[name]=(sums[name]||0)+sw[key](v);
          }
        }
        labels[t/3]=Object.entries(sums).sort((a,b)=>b[1]-a[1])[0]?.[0]||'palm';
      }
    }
    return {rig,meshes,generator,geometry,tree,labels,box:new Box3(),signature:''};
  }
  const l=track(left),r=track(right);
  function refit(body,hand){
    const signature=JSON.stringify(hand);
    if(signature===body.signature)return;
    body.rig.root.updateMatrixWorld(true);
    for(const mesh of body.meshes)mesh.skeleton.update();
    body.generator.generate(body.geometry);
    body.tree.refit();
    body.tree.getBoundingBox(body.box);
    body.signature=signature;
  }
  function measure(pose,depth=false){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    if(!l.box.intersectsBox(r.box))return 0;
    let hits=0;
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b)=>{
      if(crosses(a,b))hits++;
      return hits>=(depth?1800:1);
    }});
    return hits;
  }
  function intersectsOffset(pose,[x,y,z]){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    delta.set(x,y,z);
    if(!l.box.intersectsBox(shifted.copy(r.box).translate(delta)))return false;
    return l.tree.bvhcast(r.tree,translation.makeTranslation(x,y,z),{
      intersectsTriangles:crosses
    });
  }
  function profile(pose){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    const counts={leftHand:{},rightHand:{}};
    if(!l.box.intersectsBox(r.box))return counts;
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b,i,j)=>{
      if(crosses(a,b))for(const [key,body,raw] of [['leftHand',l,i],['rightHand',r,j]]){
        const digit=body.labels[body.tree.resolveTriangleIndex(raw)]||'palm';
        counts[key][digit]=(counts[key][digit]||0)+1;
      }
      return false;
    }});
    return counts;
  }
  return {measure,intersectsOffset,profile};
}
