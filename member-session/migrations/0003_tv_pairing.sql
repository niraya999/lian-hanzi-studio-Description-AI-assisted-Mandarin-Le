CREATE TABLE IF NOT EXISTS tv_pairings (
  id TEXT PRIMARY KEY,
  claim_digest TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL,
  expires INTEGER NOT NULL,
  approved_subject TEXT
);
CREATE INDEX IF NOT EXISTS tv_pairings_expiration ON tv_pairings(expires);
CREATE TABLE IF NOT EXISTS tv_phone_challenges (
  digest TEXT PRIMARY KEY,
  pairing_id TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tv_phone_challenges_expiration ON tv_phone_challenges(expires);
CREATE TABLE IF NOT EXISTS tv_sessions (
  digest TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tv_sessions_expiration ON tv_sessions(expires);
