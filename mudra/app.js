import { appearanceKey, skinToneKey, normalizeAppearance, normalizeSkinTone, captureAppearance, applyHandAppearance, applySkinTone } from './hand-appearance.mjs?v=2';
import { drawSplitTitles, splitPanels } from './dual-preview.mjs?v=1';
import { startVideo, supportsVideoExport, videoName } from './video-export.mjs?v=2';
import { chooseClearance, motionProgress, sameGesture, transitionFrame } from './transition.mjs?v=1';
import { counts, total, hands, eligibleControls, localAcceptance, jointTrials, weaveTrials } from './local-contact-repair.mjs?v=2';
import { acceptsThumbRepair, isThumbPair, thumbCandidates } from './thumb-repair.mjs?v=2';
import { compactFitCheck } from './contact-fit.mjs?v=1';
import { compactSeeds, maxCompactMove } from './compact-repair.mjs?v=1';
import { splitContact, fitContactSteps } from './paired-repair.mjs?v=1';
import { scanOverlapRepair } from './overlap-fix.mjs?v=3';
import { matteSkin } from './skin-finish.mjs?v=1';
import { digits as fingers, limitsFor, spreadLimit, enforceFingerLimits } from './joint-limits.mjs?v=1';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { clone as cloneSkinnedScene } from 'three/addons/utils/SkeletonUtils.js';

const $ = (s) => document.querySelector(s);
const sceneHost = $('#scene'), labelHost = $('#jointLabels');
const labels = {thumb:'Thumb',index:'Index',middle:'Middle',ring:'Ring',little:'Little'};
const colors = {skin:0xd2aa82, joint:0xd8b18a, nail:0xf0d6be, gold:0xd2ad72};
let scene, camera, renderer, orbit, modelRoot, rigs={}, resizeObserver, autoRotate=false, skeletonVisible=false, labelsVisible=false, modelReady=Promise.resolve(false), masterHandAsset=null;
let contacts=null,contactHits=0,contactBlocked=false,contactFailed=false;
let repairJob=null,importSerial=0,transition=null,videoSerial=0,videoUrl=null,anjaliEdit=null;
let splitView=false,singleQuickView=null,handAppearance='male',skinTone='warm';
try{
  handAppearance=normalizeAppearance(localStorage.getItem(appearanceKey));
  skinTone=normalizeSkinTone(localStorage.getItem(skinToneKey));
}catch{}
const splitCameras=[],viewportSize=new THREE.Vector2();
const anjaliStartKey='lhs-vajra-mudra-anjali-start-v1';
let activeHand='left', activeFinger='thumb', undoStack=[], redoStack=[], pointerEdit=false;

// Built-in editing preset, separate from the unverified Di Mu reference.
const defaultCamera='thumb-side';
const cameraDirections={front:[0,.03,1],back:[0,.03,-1],left:[-1,.03,0],right:[1,.03,0],top:[0,1,.001],bottom:[0,-1,.001],'three-quarter':[.50,.04,.866],'thumb-side':[-.50,.04,-.866]};
const anatomicalLayout='anatomical-v1';
// The bundled, unreflected mesh is anatomically left (verified from palm and nail views).
const handReflection={left:1,right:-1};
const legacyAnjaliJoints={thumb:[40,16],index:[6,2],middle:[-8,1],ring:[-18,0],little:[-35,7]};
const anjaliJoints={thumb:[30.608,5.432],index:[14.631,0],middle:[-2.118,3.109],ring:[-18.715,2.491],little:[-39.919,.555]};
function anjaliHand(mirror,appearance){
  // Pitch both wrists on X, then fit the mirrored palms against the center plane.
  // Hands keep their anatomical identities; neither this fit nor a saved pose rotates the camera.
  const female=appearance==='female';
  return {position:{x:mirror*(female?.135:.122),y:0,z:0},rotation:{x:84.965,y:mirror*6.371,z:-mirror*63.49},
    fingers:Object.fromEntries(fingers.map(f=>{const [spread,flex]=female&&f==='thumb'?[32,3]:anjaliJoints[f];return [f,{spread:mirror*spread,flex:[flex,0,0]}]}))};
}
const defaultPose = (appearance=handAppearance) => ({
  schemaVersion:'lhs-mudra-pose/1.0', rigHandedness:anatomicalLayout, flexConvention:'palm-v1', mudraId:'ANJALI_STUDIO_PRESET_V1', name:'Añjali Mudra · studio preset',
  status:'STUDIO PRESET', verified:false, savedAt:null,
  leftHand:anjaliHand(1,appearance),rightHand:anjaliHand(-1,appearance),
  cameraPreset:defaultCamera, animationKeyframes:[]
});
function adaptBuiltInAnjali(candidate,appearance){
  if(candidate.mudraId!=='ANJALI_STUDIO_PRESET_V1'||!candidate.leftHand?.fingers||!candidate.rightHand?.fingers)return candidate;
  if(!['male','female'].some(style=>sameGesture(defaultPose(style),candidate)))return candidate;
  const {leftHand,rightHand}=defaultPose(appearance);
  return {...candidate,leftHand,rightHand};
}
let pose=defaultPose();
function anjaliStartPose(){
  const fallback=defaultPose();
  try{
    const custom=JSON.parse(localStorage.getItem(anjaliStartKey));
    if(!custom)return fallback;
    validateImport(custom);
    const fitted={...fallback,leftHand:custom.leftHand,rightHand:custom.rightHand};
    enforceFingerLimits(fitted);
    return fitted;
  }catch{return fallback;}
}
function withAnatomicalLabels(saved){
  if(saved.rigHandedness===anatomicalLayout)return saved;
  // Legacy JSON assigned the two meshes to the opposite fields. Moving the complete
  // transforms with their original meshes keeps legacy handedness intact.
  return {...saved,rigHandedness:anatomicalLayout,leftHand:saved.rightHand,rightHand:saved.leftHand};
}
function isUneditedAnjali(saved){
  if(saved.mudraId!=='ANJALI_STUDIO_PRESET_V1')return false;
  const same=(a,b,keys)=>keys.every(k=>a?.[k]===b[k]);
  const axes=['x','y','z'];
  if(saved.flexConvention==='palm-v1')return false;
  const variants=saved.rigHandedness===anatomicalLayout?['anatomical']:['fitted','initial','opposite-view','y180'];
  return variants.some(variant=>[-1,1].every(sign=>{
    const d=saved[variant==='anatomical'?(sign>0?'leftHand':'rightHand'):(sign<0?'leftHand':'rightHand')];
    const current={position:{x:sign*.10,y:0,z:0},rotation:{x:85.16,y:sign*6.95,z:-sign*65.32}};
    const position=variant==='anatomical'?current.position:{x:(variant==='initial'||variant==='fitted'?sign:-sign)*(variant==='fitted'?.251:.245),y:0,z:0};
    const rotation=variant==='anatomical'?current.rotation:variant==='fitted'?{x:92.49,y:sign*10.12,z:sign*95.95}:variant==='opposite-view'?
      {x:99.07,y:-sign*11.46,z:-sign*86.55}:{x:80.93,y:sign*11.46,z:sign*93.45};
    return same(d.position,position,axes)&&same(d.rotation,rotation,axes)&&fingers.every(f=>{
      const actual=d.fingers?.[f], [spread,flex]=legacyAnjaliJoints[f], expected={spread:sign*spread,flex:[flex,0,0]};
      return actual?.spread===expected.spread&&Array.isArray(actual.flex)&&actual.flex.length===3&&same(actual.flex,expected.flex,[0,1,2]);
    });
  }));
}

function init3d(){
  try{
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x17181a);
    camera=new THREE.PerspectiveCamera(35,1,.05,100); camera.position.set(0,.05,4.7);
    const splitTarget=new THREE.Vector3(0,.05,0);
    for(const key of ['front','left']){
      const view=new THREE.PerspectiveCamera(35,1,.05,100);
      view.position.copy(splitTarget).add(new THREE.Vector3(...cameraDirections[key]).normalize().multiplyScalar(4.95));
      view.lookAt(splitTarget);
      splitCameras.push(view);
    }
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7)); renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.15;
    sceneHost.appendChild(renderer.domElement);
    orbit=new OrbitControls(camera,renderer.domElement); orbit.target.set(0,.05,0); orbit.enableDamping=true; orbit.dampingFactor=.08; orbit.screenSpacePanning=true; orbit.minDistance=2.1; orbit.maxDistance=8;
    setView(pose.cameraPreset);
    orbit.addEventListener('start',()=>reflectQuickView(null));
    scene.add(new THREE.HemisphereLight(0xf6eee6,0x555966,2.12));
    const key=new THREE.DirectionalLight(0xffece0,2.05); key.position.set(-2.5,3.5,4); scene.add(key);
    const fill=new THREE.DirectionalLight(0xc6d6ff,1.1); fill.position.set(3,-1,2); scene.add(fill);
    const rim=new THREE.DirectionalLight(0xf3d8c6,.75); rim.position.set(0,2,-3); scene.add(rim);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(2.4,48),new THREE.MeshStandardMaterial({color:0x242323,roughness:.9})); floor.rotation.x=-Math.PI/2; floor.position.y=-.78; scene.add(floor);
    modelRoot=new THREE.Group(); modelRoot.name='LHS Anatomical Master Hand Rig · CC0'; scene.add(modelRoot);
    attachControls(); resizeObserver=new ResizeObserver(resize); resizeObserver.observe(sceneHost); resize();
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) $('#reduceMotion').checked=true;
    modelReady=loadMasterHandAsset().then(async asset=>{
      masterHandAsset=asset;
      rigs.left=buildAnatomicalHand('left',asset.scene);
      rigs.right=buildAnatomicalHand('right',asset.scene);
      for(const rig of Object.values(rigs)){
        applyHandAppearance(rig,handAppearance);
        applySkinTone(rig,skinTone);
      }
      applyPose(pose); updateControls();
      try{
        const {buildContactGate}=await import('./hand-contact.mjs?v=10');
        contacts=buildContactGate(rigs.left,rigs.right);
        contactHits=contacts.measure(pose,true);
      }catch(err){contacts=null;contactFailed=true;console.warn('Hand collision check unavailable',err);}
      $('#sceneLoader').hidden=true; $('#playTransition').disabled=false; $('#exportTransition').disabled=false; $('#editAnjaliStart').disabled=false; $('#splitView').disabled=false; updateCollision();
      return true;
    }).catch(err=>{
      console.error(err); $('#sceneLoader').hidden=true; $('#sceneError').hidden=false;
      $('#sceneError').textContent='The anatomical hand model could not be loaded. Reload the page to retry.';
      return false;
    });
    if(window.__mudraTest)window.__mudraTest.modelReady=modelReady;
    requestAnimationFrame(animate);
  }catch(err){ console.error(err); $('#sceneLoader').hidden=true; $('#sceneError').hidden=false; }
}

