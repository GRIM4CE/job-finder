-- The address of the resume file (record 0128), saved on Bank pull. id is
-- always 1, so the table holds one row at most.

CREATE TABLE bank_source (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  address TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
