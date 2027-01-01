# Local hand landmark assets

MediaPipe Tasks Vision 0.10.21, Apache-2.0. Source package
https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.21
npm integrity sha512-TuhKH+credq4zLksGbYrnvJ1aLIWMc5r0UHwzxzql4BHECJwIAoBR61ZrqwGOW6ZmSBIzU1t4VtKj8hbxFaKeA==

The package's CommonJS vision bundle is wrapped in a local global
(PalmVision) and its source-map reference removed. The no-SIMD loader and
WASM are from the same package. LICENSE.txt contains the Apache license.
The hand_landmarker.task is Google's Hand Landmarker version 1 float16 model
from https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task
See https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
for model and license information. The exact bundled file hashes are in
integrity.json and are checked in CI. No runtime CDN is used.