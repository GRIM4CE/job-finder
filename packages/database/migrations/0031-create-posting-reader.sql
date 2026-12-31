-- Which model reads postings as they arrive (record 0139), the owner's pick in
-- Settings. id is always 1, so the table holds one row at most; no row means
-- haiku. saved_at is when the pick changed: App quality counts from it.

CREATE TABLE posting_reader (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  reader TEXT NOT NULL CHECK (reader IN ('haiku', 'sonnet')),
  saved_at TEXT NOT NULL
);
