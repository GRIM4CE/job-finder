-- The owner's notes on a built resume, one row for each (record 0151).

CREATE TABLE owner_note (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);
