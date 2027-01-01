# Palm Atlas

Open Member Home → Palm Atlas. The existing sandboxed editor loads the bundled
landmark model before enabling photo selection. It aligns the palm from 21
landmarks and suggests only creases with distributed local image contrast.
Suggestions can be reviewed and adjusted. Missing or ambiguous evidence is
left blank. The traditional line names are educational and have no predictive
or medical meaning.

Photos are decoded in the sandbox's memory. There is no upload, persistent
storage, analytics, external model request, or photo passed to the parent.
Closing the editor clears the canvas. The model and WASM are served as static
same-site assets; the sandbox needs CORS on those assets. The root _headers file enables CORS only for public Palm Atlas vendor files on Cloudflare static assets. Worker-generated responses must preserve those headers. See vendor/README.md
for sources, licensing and integrity. A failed model load offers a retry and
does not enable photo processing.

Run node --test palm-atlas/lines.test.cjs palm-atlas/vendor.test.cjs from the
repository root. The optional browser-test.cjs uses Playwright 1.56.1 and a
locally authorized photo via PALM_TEST_PHOTO. Set PALM_PLAYWRIGHT_PATH to
the Playwright module if it is outside the checkout, and optionally
CHROME_PATH, PALM_CPU_RATE and PALM_TEST_INIT_FAILURE. It serves only static
editor assets on loopback and never serves the test photo. Do not commit
personal photos. Physical-device acceptance remains separate from emulation.