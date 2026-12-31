-- The owner's setting for Search (record 0095), the same on every device. id is
-- always 1, so the table holds one row at most; no row means off. The setting
-- has no history.

CREATE TABLE search_setting (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  is_hiding_agencies INTEGER NOT NULL CHECK (is_hiding_agencies IN (0, 1))
);
