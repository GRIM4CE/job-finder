-- What one filter rule said about one posting (record 0080). A posting with
-- any filtered verdict is kept out of New, and one whose listing is read stays
-- out until it has a verdict. profile_version_id names the profile version the
-- rule ran against, null when none had been saved. Times are ISO 8601 UTC
-- timestamps with milliseconds, as in every table.

CREATE TABLE filter_verdict (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  profile_version_id INTEGER REFERENCES profile_version (id),
  rule TEXT NOT NULL CHECK (rule IN ('closed', 'salary', 'location')),
  outcome TEXT NOT NULL CHECK (outcome IN ('pass', 'filtered')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- One verdict for each posting, rule and profile version, so a rerun adds
-- nothing. SQLite treats every null as distinct in a unique constraint, so a
-- missing profile version counts as 0 here, which no profile version has.
CREATE UNIQUE INDEX filter_verdict_once
  ON filter_verdict (posting_id, rule, IFNULL(profile_version_id, 0));

-- Listings read before the filter existed are checked once, as the listing
-- migration did for the read. A saved job, and so a dismissed one, gets none.
INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
SELECT 'filter_posting', json_object('postingId', listing.posting_id), 'queued', 0,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM listing
 WHERE listing.read_status = 'read'
   AND listing.posting_id NOT IN (SELECT posting_id FROM saved_job)
 ORDER BY listing.id;
