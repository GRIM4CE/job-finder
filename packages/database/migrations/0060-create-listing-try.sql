-- Each answer to a request for an alert job's page, so that how often a site
-- lets the app read can be counted. No page text is kept, and rows are only
-- added.
--
-- status, answer_bytes and retry_after are those of a refusal, and null for any
-- other outcome.

CREATE TABLE listing_try (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  site TEXT NOT NULL,
  try_number INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('read', 'refused', 'gone', 'failed')),
  status INTEGER,
  answer_bytes INTEGER,
  retry_after TEXT,
  tried_at TEXT NOT NULL
);

CREATE INDEX listing_try_tried_at ON listing_try (tried_at);
