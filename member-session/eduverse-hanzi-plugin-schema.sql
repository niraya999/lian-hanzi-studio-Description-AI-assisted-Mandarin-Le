-- Security-only short-lived nonces. No learner or chat data in this table.
CREATE TABLE IF NOT EXISTS hanzi_plugin_nonces(
 nonce TEXT PRIMARY KEY NOT NULL CHECK(length(nonce)=32),
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS hanzi_plugin_nonces_expiry ON hanzi_plugin_nonces(expires_at);

