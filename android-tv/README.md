# LHS TV • Guest pilot

A native Android TV launcher for the existing public LHS Music, Deity Library, and Living Book previews. It does not include Member Area or Google OAuth, nor does it ship any private catalog.

Minimum Android TV version: 7.0 (API 24); landscape display. Side-load the signed release APK. From the TV home screen select LHS TV. Use the remote arrows and OK to choose a section; Down focuses its first control. Back closes a web dialog or returns focus to the section bar. A second Back from the bar exits.

Build with Android SDK platform 35, build-tools 35, JDK (or ECJ), and a securely stored signing key using build.sh. Never upload signing keys or passwords to the repo. Test playback and remote behavior on an actual TV before general rollout.
