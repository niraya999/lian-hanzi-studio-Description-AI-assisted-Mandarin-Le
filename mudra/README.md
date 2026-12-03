# LHS Vajra Mudra 3D · v0.1 Prototype

Standalone module route: `/mudra/`. The v0.2 realism revision loads a locally bundled CC0 skin-textured hand master with a named 16-bone rig; the left hand is mirrored from the same source asset. This revision is prepared on `feature/realistic-mudra-hands`; production remains on v0.1 until owner review.

## Local preview

From the repository root, run `python3 -m http.server 8765` and open `http://localhost:8765/mudra/`. Three.js 0.180.0 and its OrbitControls/GLTF modules load from jsDelivr, so the browser needs internet access. No paid API or backend is used.

The custom procedural rig draws two hands with five articulated digits each. Pose transforms are saved separately as JSON. Use **Export master GLB** to create a reusable geometry/bone-node scene; **Load GLB** accepts an external GLTF/GLB reference. Studio saves are browser-local.

The Di Mu record deliberately has `pose: null` for both hands. The source provides one line drawing, not enough views to verify hidden contacts or exact depth. The anatomical rig's bind pose is only a workspace pose, not the Di Mu mudra. License and provenance: `docs/mudra/ASSET-LICENSES.md`.

## Limits of this prototype

- Procedural hands are stylized review geometry, not a clinical anatomy model or a licensed scanned asset.
- Hand contact warning is an envelope-distance heuristic, not exact triangle collision detection.
- Joint labels and skeleton markers are visual aids; pose approval remains manual.
- User-supplied GLB files are loaded for viewing. There is no cloud upload or account storage.
- GitHub PR validation can produce screenshots and a static preview artifact. It does not deploy or update GitHub Pages.
