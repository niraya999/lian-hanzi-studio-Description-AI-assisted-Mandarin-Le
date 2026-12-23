CREATE TABLE IF NOT EXISTS unified_oauth_challenges (
  digest TEXT PRIMARY KEY,
  state_digest TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  prior_digest TEXT,
  remember INTEGER NOT NULL CHECK(remember IN (0,1)),
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS unified_oauth_challenges_expiration ON unified_oauth_challenges(expires);
CREATE TABLE IF NOT EXISTS unified_drive_grants (
  session_digest TEXT PRIMARY KEY REFERENCES sessions(digest) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  sealed TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS unified_drive_grants_expiration ON unified_drive_grants(expires);
