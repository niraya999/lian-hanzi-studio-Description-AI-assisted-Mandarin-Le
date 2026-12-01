# Project checkpoint · LHS Vajra Mudra 3D

- **Version:** v0.1 Prototype
- **Route:** `https://lhs.installindonesia.org/mudra/` (will exist only after owner-approved production publishing)
- **Branch:** `feature/vajra-mudra-3d`
- **Review PR:** [#140 — draft, open](https://github.com/niraya999/lian-hanzi-studio-Description-AI-assisted-Mandarin-Le/pull/140)
- **Review state:** OWNER REVIEW REQUIRED
- **Production state:** unchanged; no deployment performed
- **Navigation:** Mudra 3D appears beside Deity Library in the BCS Deity gallery
- **Existing LHS compatibility:** one BCS Deity Library top-bar link opens `/mudra/`; other module files, Living Book, and service worker remain untouched
- **Reference:** VVBS original Di Mu mudra post, 13 October 2014
- **3D pose:** left and right pose transforms intentionally unset in the Di Mu record until review
- **Prototype storage:** local browser only; no cloud write from the module
- **Automated browser/data checks:** passed in GitHub Actions for head `df3a0804`; desktop and emulated Pixel 7 viewport. Screenshots are in the PR workflow artifact.
- **Next owner decisions:** review anatomical style and GLB export; verify visible pose; identify reliable additional views for hidden contacts; approve or correct attribution and lineage metadata
- **Open limits:** no physical Android device test yet; contact warning is approximate; Three.js loads from public CDN; no owner-approved reference model exists yet
