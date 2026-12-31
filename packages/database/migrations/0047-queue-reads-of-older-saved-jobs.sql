-- Saved jobs from before the read are read once (record 0177). Each is past its
-- 48 hours, so none gets a score. The tasks are a minute apart, so a new job's
-- read waits behind one of them at most.

INSERT INTO task (kind, payload, status, attempts, run_after, created_at)
SELECT 'deep_read_posting', json_object('postingId', posting.id), 'queued', 0,
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now',
                '+' || row_number() OVER (ORDER BY posting.id DESC) || ' minutes'),
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM posting
  JOIN saved_job ON saved_job.posting_id = posting.id
  JOIN listing ON listing.posting_id = posting.id
 WHERE saved_job.status <> 'dismissed'
   AND listing.read_status = 'read'
   AND listing.description IS NOT NULL
   AND IFNULL(listing.posted_at, posting.first_seen_at)
       <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-48 hours')
   AND NOT EXISTS (
     SELECT 1 FROM deep_read WHERE deep_read.posting_id = posting.id)
   AND NOT EXISTS (
     SELECT 1 FROM owner_listing
      WHERE owner_listing.posting_id = posting.id
        AND owner_listing.description IS NOT NULL)
   AND NOT EXISTS (
     SELECT 1 FROM task
      WHERE task.kind IN ('deep_read_posting', 'read_saved_posting')
        AND task.status IN ('queued', 'running')
        AND json_extract(task.payload, '$.postingId') = posting.id)
 ORDER BY posting.id DESC;
