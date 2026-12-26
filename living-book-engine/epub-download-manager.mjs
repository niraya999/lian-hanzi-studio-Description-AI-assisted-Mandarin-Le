// Private EPUBs live only in memory. No URLs, tokens or file identities are
// published by the status API. Completed bytes may be retained briefly in
// memory; every delivery requires fresh authorization and integrity checks.
const DRIVE = 'https://www.googleapis.com/drive/v3/files/';
const MAX_BYTES = 256 * 1024 * 1024;
// Foreground fallback uses one preallocated compressed buffer, never a
// background ready cache. JSZip and WebCrypto still need additional memory.
export function foregroundMemoryLimit(device = globalThis.navigator) {
  const mib = 1024 * 1024;
  if (device?.userAgentData?.mobile || /Android|iPhone|iPad|Mobile/i.test(device?.userAgent || '')) return 384 * mib;
  const gb = Number(device?.deviceMemory);
  return (gb >= 8 ? 768 : gb >= 4 ? 512 : 384) * mib;
}
const HASH = /^[a-f0-9]{64}$/i;
const ID = /^[A-Za-z0-9_-]{5,180}$/;
const failure = (code, message) => Object.assign(new Error(message), { code });
const cancelled = () => failure('CANCELLED', 'EPUB download cancelled.');
const denied = () => failure('AUTH_REQUIRED', 'Drive access changed. Reconnect and reopen the book.');
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async bytes => hex(await crypto.subtle.digest('SHA-256', bytes));
const same = (a, b) => a.id === b.id && a.version === b.version &&
  a.sha256 === b.sha256 && a.size === b.size;

