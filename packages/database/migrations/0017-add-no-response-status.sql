-- A job in Applied that gets no reply closes as No response (record 0098).
-- SQLite cannot change a CHECK in place, so saved_job and status_event are
-- rebuilt the way 0008 did, with no_response added to the status checks. Every
-- row keeps its id, and every foreign key, unique column and index is made
-- again. closed_from stays as it was.
--
-- The import stored the jobs that never got a reply as rejected, with the note
-- "No response". They are corrected once, after the rebuild: the job and that
-- one history row become no_response, and their dates and notes stay. A job
-- the owner moved since the import has a later row, so it is left alone.

DROP INDEX status_event_saved_job;

ALTER TABLE status_event RENAME TO status_event_old;
ALTER TABLE saved_job RENAME TO saved_job_old;

CREATE TABLE saved_job (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL UNIQUE REFERENCES posting (id),
  status TEXT NOT NULL CHECK (status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'no_response', 'withdrawn', 'dismissed')),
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
  from_status TEXT CHECK (from_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'no_response', 'withdrawn', 'dismissed')),
  to_status TEXT NOT NULL CHECK (to_status IN ('saved', 'reviewing', 'applied', 'interviewing', 'offer', 'accepted', 'rejected', 'no_response', 'withdrawn', 'dismissed')),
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

UPDATE status_event
   SET to_status = 'no_response'
 WHERE id IN (
   SELECT latest.id
     FROM saved_job
     JOIN status_event AS latest
       ON latest.id = (SELECT max(id) FROM status_event
                        WHERE saved_job_id = saved_job.id)
    WHERE saved_job.origin = 'import'
      AND saved_job.status = 'rejected'
      AND latest.to_status = 'rejected'
      AND latest.note = 'No response'
 );

UPDATE saved_job
   SET status = 'no_response'
 WHERE origin = 'import'
   AND status = 'rejected'
   AND id IN (
     SELECT saved_job_id FROM status_event
      WHERE to_status = 'no_response'
        AND note = 'No response'
        AND id = (SELECT max(id) FROM status_event AS later
                   WHERE later.saved_job_id = status_event.saved_job_id)
   );
