# Member continuity: isolated staging preflight

This workflow is a proposal. It does not deploy on pull requests or pushes.
Only a manual dispatch from trusted main can enter the protected lhs-staging
environment. The default mode is preflight. Both deployment flags must be
false for preflight; deploy requires the OAuth flag true and the legacy flag
false. Keep required reviewers and branch restrictions enabled.

## Review and preflight

1. Review the app candidate at the exact pinned SHA and its seven-file diff
   against PR #243. The app code is read as Git data, never executed by the
   credential-bearing job. Review the workflow and its trusted dependencies
   before merging it to main. A main merge may trigger the existing unchanged
   Hanzi Translate build; obtain authorization before merging.
2. Verify the protected environment and existing staging-only pins, including
   the QA database attestation and owner. Do not create, change, or query
   production databases. Confirm the active deployment, active version and
   latest upload independently against the pins. Any drift requires a new
   reviewed pin; do not bypass it.
3. The protected preflight retrieves the exact retained Worker modules and
   original source, checks their hashes, checks the uniquely identified UI
   asset and compiled bridge contract, validates the full binding/runtime
   configuration and isolated D1 attestation, and checks anonymous denial and
   unchanged public controls. A mismatch stops before upload. Local synthetic
   tests do not prove the private retained bundle matches.
4. For a separately authorized single deployment, use only a short-lived
   Individual Workers Editor credential restricted to lhs-r6-staging in the
   protected environment. Require owner review. Enable only the OAuth staging
   flag for that one run. The workflow uses strict binding inheritance and
   keep_assets, verifies uploaded source/config before activation, and checks
   readiness and denial afterward. On failed smoke it rolls back only if the
   candidate is still active. Reconcile ambiguous API results before any retry.
5. Reset both flags false after the run. Verify active deployment, latest
   upload, smoke, and rollback receipt. Remove temporary access only under the
   applicable owner cleanup authorization.

## Authorized QA

Use the existing private QA handoff supplied by the authorized owner or
protected environment operator. Do not publish or guess the private namespace.
The public member entry is https://lhs-r6-staging.mrtnhasen.workers.dev/?memberPilot=1#member
and does not itself reveal the protected candidate URL. A connected Drive
indicator alone is not proof of a server member session. Use the normal UI,
which checks the same-origin member status and Drive exchange before navigating.
Verify authenticated Eduverse to Home with Music off and on, simultaneous
background downloads, Reader/font anchor, large-file foreground fallback,
mobile layout, logout and private cache behavior. Test actual authorized EPUBs
only in the approved staging session. Record physical Android/PWA separately
from emulation. No production release until the mandatory actual checks pass.
