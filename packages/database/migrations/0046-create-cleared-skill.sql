-- A skill the owner cleared from Growth, and when (record 0167). One row for a
-- skill: a later press moves cleared_at.

CREATE TABLE cleared_skill (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('technology', 'skill')),
  name TEXT NOT NULL,
  cleared_at TEXT NOT NULL,
  UNIQUE (kind, name)
);
