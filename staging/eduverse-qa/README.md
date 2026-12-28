# Isolated Eduverse staging QA

This is a local candidate, not a deployment. Run `pnpm install --frozen-lockfile`,
`pnpm test`, and `node browser-smoke.mjs` from this directory. The browser smoke
requires Chromium or Chrome (`CHROME_PATH` may be set). Set `LHS_TEST_PWA=1`
to exercise the candidate's service worker in the local browser as well. It runs the candidate
Home → Eduverse 360 → Home path in desktop and mobile emulation against a local
Miniflare D1 and the repository's shared dashboard handler. Drive transfers and
member sign-in are synthetic. The local member adapter verifies the synthetic
session using the repository's member worker and a separate session database.
This does not establish actual Google sign-in, production PWA behavior, or
physical Android performance.

`001-synthetic.sql` contains only QA records and a store identity marker.
`worker.mjs` requires the staging origin, verified owner session, the QA store
marker and exclusively synthetic student IDs. It allows read operations only.
The dashboard HTML, script and stylesheet are served behind the same verified
session gate. Their hashes are pinned to the candidate. The local-only origin
exception is not enabled in the packaged entry point.

`overlay.mjs` reconstructs the prior protected shell from the hash-pinned
predecessor and trusted build, checks the recorded upload hash and packages
only the isolated QA entry, pinned dashboard UI and unchanged shared dashboard
handler. The prior
successful run verified uploaded source; no fresh Cloudflare source or D1
inventory was fetched by this candidate. The recorded rollback is the prior
staging version. No production binding is permitted.

Before any cloud activation, separately establish an existing isolated D1 ID,
its schema and QA marker, and verify that it is not the production database.
No authorized isolated Eduverse D1 has been established here. If none exists,
obtain separate approval to create and seed a staging-only database. A future
reviewed trusted workflow must verify the active/latest version, source hashes,
all existing bindings and asset retention, then add only that exact D1 binding
to the five-module package with strict binding inheritance and `keep_assets`.
Reject drift before upload and retain the prior deployment as rollback. Verify
authenticated dashboard and anonymous guards without writing student data.
No workflow dispatch, credential creation, database binding or deployment is
performed by these files.
