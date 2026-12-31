-- What the owner picks on About you, as JSON (record 0186). Null on a version
-- saved before this: a version is never changed (record 0011).

ALTER TABLE profile_version ADD COLUMN picks TEXT;
