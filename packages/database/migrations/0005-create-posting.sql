-- One job posting. Times are ISO 8601 UTC timestamps with milliseconds, as in
-- every table. The remaining columns (remote, pay, description) are added by
-- the issues that first fill them.

CREATE TABLE posting (
  id INTEGER PRIMARY KEY,
  canonical_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT,
  url TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
