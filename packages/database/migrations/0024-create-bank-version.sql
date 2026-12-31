-- The resume bank: one row for each pull whose file differs from the newest
-- row's (record 0128). Rows are only added, and the newest by id is the bank.
-- body is the file as fetched, and the last column.

CREATE TABLE bank_version (
  id INTEGER PRIMARY KEY,
  file_version TEXT NOT NULL,
  file_modified_at TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  pulled_at TEXT NOT NULL,
  body TEXT NOT NULL
);
