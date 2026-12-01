# Test report · v0.1

Status: **automated prototype checks passed; physical-device and owner review remain open.**

| Check | Result | Evidence |
|---|---|---|
| Pose/reference JSON and schema checks | Passed | Mudra PR Preview workflow, run `46638886042` |
| JavaScript syntax checks | Passed | Mudra PR Preview workflow, run `46638886042` |
| WebGL canvas and dual-hand scene | Passed | Mudra PR Preview workflow, run `46638886042` |
| Studio slider, local save, JSON export/import round-trip | Passed | Mudra PR Preview workflow, run `46638886042` |
| GLB export/load and camera preset | Passed | Mudra PR Preview workflow, run `46638886042` |
| Desktop Chromium and Pixel 7 mobile viewport | Passed | Mudra PR Preview workflow, run `46638886042` |
| Existing LHS preview and Home Drive picker checks | Passed | LHS Build Preview `46638886051`; Home Drive picker regression `46638886036` |

Review artifact `lhs-vajra-mudra-v0.1-review-cea8ab5d397ff630025290a473d35f048ddaf52d` includes the prototype/docs and desktop/mobile screenshots. These tests use headless Chromium with a mobile device viewport and touch emulation; they are not a substitute for a physical Android device test.

Still open: physical Android touchscreen, low-end device frame rate and GPU variability, exhaustive mesh clipping, owner review against the live LHS shell, and canonical Di Mu pose verification. Contact warning remains an approximate envelope heuristic.
