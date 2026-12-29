# Isolated Eduverse staging

The protected lhs-staging workflow runs on trusted main only. Candidate files
are read as bytes and never executed with the deployment credential. Use an
Individual Workers Editor account token restricted to lhs-r6-staging. No D1
API token or account-wide D1 access is required. Do not grant either.

## Independent dashboard gate

Before creating anything, verify the actual account subscription and costs in
Cloudflare Billing; stop if the plan or remaining capacity cannot be verified.
In the Cloudflare D1 dashboard create or identify exactly one *new isolated QA*
database, never a restore of production. Confirm its ID differs from production
and the member-session database. Apply only the pinned candidate's
staging/eduverse-qa/001-synthetic.sql to that verified ID. Inspect the marker,
schema and exact synthetic counts in the dashboard; no student records.
The SQL SHA-256 is d702c5d21874ce7f1287459c98a12a7909d31c264ee8db407a63de9ef2b0852d.
Do not claim this dashboard check was performed by CI.

Set protected environment variables CF_ACCOUNT_ID, STAGING_OWNER_EMAIL,
STAGING_EDUVERSE_DB_ID, STAGING_EDUVERSE_DB_NAME,
STAGING_PRODUCTION_D1_ID_SHA256 and STAGING_MEMBER_D1_ID_SHA256. After the
independent check, set STAGING_QA_ATTESTATION_ID and
STAGING_QA_ATTESTATION_NAME to the verified QA database ID and name,
STAGING_QA_ATTESTATION_MARKER to lhs-eduverse-qa-v1, and
STAGING_QA_SEED_SHA256 to the pinned SQL hash above. Retain the existing
private namespace secret. This attestation is an owner assertion, not remote
proof of the database contents. Require protected main-only owner review.

## One guarded attempt

After a rollback, independently read the active deployment ID and its version,
and the latest uploaded version ID. Cloudflare creates a new deployment on
rollback without making the rolled-back version the latest upload. Set
STAGING_EDUVERSE_ACTIVE_DEPLOYMENT to the verified active deployment ID only
after review. The script pins the rollback source version and latest uploaded
version separately. Missing or changed metadata blocks before upload.
The dashboard rollout history shows version IDs but may omit the deployment
ID. Obtain that ID through an authorized read-only deployment metadata view;
do not substitute a version ID or guess. No environment variable is set by CI.

Keep STAGING_DEPLOY_ENABLED=false for preflight. For one approved deployment
set it true and manually dispatch deploy on trusted main. The script checks
exact active/latest version, source and asset pins, runtime settings, staging
and member binding identity, and QA attestation before upload. It uses strict
binding inheritance and keep_assets. It verifies exact uploaded module bytes,
configuration and the QA binding before shifting staging traffic. It does not
query D1 directly. The authenticated runtime checks the marker and exact
synthetic roster and fixture counts before invoking the read-only dashboard.

Verify actual owner-authenticated dashboard and real authorized S1/S2 EPUB
→ Eduverse → Home, multiple downloads, mobile/PWA and logout privacy. Browser
emulation is not physical Android or suspended-app proof. If the runtime gate
fails or QA fails, restore the pinned predecessor in the Cloudflare staging Worker
+Deployments UI using the authorized Worker-only editor. Verify the active
+version and unchanged bindings; reconcile ambiguous writes before any retry.
Reset the flag to false and clean only the approved temporary credential after
the attempt. No production deployment or binding changes are authorized here.

## Evidence boundaries

The mandatory CI bundle fixture uses a synthetic namespace and 51 synthetic
asset entries with the pinned public reader. It exercises layout, parity,
wrong-namespace, duplicate-shell and reader-drift guards without publishing
private Worker source. The two optional owner-local retained-bundle tests remain
separate and are skipped unless the authorized local module is supplied.

The protected preflight and deploy both fetch the actual active Worker module
and require the exact pinned source hash before packaging. They verify the
actual 51-entry layout, shell-only change and all unrelated asset bytes before
any upload. A mismatch blocks upload. The synthetic fixture is not evidence
that the live retained bundle was inspected in pull-request CI.
