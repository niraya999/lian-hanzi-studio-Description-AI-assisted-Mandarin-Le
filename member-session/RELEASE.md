# LHS Member Area: 30-day device opt-in

Deployable implementation for the existing LHS repo and its current Member Area. This is not a separate app or login website. GitHub Pages remains the origin for ordinary requests. The Worker is intended for only `lhs.installindonesia.org/api/member-session*` on the existing proxied Cloudflare zone. No change to DNS, Google Drive credentials, Message Apps, or Eduverse. The frontend hides the option if the API is disabled, missing or unavailable. Existing sign-in is retained.

## Backend deployment gates

- Verify Cloudflare zone authorization, inspect conflicting routes/origin, and confirm Worker and dedicated D1 provisioning are permitted. Do not route the whole hostname. Keep workers.dev and preview URLs disabled.
- Add request-rate limits on the authentication routes, particularly /challenge and /login, before enabling the public pilot route. Do not log request bodies, credentials, or cookies. No session response may be edge cached.
- Configure D1 from the migration and use provider secrets/environment settings, not GitHub or frontend source, for account allowlist settings. Use the Google Web client authorized for the exact LHS origin (check its settings; do not alter other OAuth apps). Verify the pilot's Google subject out of band before setting it; never copy ID tokens into tools or chat. Required Worker configuration is GOOGLE_CLIENT_ID, PILOT_EMAIL, PILOT_HOSTED_DOMAIN, and PILOT_GOOGLE_SUB. Keep PILOT_ENABLED=0 through route and smoke tests.
- Session status uses POST so earlier installed LHS service workers cannot cache it. Sessions and challenges use random tokens and hashed storage. A 30-day lifetime is absolute and is not extended by reopening. No tokens except the app's opaque cookie persist for this new path. Existing Drive authentication remains separate and continues to gate private objects.
- Real production acceptance: main public URL unchanged; feature remains hidden for backend unavailable; pilot selects Remember and completes Google login; different verified account cannot get a session; close/relaunch the actual Android PWA; private Drive still requires its own grant; revoke with the Member sign-out icon and confirm reopening requires login; verify clock boundary by tests instead of altering production clocks. Make no change to Drive files or students.

## Rollback

Set PILOT_ENABLED=0 and purge stored pilot sessions before any subsequent re-enable. Revert frontend via normal Pages workflow if needed. Do not remove or broaden unrelated routes.

## Local tests

Node 24+, `npm ci` then `npm test` from this folder. Root browser smoke `scripts/member-session-browser.cjs` runs against the existing LHS app served on port 8766 and uses mocked Google/session API, not the owner's credentials.
