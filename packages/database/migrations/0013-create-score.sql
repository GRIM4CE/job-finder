-- What Claude thought of one posting against one profile version (record
-- 0081): three whole numbers from 0 to 100 and one sentence of reason for each,
-- kept as a JSON object {"canDo", "wantIt", "worthApplying"}. basis says what
-- the score read; the only basis so far is the listing's full description
-- (record 0006). Rows are only added. Times are ISO 8601 UTC timestamps with
-- milliseconds, as in every table.

CREATE TABLE score (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  profile_version_id INTEGER NOT NULL REFERENCES profile_version (id),
  can_do INTEGER NOT NULL CHECK (can_do BETWEEN 0 AND 100),
  want_it INTEGER NOT NULL CHECK (want_it BETWEEN 0 AND 100),
  worth_applying INTEGER NOT NULL CHECK (worth_applying BETWEEN 0 AND 100),
  reasons TEXT NOT NULL,
  basis TEXT NOT NULL CHECK (basis IN ('full_description')),
  model TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (posting_id, profile_version_id)
);

-- When a profile exists, every posting in New that Claude can score is scored
-- once: its listing is read, it has a verdict and no filtered one, and it is
-- not a saved job (a dismissed one is saved too). A posting whose listing is
-- missing is in New but has nothing to score from. With no profile nothing is
-- queued: saving the first profile queues them.
INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
SELECT 'score_posting', json_object('postingId', posting.id), 'queued', 0,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM posting
  JOIN listing ON listing.posting_id = posting.id
 WHERE EXISTS (SELECT 1 FROM profile_version)
   AND listing.read_status = 'read'
   AND EXISTS (
     SELECT 1 FROM filter_verdict WHERE filter_verdict.posting_id = posting.id)
   AND NOT EXISTS (
     SELECT 1 FROM filter_verdict
      WHERE filter_verdict.posting_id = posting.id
        AND filter_verdict.outcome = 'filtered')
   AND posting.id NOT IN (SELECT posting_id FROM saved_job)
 ORDER BY posting.id;
