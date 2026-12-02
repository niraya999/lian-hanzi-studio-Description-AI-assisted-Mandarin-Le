import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

const $ = (s) => document.querySelector(s);
const sceneHost = $('#scene'), labelHost = $('#jointLabels');
const fingers = ['thumb','index','middle','ring','little'];
const labels = {thumb:'Thumb',index:'Index',middle:'Middle',ring:'Ring',little:'Little'};
const colors = {skin:0xd2aa82, joint:0xd8b18a, nail:0xf0d6be, gold:0xd2ad72};
let scene, camera, renderer, orbit, modelRoot, rigs={}, resizeObserver, autoRotate=false, skeletonVisible=false, labelsVisible=false;
let activeHand='left', activeFinger='thumb', undoStack=[], redoStack=[], pointerEdit=false;

const defaultPose = () => ({
  schemaVersion:'lhs-mudra-pose/1.0', mudraId:'DI_MU_MUDRA_DRAFT_V0.1', name:'Di Mu Bodhisattva · workspace rig',
  status:'OWNER REVIEW REQUIRED', verified:false, savedAt:null,
  leftHand:{position:{x:-0.52,y:0,z:0},rotation:{x:0,y:0,z:0},fingers:Object.fromEntries(fingers.map(f=>[f,{spread:0,flex:[0,0,0]}]))},
  rightHand:{position:{x:0.52,y:0,z:0},rotation:{x:0,y:0,z:0},fingers:Object.fromEntries(fingers.map(f=>[f,{spread:0,flex:[0,0,0]}]))},
  cameraPreset:'front', animationKeyframes:[]
});
let pose=defaultPose();

function init3d(){
  try{
    scene=new THREE.Scene(); scene.background=new THREE.Color(0x17181a);
    camera=new THREE.PerspectiveCamera(35,1,.05,100); camera.position.set(0,.05,4.7);
    renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7)); renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.25;
    sceneHost.appendChild(renderer.domElement);
    orbit=new OrbitControls(camera,renderer.domElement); orbit.target.set(0,.05,0); orbit.enableDamping=true; orbit.dampingFactor=.08; orbit.screenSpacePanning=true; orbit.minDistance=2.1; orbit.maxDistance=8;
    scene.add(new THREE.HemisphereLight(0xf0e7d5,0x36302b,2.0));
    const key=new THREE.DirectionalLight(0xffdfb3,3.1); key.position.set(-2.5,3.5,4); scene.add(key);
    const fill=new THREE.DirectionalLight(0xc6d6ff,1.1); fill.position.set(3,-1,2); scene.add(fill);
    const rim=new THREE.DirectionalLight(0xc69b5c,2); rim.position.set(0,2,-3); scene.add(rim);
    const floor=new THREE.Mesh(new THREE.CircleGeometry(2.4,48),new THREE.MeshStandardMaterial({color:0x242323,roughness:.9})); floor.rotation.x=-Math.PI/2; floor.position.y=-1.08; scene.add(floor);
    modelRoot=new THREE.Group(); modelRoot.name='LHS Master Hand Rig · procedural v0.1'; scene.add(modelRoot);
    rigs.left=buildHand('left'); rigs.right=buildHand('right');
    applyPose(pose); attachControls(); resizeObserver=new ResizeObserver(resize); resizeObserver.observe(sceneHost); resize();
    $('#sceneLoader').hidden=true; requestAnimationFrame(animate);
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) $('#reduceMotion').checked=true;
  }catch(err){ console.error(err); $('#sceneLoader').hidden=true; $('#sceneError').hidden=false; }
}

