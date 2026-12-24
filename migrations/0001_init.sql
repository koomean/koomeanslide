-- Times are milliseconds since 1970. owner is a SHA-256 of the account's Google id; no email address is stored.

CREATE TABLE sessions (
  id_hash    TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  name       TEXT NOT NULL,
  picture    TEXT NOT NULL,
  can_share  INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE shares (
  id         TEXT PRIMARY KEY,
  owner      TEXT NOT NULL,
  author     TEXT NOT NULL,
  title      TEXT NOT NULL,
  allow_copy INTEGER NOT NULL,
  file_key   TEXT NOT NULL,
  size       INTEGER NOT NULL,
  thumb_key  TEXT,
  thumb_size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX shares_owner ON shares (owner, updated_at);

-- Space promised to uploads that are still running.
CREATE TABLE reservations (
  file_key   TEXT PRIMARY KEY,
  bytes      INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
