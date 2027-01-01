# Palm Atlas staging static assets

This draft prepares the static asset overlay for PR #271, pinned to
`4a558a140f109b15e9f591a40de33fffbc0ffe36`. It does not change the application
or deploy anything by itself. The only publication target in the library is
`lhs-r6-staging`. The existing Worker modules and bindings are copied unchanged
and checked before activation. No production, D1 or OAuth changes are made.

## Required source

Cloudflare does not expose a list or download of an existing version's asset
files. A complete, independently attested build output and original manifest
for staging version `21309f60-7bba-4b13-96c5-72889fa73cbd` and deployment
`7d873605-dae8-41fc-ac68-64fef7d87038` are required. The 47-file PR preview
artifact is not that baseline. Do not manufacture a completeness attestation
from a list of known URLs. Keep protected material out of public artifacts.

The local baseline directory contains `manifest.json`, `site/` with all listed
files, `_headers`, and `_redirects` when applicable. The manifest has schema 1,
complete true, version, deployment, headersSha256, redirectsSha256 (null when
absent), and files mapping absolute URL paths to size and full sha256. The
manifest's SHA-256 must be independently pinned. The root is checked against
the observed, pinned staging response. Missing files, unexpected paths,
unrecognized MIME types, hash mismatches and conflicting CORS rules block.

Run locally with the candidate commit fetched as data

```text
node scripts/lhs-palm-static-plan.mjs <baseline-directory> <pinned-manifest-sha256> <new-output-directory>
```

The output contains the complete site, full SHA-256 receipt, Cloudflare upload
manifest and MIME index. Only the Palm assets and scoped Palm CORS/cache rules change. The root HTML
stays byte-for-byte unchanged because the staging Worker verifies its hash. No network calls are
made by this command.

## Protected publication

The staging-only publisher is a library, not a currently enabled workflow.
It requires a separately reviewed protected main workflow, an independently
verified baseline and receipt, exact account and module digest pins, the
existing staging configuration attestations, an exact run-scoped authorization,
and the protected staging credential. No credential is requested or stored by
this draft. Both existing deployment flags and the Palm flag must be false.
The publisher checks the active deployment and latest version, preserves
bindings with strict inheritance, uploads the complete manifest and creates a
version without using the immediate-deploy script API. It then checks the
version and activates only the staging version. The 51 anonymous QA checks,
public controls, asset hashes, MIME and vendor CORS are checked afterward.
Rollback is limited to the pinned previous version when this run's exact
deployment is still active. Ambiguous POSTs require reconciliation and are
never retried.

Use the ordinary staging root’s Member Home for this static-only test. The
protected QA shell has its own isolated asset namespace and is not modified.
The GitHub CI here uses synthetic baselines and a mocked transport, plus the
real pinned Palm files. It does not establish cloud deployment, actual member
access or Android acceptance. The current blocker is the unavailable original
complete staging build/manifest. Obtain it from the authorized deployment
record, or separately review a complete replacement staging snapshot with its
own rollback and scope. Do not treat a partial preview as a full site. A valid
staging-only credential and protected run approval are needed only after that
source is verified. No production release is authorized by this draft alone.

Cloudflare reference
[Direct uploads](https://developers.cloudflare.com/workers/static-assets/direct-upload/)
and [headers](https://developers.cloudflare.com/workers/static-assets/headers/).
