-- What a posting's own page on its site said (record 0080): one row for each
-- posting, made when the posting is first seen. A posting reaches New only
-- once its listing is read or missing. Times are ISO 8601 UTC timestamps with
-- milliseconds, as in every table. Pay is whole cents. The salary, location,
-- description and industry columns are null until a reader finds them.

CREATE TABLE listing (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL UNIQUE REFERENCES posting (id),
  read_status TEXT NOT NULL CHECK (read_status IN ('waiting', 'read', 'missing')),
  reader TEXT CHECK (reader IN ('built_in', 'linkedin', 'claude')),
  attempts INTEGER NOT NULL DEFAULT 0,
  is_open INTEGER CHECK (is_open IN (0, 1)),
  location_text TEXT,
  salary_minimum_cents INTEGER,
  salary_maximum_cents INTEGER,
  salary_period TEXT CHECK (salary_period IN ('year', 'hour')),
  salary_currency TEXT,
  description TEXT,
  industry TEXT,
  last_error TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL
);

-- Every posting that is not a saved job (a dismissed job is a saved job too)
-- gets a waiting listing and a read_listing task due at once. Saved and
-- dismissed jobs get none.
INSERT INTO listing (posting_id, read_status, attempts, created_at)
SELECT id, 'waiting', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM posting
 WHERE id NOT IN (SELECT posting_id FROM saved_job)
 ORDER BY id;

INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
SELECT 'read_listing', json_object('postingId', posting_id), 'queued', 0,
       created_at, created_at
  FROM listing
 ORDER BY id;
