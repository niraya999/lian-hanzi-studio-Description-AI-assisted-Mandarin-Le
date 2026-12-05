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

### Local links to Deity Studio

**Add to Deity** passes an unsaved pose snapshot to the existing LHS Deity Studio in the same tab. The picker offers local projects and, if already signed in to LHS, folders from the read-only Deity Library. A link stores an immutable pose snapshot with a browser-local ID and a stable project/folder ID. Each new draft is a separate option; it does not replace a prior link or the workspace's saved pose.

**View 3D Mudra** opens that local snapshot with an explicit draft label. Links do not publish an association, sync across browsers, require a new OAuth grant, or save changes to Drive. Returning without saving restores the pending pose. The attached studio hand transforms and camera preset are saved; separate preview-only GLB imports are not part of the pose.

### Finger joint constraints

The editor uses separate inward-flexion caps for the three joints of each finger and for the thumb chain. These are conservative Studio controls, not medical measurements. Extension beyond the rig's rest pose is locked. The same limits govern sliders, imported JSON, already-saved poses, and linked Deity drafts through the pose-to-rig path. Out-of-range imports are adjusted and flagged; the original files and snapshots are not rewritten by preview. The former axis sign was confirmed to move toward the nail side. Older drafts are reinterpreted in memory and should be visually reviewed; newly saved/exported poses identify the corrected convention as palm-v1. These angular limits do not implement mesh collisions.

Range references: [Ibrahim et al. (active finger movement)](https://pubmed.ncbi.nlm.nih.gov/39345665/) and [Lee & Jung (hand-function biomechanics)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4372184/).

### Hand contact and file picker

The editor checks both posed skin meshes using a refitted BVH (pinned three-mesh-bvh); it samples the slider path and refines the first blocking contact. It prevents the palms and fingers of opposite hands from crossing during editing, without replacing the existing flexion limits. It does not model self-collision of digits on the same hand or soft-tissue deformation. Imported and saved snapshots already showing overlap open intact with a warning, not an automatic rewrite; users can move the hands apart or reset. A missing contact module is shown explicitly rather than letting unguarded slider edits resume. Mesh contact is an editor check, not a physical simulation.

The JSON picker does not restrict the Android provider's type labels. The app instead validates a file's contents and both hand transforms before replacing the displayed pose. GLB selection remains separate. The bundled skin has a matte, vertex-tinted material with procedural grain; no personal images are used.

Contact acceleration: [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh), MIT.

**Fix Overlap** checks an imported pose and, when necessary, searches small relative translations using the posed skin BVHs. It favors keeping the hands at the same height, observes the editor's position bounds, and keeps existing finger angles and wrist orientations. The adjusted position is accepted only after a fresh contact check. Undo restores the previous pose; neither checking nor repairing writes the original file, a Deity snapshot, or the saved workspace. Export or Save explicitly to keep an adjustment.

### Touch versus penetration

A coincident edge, surface touch, or crossing below the editor's geometric tolerance is not a blocking collision. The contact gate counts triangle pairs only when both surfaces cross each other's planes beyond tolerance and the shared crossing segment is nontrivial. This check is applied consistently to slider edits and repair validation.

Fix Overlap keeps already-valid contacts unchanged. A successful repair of a crossing may gently shift each hand or adjust only digits identified by the crossing triangles' original skin weights, within the existing joint limits. Automatic translation is capped at 0.11 model units per hand. If no nearby checked solution is found, the original pose stays in place and the editor reports the main crossing regions; it does not pull the entire gesture apart. This is not a soft-tissue solver or a guarantee that every stylized pose can be repaired automatically.

### Responsive overlap repair

The repair search yields between individual geometry probes. It periodically returns to the browser to paint the original pose, progress indicator and Cancel control, so intermediate poses are not shown or committed. The status card adjacent to Fix Overlap explains the current stage and the final result: verified repair, clean/unchanged, cancelled, timeout, or an unchanged pose with the regions that require manual adjustment. The indeterminate progress indicator intentionally does not imply a percentage. Only a final, verified candidate creates an undo entry.

### Paired surface adjustment

The contact checker locates skinned vertices inside an opposing surface and tracks each opposing contact on its triangle. It splits the needed displacement into opposite targets around the contact midpoint; a bounded least-squares fit maps them to measured changes in the actual skeleton. For an isolated pair, it also measures each finger's displacement per degree and checks equal-distance adjustments without moving the wrists or unrelated digits. The existing per-joint limits and exact crossing check remain in force. No solver assumes all multi-finger gestures have a nearby non-crossing solution, and the original file is never rewritten.

### Crowded folded contacts

A compact repair pass handles poses with several crossing regions and already curled fingers on both sides. It tries bounded tuck patterns only on the affected folds and keeps the hand midpoint fixed. The verified candidate is then refined to preserve the surrounding raised fingertips and gesture silhouette. Root drift is capped at 0.11 model units per hand, less than 8% of the normalized hand length. During refinement the search keeps the best checked candidate; a time budget cannot discard a valid candidate and report an unchanged pose. A final skin crossing check runs before any change is applied. This path does not use deity names, stored gesture snapshots, or any particular JSON file as a preset.

### Mesh-only fit closer

After a crowded pose is made non-crossing, a final fitting pass searches for a closer paired pose. It scores the actual skinned lower-hand silhouette gap and nearby finger alignment while trying small, balanced hand-position and independent joint changes. The projected gap is a preference, not a collision rule or a minimum separation. No finger is linked to its counterpart and no air gap is required. Every accepted candidate still passes the two full posed skin meshes' existing crossing check, and Undo still restores the original.

### Along-the-finger alignment

In crowded repairs, Fix Overlap follows the mesh-safe positioning pass with alignment for finger pairs inferred to be near and facing in the original pose. It scores four strips of actual posed skin from the shaft toward the tip, the upper joint directions, mirrored balance, and palm spacing. A bounded search adjusts independent controls; these preferences are not coupled constraints or extra collision rules. No new pose replaces an earlier valid candidate unless the actual two full hand meshes pass the crossing check and the leading pair's shaft gap improves. A time budget retains the best verified result. Clean poses and unrelated fingers are not automatically snapped together.
