# Test report · v0.1

Status: **pending pull request workflow**. This file is not a claim that QA passed.

The PR workflow is configured to run data/schema checks and a Chromium browser smoke test at desktop and mobile viewport sizes. The smoke test exercises canvas initialization, Studio controls, JSON export/import round-trip, GLB export/load, camera presets, panel navigation, and saves desktop/mobile screenshots. GitHub Actions results and screenshots must be reviewed before recording a pass.

Not yet tested: physical Android touchscreen, low-end device frame rate, device GPU variability, exhaustive mesh clipping, owner regression testing against the live LHS shell, and canonical Di Mu pose verification.
