-- Every message the mail check fetched, kept with the bytes Gmail returned and
-- the result of reading it, and the sightings that tie a posting to the
-- messages that carried it. Times are ISO 8601 UTC timestamps with
-- milliseconds, as in every table. raw is the last column on purpose: SQLite
-- reads a large blob through its overflow pages, so a row's other columns
-- are cheaper to reach when they come before it.

CREATE TABLE email_message (
  id INTEGER PRIMARY KEY,
  mail_account_id INTEGER NOT NULL REFERENCES mail_account (id),
  provider_message_id TEXT NOT NULL UNIQUE,
  received_at TEXT NOT NULL,
  from_address TEXT NOT NULL,
  subject TEXT NOT NULL,
  parse_status TEXT NOT NULL CHECK (parse_status IN ('parsed', 'ignored', 'failed')),
  parser TEXT,
  parse_error TEXT,
  created_at TEXT NOT NULL,
  raw BLOB NOT NULL
);

CREATE INDEX email_message_parse_status
  ON email_message (parse_status);

CREATE TABLE sighting (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  email_message_id INTEGER REFERENCES email_message (id),
  source TEXT NOT NULL,
  source_url TEXT,
  location TEXT,
  seen_at TEXT NOT NULL
);

CREATE UNIQUE INDEX sighting_posting_message
  ON sighting (posting_id, email_message_id);

ALTER TABLE mail_account ADD COLUMN last_poll_new_messages INTEGER;