async function loadMasterHandAsset(){
  const response=await fetch(new URL('./assets/hand-posable.glb.b64',import.meta.url));
  if(!response.ok)throw new Error('Master hand asset request failed: '+response.status);
  const encoded=(await response.text()).replace(/\s+/g,'');
  const binary=atob(encoded),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return await new Promise((resolve,reject)=>new GLTFLoader().parse(bytes.buffer,'',resolve,reject));
}

function buildAnatomicalHand(side,sourceScene){
  const mirror=handReflection[side],root=new THREE.Group(); root.name=side+' anatomical hand wrist'; modelRoot.add(root);
  const asset=cloneSkinnedScene(sourceScene); asset.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(asset),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  if(bounds.isEmpty()||size.y<.01)throw new Error('The master hand has invalid dimensions.');
  asset.traverse(obj=>{if(obj.isSkinnedMesh)matteSkin(obj)});
  asset.position.sub(center);
  const fit=new THREE.Group(); fit.name=side+' anatomical hand asset'; fit.scale.set(mirror*1.42/size.y,1.42/size.y,1.42/size.y); fit.add(asset); root.add(fit);
  const wrist=asset.getObjectByName('hand_r');
  const boneNodes=wrist?[wrist]:[];
  const digitRoots={},fingerBones={},restRotations={};
  for(const finger of fingers){
    const anatomicalName=finger==='little'?'pinky':finger;
    const bones=[1,2,3].map(i=>asset.getObjectByName(anatomicalName+'_0'+i+'_r'));
    if(bones.some(b=>!b))throw new Error('Missing '+anatomicalName+' articulation bones in the master hand.');
    digitRoots[finger]=bones[0]; fingerBones[finger]=bones;
    restRotations[finger]=bones.map(b=>b.quaternion.clone());
    boneNodes.push(...bones);
  }
  const markers=[];
  for(const bone of boneNodes){
    const marker=new THREE.Mesh(new THREE.SphereGeometry(.0024,8,6),new THREE.MeshStandardMaterial({color:colors.gold,roughness:.35,metalness:.1}));
    marker.name='joint marker '+bone.name; marker.visible=false; bone.add(marker); markers.push(marker);
  }
  const rig={side,root,asset,fit,digitRoots,fingerBones,restRotations,boneNodes,markers,mirror};
  rig.appearance=captureAppearance(rig);
  return rig;
}

function applyPose(next,probe=false){
  if(transition)endTransition(transition.recording?'Video export cancelled.':'Preview stopped.');
  const limited=structuredClone(next);
  const adjusted=enforceFingerLimits(limited);
  pose=limited;
  renderPoseFrame(limited);
  if(!probe){
    contactBlocked=false;contactHits=contacts?.measure(pose,true)||0;
    refreshLabels();updateCollision();
  }
  return adjusted;
}

