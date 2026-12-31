-- Two spellings the owner says are one thing (record 0138).

CREATE TABLE term_swap (
  id INTEGER PRIMARY KEY,
  term TEXT NOT NULL,
  equal_term TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (term, equal_term)
);
