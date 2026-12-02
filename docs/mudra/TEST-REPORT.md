# Test report · v0.1

Status: **automated prototype and LHS checks passed on the current review branch; physical-device and owner review remain open.**

| Check | Result | Evidence |
|---|---|---|
| Pose/reference JSON, schema, and JavaScript syntax | Passed | Mudra PR Preview run `46869181719` |
| WebGL canvas and two-hand scene | Passed | Mudra PR Preview run `46869181719` |
| Studio controls, local save, JSON export/import round-trip | Passed | Mudra PR Preview run `46869181719` |
| GLB export/load and camera preset | Passed | Mudra PR Preview run `46869181719` |
| Desktop Chromium and emulated Pixel 7 viewport | Passed | Mudra PR Preview run `46869181719` |
| LHS build preview and browser smoke | Passed | LHS Build Preview run `46869181909` |
| Home Drive picker regression | Passed | Home Drive picker regression run `46869182371` |

The Mudra PR Preview artifact includes the prototype/docs and desktop/mobile screenshots. These tests use headless Chromium with a mobile device viewport and touch emulation; they are not a substitute for a physical Android device test.

Still open: physical Android touchscreen, low-end device frame rate and GPU variability, exhaustive mesh clipping, owner review against the live LHS shell, and canonical Di Mu pose verification. Contact warning remains an approximate envelope heuristic.
