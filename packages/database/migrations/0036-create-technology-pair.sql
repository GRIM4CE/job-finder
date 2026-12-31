-- What the owner says counts for a technology a posting asks for (record 0138).
-- Having technology proves counts_for, or comes close to it.

CREATE TABLE technology_pair (
  id INTEGER PRIMARY KEY,
  technology TEXT NOT NULL,
  counts_for TEXT NOT NULL,
  strength TEXT NOT NULL CHECK (strength IN ('proof', 'close')),
  is_both_ways INTEGER NOT NULL CHECK (is_both_ways IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (technology, counts_for),
  CHECK (strength = 'close' OR is_both_ways = 0)
);
