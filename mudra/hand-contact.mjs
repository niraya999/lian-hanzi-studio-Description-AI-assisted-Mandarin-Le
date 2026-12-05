// The acceleration tree tracks the actual skinned triangle surfaces, not hand centers.
import { Box3, Matrix4, Vector3 } from 'three';
import { MeshBVH, StaticGeometryGenerator } from 'https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js';

export function buildContactGate(left,right){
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
    return {rig,meshes,generator,geometry,tree,box:new Box3(),signature:''};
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
      if(a.intersectsTriangle(b,null,true))hits++;
      return hits>=(depth?1800:1);
    }});
    return hits;
  }
  function intersectsOffset(pose,[x,y,z]){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    delta.set(x,y,z);
    if(!l.box.intersectsBox(shifted.copy(r.box).translate(delta)))return false;
    return l.tree.bvhcast(r.tree,translation.makeTranslation(x,y,z),{
      intersectsTriangles:(a,b)=>a.intersectsTriangle(b,null,true)
    });
  }
  return {measure,intersectsOffset};
}
