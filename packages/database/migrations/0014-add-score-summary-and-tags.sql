-- What a score says about the job itself, from the same Claude call (record
-- 0081): one plain sentence on what the work is, and the technologies the
-- listing names as a JSON array of short strings. Both are null for a score
-- made before this migration, and nothing fills them in later.

ALTER TABLE score ADD COLUMN summary TEXT;
ALTER TABLE score ADD COLUMN tech_tags TEXT;
