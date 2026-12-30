# Member session continuity candidate

Base: `9d9cede65ab6722f9709d63a0494a098323bb835` (PR #243).
This is a local candidate. No deployment or production change has been made.

## Evidence and limits

The served staging member UI matches the historical UI after line-ending
normalization. Its navigation callback proceeds even when the Drive-to-member
exchange returns false. Drive Connected is a browser state and does not
establish a server member session. The actual rejection reason is unknown.

The candidate rechecks the server session before navigation, including after
an exchange. Missing cookies, failed exchanges, and changed sessions stop
navigation. Fixed diagnostic messages never contain tokens, account identifiers,
or provider response bodies.

The current deployed `POST /api/member-session` with an empty JSON object
and same-origin credentials reports `ready`, `authenticated`, and `expires`.
This is the existing read-only status operation. The UI normally calls it.
The existing `/drive-login` response has coarse status categories: 401 sign-in,
403 not allowed or not enrolled, and 503 Google unavailable. A 403 not-allowed
does not distinguish audience, scope, subject, expiry, or account mismatch.
Inspect only response status and the fixed error field from an already
authorized UI request. Do not inspect request headers, cookies, tokens, or export
a HAR. No manual replay is needed.

The candidate source adds fixed `CLIENT` and `SCOPE` reasons after Google
verification and subject/expiry checks. Existing generic failures remain generic.
These reasons are not present in the deployed version. A future staging overlay
must explicitly map and verify both the UI asset and the compiled member
bridge against the pinned retained bundle. Editing repository source alone
does not change the retained compiled Worker. Retain the exact source hashes,
strict binding inheritance, owner gate, and rollback checks. Do not ship the
production app until actual authenticated staging QC passes.

The deployment run 52547138285 has no attached artifacts or protected URL in
its logs. The protected namespace is not published in the repository. Use the
previously authorized private handoff; do not derive or guess a URL. The
public entry remains `/?memberPilot=1#member`.

## Local checks

Run `node --test member-session/continuity.test.mjs member-session/worker.test.mjs`
after installing the locked member-session dependencies. Run
`node member-session/continuity-browser.mjs` with Playwright and Chromium
available. The browser fixture uses local synthetic HTTP responses and a
synthetic HttpOnly cookie. It is not a Google sign-in test.

The existing download/Reader/session tests, desktop and mobile navigation
fixtures with and without service workers, and the real Chromium service-worker
privacy/offline fixture were also run locally. Actual Drive and physical Android
QC remain outstanding.
