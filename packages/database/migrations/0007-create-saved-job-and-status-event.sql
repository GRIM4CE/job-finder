-- A posting the owner saved, and the history of its status. Times are ISO 8601
-- UTC timestamps with milliseconds, as in every table. closed_after_interview_id
-- comes with interviews, after the steel thread. closed_from holds the status a
-- closed job had, so it is one of the in-progress statuses, or NULL while the
-- job is open.

CREATE TABLE saved_job (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL UNIQUE REFERENCES posting (id),
  status TEXT NOT NULL CHECK (status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn')),
  closed_from TEXT CHECK (closed_from IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer')),
  origin TEXT NOT NULL CHECK (origin IN ('app', 'import')),
  saved_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE status_event (
  id INTEGER PRIMARY KEY,
  saved_job_id INTEGER NOT NULL REFERENCES saved_job (id),
  from_status TEXT CHECK (from_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn')),
  to_status TEXT NOT NULL CHECK (to_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'withdrawn')),
  at TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  note TEXT
);

CREATE INDEX status_event_saved_job
  ON status_event (saved_job_id, id);
