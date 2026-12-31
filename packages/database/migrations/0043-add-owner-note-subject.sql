-- A note is about the whole resume, the summary or one bullet (record 0151).
-- Those written before it are about the whole resume.

ALTER TABLE owner_note
  ADD COLUMN about TEXT NOT NULL DEFAULT 'resume'
  CHECK (about IN ('resume', 'summary', 'bullet'));

ALTER TABLE owner_note
  ADD COLUMN bank_bullet_id INTEGER REFERENCES bank_bullet (id);
