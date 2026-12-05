export const appearanceProfiles=Object.freeze({
  male:Object.freeze({width:1,length:1,depth:1,digitLength:1,digitGirth:1}),
  female:Object.freeze({width:.88,length:.955,depth:.86,digitLength:1.16,digitGirth:.94})
});
export const appearanceKey='lhs-mudra-hand-appearance-v1';
export const skinToneKey='lhs-mudra-skin-tone-v1';

// Linear material colors preserve the renderer's lighting and matte skin grain.
// Warm uses the original asset color exactly.
export const skinTones=Object.freeze({
  light:Object.freeze([.74,.53,.40]),
  warm:null,
  tan:Object.freeze([.35,.171,.091]),
  deep:Object.freeze([.175,.077,.043])
});

export function normalizeAppearance(value){return value==='female'?'female':'male';}
export function normalizeSkinTone(value){return typeof value==='string'&&Object.hasOwn(skinTones,value)?value:'warm';}

export function captureAppearance(rig){
  const materials=[];
  rig.asset.traverse(mesh=>{
    if(mesh.isSkinnedMesh)materials.push({material:mesh.material,base:mesh.material.color.clone()});
  });
  return {materials,fit:rig.fit.scale.clone(),
    digits:Object.values(rig.digitRoots).map(bone=>({bone,rest:bone.scale.clone()}))};
}

export function applySkinTone(rig,requested){
  const rgb=skinTones[normalizeSkinTone(requested)];
  for(const {material,base} of rig.appearance.materials){
    if(rgb)material.color.setRGB(...rgb);
    else material.color.copy(base);
  }
}

export function applyHandAppearance(rig,requested){
  const config=appearanceProfiles[normalizeAppearance(requested)],look=rig.appearance;
  rig.fit.scale.set(look.fit.x*config.width,look.fit.y*config.length,look.fit.z*config.depth);
  for(const {bone,rest} of look.digits){
    bone.scale.set(rest.x*config.digitGirth,rest.y*config.digitLength,rest.z*config.digitGirth);
  }
  rig.root.updateMatrixWorld(true);
}
