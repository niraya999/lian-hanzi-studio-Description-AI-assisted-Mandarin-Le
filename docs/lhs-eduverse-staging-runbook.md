# Isolated Eduverse staging

This is a draft deployment mechanism. No workflow is dispatched by a push.
The protected `lhs-staging` environment must allow only main and require
owner review. Never execute candidate code with the deployment secret.

## Prerequisites

* Verify the existing Worker, active deployment, latest version, source hash
  and bindings against the pins in `scripts/lhs-eduverse-staging.mjs`.
  Drift blocks the run. Preserve the pinned predecessor for rollback.
* Establish an isolated D1 database containing only the checked-in
  `staging/eduverse-qa/001-synthetic.sql` fixtures. Inventory names alone do
  not establish its contents. Do not use production, member-session, or a
  restored production database. No database is created or seeded by this workflow.
* Independently verify the production and member-session database IDs and
  store their SHA-256 fingerprints in the protected environment variables
  `STAGING_PRODUCTION_D1_ID_SHA256` and `STAGING_MEMBER_D1_ID_SHA256`.
  Set `STAGING_EDUVERSE_DB_ID`, `STAGING_EDUVERSE_DB_NAME`,
  `STAGING_OWNER_EMAIL`, `CF_ACCOUNT_ID`, and the protected
  `STAGING_QA_NAMESPACE` secret. Keep the namespace private.
* Require a narrowly scoped credential for `lhs-r6-staging` Editor and
  read-only D1 metadata/query access to the isolated database. If the provider
  cannot restrict these permissions to the named resources, stop for review.
  Do not grant production, account-wide Worker editing, D1 writes, DNS or billing.
* Keep `STAGING_DEPLOY_ENABLED=false` except for the one approved deploy.
  Set the scoped token as `CLOUDFLARE_API_TOKEN` in the protected environment.
  These configuration changes and any DB creation/seed require owner approval.

## Run and recover

Dispatch the trusted main workflow manually with `preflight` and flag false
for read-only verification, or use one explicitly approved `deploy` dispatch
with flag true. Deploy repeats the same strict checks before upload. Reviewers
must approve the protected environment normally. The script checks source,
asset layout, binding identity, isolated schema/marker and synthetic counts,
then uploads five pinned modules with strict inheritance and `keep_assets`.
It checks the uploaded bytes and configuration before shifting staging traffic.
Anonymous QA paths must deny access. Production is never a target.

On any ambiguous upload or deployment, inspect the actual version and
deployment before taking another action. Do not retry automatically. The
pinned prior version is the rollback target; the script rolls staging traffic
back on failed post-deploy smoke if the new version is still active. Reset the
flag to false after the attempt. Revoke the exact temporary credential and
remove its environment secret when owner-authorized.

## Actual authenticated acceptance

Use the protected QA entry supplied through the authorized private handoff.
Sign in as the designated owner and confirm the server-backed Eduverse
dashboard shows only synthetic fixtures. Open the real authorized S1 and S2
Reader entries, start an eligible EPUB download with Music off, open Eduverse
360 and return Home via visible controls. Verify the same transfer and Ready
state, multiple downloads, reopen, and existing positions. Check toolbar,
auto-scroll, font anchor, responsive layout and logout. Check anonymous denial
and unchanged root/PWA behavior separately. Browser emulation does not
establish physical Android or suspended-app behavior.
