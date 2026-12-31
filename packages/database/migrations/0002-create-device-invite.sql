-- A one-time invitation for adding a passkey from another device. Only the
-- hash of the code is stored. Times are ISO 8601 UTC timestamps with
-- milliseconds, as in every table.

CREATE TABLE device_invite (
  id INTEGER PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
