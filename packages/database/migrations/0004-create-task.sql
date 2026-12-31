-- The queue the worker reads (record 0009). Times are ISO 8601 UTC
-- timestamps with milliseconds, as in every table. kind has no check
-- constraint, so a later issue adds a kind without a migration.

CREATE TABLE task (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  run_after TEXT NOT NULL,
  locked_until TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);

-- Serves the claim and the lookup of an open task of a kind. Finished tasks
-- stay out of it, so it stays small however many pile up.
CREATE INDEX task_open
  ON task (run_after, id)
  WHERE status IN ('queued', 'running');
