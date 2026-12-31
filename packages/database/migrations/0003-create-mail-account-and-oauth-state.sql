-- The connected Gmail account (at most one row) and the states that guard the
-- return from Google's consent page. The refresh token is stored encrypted.
-- Times are ISO 8601 UTC timestamps with milliseconds, as in every table.

CREATE TABLE mail_account (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL,
  address TEXT NOT NULL,
  label_filter TEXT NOT NULL,
  refresh_token_enc BLOB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'reauth_needed')),
  status_changed_at TEXT NOT NULL,
  last_polled_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE oauth_state (
  id INTEGER PRIMARY KEY,
  state TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL
);
