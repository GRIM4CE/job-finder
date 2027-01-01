-- The jobs on a company's board that fit a posting when more than one does, as
-- the collection's rows gave them, so that the owner can choose one. A
-- posting's rows are removed once it is read.
--
-- first_seen_at is when the collection first saw the row, null where it does not
-- say.

CREATE TABLE board_fit (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT,
  first_seen_at TEXT,
  created_at TEXT NOT NULL
);
