-- How well one wording of a bank bullet shows one name of the skill list
-- (record 0178). A row is never changed.

CREATE TABLE skill_rating (
  id INTEGER PRIMARY KEY,
  skill_key TEXT NOT NULL,
  bank_bullet_id INTEGER NOT NULL REFERENCES bank_bullet (id),
  match TEXT NOT NULL CHECK (match IN ('full', 'soft', 'touches', 'none')),
  reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (skill_key, bank_bullet_id)
);
