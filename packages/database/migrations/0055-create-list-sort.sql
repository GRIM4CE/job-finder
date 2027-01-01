-- The order the owner last picked for a list of jobs, the same on every
-- device. Search's lists share one row, and each stage has its own. No row
-- means by date. The pick has no history.

CREATE TABLE list_sort (
  id INTEGER PRIMARY KEY,
  list TEXT NOT NULL UNIQUE,
  sort TEXT NOT NULL CHECK (sort IN ('date', 'score'))
);
