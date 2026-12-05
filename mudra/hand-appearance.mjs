import { Color, Float32BufferAttribute, Matrix3, Vector3 } from 'three';

export const appearanceProfiles=Object.freeze({
  male:Object.freeze({width:1,length:1,depth:1,digitLength:1,digitGirth:1}),
  female:Object.freeze({width:.88,length:.955,depth:.86,digitLength:1.16,digitGirth:.94})
});
export const appearanceKey='lhs-mudra-hand-appearance-v1';

const nailProfiles={
  index:[.0220,.0077,.0001,.0049],
  middle:[.0214,.0071,-.0009,.0046],
  pinky:[.0166,.0061,.0004,.0038],
  ring:[.0224,.0076,-.0005,.0047],
  thumb:[.0216,.0091,.0028,.0059]
};
const polish=new Color('#ae476e');
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
const finishCache=new WeakMap();
const slots=['getX','getY','getZ','getW'];

export function normalizeAppearance(value){return value==='female'?'female':'male';}

function roseGeometry(mesh){
  if(finishCache.has(mesh.geometry))return finishCache.get(mesh.geometry);
  const base=mesh.geometry,geometry=base.clone();
  const {position,normal,skinIndex,skinWeight,color}=base.attributes;
  const output=new Float32Array(position.count*3);
  const nailBones=mesh.skeleton.bones.map((bone,index)=>{
    const match=/^(index|middle|pinky|ring|thumb)_03_r$/.exec(bone.name);
    if(!match)return null;
    const inverse=mesh.skeleton.boneInverses[index];
    return {inverse,normal:new Matrix3().getNormalMatrix(inverse),parameters:nailProfiles[match[1]]};
  });
  const inBone=new Vector3(),facing=new Vector3();
  for(let vertex=0;vertex<position.count;vertex++){
    let amount=0;
    for(const slot of slots){
      const weight=skinWeight[slot](vertex),tip=nailBones[skinIndex[slot](vertex)];
      if(!tip||weight<.15)continue;
      const [center,halfLength,centerZ,halfWidth]=tip.parameters;
      inBone.fromBufferAttribute(position,vertex).applyMatrix4(tip.inverse);
      facing.fromBufferAttribute(normal,vertex).applyNormalMatrix(tip.normal);
      // Paint the dorsal half of each distal phalanx, clipped to a softly
      // squared oval so polish does not wrap over onto the fingertip pads.
      const axial=Math.abs((inBone.y-center)/halfLength),lateral=Math.abs((inBone.z-centerZ)/halfWidth);
      const shape=axial**3+lateral**3;
      amount=Math.max(amount,smooth(.35,.8,-facing.x)*(1-smooth(.70,1.05,shape))*smooth(.15,.72,weight));
    }
    const offset=vertex*3;
    const tint=mesh.material.color;
    const highlight=.9+.17*(normal.getY(vertex)*.5+.5);
    output[offset]=color.getX(vertex)*tint.r*(1-amount)+polish.r*highlight*amount;
    output[offset+1]=color.getY(vertex)*tint.g*(1-amount)+polish.g*highlight*amount;
    output[offset+2]=color.getZ(vertex)*tint.b*(1-amount)+polish.b*highlight*amount;
  }
  geometry.setAttribute('color',new Float32BufferAttribute(output,3));
  finishCache.set(base,geometry);
  return geometry;
}

export function captureAppearance(rig){
  const meshes=[];
  rig.asset.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const neutralMaterial=mesh.material,roseMaterial=neutralMaterial.clone();
    roseMaterial.color.setRGB(1,1,1);roseMaterial.name='Skin · rose nail finish';
    meshes.push({mesh,neutral:mesh.geometry,neutralMaterial,roseMaterial,rose:null});
  });
  return {meshes,fit:rig.fit.scale.clone(),
    digits:Object.values(rig.digitRoots).map(bone=>({bone,rest:bone.scale.clone()}))};
}

export function applyHandAppearance(rig,requested){
  const selected=normalizeAppearance(requested),config=appearanceProfiles[selected],look=rig.appearance;
  rig.fit.scale.set(look.fit.x*config.width,look.fit.y*config.length,look.fit.z*config.depth);
  for(const {bone,rest} of look.digits){
    bone.scale.set(rest.x*config.digitGirth,rest.y*config.digitLength,rest.z*config.digitGirth);
  }
  for(const entry of look.meshes){
    const {mesh}=entry;
    if(selected==='female'){
      entry.rose??=roseGeometry(mesh);
      mesh.geometry=entry.rose;mesh.material=entry.roseMaterial;
    }else{
      mesh.geometry=entry.neutral;mesh.material=entry.neutralMaterial;
    }
  }
  rig.root.updateMatrixWorld(true);
}
