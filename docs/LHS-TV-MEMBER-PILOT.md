# LHS TV Member pilot — nonproduction candidate

Existing LHS website and OAuth Web client, same origin. Do not create OAuth credentials, alter Drive scopes, reopen a guest download, or restart unrelated services.

Build the signed Member APK in android-tv. For deployment by authorized owner, use the existing member-session Worker on the current narrow route, and its existing D1 binding. For the private APK, use a Worker static asset binding in the release bundle only (not GitHub Pages). Stage the APK under api/member-session/tv/internal/LHS-TV-Member-Pilot.apk in the private asset directory; bind it as TV_APK_ASSETS and set run_worker_first = true. Worker permits only the protected download endpoint, so the internal asset URL must return 404 even for a signed-in owner. No key/password goes in any source or artifact.

Apply 0003_tv_pairing.sql to the existing D1 database only after deployment approval. Start with TV_PAIRING_ENABLED=0; set TV_PAIRING_SCHEMA=1 only after migration. Verify existing sign-in is unchanged, no direct asset access, and host origin covers phone Google sign-in. Deploy static pairing page and entry/settings controls as a UI-only change; controls stay hidden when the TV API is off. Then only the existing account allowlist and pinned subject can approve a TV. Before opening to anyone else do not broaden the Worker allowlist.

For Android TV browsers whose UA is not recognized, use /?tvMember=1#member. After a browser TV is paired, Settings will show the download. The installed APK is a distinct cookie store and needs its own one-time pairing; it persists an opaque 30-day LHS session. Drive, Music provider playback, and TV-specific WebView rendering still need actual device acceptance. For rollback set TV_PAIRING_ENABLED=0; if needed revoke stored TV sessions and pairing records before re-enabling. Do not drop or edit the original sessions table.

Local tests: npm test in member-session; scripts/tv-pair-smoke.mjs uses an actual Chromium browser with separate TV and phone contexts, a SQLite-backed Worker fixture, mocked Google, and a dummy APK payload.
