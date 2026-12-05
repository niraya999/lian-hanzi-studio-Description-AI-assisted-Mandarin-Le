# LHS Vajra Mudra 3D · architecture v0.1

## Integration boundary

`mudra/index.html` is a new GitHub Pages directory route. The existing BCS Deity Library top bar gets a `Mudra 3D` entry beside its Deity Library heading, linking to `/mudra/`. All module assets and data stay under `mudra/`; the BCS change is limited to this navigation link. The service worker cache manifest and Living Book Engine are untouched. The module uses no backend, database, login, AI provider, or paid API.

## Runtime

- Three.js 0.180.0 via jsDelivr ES module import map.
- WebGL renderer with capped device pixel ratio, ACES tonemapping, directional/hemisphere lighting, and OrbitControls for mouse and touch orbit, pan, and zoom.
- The viewer loads a locally bundled CC0 skinned anatomical GLB master. SkeletonUtils clones it for left/right hands. The bundled bytes render as an anatomical left hand without reflection, despite the source-catalog label; the right clone is reflected. Older pose JSON without the rigHandedness marker is remapped in memory so existing custom poses retain their physical transforms. Named `hand_r`, `thumb_01_r` … `pinky_03_r` bones drive independent digit controls. The GLB bytes are stored as base64 text and decoded locally before GLTFLoader parses them. Pose and wrist transforms remain separate JSON values.
- GLTFLoader accepts a user-selected `.gltf` or `.glb`; GLTFExporter downloads the current master rig as GLB. Pose data is not baked into the reference record.
- Pose persistence is localStorage on the current browser/device. JSON import/export is file-based.

## Pose document separation

`data/pose-schema.json` describes editable numeric transforms. `data/DI_MU_MUDRA_DRAFT_V0.1.json` records the reference and approval state; its left/right transforms remain null pending review. The anatomical master rig is cataloged in `data/master-hand-rig-v0.2.json`. Its softly flexed bind pose is a neutral workspace pose and is not used to fill unknown Di Mu values.

## Interaction and limits

OrbitControls handles pointer and touch gestures. Presets position the camera from six principal directions. Fullscreen, autorotation, labels, and joint markers are UI toggles. The contact banner compares hand bounding-box centers; it is an approximate proximity cue only. It cannot certify or reliably locate all mesh intersections. There is no direct object drag transform gizmo in v0.1; joint and wrist changes use touch-friendly sliders.

## Deployment safety

The module is delivered through `feature/vajra-mudra-3d` and a review PR. A PR workflow checks JSON/data, JavaScript, desktop/mobile browser behavior, JSON round-trip, GLB export/load, and uploads screenshots plus a preview artifact. It does not deploy. Production Pages publishing remains owner controlled.
