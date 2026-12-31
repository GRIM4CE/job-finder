-- A saved job can be dismissed (record 0072): it leaves every view and its
-- posting never returns to New. SQLite cannot change a CHECK in place, so
-- saved_job and status_event are rebuilt with dismissed added to the status
-- checks. Every row keeps its id, and every foreign key, unique column and
-- index is made again. closed_from stays as it was: a dismissed job records
-- the in-progress status it was dismissed from, as a closed one does.
--
-- Foreign keys are on while a migration runs, so no table that other rows
-- refer to is dropped while they do. The old tables are renamed first (the
-- reference from status_event follows saved_job to its new name), the new ones
-- are made and filled, and the old ones are dropped child first.

DROP INDEX status_event_saved_job;

ALTER TABLE status_event RENAME TO status_event_old;
ALTER TABLE saved_job RENAME TO saved_job_old;

CREATE TABLE saved_job (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL UNIQUE REFERENCES posting (id),
  status TEXT NOT NULL CHECK (status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn', 'dismissed')),
  closed_from TEXT CHECK (closed_from IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer')),
  origin TEXT NOT NULL CHECK (origin IN ('app', 'import')),
  saved_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT INTO saved_job
  (id, posting_id, status, closed_from, origin, saved_at, updated_at)
SELECT id, posting_id, status, closed_from, origin, saved_at, updated_at
  FROM saved_job_old;

CREATE TABLE status_event (
  id INTEGER PRIMARY KEY,
  saved_job_id INTEGER NOT NULL REFERENCES saved_job (id),
  from_status TEXT CHECK (from_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn', 'dismissed')),
  to_status TEXT NOT NULL CHECK (to_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn', 'dismissed')),
  at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  note TEXT
);

INSERT INTO status_event
  (id, saved_job_id, from_status, to_status, at, recorded_at, note)
SELECT id, saved_job_id, from_status, to_status, at, recorded_at, note
  FROM status_event_old;

DROP TABLE status_event_old;
DROP TABLE saved_job_old;

CREATE INDEX status_event_saved_job
  ON status_event (saved_job_id, id);