function renderPoseFrame(frame){
  for(const side of ['left','right']){
    const r=rigs[side],d=frame[side+'Hand']; if(!r||!d)continue;
    r.root.position.set(d.position?.x??(side==='left'?.52:-.52),d.position?.y??0,d.position?.z??0);
    r.root.rotation.set(THREE.MathUtils.degToRad(d.rotation?.x||0),THREE.MathUtils.degToRad(d.rotation?.y||0),THREE.MathUtils.degToRad(d.rotation?.z||0));
    for(const f of fingers){
      const fp=d.fingers?.[f]||{},bones=r.fingerBones[f],flex=fp.flex||[0,0,0];
      bones.forEach((bone,i)=>{
        const spread=i===0?new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),THREE.MathUtils.degToRad((fp.spread||0)*r.mirror)):new THREE.Quaternion();
        // The asset’s nails face +Y at neutral. Positive local Z turns toward the nails.
        const bend=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),THREE.MathUtils.degToRad(-(flex[i]||0)));
        bone.quaternion.copy(r.restRotations[f][i]).multiply(spread).multiply(bend);
      });
    }
    r.markers.forEach(m=>m.visible=skeletonVisible);
  }
}
function snapshot(){return structuredClone(pose)}
function pushUndo(){undoStack.push(snapshot()); if(undoStack.length>80)undoStack.shift();redoStack=[]; updateHistoryButtons()}
function updateHistoryButtons(){$('#undo').disabled=!undoStack.length;$('#redo').disabled=!redoStack.length}
function undo(){if(!undoStack.length||repairJob)return;$('#repairPanel').hidden=true;redoStack.push(snapshot());applyPose(undoStack.pop());$('#saveStatus').textContent='Previous pose restored.';updateControls();updateHistoryButtons()}
function redo(){if(!redoStack.length||repairJob)return;$('#repairPanel').hidden=true;undoStack.push(snapshot());applyPose(redoStack.pop());$('#saveStatus').textContent='Redo applied.';updateControls();updateHistoryButtons()}
function changeAppearance(value){
  const chooser=$('#handAppearance');
  if(repairJob||transition){chooser.value=handAppearance;return;}
  const next=normalizeAppearance(value);
  if(next===handAppearance)return;
  for(const rig of Object.values(rigs))applyHandAppearance(rig,next);
  handAppearance=next;
  pose=adaptBuiltInAnjali(pose,next);
  if(anjaliEdit)anjaliEdit.end=adaptBuiltInAnjali(anjaliEdit.end,next);
  contacts?.invalidate();
  if(rigs.left&&rigs.right){applyPose(pose);updateControls();}
  try{
    localStorage.setItem(appearanceKey,next);
    $('#appearanceStatus').textContent='Hand appearance saved on this device.';
  }catch{
    $('#appearanceStatus').textContent='Hand appearance changed for this session.';
  }
}
function changeSkinTone(value){
  const chooser=$('#skinTone');
  if(repairJob||transition){chooser.value=skinTone;return;}
  const next=normalizeSkinTone(value);
  if(next===skinTone)return;
  skinTone=next;
  for(const rig of Object.values(rigs))applySkinTone(rig,next);
  try{
    localStorage.setItem(skinToneKey,next);
    $('#appearanceStatus').textContent='Skin tone saved on this device.';
  }catch{
    $('#appearanceStatus').textContent='Skin tone changed for this session.';
  }
}
function attachControls(){
  $('#handAppearance').value=handAppearance;
  $('#handAppearance').onchange=event=>changeAppearance(event.target.value);
  $('#skinTone').value=skinTone;
  $('#skinTone').onchange=event=>changeSkinTone(event.target.value);
  $('#handSelect').addEventListener('change',e=>{activeHand=e.target.value;updateControls()});$('#fingerSelect').addEventListener('change',e=>{activeFinger=e.target.value;updateControls()});
  renderSliderGroup('#fingerControls',[{key:'spread',label:'Spread',...spreadLimit},...limitsFor(activeFinger).map((limit,i)=>({key:`flex${i}`,...limit}))]);
  renderSliderGroup('#wristControls',['x','y','z'].map(k=>({key:`w${k}`,label:`Rotate ${k.toUpperCase()}`,min:k==='y'?-90:-180,max:k==='y'?90:180,axis:'°'})));
  renderSliderGroup('#positionControls',['x','y','z'].map(k=>({key:`p${k}`,label:`Position ${k.toUpperCase()}`,min:-1.5,max:1.5,step:.01,axis:''})));
  document.querySelectorAll('.range-row input').forEach(el=>{el.addEventListener('pointerdown',()=>{if(!pointerEdit){pushUndo();pointerEdit=true}});el.addEventListener('input',()=>applyControl(el));el.addEventListener('change',()=>{pointerEdit=false})});
  $('#resetFinger').onclick=()=>mutate(()=>{const next=snapshot();next[`${activeHand}Hand`].fingers[activeFinger]={spread:0,flex:[0,0,0]};editWithContact(next);updateControls()});
  $('#resetHand').onclick=()=>mutate(()=>{const next=snapshot();next[`${activeHand}Hand`]=defaultPose()[`${activeHand}Hand`];editWithContact(next);updateControls()});
  $('#resetAll').onclick=()=>mutate(()=>{$('#repairPanel').hidden=true;applyPose(defaultPose());setView(defaultCamera);updateControls()});$('#undo').onclick=undo;$('#redo').onclick=redo;
  $('#mirror').onclick=()=>mutate(()=>{const next=snapshot(),src=next[`${activeHand}Hand`],dest=next[`${activeHand==='left'?'right':'left'}Hand`];dest.position={x:-src.position.x,y:src.position.y,z:src.position.z};dest.rotation={x:src.rotation.x,y:-src.rotation.y,z:-src.rotation.z};dest.fingers=Object.fromEntries(fingers.map(f=>[f,{spread:-src.fingers[f].spread,flex:[...src.fingers[f].flex]}]));editWithContact(next);updateControls()});
  $('#fixOverlap').onclick=fixOverlap;
  $('#playTransition').onclick=()=>playTransition(false);
  $('#exportTransition').onclick=()=>playTransition(true);
  $('#editAnjaliStart').onclick=beginAnjaliEdit;
  $('#saveAnjaliStart').onclick=saveAnjaliEdit;
  $('#cancelAnjaliStart').onclick=()=>finishAnjaliEdit('Añjali edit cancelled. Target pose restored.');
  $('#builtinAnjaliStart').onclick=()=>mutate(()=>{applyPose({...defaultPose(),cameraPreset:pose.cameraPreset});updateControls();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&transition){event.preventDefault();endTransition(transition.recording?'Video export cancelled.':'Preview stopped.');}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&transition)endTransition(transition.recording?'Video export cancelled.':'Preview stopped.');});
  $('#cancelOverlap').onclick=()=>{if(repairJob)repairJob.cancelled=true;};
  $('#savePose').onclick=savePose;$('#exportJson').onclick=exportJson;$('#importJson').onchange=importJson;$('#exportGlb').onclick=exportGlb;$('#importGlb').onchange=importGlb;
  $('#resetCamera').onclick=()=>{setSplitView(false);setView(defaultCamera);};$('#autoRotate').onclick=()=>{autoRotate=!autoRotate;orbit.autoRotate=autoRotate;orbit.autoRotateSpeed=.55;$('#autoRotate').setAttribute('aria-pressed',String(autoRotate));$('#autoRotate span').textContent=autoRotate?'On':'Off'};
  $('#toggleSkeleton').onclick=()=>{skeletonVisible=!skeletonVisible;Object.values(rigs).forEach(r=>r.markers.forEach(m=>m.visible=skeletonVisible));$('#toggleSkeleton').setAttribute('aria-pressed',String(skeletonVisible));$('#toggleSkeleton').textContent=skeletonVisible?'Hide skeleton':'Show skeleton'};
  $('#toggleLabels').onclick=()=>{labelsVisible=!labelsVisible;labelHost.hidden=!labelsVisible;$('#toggleLabels').setAttribute('aria-pressed',String(labelsVisible));$('#toggleLabels').textContent=labelsVisible?'Hide joint labels':'Show joint labels';refreshLabels()};
  $('#fullscreen').onclick=async()=>{if(!document.fullscreenElement)await $('.scene-wrap').requestFullscreen?.();else await document.exitFullscreen?.()};
  document.addEventListener('fullscreenchange',()=>{document.body.classList.toggle('is-fullscreen',!!document.fullscreenElement);resize()});
  $('#reduceMotion').onchange=e=>{orbit.autoRotate=autoRotate&&!e.target.checked};$('#contactWarnings').onchange=updateCollision;
  $('#splitView').onclick=()=>setSplitView(!splitView);
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{setSplitView(false);setView(b.dataset.view);});
  updateControls();
}
function renderSliderGroup(container,items){const el=$(container);el.innerHTML=items.map(c=>`<label class="range-row"><span>${c.label}</span><input type="range" data-control="${c.key}" min="${c.min}" max="${c.max}" step="${c.step||1}"><output></output></label>`).join('')}
function applyControl(el){const key=el.dataset.control,val=Number(el.value),next=snapshot(),d=next[`${activeHand}Hand`];if(key==='spread')d.fingers[activeFinger].spread=val;else if(key.startsWith('flex'))d.fingers[activeFinger].flex[Number(key.slice(4))]=val;else if(key.startsWith('w'))d.rotation[key[1]]=val;else if(key.startsWith('p'))d.position[key[1]]=val;editWithContact(next);updateControls()}
function updateControls(){$('#poseName').textContent=pose.name||'Custom pose';const d=pose[`${activeHand}Hand`],f=d.fingers[activeFinger];document.querySelectorAll('[data-control]').forEach(el=>{const k=el.dataset.control;if(k.startsWith('flex')){
  const limit=limitsFor(activeFinger)[Number(k.slice(4))];
  el.min=limit.min;el.max=limit.max;el.previousElementSibling.textContent=`${limit.label} · ${limit.min}–${limit.max}°`;
  el.setAttribute('aria-label',limit.label);
}let v=k==='spread'?f.spread:k.startsWith('flex')?f.flex[Number(k.slice(4))]:k.startsWith('w')?d.rotation[k[1]]:d.position[k[1]];el.value=v;el.nextElementSibling.value=k.startsWith('p')?Number(v).toFixed(2):`${Math.round(v)}°`})}
function mutate(fn){pushUndo();fn();updateHistoryButtons()}
function reflectQuickView(view){
  singleQuickView=view;
  document.querySelectorAll('.quick-views [data-view]').forEach(b=>b.setAttribute('aria-pressed',String(!splitView&&b.dataset.view===view)));
}
function setSplitView(value){
  if(!orbit||transition?.recording||repairJob||splitView===value)return;
  splitView=value;
  orbit.enabled=!value;
  $('#splitView').setAttribute('aria-pressed',String(value));
  $('#splitCameraLabels').hidden=!value;
  $('.studio-preview .scene-wrap').classList.toggle('is-dual',value);
  reflectQuickView(singleQuickView);
}
function renderViewport(){
  if(!splitView){renderer.render(scene,camera);return;}
  renderer.getSize(viewportSize);
  const w=viewportSize.x,h=viewportSize.y;
  if(w<2||h<1)return;
  renderer.setScissorTest(true);
  try{
    splitPanels(w,h).forEach((p,index)=>{
      const lens=splitCameras[index],aspect=p.width/p.height;
      if(lens.aspect!==aspect){lens.aspect=aspect;lens.updateProjectionMatrix();}
      renderer.setViewport(p.x,p.y,p.width,p.height);
      renderer.setScissor(p.x,p.y,p.width,p.height);
      renderer.render(scene,lens);
    });
  }finally{
    renderer.setScissorTest(false);
    renderer.setViewport(0,0,w,h);
  }
}
function setView(view){const target=new THREE.Vector3(0,.05,0),dist=camera.position.distanceTo(orbit.target);if(!Object.hasOwn(cameraDirections,view))view=defaultCamera;camera.position.copy(target).add(new THREE.Vector3(...cameraDirections[view]).normalize().multiplyScalar(dist));camera.up.set(0,1,0);if(view==='top'||view==='bottom')camera.up.set(0,0,-1);camera.lookAt(target);orbit.target.copy(target);orbit.update();pose.cameraPreset=view;reflectQuickView(view)}
function resize(){if(!renderer||!sceneHost||transition?.recording)return;const w=sceneHost.clientWidth,h=sceneHost.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
function animate(now){
  if(!renderer)return;
  requestAnimationFrame(animate);
  const active=transition;
  let exportReady=false;
  if(active){
    active.startedAt??=now;
    let delta=now-active.startedAt;
    if(active.recording&&splitView){
      // Slow the recorded motion on devices that cannot draw both cameras at
      // full speed, rather than skipping large portions of the transition.
      active.recordTime=(active.recordTime??0)+Math.min(60,Math.max(0,now-(active.previousFrame??now)));
      active.previousFrame=now;
      delta=active.recordTime;
    }
    const progress=motionProgress(delta);
    if(progress>=1&&!active.recording)endTransition('Current pose reached.');
    else renderPoseFrame(transitionFrame(active.start,active.end,progress,active.clearance));
    if(active.recording&&progress>=1){
      active.firstEndAt??=now;
      exportReady=now-active.firstEndAt>=550;
    }
  }
  if(!splitView)orbit.update();
  renderViewport();
  if(labelsVisible&&!splitView)positionLabels();
  if(active?.recording){
    try{
      active.recording.draw();
      if(exportReady){
        active.recording.stop();
        endTransition('Finishing video…',true);
      }
    }catch{endTransition('Video export failed. Try again in Chrome or Edge.');}
  }
}
function playTransition(wantsVideo){
  const status=$('#transitionStatus');
  if(transition){endTransition(transition.recording?'Video export cancelled.':'Preview stopped.');return;}
  if(repairJob||anjaliEdit||!rigs.left||!rigs.right)return;
  if(wantsVideo&&!supportsVideoExport()){
    status.textContent='Video export is not supported here. Open Studio in Chrome or Edge.';
    return;
  }
  const start=anjaliStartPose(),end=snapshot();
  if(sameGesture(start,end)){
    status.textContent=wantsVideo?'Edit or import a different pose before exporting.':'Current pose is already Añjali.';
    return;
  }
  let clearance=0;
  if(contacts){
    try{
      clearance=chooseClearance((progress,offset)=>{
        const frame=transitionFrame(start,end,progress,offset);
        renderPoseFrame(frame);
        return contacts.measure(frame)>0;
      });
    }catch(error){console.warn('Transition contact preview unavailable',error);}
  }
  renderPoseFrame(start);
  const job={start,end,clearance,startedAt:null,recording:null};
  if(wantsVideo){
    const serial=++videoSerial;
    const link=$('#saveTransitionVideo');
    link.hidden=true;
    if(videoUrl){URL.revokeObjectURL(videoUrl);videoUrl=null;}
    try{
      job.orbit={enabled:orbit.enabled,autoRotate:orbit.autoRotate};
      orbit.enabled=false;orbit.autoRotate=false;
      renderViewport();
      job.recording=startVideo(renderer.domElement,splitView?drawSplitTitles:null);
    }catch{
      if(job.orbit)Object.assign(orbit,job.orbit);
      renderPoseFrame(pose);
      status.textContent='Video export could not start. Try in Chrome or Edge.';
      return;
    }
    job.cameraButtons=[...document.querySelectorAll('.studio-preview [data-view], #splitView')].filter(b=>!b.disabled);
    job.cameraButtons.forEach(b=>b.disabled=true);
    job.recording.done.then(result=>{
      if(serial!==videoSerial||job.cancelled)return;
      if(!result){
        if(transition===job)endTransition('Video export failed. Try again in Chrome or Edge.');
        else status.textContent='No video was recorded. Try again in Chrome or Edge.';
        return;
      }
      videoUrl=URL.createObjectURL(result.blob);
      link.href=videoUrl;link.download=videoName(end.mudraId,result.extension);
      link.textContent='Download '+result.extension.toUpperCase();link.hidden=false;
      status.textContent='Video ready.';
      link.click();
    });
    $('#exportTransition').textContent='Cancel Export';
    $('#playTransition').disabled=true;
    $('#editAnjaliStart').disabled=true;
    status.textContent='Recording: Añjali → current pose. Keep this tab open.';
  }else{
    $('#playTransitionLabel').textContent='Stop Transition';
    $('#playTransitionIcon').textContent='■';
    $('#exportTransition').disabled=true;
    $('#editAnjaliStart').disabled=true;
    status.textContent='Playing: Añjali → current pose.';
  }
  $('.studio-editor').inert=true;
  transition=job;
}
function endTransition(message,keepRecording=false){
  if(!transition)return;
  const previous=transition;
  transition=null;
  if(previous.recording){
    if(!keepRecording){previous.cancelled=true;previous.recording.abort();}
    Object.assign(orbit,previous.orbit);
    previous.cameraButtons.forEach(b=>b.disabled=false);
    resize();
  }
  renderPoseFrame(pose);
  $('.studio-editor').inert=false;
  $('#playTransition').disabled=false;
  $('#exportTransition').disabled=false;
  $('#editAnjaliStart').disabled=false;
  $('#exportTransition').textContent='Export Video';
  $('#playTransitionLabel').textContent='Play Transition';
  $('#playTransitionIcon').textContent='▶';
  $('#transitionStatus').textContent=message;
}
function beginAnjaliEdit(){
  if(anjaliEdit||transition||repairJob||!rigs.left||!rigs.right)return;
  const disabled=['#savePose','#addToDeity','#exportJson','#exportGlb','#importGlb','#playTransition','#exportTransition','#editAnjaliStart']
    .map($).filter(el=>!el.disabled);
  const view=singleQuickView;
  anjaliEdit={end:snapshot(),undoStack,redoStack,disabled,view,
    camera:{position:camera.position.clone(),up:camera.up.clone(),target:orbit.target.clone()},
    saveStatus:$('#saveStatus').textContent};
  ++importSerial;
  disabled.forEach(el=>el.disabled=true);
  undoStack=[];redoStack=[];
  const start=anjaliStartPose();start.cameraPreset=pose.cameraPreset;
  applyPose(start);updateControls();updateHistoryButtons();
  $('#repairPanel').hidden=true;
  $('#anjaliEditPanel').hidden=false;
  $('#anjaliEditStatus').textContent='Use the same finger and wrist controls. Your target pose is kept separately.';
  $('#transitionStatus').textContent='Editing your Añjali start.';
  $('#saveAnjaliStart').focus({preventScroll:true});
}
function finishAnjaliEdit(message){
  if(!anjaliEdit||repairJob)return;
  const edit=anjaliEdit;
  anjaliEdit=null;++importSerial;
  undoStack=edit.undoStack;redoStack=edit.redoStack;
  applyPose(edit.end);updateControls();updateHistoryButtons();
  camera.position.copy(edit.camera.position);camera.up.copy(edit.camera.up);orbit.target.copy(edit.camera.target);orbit.update();reflectQuickView(edit.view);
  edit.disabled.forEach(el=>el.disabled=false);
  $('#anjaliEditPanel').hidden=true;
  $('#repairPanel').hidden=true;
  $('#saveStatus').textContent=edit.saveStatus;
  $('#transitionStatus').textContent=message;
  $('#editAnjaliStart').focus({preventScroll:true});
}
function saveAnjaliEdit(){
  if(!anjaliEdit||repairJob)return;
  if(contactHits>0){
    $('#anjaliEditStatus').textContent='The hands overlap. Use Fix Overlap before saving this start pose.';
    return;
  }
  try{
    if(sameGesture(defaultPose(),pose))localStorage.removeItem(anjaliStartKey);
    else localStorage.setItem(anjaliStartKey,JSON.stringify({leftHand:pose.leftHand,rightHand:pose.rightHand}));
  }catch{
    $('#anjaliEditStatus').textContent='This browser could not save your Añjali start.';
    return;
  }
  finishAnjaliEdit('Añjali start saved on this device. Target pose restored.');
}
function refreshLabels(){if(!labelHost)return;labelHost.innerHTML='';if(!labelsVisible)return;Object.entries(rigs).forEach(([side,r])=>{r.boneNodes.forEach((bone,i)=>{const l=document.createElement('span');l.className='joint-label';l.textContent=`${side[0].toUpperCase()} · ${bone.name.split('_')[1]} ${i%3+1}`;l.dataset.bone=bone.name;labelHost.appendChild(l)})});positionLabels()}
function positionLabels(){const w=sceneHost.clientWidth,h=sceneHost.clientHeight;labelHost.querySelectorAll('.joint-label').forEach(el=>{const entry=Object.values(rigs).flatMap(r=>r.boneNodes).find(b=>b.name===el.dataset.bone);if(!entry)return;const p=entry.getWorldPosition(new THREE.Vector3()).project(camera);el.style.left=`${(p.x*.5+.5)*w}px`;el.style.top=`${(-p.y*.5+.5)*h}px`;el.style.display=p.z>1?'none':'block'})}
function updateCollision(){
  const notice=$('#collisionNotice');
  const message=contactFailed?'Hand contact check unavailable. Reload before editing.'
    :contactBlocked?'Hand contact: movement stopped at the other hand.'
    :contactHits?'This draft already overlaps. Use Fix Overlap or adjust the crossing fingers.':'';
  notice.textContent=message;
  notice.hidden=!message||(!contactFailed&&!$('#contactWarnings').checked);
}
function editWithContact(target){
  if(!contacts||repairJob)return;
  $('#repairPanel').hidden=true;
  const start=snapshot();
  let steps=1;
  const lerp=(a,b,t)=>a+(b-a)*t;
  function ride(t){
    const out=structuredClone(start);
    const set=(dst,a,b,k,maxStep)=>{
      steps=Math.max(steps,Math.ceil(Math.abs(a[k]-b[k])/maxStep));
      dst[k]=lerp(a[k],b[k],t);
    };
    for(const hand of ['leftHand','rightHand']){
      const a=start[hand],b=target[hand],d=out[hand];
      for(const axis of ['x','y','z']){
        set(d.position,a.position,b.position,axis,.06);
        set(d.rotation,a.rotation,b.rotation,axis,7);
      }
      for(const f of fingers){
        set(d.fingers[f],a.fingers[f],b.fingers[f],'spread',7);
        for(let i=0;i<3;i++)set(d.fingers[f].flex,a.fingers[f].flex,b.fingers[f].flex,i,7);
      }
    }
    return out;
  }
  ride(1);steps=Math.min(64,steps);
  let safe=start,accepted=0,metric=contactHits;
  for(let i=1;i<=steps;i++){
    let t=i/steps;
    const next=ride(t);
    applyPose(next,true);
    const hits=contacts.measure(pose,metric>0);
    if(hits>metric){
      // Refine the first point of contact; never jump across it to another safe pose.
      let hi=t,lo=accepted;
      for(let j=0;j<5;j++){
        const m=(lo+hi)/2;applyPose(ride(m),true);
        const h=contacts.measure(pose,metric>0);
        if(h<=metric){lo=m;safe=snapshot();metric=h;}else hi=m;
      }
      break;
    }
    accepted=t;safe=snapshot();metric=hits;
  }
  applyPose(safe,true);
  contactHits=contacts.measure(pose,true);
  contactBlocked=accepted<1;
  refreshLabels();updateCollision();
}
function penetrationLabels(profile){
  return ['leftHand','rightHand'].flatMap(side=>Object.keys(profile[side]||{})
    .filter(digit=>profile[side][digit]>0)
    .sort((a,b)=>profile[side][b]-profile[side][a])
    .slice(0,2)
    .map(digit=>(side==='leftHand'?'Left ':'Right ')+digit)).join(', ');
}
function* balanceSinglePair(start,profile){
  const handKeys=['leftHand','rightHand'];
  const digits=handKeys.map(side=>Object.keys(profile[side]||{}));
  if(digits.some(d=>d.length!==1||!fingers.includes(d[0])))return null;
  applyPose(start,true);
  const samples=contacts.witnesses(start);
  if(!samples.length)return null;
  const baseline=contacts.anchorPositions(samples);
  const control=(side,digit,k)=>({
    read:q=>k==='spread'?q[side].fingers[digit].spread:q[side].fingers[digit].flex[k],
    write:(q,v)=>{const f=q[side].fingers[digit];if(k==='spread')f.spread=v;else f.flex[k]=v;},
    limit:k==='spread'?spreadLimit:limitsFor(digit)[k]
  });
  function travel(q){
    applyPose(q,true);
    const points=contacts.anchorPositions(samples),total={leftHand:0,rightHand:0};
    for(const [i,s] of samples.entries()){
      for(const [j,a] of [s.a,s.b].entries()){
        const d=points[i][j].map((x,k)=>x-baseline[i][j][k]);
        total[a.side]+=Math.hypot(...d);
      }
    }
    return handKeys.map(side=>total[side]/samples.length);
  }
  // Estimate a millimetre-equivalent change per degree on each finger; use a
  // shared distance rather than assuming the two differently posed hinges move equally.
  const options=handKeys.map((side,i)=>({side,digit:digits[i][0],moves:[]}));
  for(const [i,{side,digit,moves}] of options.entries())for(const k of [1,0,'spread',2])for(const sign of [-1,1]){
    yield;
    const c=control(side,digit,k),angle=c.read(start),next=structuredClone(start);
    if(angle+sign*2<c.limit.min||angle+sign*2>c.limit.max)continue;
    c.write(next,angle+sign*2);
    const rate=travel(next)[i]/2;
    if(rate>.00015)moves.push({c,angle,sign,k,rate});
  }
  const configs=options[0].moves.flatMap(a=>options[1].moves.map(b=>[a,b]))
    .sort(([a,b],[c,d])=>Number(a.k!==b.k)-Number(c.k!==d.k)||Math.abs(Math.log(a.rate/b.rate))-Math.abs(Math.log(c.rate/d.rate)));
  function trial([a,b],distance){
    const q=structuredClone(start);
    for(const hit of [a,b]){
      const delta=distance/hit.rate,next=hit.angle+hit.sign*delta;
      if(delta>20||next<hit.c.limit.min||next>hit.c.limit.max)return null;
      hit.c.write(q,next);
    }
    applyPose(q,true);
    return contacts.measure(pose)?null:snapshot();
  }
  let last=0;
  for(const distance of [.002,.004,.007,.011,.017,.025]){
    for(const pair of configs.slice(0,24)){
      yield;
      let final=trial(pair,distance);
      if(!final)continue;
      let lo=last,hi=distance;
      for(let i=0;i<6;i++){
        yield;
        const mid=(lo+hi)/2,candidate=trial(pair,mid);
        if(candidate){hi=mid;final=candidate;}else lo=mid;
      }
      return {status:'fixed',pose:final,paired:true};
    }
    last=distance;
  }
  applyPose(start,true);
  return null;
}
function* pairedOverlapRepair(start){
  let working=structuredClone(start);
  applyPose(working,true);
  let bestCount=contacts.measure(pose,true);
  for(let pass=0;pass<5;pass++){
    yield {detail:`Balancing both sides of the contact · pass ${pass+1} of 5`};
    const witnesses=contacts.witnesses(working);
    if(!witnesses.length)break;
    const features=new Set(witnesses.flatMap(w=>[w.a,w.b].map(a=>a.side+':'+a.digit)));
    const variables=[];
    for(const key of features){
      const [side,digit]=key.split(':');
      if(!fingers.includes(digit))continue;
      for(const k of ['spread',0,1,2]){
        const value=q=>k==='spread'?q[side].fingers[digit].spread:q[side].fingers[digit].flex[k];
        const limit=k==='spread'?spreadLimit:limitsFor(digit)[k];
        const isFold=digit==='index'||digit==='ring';
        const maxDelta=k==='spread'?(isFold?32:20):(isFold?39:22);
        const lo=Math.max(limit.min,value(start)-maxDelta),hi=Math.min(limit.max,value(start)+maxDelta);
        const set=(q,v)=>{const f=q[side].fingers[digit];if(k==='spread')f.spread=v;else f.flex[k]=v;};
        variables.push({value,set,lo,hi,scale:8});
      }
    }
    // Palm crossings may need a very small root translation. Keep it split
    // around the existing midpoint; isolated digit contacts never use it here.
    if([...features].some(key=>key.endsWith(':palm'))){
      for(const axis of ['x','y','z']){
        const center=(start.leftHand.position[axis]+start.rightHand.position[axis])/2;
        const initial=start.leftHand.position[axis]-start.rightHand.position[axis];
        const extent=2*Math.max(0,1.5-Math.abs(center));
        variables.push({
          value:q=>q.leftHand.position[axis]-q.rightHand.position[axis],
          set:(q,v)=>{q.leftHand.position[axis]=center+v/2;q.rightHand.position[axis]=center-v/2;},
          lo:Math.max(-extent,initial-.10),hi:Math.min(extent,initial+.10),scale:.025
        });
      }
    }
    if(!variables.length)break;
    const base=contacts.anchorPositions(witnesses).flat(2);
    const goals=witnesses.flatMap(w=>splitContact(w.normal,w.depth)).flat();
    const cols=[];
    for(const r of variables){
      yield;
      const val=r.value(working),sample=val+.26*r.scale<=r.hi?val+.26*r.scale:Math.max(r.lo,val-.26*r.scale);
      if(Math.abs(sample-val)<1e-8){cols.push(base.map(()=>0));continue;}
      const next=structuredClone(working);r.set(next,sample);applyPose(next,true);
      const observed=contacts.anchorPositions(witnesses).flat(2);
      cols.push(observed.map((x,i)=>(x-base[i])*r.scale/(sample-val)));
    }
    // Normal-only fitting can slide a finger along another without forcing
    // lateral drift. The full-vector fit is still tried for simple contacts.
    const project=values=>witnesses.flatMap((w,i)=>[0,1].map(part=>
      w.normal.reduce((sum,n,k)=>sum+n*values[i*6+part*3+k],0)));
    const fitted=fitContactSteps(cols,goals);
    const alongNormal=fitContactSteps(cols.map(project),project(goals));
    let improved=null,nextCount=bestCount;
    for(const [steps,gain] of [[alongNormal,1.15],[fitted,.82],[alongNormal,1.7],[fitted,1.45]]){
      yield;
      const next=structuredClone(working);
      variables.forEach((r,i)=>{
        const delta=Math.max(-1.25,Math.min(1.25,steps[i]||0))*gain*r.scale;
        r.set(next,Math.min(r.hi,Math.max(r.lo,r.value(working)+delta)));
      });
      applyPose(next,true);
      const count=contacts.measure(pose,true);
      if(count<nextCount){improved=snapshot();nextCount=count;}
      if(!count)return {status:'fixed',pose:snapshot(),paired:true};
    }
    if(!improved)break;
    working=improved;bestCount=nextCount;
    applyPose(working,true);
  }
  applyPose(start,true);
  return {status:'blocked',nearby:working};
}
// Alignment scoring is separate from the hard mesh intersection check.
function digitAlignment(q,digit){
  const bases=['left','right'].map(s=>rigs[s].fingerBones[digit][0].getWorldPosition(new THREE.Vector3()));
  const tails=['left','right'].map((s,i)=>{
    const b=rigs[s].fingerBones[digit][2],p=b.getWorldPosition(new THREE.Vector3());
    return p.addScaledVector(new THREE.Vector3(...testJointDirection(s,digit,2)),{thumb:.105,index:.121,middle:.145,ring:.126,little:.088}[digit]);
  });
  const dirs=tails.map((p,i)=>p.clone().sub(bases[i])),length=(dirs[0].length()+dirs[1].length())*.5;
  if(length<.01)return null;
  const along=dirs[0].clone().normalize().add(dirs[1].clone().normalize()).normalize();
  const a=q.leftHand.position,b=q.rightHand.position;
  const across=new THREE.Vector3(a.x-b.x,a.y-b.y,a.z-b.z);
  across.addScaledVector(along,-across.dot(along)).normalize();
  if(across.lengthSq()<.01||along.lengthSq()<.01)return null;
  const origin=bases[0].clone().add(bases[1]).multiplyScalar(.5);
  const strips=contacts.digitGap(q,digit,origin.toArray(),along.toArray(),across.toArray(),length);
  const upper=tails.map((v,i)=>v.clone().sub(rigs[i?'right':'left'].fingerBones[digit][1].getWorldPosition(new THREE.Vector3())).normalize());
  const mirrored=upper[1].clone().addScaledVector(across,-2*upper[1].dot(across));
  return {strips,angle:Math.acos(Math.min(1,Math.max(-1,upper[0].dot(upper[1])))),
    imbalance:Math.acos(Math.min(1,Math.max(-1,upper[0].dot(mirrored)))),length};
}
// Evaluate contact preservation in the original gesture's coordinates.
function compactFitGuard(start,profile){
  if(!profile.leftHand?.palm || !profile.rightHand?.palm)return null;
  const vec=h=>new THREE.Vector3(...['x','y','z'].map(k=>start[h].position[k]));
  const left=vec('leftHand'),right=vec('rightHand');
  const center=left.clone().add(right).multiplyScalar(.5).toArray();
  const across=left.sub(right).normalize();
  if(across.lengthSq()<.5)return null;
  applyPose(start,true);
  const options=fingers.filter(f=>['leftHand','rightHand'].every(h=>start[h].fingers[f].flex.reduce((a,b)=>a+b,0)<32))
    .map(f=>[f,digitAlignment(pose,f)]).filter(([,a])=>a&&a.angle<1.12&&a.strips[3]!==null&&a.strips[3]<.065);
  const primary=options.sort((a,b)=>b[1].length-a[1].length)[0]?.[0];
  if(!primary)return null;
  const up=new THREE.Vector3(0,1,0);
  const modelUp=new THREE.Vector3(...testJointDirection('left',primary,2))
    .add(new THREE.Vector3(...testJointDirection('right',primary,2))).normalize();
  if(modelUp.lengthSq()>.5&&Math.abs(up.dot(modelUp))<.78)up.copy(modelUp);
  up.addScaledVector(across,-up.dot(across)).normalize();
  if(up.lengthSq()<.5)return null;
  const bands=[[-.62,-.49],[-.49,-.34],[-.34,-.21]];
  const sample=()=>{
    const palm=contacts.projectedGap(pose,across.toArray(),up.toArray(),center,bands,true);
    const shaft=digitAlignment(pose,primary)?.strips.slice(0,2)??[];
    return {palm,shaft};
  };
  const original=sample();
  if(original.palm.some(g=>g===null||g>.021)||
     original.shaft.length!==2||original.shaft.some(g=>g===null||g>.16))return null;
  return {sample,original,accept:()=>compactFitCheck(original,sample())};
}
function* polishMeshFit(start,seed,landmarks,point){
  const sides=['leftHand','rightHand'],axes=['x','y','z'];
  const l=start.leftHand.position,r=start.rightHand.position;
  const mid=axes.map(k=>(l[k]+r[k])*.5);
  const axis=new THREE.Vector3(l.x-r.x,l.y-r.y,l.z-r.z);
  if(axis.lengthSq()<1e-6)axis.set(1,0,0);
  axis.normalize();
  // Use the longitudinal axis of the gesture for the silhouette check. When
  // the pose is upright leave the camera's height axis as the common frame.
  const up=new THREE.Vector3(0,1,0);
  const gestureUp=new THREE.Vector3();
  applyPose(seed,true);
  for(const h of ['left','right']){
    const top=rigs[h].fingerBones.middle[2].getWorldPosition(new THREE.Vector3());
    gestureUp.add(top.sub(new THREE.Vector3(...mid)));
  }
  if(gestureUp.lengthSq()>1e-6&&Math.abs(gestureUp.normalize().dot(up))<.78)up.copy(gestureUp);
  up.addScaledVector(axis,-up.dot(axis)).normalize();
  const bands=[[-.62,-.49],[-.49,-.34],[-.34,-.21]];
  const refs=landmarks.map(point);
  const span=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  applyPose(start,true);
  const original=landmarks.map(point);
  const pairs=fingers.flatMap(f=>{
    const l=landmarks.findIndex(([side,d])=>side==='leftHand'&&d===f);
    const r=landmarks.findIndex(([side,d])=>side==='rightHand'&&d===f);
    if(l<0||r<0)return [];
    const target=span(original[l],original[r]);
    return target<.20?[{l,r,target,f}]:[];
  });
  applyPose(seed,true);
  const dir=axis.toArray(),longitudinal=up.toArray();
  const gap=q=>contacts.projectedGap(q,dir,longitudinal,mid,bands);
  const startGap=gap(seed);
  if(startGap===null||startGap<.012)return {status:'fixed',pose:seed,repacked:true};
  const shape=new Set(landmarks.map(([,f])=>f));
  function score(q,hit){
    const space=gap(q)??startGap;
    const points=landmarks.map(point);
    const deviation=points.reduce((sum,p,i)=>sum+p.reduce((n,x,k)=>n+(x-refs[i][k])**2,0),0);
    const top=pairs.reduce((sum,p)=>sum+(p.f==='middle'?1.8:1)*Math.max(0,span(points[p.l],points[p.r])-p.target-.008),0);
    return {gap:space,deviation,top,value:Math.sqrt(hit)*.7+space*5+deviation*5+top*1.5};
  }
  let best=seed,bestScore=score(seed,0),current=seed,currentScore=bestScore;
  let state=1414;
  const random=()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
  const ensure=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  yield {detail:'Bringing the surfaces closer, checking the mesh at each step.',candidate:{status:'fixed',pose:best,repacked:true}};
  for(let i=0;i<730;i++){
    yield;
    const next=structuredClone(current),cool=Math.max(.18,1-i/750),scale=random()<.14?2:1;
    for(let k=0,n=random()<.76?1:3;k<n;k++){
      const side=random()<.5?sides[0]:sides[1];
      if(random()<.38){
        const field=random()<.5?'position':'rotation',a=axes[Math.floor(random()*3)];
        const delta=(2*random()-1)*(field==='position'?.035:12)*cool*scale;
        for(const h of sides){
          const baseline=seed[h][field][a],limit=field==='position'?(a==='x'?.115:.052):18;
          const sign=h===side?1:field==='rotation'&&a==='x'?1:-1;
          next[h][field][a]=ensure(next[h][field][a]+sign*delta,baseline-limit,baseline+limit);
        }
      }else{
        const folded=fingers.filter(f=>!shape.has(f)),notFolded=fingers.filter(f=>shape.has(f));
        const pick=random()<.69?folded:notFolded;
        const order=pick.length?pick:fingers;
        const f=order[Math.floor(random()*order.length)],j=Math.floor(random()*4)-1;
        const delta=(2*random()-1)*19*cool;
        for(const h of (random()<.45?[side]:sides)){
          const d=next[h].fingers[f],ref=seed[h].fingers[f];
          if(j===-1)d.spread=ensure(d.spread+delta*(h===side?1:-1),Math.max(-45,ref.spread-22),Math.min(45,ref.spread+22));
          else d.flex[j]=ensure(d.flex[j]+delta,Math.max(0,ref.flex[j]-25),Math.min(limitsFor(f)[j].max,ref.flex[j]+25));
        }
      }
    }
    const move=Math.max(...sides.map(h=>Math.hypot(...axes.map(a=>next[h].position[a]-start[h].position[a]))));
    if(move>maxCompactMove){
      for(const h of sides)for(const a of axes)next[h].position[a]=start[h].position[a]+(next[h].position[a]-start[h].position[a])*maxCompactMove/move;
    }
    if(sides.some(h=>axes.some(a=>Math.abs(next[h].position[a])>1.5||Math.abs(next[h].rotation[a])>(a==='y'?90:180))))continue;
    applyPose(next,true);
    const hits=contacts.measure(pose,true);
    const nextScore=score(pose,hits);
    if(nextScore.value<currentScore.value||random()<Math.exp((currentScore.value-nextScore.value)/(.08*cool))){
      current=snapshot();currentScore=nextScore;
    }
    if(!hits&&nextScore.value<bestScore.value){
      best=snapshot();bestScore=nextScore;
      yield {candidate:{status:'fixed',pose:best,repacked:true,closed:true}};
      if(bestScore.gap<startGap*.38&&bestScore.top<.025&&i>105)break;
    }
    if(i%110===0){current=best;currentScore=bestScore;}
  }
  return {status:'fixed',pose:best,repacked:true,closed:best!==seed};
}
function* alignContactStrips(original,seed,landmarks){
  const sides=['leftHand','rightHand'],axes=['x','y','z'];
  const enabled=new Set(landmarks.map(([,f])=>f));
  // Only previously intended near pairs are aligned. Do not infer a pairing
  // for a deliberately open digit or a crossing/tucked digit.
  applyPose(original,true);
  const pairs=fingers.filter(f=>enabled.has(f)).filter(f=>{
    const ends=['left','right'].map(side=>rigs[side].fingerBones[f][2].getWorldPosition(new THREE.Vector3()));
    const a=digitAlignment(pose,f);
    return a&&a.angle<1.03&&ends[0].distanceTo(ends[1])<.28;
  });
  if(!pairs.length)return null;
  applyPose(seed,true);
  const setup=Object.fromEntries(pairs.map(f=>[f,digitAlignment(pose,f)]));
  const reach=f=>['left','right'].reduce((sum,h)=>sum+rigs[h].fingerBones[f][2].getWorldPosition(new THREE.Vector3()).distanceTo(rigs[h].asset.getObjectByName('hand_r').getWorldPosition(new THREE.Vector3())),0);
  const primary=pairs.filter(f=>setup[f]).sort((a,b)=>reach(b)-reach(a))[0];
  if(!primary)return null;
  const center=axes.map(k=>(original.leftHand.position[k]+original.rightHand.position[k])*.5);
  const dir=new THREE.Vector3(...axes.map(k=>original.leftHand.position[k]-original.rightHand.position[k]));
  if(dir.lengthSq()<1e-5)dir.set(1,0,0);
  dir.normalize();
  const up=new THREE.Vector3(0,1,0);
  const modelUp=new THREE.Vector3(...testJointDirection('left',primary,2)).add(new THREE.Vector3(...testJointDirection('right',primary,2))).normalize();
  if(modelUp.lengthSq()>1e-5&&Math.abs(modelUp.dot(up))<.76)up.copy(modelUp);
  up.addScaledVector(dir,-up.dot(dir)).normalize();
  if(up.lengthSq()<1e-5)return null;
  const across=dir.toArray(),along=up.toArray(),bands=[[-.62,-.49],[-.49,-.34],[-.34,-.21]];
  const palm=q=>contacts.projectedGap(q,across,along,center,bands)??.025;
  const startingPalm=palm(seed);
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const stripScore=a=>a?a.strips.reduce((n,x,i)=>n+(x??.15)*[.16,.34,.34,.16][i],0):.15;
  function grade(q,hits){
    const details=Object.fromEntries(pairs.map(f=>[f,digitAlignment(q,f)]));
    const palmGap=palm(q);
    let value=Math.sqrt(hits)*.9+palmGap*2.8;
    for(const f of pairs){
      const a=details[f],main=f===primary;
      value+=stripScore(a)*(main?9:2.5)+((a?.angle??.8)**2)*(main?2.25:.25)+((a?.imbalance??.8)**2)*(main?1.3:.18);
    }
    for(const h of sides){
      for(const k of axes)value+=(q[h].rotation[k]-seed[h].rotation[k])**2*.000045;
      for(const f of pairs){
        const a=q[h].fingers[f],b=seed[h].fingers[f];
        value+=(a.spread-b.spread)**2*.00006+a.flex.reduce((sum,x,i)=>sum+(x-b.flex[i])**2*.00005,0);
      }
    }
    return {value,details,palmGap};
  }
  let best=seed,current=seed,bestScore=grade(seed,0),currentScore=bestScore;
  const before=bestScore;
  if(stripScore(before.details[primary])<.012&&before.details[primary].angle<.16)return null;
  let rng=713891;
  const random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  yield {detail:'Aligning the facing finger surfaces along the shafts, not only the fingertips.',slice:20};
  for(let i=0;i<950;i++){
    yield;
    const q=structuredClone(current),cool=Math.max(.19,1-i/1050),scale=random()<.10?2:1;
    for(let k=0,n=random()<.85?1:2;k<n;k++){
      const a=random(),hand=sides[random()<.5?0:1];
      if(a<.24){
        const part=a<.10?'position':'rotation',axis=axes[Math.floor(random()*3)],d=(random()*2-1)*(part==='position'?.021:13)*cool*scale;
        for(const side of sides){
          const ref=original[side][part][axis],next=q[side][part][axis]+d*(side===hand||part==='rotation'&&axis==='x'?1:-1);
          const cap=part==='position'?.11:21;
          q[side][part][axis]=clamp(next,ref-cap,ref+cap);
        }
      }else{
        const otherDigits=fingers.filter(f=>f!==primary);
        const order=primary==='middle'?[...otherDigits.filter(f=>f==='thumb'||f==='little'),...otherDigits.filter(f=>f!=='thumb'&&f!=='little')]:otherDigits;
        const f=random()<.55?primary:order[Math.floor(random()*order.length)],j=Math.floor(random()*5)-1,d=(random()*2-1)*22*cool*scale;
        for(const side of (random()<.63?sides:[hand])){
          const h=q[side].fingers[f],base=seed[side].fingers[f];
          if(j===-1)h.spread=clamp(h.spread+d*(side===hand?1:-1),Math.max(-45,base.spread-27),Math.min(45,base.spread+27));
          if(j===3){
            const limits=limitsFor(f);
            h.flex[0]=clamp(h.flex[0]+d,0,limits[0].max);h.flex[1]=clamp(h.flex[1]-d,0,limits[1].max);
          }else if(j>=0)h.flex[j]=clamp(h.flex[j]+d,Math.max(0,base.flex[j]-32),Math.min(limitsFor(f)[j].max,base.flex[j]+32));
        }
      }
    }
    const reach=Math.max(...sides.map(h=>Math.hypot(...axes.map(k=>q[h].position[k]-original[h].position[k]))));
    if(reach>.11)for(const h of sides)for(const k of axes)q[h].position[k]=original[h].position[k]+(q[h].position[k]-original[h].position[k])*.11/reach;
    if(sides.some(h=>axes.some(k=>Math.abs(q[h].position[k])>1.5||Math.abs(q[h].rotation[k])>(k==='y'?90:180))))continue;
    applyPose(q,true);
    const hits=contacts.measure(pose,true);
    const next=grade(pose,hits);
    if(next.value<currentScore.value||random()<Math.exp((currentScore.value-next.value)/(.09*cool))){
      current=snapshot();currentScore=next;
    }
    if(!hits&&next.value<bestScore.value&&next.palmGap<Math.max(.054,startingPalm+.027)){
      const baseStrip=stripScore(before.details[primary]),nowStrip=stripScore(next.details[primary]);
      if(nowStrip<baseStrip*.99&&next.details[primary].angle<=before.details[primary].angle+.035){
        best=snapshot();bestScore=next;
        yield {candidate:{status:'fixed',pose:best,repacked:true,closed:true,aligned:true}};
        if(i>=175&&nowStrip<baseStrip*.82&&next.details[primary].angle<before.details[primary].angle*.78)break;
      }
    }
    if(i%130===0){current=best;currentScore=bestScore;}
  }
  return best===seed?null:{status:'fixed',pose:best,repacked:true,closed:true,aligned:true};
}
function* repackCrossingFolds(start,profile){
  const sides=['leftHand','rightHand'];
  const folded=Object.fromEntries(sides.map(side=>[side,Object.keys(profile[side]||{}).filter(d=>
    fingers.includes(d)&&profile[side][d]>=4&&start[side].fingers[d].flex[0]>=24&&start[side].fingers[d].flex[1]>=32)]));
  // This path is for crowded poses, not light touch or the isolated-pair solve.
  if(!sides.every(side=>folded[side].length&&Object.keys(profile[side]||{}).length>=3))return null;
  yield {detail:'Untangling the crossing folded fingers before bringing the hands back together.'};
  const landmarks=sides.flatMap(side=>fingers.filter(f=>!folded[side].includes(f)).map(f=>[side,f]));
  const sizes={thumb:.105,index:.121,middle:.145,ring:.126,little:.088};
  const point=([side,digit])=>{
    const hand=side==='leftHand'?'left':'right';
    const b=rigs[hand].fingerBones[digit][2],p=b.getWorldPosition(new THREE.Vector3());
    const d=new THREE.Vector3(...testJointDirection(hand,digit,2));
    return p.addScaledVector(d,sizes[digit]).toArray();
  };
  applyPose(start,true);
  const references=landmarks.map(point);
  const axes=['x','y','z'];
  function cost(q){
    let loss=0;
    for(const [i,landmark] of landmarks.entries()){
      const f=landmark[1],p=point(landmark);
      loss+=(f==='middle'?1.5:1)*p.reduce((sum,x,k)=>sum+(x-references[i][k])**2,0);
    }
    for(const side of sides){
      const a=start[side],b=q[side];
      loss+=.16*axes.reduce((sum,k)=>sum+(a.position[k]-b.position[k])**2,0);
      for(const f of folded[side]){
        loss+=b.fingers[f].flex.reduce((sum,v,k)=>sum+.00000045*(v-a.fingers[f].flex[k])**2,0);
      }
    }
    return loss;
  }
  let best=null,score=Infinity;
  const remember=()=>{
    const q=snapshot(),v=cost(q);
    if(v<score){best=q;score=v;return true;}
    return false;
  };
  let feasible=0;
  for(const q of compactSeeds(start,folded,limitsFor)){
    yield;
    applyPose(q,true);
    if(contacts.measure(pose))continue;
    if(remember())yield {candidate:{status:'fixed',pose:best,repacked:true},detail:'Found a checked pose. Refining the visible finger alignment.'};
    if(++feasible===4)break;
  }
  if(!best){applyPose(start,true);return null;}
  // Refine only from non-crossing proposals. They keep the midpoint fixed
  // and reduce visible movement at the uncurled fingers without copying a preset.
  const knobs=[];
  for(const axis of axes){
    knobs.push({kind:'position',axis,step:.014});
    knobs.push({kind:'rotation',axis,step:6});
  }
  for(const f of fingers)for(const joint of ['spread',0,1,2])knobs.push({kind:'finger',digit:f,joint,step:8});
  for(const gain of [1,.5]){
    for(const knob of knobs){
      const anchor=best;
      for(const dir of [-1,1]){
        yield;
        const q=structuredClone(anchor);
        for(const [i,side] of sides.entries()){
          const d=q[side],a=start[side],sgn=i===0?1:-1,delta=dir*knob.step*gain;
          if(knob.kind==='position')d.position[knob.axis]+=sgn*delta;
          else if(knob.kind==='rotation'){
            const k=knob.axis,limit=k==='y'?90:180;
            d.rotation[k]=Math.max(-limit,a.rotation[k]-14,Math.min(limit,a.rotation[k]+14,d.rotation[k]+(k==='x'?1:sgn)*delta));
          }else{
            const f=knob.digit,j=knob.joint,v=d.fingers[f],orig=a.fingers[f];
            if(j==='spread')v.spread=Math.max(-45,orig.spread-20,Math.min(45,orig.spread+20,v.spread+sgn*delta));
            else{
              const range=limitsFor(f)[j],cap=folded[side].includes(f)?60:16;
              v.flex[j]=Math.max(range.min,orig.flex[j]-cap,Math.min(range.max,orig.flex[j]+cap,v.flex[j]+delta));
            }
          }
        }
        if(sides.some(side=>axes.some(k=>Math.abs(q[side].position[k])>1.5)||
          Math.hypot(...axes.map(k=>q[side].position[k]-start[side].position[k]))>maxCompactMove+.001))continue;
        applyPose(q,true);
        if(!contacts.measure(pose)&&remember())yield {candidate:{status:'fixed',pose:best,repacked:true}};
      }
    }
  }
  const fitted=yield* polishMeshFit(start,best,landmarks,point);
  return (yield* alignContactStrips(start,fitted.pose,landmarks))||fitted;
}
function* localOverlapRepair(start,profile){
  const eligible=['leftHand','rightHand'].flatMap(side=>Object.keys(profile[side]||{})
    .filter(digit=>fingers.includes(digit))
    .sort((a,b)=>profile[side][b]-profile[side][a]).slice(0,2).map(digit=>[side,digit]));
  function* attempt(q){
    applyPose(q,true);
    const exact=snapshot();
    const drift=Math.max(...['leftHand','rightHand'].map(side=>Math.hypot(...['x','y','z'].map(k=>q[side].position[k]-start[side].position[k]))));
    return yield* scanOverlapRepair(exact,delta=>contacts.intersectsOffset(exact,delta),Math.max(0,.11-drift));
  }
  const single=yield* balanceSinglePair(start,profile);
  if(single)return single;
  const compact=yield* repackCrossingFolds(start,profile);
  if(compact)return compact;
  const pair=yield* pairedOverlapRepair(start);
  if(pair.status==='fixed')return pair;
  const pairedTrial=yield* attempt(pair.nearby);
  if(pairedTrial.status==='fixed'&&JSON.stringify(pair.nearby)!==JSON.stringify(start))return {...pairedTrial,paired:true};
  let first=yield* attempt(start);
  if(first.status!=='blocked')return first;
  let working=start,score=contacts.measure(pose,true),changed=false;
  if(!eligible.length)return first;
  for(let round=0;round<3;round++){
    yield {detail:`Adjusting crossing fingers · pass ${round+1} of 3`};
    let best=null,bestScore=score;
    for(const [hand,digit] of eligible)for(const ch of ['spread',0,1,2]){
      const original=start[hand].fingers[digit],value=ch==='spread'?original.spread:original.flex[ch];
      const limit=ch==='spread'?spreadLimit:limitsFor(digit)[ch];
      const offset=ch==='spread'?10:15;
      for(const sign of [-1,1]){
        const next=structuredClone(working),d=next[hand].fingers[digit];
        const v=ch==='spread'?d.spread:d.flex[ch];
        const val=Math.max(limit.min,value-offset,Math.min(limit.max,value+offset,v+sign*offset));
        if(v===val)continue;
        if(ch==='spread')d.spread=val;else d.flex[ch]=val;
        yield;
        applyPose(next,true);
        const count=contacts.measure(pose,true);
        if(count<bestScore){best=snapshot();bestScore=count;}
      }
    }
    if(!best)break;
    working=best;score=bestScore;changed=true;
    const result=yield* attempt(working);
    if(result.status!=='blocked')return {...result,status:'fixed',pose:result.pose||working,local:changed};
  }
  return first;
}
const nextRepairPaint=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
function renderRepair(state,title,detail){
  const panel=$('#repairPanel'),running=state==='running';
  panel.hidden=false;panel.dataset.state=state;
  $('#repairTitle').textContent=title;
  $('#repairDetail').textContent=detail;
  $('#repairProgress').hidden=!running;
  $('#cancelOverlap').hidden=!running;
}
async function solveVisible(start,profile,job){
  const guard=compactFitGuard(start,profile);
  function keepsContact(result){
    if(!guard||!result?.pose)return true;
    const probe=snapshot();
    applyPose(result.pose,true);
    const good=guard.accept();
    applyPose(probe,true);
    return good;
  }
  const unresolved={status:guard?'too-open':'timeout'};
  const search=localOverlapRepair(start,profile);
  for(;;){
    const frame=performance.now();
    do{
      if(job.cancelled)return {status:'cancelled'};
      if(performance.now()>job.deadline)return job.checkedCandidate||unresolved;
      const step=search.next();
      if(step.done)return keepsContact(step.value)?step.value:(job.checkedCandidate||unresolved);
      if(step.value?.candidate&&keepsContact(step.value.candidate))job.checkedCandidate=step.value.candidate;
      if(step.value?.slice)job.slice=step.value.slice;
      if(step.value?.detail)renderRepair('running','Step 2 of 3 · Trying small adjustments',step.value.detail);
    }while(performance.now()-frame<(job.slice||12));
    const probe=snapshot();
    applyPose(start,true); // Only the untouched model is shown between search frames.
    await nextRepairPaint();
    if(job.cancelled)return {status:'cancelled'};
    if(performance.now()>job.deadline)return job.checkedCandidate||unresolved;
    applyPose(probe,true);
  }
}
function contactReport(q){
  return {between:contacts.contactPairs(q),within:contacts.samePairs(q)};
}
function remainingContact(r){
  const between=Object.entries(r.between).map(([p,n])=>['between hands',p,n]).sort((a,b)=>b[2]-a[2]);
  const inner=hands.flatMap(h=>Object.entries(r.within[h]).map(([p,n])=>[h==='leftHand'?'left hand':'right hand',p,n])).sort((a,b)=>b[2]-a[2]);
  return [...between.slice(0,inner.length?2:3),...inner.slice(0,between.length?1:3)]
    .map(([where,pair])=>pair.replace(':',' / ')+' ('+where+')').join(', ');
}
function* tryLocalContact(start,base){
  let working=start,check=base;
  const retryThumb=Object.keys(base.between).some(isThumbPair);
  if(retryThumb){
    let best=null,score=Infinity,valid=0;
    for(const trial of thumbCandidates(start,base.between['thumb:thumb']>75)){
      yield;
      applyPose(trial,true);
      if(Object.keys(contacts.contactPairs(pose,true)).length)continue;
      const between=contacts.contactPairs(pose);
      if(!acceptsThumbRepair(base.between,between))continue;
      const report={between,within:contacts.samePairs(pose)};
      if(!localAcceptance(base,report,hands.map(h=>[h,'thumb'])))continue;
      const a=digitAlignment(pose,'thumb');
      const v=(a?.strips[3]??.16)*22+(a?.strips[2]??.12)*6;
      if(v<score){best={pose:snapshot(),report};score=v;
        yield best;
      }
      if(++valid>=1)break;
    }
    if(best){
      working=best.pose;check=best.report;
      yield best;
    }
  }
  const controls=eligibleControls(working,check);
  if(!controls.length||!total(check))return;
  const initialStage=check;
  const merit=r=>counts(r).between+counts(r).within*1.6;
  let woven=null,wovenScore=merit(check);
  for(const trial of weaveTrials(working,controls,check)){
    yield;
    applyPose(trial,true);
    const report=contactReport(pose);
    const v=merit(report);
    if(v<wovenScore&&localAcceptance(initialStage,report,controls)){
      woven={pose:snapshot(),report};wovenScore=v;yield woven;
    }
  }
  if(woven){working=woven.pose;check=woven.report;}

  for(const step of [14,18,9,5]){
    let strongest=null,score=merit(check);
    const startRound=check;
    for(const trial of jointTrials(start,working,controls,step)){
      yield;
      applyPose(trial,true);
      const report=contactReport(pose);
      if(!localAcceptance(initialStage,report,controls))continue;
      if(counts(report).between>counts(startRound).between||counts(report).within>counts(startRound).within)continue;
      const value=merit(report);
      if(value<score){strongest={pose:snapshot(),report};score=value;yield strongest;}
    }
    if(strongest){
      working=strongest.pose;check=strongest.report;
      yield strongest;
      if(!total(check))return;
    }
  }
}
async function solveLocalVisible(start,report,job,deadline){
  const iter=tryLocalContact(start,report);
  let best=null;
  for(;;){
    const frame=performance.now();
    do{
      if(job.cancelled||performance.now()>deadline)return best;
      const n=iter.next();
      if(n.done)return best;
      if(n.value)best=n.value;
    }while(performance.now()-frame<13);
    applyPose(start,true);
    await nextRepairPaint();
  }
}
async function fixOverlap(){
  if(repairJob||transition)return;
  if(!contacts){
    renderRepair('warning','Contact check unavailable','Wait for the hand model to finish loading, or reload Studio.');
    return;
  }
  const start=snapshot(),originalHits=contactHits;
  const job={cancelled:false,deadline:performance.now()+29000};repairJob=job;++importSerial;
  const disabled=[...document.querySelectorAll('.studio-editor button, .studio-editor input, .studio-editor select, .studio-preview button')]
    .filter(el=>el.id!=='cancelOverlap'&&!el.disabled);
  disabled.forEach(el=>el.disabled=true);
  const clearOriginal=()=>{
    applyPose(start,true);
    contactHits=originalHits;contactBlocked=false;
    refreshLabels();updateControls();updateCollision();
  };
  const stop=()=>{
    clearOriginal();
    renderRepair('unchanged','Cancelled · pose unchanged','The original pose was kept.');
  };
  const showWorking=(title,detail)=>renderRepair('running',title,detail);
  try{
    showWorking('Step 1 of 3 · Checking contact','Looking for surfaces that cross. Touching fingers are allowed.');
    const panel=$('#repairPanel');
    if(panel.getBoundingClientRect().bottom>innerHeight-8)panel.scrollIntoView({block:'nearest'});
    await nextRepairPaint();
    if(job.cancelled){stop();return;}
    const originalReport=contactReport(start);
    if(!total(originalReport)){
      contactBlocked=false;contactHits=0;updateCollision();
      renderRepair('unchanged','No penetration detected','Touching fingers are allowed; the pose is unchanged.');
      return;
    }
    showWorking('Step 2 of 3 · Trying small adjustments','Measuring the crossing surfaces and sharing the correction between them.');
    await nextRepairPaint();
    if(job.cancelled){stop();return;}
    const profile=contacts.profile(start);
    const mixed=counts(originalReport).within>0;
    let result,partial=null;
    if(mixed){
      showWorking('Step 2 of 3 · Trying small adjustments','Checking folds within each hand without moving the wrists.');
      partial=await solveLocalVisible(start,originalReport,job,Math.min(job.deadline,performance.now()+20500));
      if(job.cancelled){stop();return;}
      clearOriginal();
      if(partial&&total(partial.report)<=total(originalReport)*.95)result={status:'fixed',pose:partial.pose,local:true};
    }
    if(!result&&counts(originalReport).between)result=await solveVisible(start,profile,job);
    if(result?.status==='cancelled'||job.cancelled){stop();return;}
    clearOriginal();
    if(!result||['blocked','timeout','too-open'].includes(result.status)){
      const locations=remainingContact(originalReport);
      const reason=result?.status==='too-open'?'No correction kept the hands close without crossing the mesh.':'No safe correction was found.';
      renderRepair('warning','Pose unchanged',reason+' Still crossing: '+locations+'. The original pose was kept.');
      return;
    }
    showWorking('Step 3 of 3 · Verifying','Rechecking intersections within each hand and between the hands.');
    await nextRepairPaint();
    if(job.cancelled){stop();return;}
    applyPose(result.pose||start,true);
    const verified=contactReport(pose),left=total(verified);
    if(left&&(!partial||result.pose!==partial.pose||left>=total(originalReport)||JSON.stringify(verified)!==JSON.stringify(partial.report))){
      clearOriginal();
      renderRepair('warning','Pose unchanged','The adjustment did not pass the final contact check. Still crossing: '+remainingContact(originalReport)+'.');
      return;
    }
    undoStack.push(start);if(undoStack.length>80)undoStack.shift();redoStack=[];
    contactHits=left;contactBlocked=false;
    refreshLabels();updateControls();updateCollision();
    if(left){
      renderRepair('warning','Partial repair · overlaps remain','Some overlaps were reduced without moving the wrists. Still crossing: '+remainingContact(verified)+'. Undo restores the original.');
      return;
    }
    renderRepair('success','Overlap fixed and checked',result.aligned
      ?'Facing fingers were aligned along their surfaces and checked for intersections. Undo restores the original.'
      :result.closed
      ?'Hands fitted closer and checked against the actual mesh. Touching is allowed. Undo restores the original.'
      :result.repacked
      ?'Crossing fingers were tucked and verified without pulling the hands far apart. Review the gesture before saving. Undo restores the original.'
      :result.paired
      ?'Correction shared across the contact pair and checked against the joint limits. Use Undo to restore the previous pose.'
      :result.local
      ?'Only crossing fingers and nearby hand positions were adjusted. Use Undo to restore the previous pose.'
      :'Finger angles were kept. Use Undo to restore the previous pose.');
  }catch(error){
    clearOriginal();
    renderRepair('warning','Pose unchanged','The check could not finish. Reload Studio and try again.');
    console.warn('Overlap repair',error);
  }finally{
    repairJob=null;disabled.forEach(el=>el.disabled=false);updateHistoryButtons();
  }
}
function validateImport(value){
  if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Choose a Mudra Studio pose JSON file.');
  for(const key of ['leftHand','rightHand'])for(const part of ['position','rotation']){
    const axes=value[key]?.[part];
    if(!axes||!['x','y','z'].every(k=>Number.isFinite(axes[k])))throw new Error('Choose a pose JSON with both hand transforms.');
  }
}

function savePose(){if(anjaliEdit)return;pose.savedAt=new Date().toISOString();try{localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(pose));$('#saveStatus').textContent='Saved locally on this device · '+new Date().toLocaleString();}catch(e){$('#saveStatus').textContent='Could not save in this browser.'}}
function download(name,data,type='application/json'){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportJson(){download(`${pose.mudraId}.json`,JSON.stringify(pose,null,2))}
async function importJson(e){
  const f=e.target.files?.[0];e.target.value='';if(!f||repairJob)return;
  const serial=++importSerial;
  try{
    if(f.size>1024*1024)throw new Error('Choose a pose JSON file under 1 MB.');
    const imported=JSON.parse((await f.text()).replace(/^﻿/,''));
    if(serial!==importSerial||repairJob)return;
    validateImport(imported);
    $('#repairPanel').hidden=true;
    const legacy=imported.flexConvention!=='palm-v1';
    let adjusted;
    mutate(()=>adjusted=applyPose({...defaultPose(),...withAnatomicalLabels(imported)}));
    setView(pose.cameraPreset);updateControls();
    $('#saveStatus').textContent=adjusted?'Pose imported. Out-of-range angles were adjusted in Studio. Your original file is unchanged.':legacy?'Pose imported. Older files use the corrected inward bend now; review the gesture before saving.':'Pose imported. Save it locally or export JSON.';
  }catch(err){
    if(serial!==importSerial||repairJob)return;
    $('#saveStatus').textContent=err instanceof SyntaxError?'Import failed: this file is not valid pose JSON.':'Import failed: '+err.message;
  }
}
function exportGlb(){new GLTFExporter().parse(modelRoot,data=>{download('lhs-master-hand-rig-v0.1.glb',data,'model/gltf-binary')},err=>{$('#saveStatus').textContent=`GLB export failed: ${err.message}`},{binary:true,onlyVisible:true});}
function importGlb(e){const file=e.target.files?.[0];if(!file)return;const url=URL.createObjectURL(file);new GLTFLoader().load(url,gltf=>{scene.add(gltf.scene);gltf.scene.position.set(0,-.1,-.3);gltf.scene.scale.setScalar(.65);$('#saveStatus').textContent=`Loaded GLTF/GLB reference asset: ${file.name}`;URL.revokeObjectURL(url)},undefined,err=>{$('#saveStatus').textContent=`GLTF/GLB load failed: ${err.message}`;URL.revokeObjectURL(url)});e.target.value=''}

document.querySelector('.mudra-art img')?.addEventListener('error',e=>{e.currentTarget.hidden=true;const fallback=document.querySelector('.image-fallback');if(fallback)fallback.hidden=false});
document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>openPanel(t.dataset.panel)));
document.querySelectorAll('[data-open]').forEach(t=>t.addEventListener('click',()=>openPanel(t.dataset.open)));
function openPanel(name){if(name==='viewer')name='studio';if(name!=='studio'&&transition)endTransition(transition.recording?'Video export cancelled.':'Preview stopped.');document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.panel===name));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id===name));if(renderer)requestAnimationFrame(resize);history.replaceState(null,'',`#${name}`)}
try{const stored=JSON.parse(localStorage.getItem('lhs-vajra-mudra-pose-v1'));if(stored?.leftHand&&stored?.rightHand){pose=isUneditedAnjali(stored)?{...stored,...defaultPose(),savedAt:stored.savedAt??null}:adaptBuiltInAnjali(withAnatomicalLabels(stored),handAppearance);}}catch{}
const linkDrafts=window.lhsMudraDeityDrafts;
const linkQuery=new URLSearchParams(location.search);
const linkedId=linkQuery.get('deityMudra'), restoreId=linkQuery.get('restoreDraft');
if(linkedId!==null || restoreId!==null){
  const row=linkedId!==null?linkDrafts?.find(linkedId):linkDrafts?.pending(restoreId);
  if(row){
    pose=row.pose;
    if(linkedId!==null){
      pose={...pose,name:row.name,mudraId:'DEITY_DRAFT_'+row.id,status:'LOCAL DEITY DRAFT',verified:false};
      $('#saveStatus').textContent='Local deity draft · '+row.target.name+'. The saved snapshot is unchanged by editing here.';
    }else{
      $('#saveStatus').textContent='Returned to your unsaved pose.';
    }
  }else{
    $('#saveStatus').textContent='This linked draft is not available in this browser. The workspace pose is shown instead.';
  }
}
$('#addToDeity').onclick=()=>{
  try{
    const id=linkDrafts.stage(snapshot());
    location.href='../?linkMudra='+encodeURIComponent(id);
  }catch(error){$('#saveStatus').textContent='Could not prepare the draft: '+error.message;}
};
// Normalize legacy values for display without overwriting local storage or a linked snapshot.
try{
  const legacyBend=pose.flexConvention!=='palm-v1';
  const adjusted=enforceFingerLimits(pose);
  if(adjusted||legacyBend){
    $('#jointLimitStatus').textContent=[
      legacyBend?'This older pose is shown with corrected inward bend. Review the gesture before saving.':'',
      adjusted?'Out-of-range angles were adjusted for this view.':'',
      'The original draft is unchanged.'
    ].filter(Boolean).join(' ');
    $('#jointLimitStatus').hidden=false;
  }
}catch{
  pose=defaultPose();
  $('#saveStatus').textContent='Could not load this draft. The default workspace is shown instead.';
}
// Sample the actual skinned contact surfaces only when the browser test requests it.
function sampleContactGaps(bands){
  const limits={left:bands.map(()=>-Infinity),right:bands.map(()=>Infinity)};
  for(const side of ['left','right']){
    const r=rigs[side];if(!r)continue;
    const half=r.root.position.x<0?'left':'right';
    r.root.updateMatrixWorld(true);
    const vertex=new THREE.Vector3();
    r.asset.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const points=mesh.geometry.attributes.position;
      for(let i=0;i<points.count;i++){
        vertex.fromBufferAttribute(points,i);
        mesh.applyBoneTransform(i,vertex);
        vertex.applyMatrix4(mesh.matrixWorld);
        bands.forEach(([lo,hi],k)=>{
          if(vertex.y<lo||vertex.y>=hi)return;
          limits[half][k]=half==='left'?Math.max(limits.left[k],vertex.x):Math.min(limits.right[k],vertex.x);
        });
      }
    });
  }
  return limits.right.map((x,i)=>x-limits.left[i]);
}
function testJointDirection(side,digit,index){
  const r=rigs[side],b=r?.fingerBones[digit]?.[index];if(!b)return null;
  const child=b.children.find(x=>x.isBone);
  const axis=child?.position.clone()??b.position.clone().applyQuaternion(r.restRotations[digit][index].clone().invert());
  return b.localToWorld(axis).sub(b.getWorldPosition(new THREE.Vector3())).normalize().toArray();
}
window.__mudraTest={appearance:()=>handAppearance,skinTone:()=>skinTone,skinColor:side=>rigs[side].appearance.materials[0].material.color.toArray(),appearanceScale:side=>rigs[side].fit.scale.toArray(),contactReport:()=>contactReport(pose),contactPairs:()=>contacts?.contactPairs(pose),digitAlignment:f=>digitAlignment(pose,f),compactFit:q=>{const p=snapshot();applyPose(q,true);const g=compactFitGuard(q,contacts.profile(q));applyPose(p,true);return g?{original:g.original,actual:g.sample(),pass:g.accept()}:null},contactProfile:()=>contacts?.profile(pose),contactWitnesses:()=>contacts?.witnesses(pose),contactAnchors:w=>contacts?.anchorPositions(w),contactState:()=>({ready:Boolean(contacts),hits:contactHits,blocked:contactBlocked,failed:contactFailed}),editWithContact,jointDirection:testJointDirection,defaultPose,exportShape:()=>JSON.parse(JSON.stringify(pose)),openPanel,applyPose,pose,modelReady:null,rigReflection:side=>rigs[side]?.fit.scale.x, sampleContactGaps,cameraPosition:()=>camera?.position.toArray(),rigSummary:()=>({hands:Object.keys(rigs).length,bones:Object.values(rigs).reduce((n,r)=>n+r.boneNodes.length,0),fingers:Object.values(rigs).reduce((n,r)=>n+Object.keys(r.fingerBones).length,0),skinnedMeshes:Object.values(rigs).reduce((n,r)=>{let c=0;r.asset.traverse(o=>{if(o.isSkinnedMesh)c++});return n+c},0)}),jointPosition:(side,finger,index)=>rigs[side]?.fingerBones[finger]?.[index]?.getWorldPosition(new THREE.Vector3()).toArray(),jointRotation:(side,finger,index)=>rigs[side]?.fingerBones[finger]?.[index]?.quaternion.toArray()};
init3d();
const initialPanel=location.hash.slice(1);
if(initialPanel==='viewer'||Array.from(document.querySelectorAll('.tab')).some(t=>t.dataset.panel===initialPanel))openPanel(initialPanel);
