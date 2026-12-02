# Project checkpoint · LHS Vajra Mudra 3D · realism revision

- **Version:** v0.2 realism revision (review branch)
- **Route:** `https://lhs.installindonesia.org/mudra/` (production publishing is pending merge)
- **Branch:** `feature/realistic-mudra-hands`
- **Review PR:** [#140 — ready for review, open](https://github.com/niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le/pull/140)
- **Review state:** Owner authorized merge and release; publication pending
- **Production state:** unchanged until merge; no deployment has yet been confirmed
- **Navigation:** Mudra 3D appears beside Deity Library in the BCS Deity gallery
- **Existing LHS compatibility:** one BCS Deity Library top-bar link opens `/mudra/`; Living Book and service worker remain untouched
- **Reference:** VVBS original Di Mu mudra post, 13 October 2014
- **3D pose:** left and right pose transforms intentionally unset in the Di Mu record until review
- **Prototype storage:** local browser only; no cloud write from the module
- **Automated checks:** Mudra PR Preview, LHS Build Preview, and Home Drive picker regression passed; see `TEST-REPORT.md`
- **Next review items:** inspect anatomical style and GLB export; verify visible pose; identify reliable additional views for hidden contacts; approve attribution and lineage metadata
- **Open limits:** no physical Android device test yet; contact warning is approximate; Three.js loads from public CDN; Di Mu pose remains unverified
