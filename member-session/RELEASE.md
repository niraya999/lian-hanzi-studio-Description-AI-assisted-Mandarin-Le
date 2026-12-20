# LHS Member Area: 30-day device opt-in

Deployable implementation for the existing LHS repo and its current Member Area. This is not a separate app or login website. GitHub Pages remains the origin for ordinary requests. The Worker is intended for only `lhs.installindonesia.org/api/member-session*` on the existing proxied Cloudflare zone. No change to DNS, Google Drive credentials, Message Apps, or Eduverse. The frontend hides the option if the API is disabled, missing or unavailable. Existing sign-in is retained.

## Backend deployment gates

- Verify Cloudflare zone authorization, inspect conflicting routes/origin, and confirm Worker and dedicated D1 provisioning are permitted. Do not route the whole hostname. Keep workers.dev and preview URLs disabled.
- Configure a private LIMIT_SALT; the backend caps /challenge and /login at ten combined requests per minute per client address, hashed under the salt. Ensure the expiry cleanup trigger is active. Do not log request bodies, credentials, or cookies. No session response may be edge cached.
- Configure D1 from the migration and use provider secrets/environment settings, not GitHub or frontend source, for account allowlist settings. Use the Google Web client authorized for the exact LHS origin (check its settings; do not alter other OAuth apps). The first verified sign-in for the exact Google Workspace address and hosted domain pins the account’s stable Google subject, and subsequent logins must match it. Never copy ID tokens into tools or chat. Required Worker configuration is GOOGLE_CLIENT_ID, PILOT_EMAIL, PILOT_HOSTED_DOMAIN, and LIMIT_SALT. Keep PILOT_ENABLED=0 through route and smoke tests.
- Session status uses POST so earlier installed LHS service workers cannot cache it. Sessions and challenges use random tokens and hashed storage. A 30-day lifetime is absolute and is not extended by reopening. No tokens except the app's opaque cookie persist for this new path. Existing Drive authentication remains separate and continues to gate private objects.
- Real production acceptance: main public URL unchanged; feature remains hidden for backend unavailable; pilot opens /?memberPilot=1#member and selects the phone icon to opt in, then completes Google login; different verified account cannot get a session; close/relaunch the actual Android PWA; private Drive still requires its own grant; revoke with the Member sign-out icon and confirm reopening requires login; verify clock boundary by tests instead of altering production clocks. Make no change to Drive files or students.

## Rollback

Set PILOT_ENABLED=0 and purge stored pilot sessions before any subsequent re-enable. Revert frontend via normal Pages workflow if needed. Do not remove or broaden unrelated routes.

## Local tests

Node 24+, `npm ci` then `npm test` from this folder. Root browser smoke `scripts/member-session-browser.cjs` runs against the existing LHS app served on port 8766 and uses mocked Google/session API, not the owner's credentials.

## First Worker deployment

Deploy the reviewed session backend from this branch with the pilot switch still OFF. After the deployment check, disable automatic builds again. This checkpoint does not publish the Member Area frontend.

## Act II registry lookup (separate optional same-origin route)

Before deploying, reconcile the active live Worker with the reviewed source.
Provision the existing approved private v1.1 registry IDs as server-only
`ACT2_ZH_REGISTRY_ID` and `ACT2_ID_REGISTRY_ID`; never commit the IDs. The two
registry files and EPUBs keep their Drive ACLs. The same-origin POST sends the
reader's already-issued Google Drive grant as an Authorization header only;
the Worker forwards it to the fixed Google Drive metadata host and never logs
it, persists it, or follows redirects. Confirm production logging does not
capture header values. Never configure a service-account credential for this
route. This route does not enable persistent login and does not use pilot cookies.

Deploy the Worker first without changing existing bindings, routes or flags.
Confirm absent credentials and wrong-account credentials do not disclose an ID.
Then release the versioned reader/frontend, verify both editions in a fresh
authorized session with no manual registry preference, and confirm the parsed
TOC and v1.1 SHA-256 match the definitive publication record. Do not release
either cover or the draft v1.3. To roll back, restore the previous Worker and
revert the Pages commit with a new shell cache version.
