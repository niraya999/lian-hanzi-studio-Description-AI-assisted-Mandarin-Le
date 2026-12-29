// Synthetic compiled-shape fixture. This contains no retained Worker bundle.
async function bridgeDriveSession(req, data, env, db, s, googleFetch = fetch) {
  if (env.PILOT_ENABLED !== "1" || !env.STAGING_TEST_EMAILS || !env.PILOT_HOSTED_DOMAIN) return reply(403, { error: "NOT_ALLOWED" });
  if (Object.keys(data).length !== 0) return reply(400, { error: "REQUEST" });
  const match = /^Bearer ([A-Za-z0-9._~-]{20,4096})$/.exec(req.headers.get("Authorization") || "");
  if (!match) return reply(401, { error: "SIGN_IN" });
  const token = match[1];
  let info, about;
  try {
    const g = await googleFetch("https://oauth2.googleapis.com/tokeninfo", { method: "POST", body: new URLSearchParams({ access_token: token }) });
    if (!g.ok) return reply(401, { error: "SIGN_IN" });
    info = await g.json();
    const scopes = String(info.scope || "").split(" "), exp = Number(info.exp);
    if (info.aud !== LHS_DRIVE_CLIENT || info.azp !== LHS_DRIVE_CLIENT || !/^[0-9]{1,30}$/.test(info.sub || "") || !Number.isSafeInteger(exp) || exp <= s + 30 || exp > s + 3700 || !scopes.some((scope) => scope === "https://www.googleapis.com/auth/drive.readonly" || scope === "https://www.googleapis.com/auth/drive")) return reply(403, { error: "NOT_ALLOWED" });
    if (info.email && (!allowedEmail(env, info.email) || ![true, "true"].includes(info.email_verified))) return reply(403, { error: "NOT_ALLOWED" });
    const a = await googleFetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { method: "GET", headers: { Authorization: "Bearer " + token } });
    if (!a.ok) return reply(401, { error: "SIGN_IN" });
    about = await a.json();
    if (!allowedEmail(env, about?.user?.emailAddress) || info.email && info.email !== about.user.emailAddress) return reply(403, { error: "NOT_ALLOWED" });
  } catch {
    return reply(503, { error: "GOOGLE_UNAVAILABLE" });
  }
  const email = about.user.emailAddress;
  const bound = await db.prepare("SELECT subject FROM pilot_identities WHERE email=?").bind(email).first();
  if (bound?.subject !== info.sub) return reply(403, { error: "MEMBER_NOT_ENROLLED" });
  const existing = cookie(req, SID);
  if (existing) {
    const old = await db.prepare("SELECT sessions.expires FROM sessions JOIN pilot_identities ON sessions.subject=pilot_identities.subject WHERE sessions.digest=? AND pilot_identities.email=? AND sessions.expires>?").bind(await digest(existing), email, s).first();
    if (old) return reply(200, { authenticated: true, expires: old.expires, email });
    await db.prepare("DELETE FROM sessions WHERE digest=?").bind(await digest(existing)).run();
  }
  const ttl = Math.min(3600, Number(info.exp) - s - 10);
  const session = random(), expires = s + ttl;
  await db.prepare("INSERT INTO sessions VALUES (?,?,?)").bind(await digest(session), bound.subject, expires).run();
  return reply(200, { authenticated: true, expires, source: "drive" }, [setCookie(SID, session, ttl)]);
}

export function compiledBridgeFixture(client) {
  return 'var LHS_DRIVE_CLIENT = "' + client + '";\n' + bridgeDriveSession.toString() +
    '\n__name(bridgeDriveSession, "bridgeDriveSession");\n';
}

export function bridgeFromCompiled(source) {
  const start = source.indexOf("async function bridgeDriveSession(");
  const end = source.indexOf("\n__name(bridgeDriveSession,", start);
  if (start < 0 || end < start) throw Error("FIXTURE_BRIDGE");
  return source.slice(start, end);
}

export function memberWorkerWithCompiledBridge(source, rewritten, oldClient) {
  const declaration = "const LHS_DRIVE_CLIENT='" + oldClient + "';";
  if (source.split(declaration).length !== 2) throw Error("FIXTURE_CLIENT");
  const bridge = /async function bridgeDriveSession\([\s\S]*?\n}\n/g;
  if ([...source.matchAll(bridge)].length !== 1 || source.includes("function allowedEmail(")) throw Error("FIXTURE_WORKER");
  const client = rewritten.slice(0, rewritten.indexOf("\n"));
  const allowed = 'function allowedEmail(env, email) { return email === env.PILOT_EMAIL; }';
  return source.replace(declaration, client).replace(bridge, allowed + "\n" + bridgeFromCompiled(rewritten) + "\n");
}