function buildHand(side){
  const mirror=side==='left'?1:-1, root=new THREE.Group(); root.name=`${side} hand wrist`; modelRoot.add(root);
  const skin=new THREE.MeshStandardMaterial({color:colors.skin,roughness:.48,metalness:0});
  const jointMat=new THREE.MeshStandardMaterial({color:colors.joint,roughness:.44});
  const markerMat=new THREE.MeshStandardMaterial({color:colors.gold,roughness:.34,metalness:.18});
  const palmShape=new THREE.Shape();
  palmShape.moveTo(-.22,-.49); palmShape.quadraticCurveTo(-.29,-.31,-.32,-.10); palmShape.quadraticCurveTo(-.38,.04,-.36,.20); palmShape.quadraticCurveTo(-.34,.35,-.25,.39); palmShape.quadraticCurveTo(-.17,.42,-.13,.30); palmShape.quadraticCurveTo(0,.36,.12,.30); palmShape.quadraticCurveTo(.25,.40,.32,.30); palmShape.quadraticCurveTo(.40,.22,.35,.07); palmShape.quadraticCurveTo(.31,-.16,.29,-.31); palmShape.quadraticCurveTo(.27,-.44,.21,-.49); palmShape.closePath();
  const palmGeo=new THREE.ExtrudeGeometry(palmShape,{depth:.16,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.035,bevelThickness:.035,curveSegments:8}); palmGeo.translate(0,0,-.08);
  const palm=new THREE.Mesh(palmGeo,skin); palm.name=`${side} palm`; palm.castShadow=true; palm.receiveShadow=true; root.add(palm);
  const nailMat=new THREE.MeshStandardMaterial({color:colors.nail,roughness:.38});
  const digitRoots={}, boneNodes=[], markers=[], segmentLengths={thumb:[.20,.16,.13],index:[.25,.19,.15],middle:[.28,.21,.16],ring:[.26,.19,.15],little:[.21,.16,.13]};
  const bases={thumb:[-.34,-.16],index:[-.235,.27],middle:[-.08,.32],ring:[.09,.30],little:[.245,.25]};
  for(const finger of fingers){
    const [bx,by]=bases[finger], base=new THREE.Bone(); base.name=`${side}_${finger}_MCP`; base.position.set(bx*mirror,by,.01); root.add(base);
    const lens=segmentLengths[finger], radius=finger==='thumb'?.076:(finger==='little'?.048:.058);
    let current=base;
    for(let i=0;i<lens.length;i++){
      const bone=i===0?base:new THREE.Bone(); if(i>0){bone.name=`${side}_${finger}_${['MCP','PIP','DIP'][i]}`;bone.position.y=lens[i-1];current.add(bone);current=bone;}
      else current=bone;
      boneNodes.push(bone);
      const bead=new THREE.Mesh(new THREE.SphereGeometry(radius*.74,12,10),jointMat); bead.name=`${side}_${finger}_joint_${i}`; bone.add(bead); markers.push(bead);
      const capsule=new THREE.Mesh(new THREE.CapsuleGeometry(radius,lens[i],3,10),skin); capsule.name=`${side}_${finger}_phalanx_${i+1}`; capsule.position.y=lens[i]/2; capsule.castShadow=true; bone.add(capsule);
      if(i===lens.length-1){const nail=new THREE.Mesh(new THREE.SphereGeometry(radius*.52,12,8),nailMat);nail.scale.set(.8,.42,.16);nail.position.set(0,lens[i]*.73,.049);bone.add(nail);}
    }
    digitRoots[finger]=base;
  }
  const markerGroup=new THREE.Group(); markerGroup.name=`${side} skeleton marker overlay`; root.add(markerGroup);
  for(const bone of boneNodes){const dot=new THREE.Mesh(new THREE.SphereGeometry(.018,8,6),markerMat);dot.name=`joint marker ${bone.name}`;dot.visible=false;bone.add(dot);markers.push(dot);}
  return {side,root,digitRoots,boneNodes,markers,mirror};
}

