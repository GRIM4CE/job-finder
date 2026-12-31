-- Lines of App quality's resume reviews that the owner has dealt with, one row
-- for each "Archive all" (record 0152).

CREATE TABLE review_archive (
  id INTEGER PRIMARY KEY,
  created_at TEXT NOT NULL
);

ALTER TABLE review_finding
  ADD COLUMN archive_id INTEGER REFERENCES review_archive (id);

ALTER TABLE owner_note
  ADD COLUMN archive_id INTEGER REFERENCES review_archive (id);
