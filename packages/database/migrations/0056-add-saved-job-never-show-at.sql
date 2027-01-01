-- When the owner asked never to see a dismissed job again. Null for every other
-- saved job: a dismissed job comes back when it is posted again.
ALTER TABLE saved_job ADD COLUMN never_show_at TEXT;