function applyPose(next){
  pose=structuredClone(next);
  for(const side of ['left','right']){
    const r=rigs[side],d=pose[`${side}Hand`]; if(!r||!d)continue;
    r.root.position.set(d.position?.x??(side==='left'?-0.52:.52),d.position?.y??0,d.position?.z??0);
    r.root.rotation.set(THREE.MathUtils.degToRad(d.rotation?.x||0),THREE.MathUtils.degToRad(d.rotation?.y||0),THREE.MathUtils.degToRad(d.rotation?.z||0));
    for(const f of fingers){const fp=d.fingers?.[f]||{};const base=r.digitRoots[f];base.rotation.set(0,0,THREE.MathUtils.degToRad((fp.spread||0)*r.mirror));let bone=base;const flex=fp.flex||[0,0,0];for(let i=0;i<3&&bone;i++){bone.rotation.x=THREE.MathUtils.degToRad(flex[i]||0);bone=bone.children.find(x=>x.isBone)||null;}}
    r.markers.forEach(m=>m.visible=skeletonVisible);
  }
  refreshLabels(); updateCollision();
}
function snapshot(){return structuredClone(pose)}
function pushUndo(){undoStack.push(snapshot()); if(undoStack.length>80)undoStack.shift();redoStack=[]; updateHistoryButtons()}
function updateHistoryButtons(){$('#undo').disabled=!undoStack.length;$('#redo').disabled=!redoStack.length}
function undo(){if(!undoStack.length)return;redoStack.push(snapshot());applyPose(undoStack.pop());updateControls();updateHistoryButtons()}
function redo(){if(!redoStack.length)return;undoStack.push(snapshot());applyPose(redoStack.pop());updateControls();updateHistoryButtons()}
function attachControls(){
  $('#handSelect').addEventListener('change',e=>{activeHand=e.target.value;updateControls()});$('#fingerSelect').addEventListener('change',e=>{activeFinger=e.target.value;updateControls()});
  renderSliderGroup('#fingerControls',[{key:'spread',label:'Spread',min:-45,max:45,axis:'°'},...([0,1,2].map(i=>({key:`flex${i}`,label:`Joint ${i+1}`,min:0,max:i===0?110:95,axis:'°'})))]);
  renderSliderGroup('#wristControls',['x','y','z'].map(k=>({key:`w${k}`,label:`Rotate ${k.toUpperCase()}`,min:-90,max:90,axis:'°'})));
  renderSliderGroup('#positionControls',['x','y','z'].map(k=>({key:`p${k}`,label:`Position ${k.toUpperCase()}`,min:-1.5,max:1.5,step:.01,axis:''})));
  document.querySelectorAll('.range-row input').forEach(el=>{el.addEventListener('pointerdown',()=>{if(!pointerEdit){pushUndo();pointerEdit=true}});el.addEventListener('input',()=>{applyControl(el);updateCollision()});el.addEventListener('change',()=>{pointerEdit=false})});
  $('#resetFinger').onclick=()=>mutate(()=>{pose[`${activeHand}Hand`].fingers[activeFinger]={spread:0,flex:[0,0,0]};applyPose(pose);updateControls()});
  $('#resetHand').onclick=()=>mutate(()=>{pose[`${activeHand}Hand`]=defaultPose()[`${activeHand}Hand`];applyPose(pose);updateControls()});
  $('#resetAll').onclick=()=>mutate(()=>{applyPose(defaultPose());updateControls()});$('#undo').onclick=undo;$('#redo').onclick=redo;
  $('#mirror').onclick=()=>mutate(()=>{const src=pose[`${activeHand}Hand`],dest=pose[`${activeHand==='left'?'right':'left'}Hand`];dest.position={x:-src.position.x,y:src.position.y,z:src.position.z};dest.rotation={x:src.rotation.x,y:-src.rotation.y,z:-src.rotation.z};dest.fingers=structuredClone(src.fingers);applyPose(pose)});
  $('#savePose').onclick=savePose;$('#exportJson').onclick=exportJson;$('#importJson').onchange=importJson;$('#exportGlb').onclick=exportGlb;$('#importGlb').onchange=importGlb;
  $('#resetCamera').onclick=()=>setView('front');$('#autoRotate').onclick=()=>{autoRotate=!autoRotate;orbit.autoRotate=autoRotate;orbit.autoRotateSpeed=.55;$('#autoRotate').setAttribute('aria-pressed',String(autoRotate));$('#autoRotate span').textContent=autoRotate?'On':'Off'};
  $('#toggleSkeleton').onclick=()=>{skeletonVisible=!skeletonVisible;Object.values(rigs).forEach(r=>r.markers.forEach(m=>m.visible=skeletonVisible));$('#toggleSkeleton').setAttribute('aria-pressed',String(skeletonVisible));$('#toggleSkeleton').textContent=skeletonVisible?'Hide skeleton':'Show skeleton'};
  $('#toggleLabels').onclick=()=>{labelsVisible=!labelsVisible;labelHost.hidden=!labelsVisible;$('#toggleLabels').setAttribute('aria-pressed',String(labelsVisible));$('#toggleLabels').textContent=labelsVisible?'Hide joint labels':'Show joint labels';refreshLabels()};
  $('#fullscreen').onclick=async()=>{if(!document.fullscreenElement)await $('.scene-wrap').requestFullscreen?.();else await document.exitFullscreen?.()};
  document.addEventListener('fullscreenchange',()=>{document.body.classList.toggle('is-fullscreen',!!document.fullscreenElement);resize()});
  $('#reduceMotion').onchange=e=>{orbit.autoRotate=autoRotate&&!e.target.checked};$('#contactWarnings').onchange=updateCollision;
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
  updateControls();
}
function renderSliderGroup(container,items){const el=$(container);el.innerHTML=items.map(c=>`<label class="range-row"><span>${c.label}</span><input type="range" data-control="${c.key}" min="${c.min}" max="${c.max}" step="${c.step||1}"><output></output></label>`).join('')}
function applyControl(el){const key=el.dataset.control,val=Number(el.value),d=pose[`${activeHand}Hand`];if(key==='spread')d.fingers[activeFinger].spread=val;else if(key.startsWith('flex'))d.fingers[activeFinger].flex[Number(key.slice(4))]=val;else if(key.startsWith('w'))d.rotation[key[1]]=val;else if(key.startsWith('p'))d.position[key[1]]=val;applyPose(pose);el.nextElementSibling.value=key.startsWith('p')?val.toFixed(2):`${Math.round(val)}°`}
function updateControls(){const d=pose[`${activeHand}Hand`],f=d.fingers[activeFinger];document.querySelectorAll('[data-control]').forEach(el=>{const k=el.dataset.control;let v=k==='spread'?f.spread:k.startsWith('flex')?f.flex[Number(k.slice(4))]:k.startsWith('w')?d.rotation[k[1]]:d.position[k[1]];el.value=v;el.nextElementSibling.value=k.startsWith('p')?Number(v).toFixed(2):`${Math.round(v)}°`})}
function mutate(fn){pushUndo();fn();updateHistoryButtons()}
function setView(view){const target=new THREE.Vector3(0,.05,0),dist=camera.position.distanceTo(orbit.target);const dirs={front:[0,.03,1],back:[0,.03,-1],left:[-1,.03,0],right:[1,.03,0],top:[0,1,.001],bottom:[0,-1,.001]};camera.position.copy(target).add(new THREE.Vector3(...dirs[view]).normalize().multiplyScalar(dist));camera.up.set(0,1,0);if(view==='top'||view==='bottom')camera.up.set(0,0,-1);camera.lookAt(target);orbit.target.copy(target);orbit.update();pose.cameraPreset=view}
function resize(){if(!renderer||!sceneHost)return;const w=sceneHost.clientWidth,h=sceneHost.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
function animate(){if(!renderer)return;requestAnimationFrame(animate);orbit.update();renderer.render(scene,camera);if(labelsVisible)positionLabels()}
function refreshLabels(){if(!labelHost)return;labelHost.innerHTML='';if(!labelsVisible)return;Object.entries(rigs).forEach(([side,r])=>{r.boneNodes.forEach((bone,i)=>{const l=document.createElement('span');l.className='joint-label';l.textContent=`${side[0].toUpperCase()} · ${bone.name.split('_')[1]} ${i%3+1}`;l.dataset.bone=bone.name;labelHost.appendChild(l)})});positionLabels()}
function positionLabels(){const w=sceneHost.clientWidth,h=sceneHost.clientHeight;labelHost.querySelectorAll('.joint-label').forEach(el=>{const entry=Object.values(rigs).flatMap(r=>r.boneNodes).find(b=>b.name===el.dataset.bone);if(!entry)return;const p=entry.getWorldPosition(new THREE.Vector3()).project(camera);el.style.left=`${(p.x*.5+.5)*w}px`;el.style.top=`${(-p.y*.5+.5)*h}px`;el.style.display=p.z>1?'none':'block'})}
function updateCollision(){const boxA=new THREE.Box3().setFromObject(rigs.left.root),boxB=new THREE.Box3().setFromObject(rigs.right.root);const a=boxA.getCenter(new THREE.Vector3()),b=boxB.getCenter(new THREE.Vector3());const close=a.distanceTo(b)<.88;$('#collisionNotice').hidden=!($('#contactWarnings').checked&&close)}
function savePose(){pose.savedAt=new Date().toISOString();try{localStorage.setItem('lhs-vajra-mudra-pose-v1',JSON.stringify(pose));$('#saveStatus').textContent='Saved locally on this device · '+new Date().toLocaleString();}catch(e){$('#saveStatus').textContent='Could not save in this browser.'}}
function download(name,data,type='application/json'){const blob=new Blob([data],{type}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function exportJson(){download(`${pose.mudraId}.json`,JSON.stringify(pose,null,2))}
function importJson(e){const f=e.target.files?.[0];if(!f)return;const reader=new FileReader();reader.onload=()=>{try{const imported=JSON.parse(reader.result);if(!imported.leftHand||!imported.rightHand)throw new Error('Missing hand transforms');mutate(()=>applyPose({...defaultPose(),...imported}));updateControls();$('#saveStatus').textContent='Pose imported. Save it locally or export JSON.'}catch(err){$('#saveStatus').textContent=`Import failed: ${err.message}`}};reader.readAsText(f);e.target.value=''}
function exportGlb(){new GLTFExporter().parse(modelRoot,data=>{download('lhs-master-hand-rig-v0.1.glb',data,'model/gltf-binary')},err=>{$('#saveStatus').textContent=`GLB export failed: ${err.message}`},{binary:true,onlyVisible:true});}
function importGlb(e){const file=e.target.files?.[0];if(!file)return;const url=URL.createObjectURL(file);new GLTFLoader().load(url,gltf=>{scene.add(gltf.scene);gltf.scene.position.set(0,-.1,-.3);gltf.scene.scale.setScalar(.65);$('#saveStatus').textContent=`Loaded GLTF/GLB reference asset: ${file.name}`;URL.revokeObjectURL(url)},undefined,err=>{$('#saveStatus').textContent=`GLTF/GLB load failed: ${err.message}`;URL.revokeObjectURL(url)});e.target.value=''}

document.querySelectorAll('.tab').forEach(t=>t.addEventListener('click',()=>openPanel(t.dataset.panel)));
document.querySelectorAll('[data-open]').forEach(t=>t.addEventListener('click',()=>openPanel(t.dataset.open)));
function openPanel(name){document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t.dataset.panel===name));document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('active',p.id===name));if(renderer)requestAnimationFrame(resize);history.replaceState(null,'',`#${name}`)}
const stored=localStorage.getItem('lhs-vajra-mudra-pose-v1');if(stored){try{pose=JSON.parse(stored)}catch{}}
window.__mudraTest={defaultPose,exportShape:()=>JSON.parse(JSON.stringify(pose)),openPanel,applyPose,pose};
init3d();
if(location.hash&&document.querySelector(`.tab[data-panel="${location.hash.slice(1)}"]`))openPanel(location.hash.slice(1));