export function createEpubDownloadManager({ fetchImpl = (...args) => fetch(...args),
  hash = digest, retentionMs = 300000, checkMs = 30000, maxBytes = MAX_BYTES,
  maxJobs = 3, foregroundMaxBytes = foregroundMemoryLimit() } = {}) {
  const jobs = new Map(), listeners = new Set(), owners = new WeakMap();
  let epoch = 0, sequence = 0, requestSequence = 0, acceptedSequence = 0;
  const ttl = Math.min(300000, Math.max(1, retentionMs));
  const snapshot = () => [...jobs.values()].map(j => ({
    id: j.id, state: j.state, received: j.received, total: j.meta.size,
    foreground: Boolean(j.foreground), canResume: j.state === 'paused' || j.state === 'interrupted',
    resumesBytes: Boolean(j.meta.version && j.meta.sha256 && j.received)
  }));
  const notify = () => {
    const list = snapshot();
    for (const fn of listeners) { try { fn(list); } catch {} }
    for (const j of jobs.values()) for (const fn of j.callbacks) {
      try { fn({ phase:'download', percent:j.meta.size ? Math.floor(j.received*100/j.meta.size) : null,
        detail:j.state === 'verifying' ? 'Verifying EPUB integrity…' :
          j.state === 'checking' ? 'Connecting to Google Drive…' : 'Downloading EPUB…' }); } catch {}
    }
  };
  const clearTimers = j => { clearTimeout(j.expiry); clearInterval(j.check); };
  const discard = j => {
    clearTimers(j); j.controller?.abort(); j.chunks = []; j.buffer = null; j.bytes = null; j.received = 0;
    jobs.delete(j.key);
  };
  const finish = (j, error, bytes) => {
    if (jobs.get(j.key) !== j) return;
    discard(j);
    if (error) j.reject?.(error); else j.resolve?.(bytes);
    j.resolve = j.reject = j.promise = null; j.callbacks.clear();
    notify();
  };
  function ready(j, bytes) {
    if (jobs.get(j.key) !== j) return;
    clearTimers(j);
    j.bytes = bytes; owners.set(bytes, j); j.state = 'ready'; j.running = false;
    j.expiry = setTimeout(() => finish(j, failure('EXPIRED', 'Download session expired. Open the book again.')), j.foreground ? Math.min(ttl, 30000) : ttl);
    j.resolve?.(bytes);
    j.resolve = j.reject = j.promise = null; j.callbacks.clear();
    watch(j); notify();
  }
  async function sessionFor(spec) {
    let session;
    try { session = await spec.authorize(); } catch { throw denied(); }
    if (!session?.token || session.accountId !== spec.accountId) throw denied();
    return session;
  }
  async function metadata(spec, session, signal) {
    const url = DRIVE + encodeURIComponent(spec.fileId) +
      '?fields=id,name,mimeType,size,version,sha256Checksum,trashed,capabilities(canDownload)&supportsAllDrives=true';
    const r = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + session.token },
      cache: 'no-store', signal });
    if (r.status === 401 || r.status === 403 || r.status === 404) throw denied();
    if (!r.ok) throw failure('METADATA', 'Could not verify the EPUB file.');
    const f = await r.json();
    if (f.id !== spec.fileId || f.trashed !== false || f.capabilities?.canDownload !== true ||
        (f.mimeType !== 'application/epub+zip' && !(spec.allowLegacyMime && /\.epub$/i.test(f.name || '')))) throw denied();
    const size = f.size == null ? null : Number(f.size);
    const limit = Math.min(maxBytes, spec.maxBytes || maxBytes);
    const foreground = spec.allowForeground === true && !spec.maxBytes &&
      Number.isSafeInteger(size) && size > maxBytes && size <= foregroundMaxBytes;
    if (size !== null && (!Number.isSafeInteger(size) || size < 22 || (size > limit && !foreground)))
      throw failure('SIZE', 'EPUB exceeds the supported memory limit.');
    const sha256 = HASH.test(f.sha256Checksum || '') ? f.sha256Checksum.toLowerCase() : null;
    if (spec.sha256 && sha256 && spec.sha256.toLowerCase() !== sha256)
      throw failure('CHANGED', 'The EPUB version changed.');
    if (!spec.sha256 && !sha256)
      throw failure('CHECKSUM', 'Drive did not provide a verifiable EPUB checksum.');
    return Object.freeze({ id: f.id, size, version: /^\d+$/.test(String(f.version ?? '')) ? String(f.version) : null,
      sha256: spec.sha256?.toLowerCase() || sha256 });
  }
  async function validate(spec, session) {
    try { await spec.validate?.(session); } catch { throw denied(); }
  }
  function watch(j) {
    clearInterval(j.check);
    if (checkMs <= 0) return;
    let checking = false;
    j.check = setInterval(async () => {
      if (checking || jobs.get(j.key) !== j) return;
      checking = true;
      try {
        const session = await sessionFor(j.spec);
        await validate(j.spec, session);
        if (!same(j.meta, await metadata(j.spec, session)))
          throw failure('CHANGED', 'The EPUB version changed.');
      } catch (error) {
        if (jobs.get(j.key) === j) finish(j, error.code === 'CHANGED' ? error : denied());
      } finally { checking = false; }
    }, checkMs);
  }
  function retain(j, state) {
    if (j.foreground) { finish(j, failure('NETWORK', 'Foreground transfer interrupted. Reopen to retry.')); return; }
    clearTimers(j); j.state = state;
    if (!j.meta.version || !j.meta.sha256 || !j.meta.size || j.received >= j.meta.size) { j.chunks = []; j.received = 0; }
    j.expiry = setTimeout(() => finish(j, failure('EXPIRED', 'Download session expired. Open the book again.')), ttl);
    watch(j);
    notify();
  }
  async function run(j) {
    if (j.running || jobs.get(j.key) !== j) return;
    clearTimers(j); j.running = true; j.state = 'checking'; j.stop = null;
    const controller = new AbortController(); j.controller = controller; notify();
    try {
      const session = await sessionFor(j.spec);
      await validate(j.spec, session);
      const current = await metadata(j.spec, session, controller.signal);
      if (!same(j.meta, current)) throw failure('CHANGED', 'The EPUB version changed. Open the book again.');
      if (controller.signal.aborted || (j.foreground && !j.spec.foregroundActive?.())) throw cancelled();
      const headers = { Authorization: 'Bearer ' + session.token };
      const offset = j.received;
      if (offset) headers.Range = 'bytes=' + offset + '-';
      const mediaUrl = DRIVE + encodeURIComponent(j.spec.fileId) + '?alt=media&supportsAllDrives=true';
      let r = await fetchImpl(mediaUrl,
        { headers, cache: 'no-store', signal: controller.signal });
      // Content-Range is not CORS-safelisted. Never append a 206 whose
      // range the browser cannot inspect. Retry once as a full transfer.
      if (offset && r.status === 206 && !r.headers.get('Content-Range')) {
        try { await r.body?.cancel(); } catch {}
        const fresh = await sessionFor(j.spec);
        await validate(j.spec, fresh);
        if (!same(j.meta, await metadata(j.spec, fresh, controller.signal)))
          throw failure('CHANGED', 'The EPUB version changed.');
        if (controller.signal.aborted) throw cancelled();
        r = await fetchImpl(mediaUrl, { headers:{Authorization:'Bearer ' + fresh.token},
          cache:'no-store', signal:controller.signal });
        if (r.status === 200) { j.chunks = []; j.received = 0; }
        else if ([401,403,404].includes(r.status)) throw denied();
        else if (r.status >= 500 || r.status === 429) throw failure('NETWORK', 'Drive transfer interrupted.');
        else throw failure('RANGE', 'Drive did not return a full EPUB after an unreadable range.');
      }
      if ([401,403,404].includes(r.status)) throw denied();
      if (r.status >= 500 || r.status === 429) throw failure('NETWORK', 'Drive transfer interrupted.');
      if (offset && r.status === 200) { j.chunks = []; j.received = 0; }
      else if (offset) {
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(r.headers.get('Content-Range') || '');
        if (r.status !== 206 || !range || +range[1] !== offset || +range[2] !== j.meta.size - 1 ||
            +range[3] !== j.meta.size) throw failure('RANGE', 'Invalid Drive range. Reopen to restart safely.');
      } else if (r.status !== 200) throw failure('RANGE', 'Unexpected partial EPUB response.');
      if (!r.body?.getReader) throw failure('STREAM', 'This browser cannot stream the EPUB safely.');
      j.state = 'downloading'; notify();
      watch(j);
      if (j.foreground) {
        try { j.buffer = new Uint8Array(j.meta.size); }
        catch { throw failure('SIZE', 'Not enough memory to open this EPUB on this device.'); }
      }
      const reader = r.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (controller.signal.aborted || jobs.get(j.key) !== j) throw cancelled();
          if (j.foreground && !j.spec.foregroundActive?.()) throw cancelled();
          const offset = j.received;
          j.received += value.byteLength;
          const retained = [...jobs.values()].reduce((n, job) => n + job.received, 0);
          const limit = j.foreground ? foregroundMaxBytes : maxBytes;
          if (retained > limit || j.received > (j.spec.maxBytes || limit) ||
              (j.meta.size !== null && j.received > j.meta.size))
            throw failure('SIZE', 'The EPUB changed or exceeds the memory limit.');
          if (j.foreground) j.buffer.set(value, offset);
          else j.chunks.push(value.slice());
          const progress = j.meta.size ? Math.floor(j.received*100/j.meta.size) : Math.floor(Date.now()/250);
          if (progress !== j.lastProgress) { j.lastProgress = progress; notify(); }
        }
      } finally { reader.releaseLock(); }
      if (j.meta.size !== null && j.received !== j.meta.size)
        throw failure('NETWORK', 'The EPUB transfer was interrupted.');
      j.state = 'verifying'; notify(); clearInterval(j.check);
      const bytes = j.foreground ? j.buffer : new Uint8Array(j.received);
      if (!j.foreground) {
        let pos = 0; for (const chunk of j.chunks) { bytes.set(chunk, pos); pos += chunk.length; }
      }
      j.chunks = []; j.buffer = null;
      if (j.meta.sha256 && await hash(bytes.buffer) !== j.meta.sha256)
        throw failure('CHECKSUM', 'EPUB checksum mismatch. Reopen to restart safely.');
      const finalSession = await sessionFor(j.spec);
      await validate(j.spec, finalSession);
      if (!same(j.meta, await metadata(j.spec, finalSession, controller.signal))) throw failure('CHANGED', 'The EPUB version changed.');
      if (controller.signal.aborted) throw cancelled();
      ready(j, bytes.buffer);
    } catch (error) {
      if (jobs.get(j.key) !== j) return;
      j.running = false;
      if (j.stop === 'pause' && (!error.code || error.name === 'AbortError' || error.code === 'CANCELLED')) retain(j, 'paused');
      else if (error.code && !['NETWORK'].includes(error.code)) finish(j, error);
      else retain(j, 'interrupted');
    } finally { j.running = false; }
  }
  async function verify(spec, meta, bytes, started) {
    const current = () => { if (started !== epoch) throw denied(); };
    current();
    const session = await sessionFor(spec); current();
    await validate(spec, session); current();
    const actual = await metadata(spec, session); current();
    if (!same(meta, actual)) throw failure('CHANGED', 'The EPUB version changed.');
    if (bytes && await hash(bytes) !== meta.sha256)
      throw failure('CHECKSUM', 'EPUB checksum mismatch. Reopen to restart safely.');
    current();
    const finalSession = await sessionFor(spec); current();
    await validate(spec, finalSession); current();
  }
  async function deliver(j, spec, started) {
    const bytes = j.bytes || await j.promise;
    const present = () => { if (started !== epoch || jobs.get(j.key) !== j) throw denied(); };
    present();
    try { await verify(spec, j.meta, bytes, started); present(); return bytes; }
    catch (error) { if (jobs.get(j.key) === j) finish(j, error); throw error; }
  }
  async function request(spec) {
    if (!spec?.accountId || !ID.test(spec.fileId || '') || typeof spec.authorize !== 'function' ||
        (spec.sha256 && !HASH.test(spec.sha256))) throw denied();
    const started = epoch, ticket = ++requestSequence, frozen = Object.freeze({ ...spec });
    let session, meta, fresh;
    try {
      session = await sessionFor(frozen);
      await validate(frozen, session);
      meta = await metadata(frozen, session);
      fresh = await sessionFor(frozen);
    } catch (error) {
      if (started === epoch && ticket >= acceptedSequence)
        for (const j of [...jobs.values()])
          if (j.spec.accountId === frozen.accountId && j.meta.id === frozen.fileId) finish(j, error);
      throw error;
    }
    if (started !== epoch || fresh.accountId !== session.accountId) throw denied();
    // A slow preflight from a previous account must never purge newer jobs.
    if (ticket < acceptedSequence && [...jobs.values()].some(j => j.spec.accountId !== fresh.accountId))
      throw denied();
    acceptedSequence = Math.max(acceptedSequence, ticket);
    for (const job of [...jobs.values()]) if (job.spec.accountId !== fresh.accountId) finish(job, denied());
    const key = JSON.stringify([frozen.accountId, meta.id, meta.version, meta.sha256, meta.size]);
    let existing = jobs.get(key);
    // Without a Drive version and size, bytes may be delivered to the
    // current requester but cannot be reused as a background ready copy.
    if (existing?.state === 'ready' && (!meta.version || !meta.size)) {
      finish(existing, cancelled()); existing = null;
    }
    if (ticket < acceptedSequence && !existing && [...jobs.values()].some(j =>
      j.spec.accountId === frozen.accountId && j.meta.id === meta.id)) throw denied();
    if (existing) {
      if (existing.state !== 'ready' && typeof frozen.onProgress === 'function') existing.callbacks.add(frozen.onProgress);
      return deliver(existing, frozen, started);
    }
    for (const j of [...jobs.values()]) if (j.spec.accountId === frozen.accountId && j.meta.id === meta.id)
      finish(j, failure('CHANGED', 'The EPUB version changed.'));
    if (jobs.size >= maxJobs) {
      const evict = [...jobs.values()].find(j => j.state === 'ready');
      if (evict) finish(evict, cancelled());
    }
    const foreground = meta.size > maxBytes;
    if (foreground && !frozen.foregroundActive?.()) throw cancelled();
    // A large foreground buffer owns the budget exclusively. Evict only ready
    // buffers; never interrupt another active transfer to make room.
    if (foreground) {
      for (const job of [...jobs.values()]) if (job.state === 'ready') finish(job, cancelled());
      if (jobs.size) throw failure('BUSY', 'Close or cancel other downloads before opening this large EPUB.');
    } else if ([...jobs.values()].some(job => job.foreground)) {
      throw failure('BUSY', 'A large EPUB is open in the foreground.');
    }
    if (jobs.size >= maxJobs) throw failure('BUSY', 'Too many EPUB downloads are active.');
    let resolve, reject;
    const promise = new Promise((a,b) => { resolve=a; reject=b; });
    const { onProgress, ...retainedSpec } = frozen;
    const j = { key, id: ++sequence, spec: Object.freeze(retainedSpec), meta, promise, resolve, reject,
      foreground: meta.size > maxBytes,
      chunks: [], received: 0, state: 'checking', running: false,
      callbacks: new Set(typeof frozen.onProgress === 'function' ? [frozen.onProgress] : []) };
    jobs.set(key, j); void run(j); return deliver(j, frozen, started);
  }
  function action(id, type) {
    const j = [...jobs.values()].find(job => job.id === id);
    if (!j) return;
    if (type === 'cancel' || (type === 'remove' && j.state === 'ready')) { finish(j, cancelled()); return; }
    if (type === 'pause' && !j.foreground && ['checking','downloading'].includes(j.state)) {
      j.stop = 'pause'; j.controller?.abort(); return;
    }
    if (type === 'resume' && ['paused','interrupted'].includes(j.state) && !j.running) void run(j);
  }
  function clear() {
    epoch++;
    for (const j of [...jobs.values()]) finish(j, denied());
  }
  return Object.freeze({ request, action, clear, snapshot,
    cancelForeground() { for (const j of [...jobs.values()]) if (j.foreground) finish(j, cancelled()); },
    release(bytes) { const j = owners.get(bytes); if (j?.foreground && jobs.get(j.key) === j) finish(j, cancelled()); },
    async confirm(spec, bytes) {
      const j = owners.get(bytes), started = epoch;
      if (!j || jobs.get(j.key) !== j || j.spec.accountId !== spec.accountId ||
          j.spec.fileId !== spec.fileId) throw denied();
      try {
        await verify(spec, j.meta, bytes, started);
        if (started !== epoch || jobs.get(j.key) !== j) throw denied();
      } catch (error) {
        if (jobs.get(j.key) === j) finish(j, error);
        throw error;
      }
    },
    subscribe(fn) { listeners.add(fn); fn(snapshot()); return () => listeners.delete(fn); } });
}

// The shell owns the manager so changing LHS tabs never destroys the transfer.
export function downloadHost(win) {
  try {
    if (win.parent !== win && win.parent.location.origin === win.location.origin &&
        win.parent.document.getElementById('studioAutoHeader')) return win.parent;
  } catch {}
  return win;
}
export function getEpubDownloadManager(win = window) {
  const host = downloadHost(win);
  if (!host.lhsEpubDownloadManager) {
    const manager = createEpubDownloadManager();
    Object.defineProperty(host, 'lhsEpubDownloadManager', { value: manager, configurable: true });
    for (const event of ['lhs-drive-disconnected','lhs-drive-connected','pagehide'])
      host.addEventListener(event, () => manager.clear());
    host.document.addEventListener('lhs:member-signout', () => manager.clear());
  }
  return host.lhsEpubDownloadManager;
}
