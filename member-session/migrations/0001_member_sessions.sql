CREATE TABLE challenges (
  digest TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX challenges_expiration ON challenges(expires);
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_expiration ON sessions(expires);
