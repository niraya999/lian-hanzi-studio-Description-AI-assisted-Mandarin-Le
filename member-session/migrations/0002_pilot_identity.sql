CREATE TABLE IF NOT EXISTS pilot_identities (
  email TEXT PRIMARY KEY,
  subject TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS request_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS request_limits_expiration ON request_limits(expires);
