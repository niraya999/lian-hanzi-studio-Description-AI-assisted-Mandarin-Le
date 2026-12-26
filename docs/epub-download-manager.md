# EPUB Download Manager

The LHS shell owns the active transfer manager. The Living Book reader joins
transfers by verified Drive account, file, version, checksum and size. Closing
the reader or changing LHS tabs does not cancel a transfer. The compact header
control provides pause, resume and cancel. Completed transfers show Ready for
up to five minutes. Reopening from the shelf rechecks the account, registry,
file metadata and checksum before reusing the in-memory bytes. Dismiss or
cancel discards the buffer.

Private bytes stay in memory and are never written to browser storage. A
paused or interrupted transfer expires after five minutes. Resume requires a
Drive version, SHA-256 and size, a fresh account/access and registry check, and
a matching 206 Content-Range. If Drive ignores Range, the response is restarted
from zero. If CORS hides Content-Range, the partial response is discarded and
one fresh full request is made after rechecking access and version. Invalid
visible ranges, changed versions, missing checksums and checksum
failures fail closed. Ready buffers share the aggregate memory limit and
expire automatically. They are not exported. Existing public legacy offline
behavior remains separate.

Logout and member sign-out clear transfers and ready buffers. While a transfer
is active, paused or ready, access and version are checked periodically and
again before bytes are delivered. The reader revalidates after parsing.
Browser suspension can delay timers and network activity.
Closing the tab, reloading, or operating-system suspension can interrupt the
transfer; this is not an OS background download service. Drive must expose
Content-Range to the browser for byte-range resume to work. Otherwise the
transfer must be restarted. The manager caps retained transfer data at
256 MiB total, with a 96 MiB limit for personal EPUBs.

Verified Season I and private Season II editions above the background budget
may open in the foreground using one preallocated compressed buffer. This
fallback is exclusive, has a device-class ceiling of 384–768 MiB, and is
cancelled when the Reader closes. It cannot pause or resume and is released
after parsing. The device-memory signal is approximate; ZIP extraction and
browser allocations need additional memory. Unknown devices use 384 MiB.
Files above the ceiling still fail closed. Personal EPUBs retain their
existing limit. All authorization and checksum checks still apply.

Tests use synthetic Drive responses and Chromium desktop/mobile emulation.
They do not establish live Drive Range/CORS behavior or physical-device
background behavior. No new OAuth scope or persistent private cache is used.
