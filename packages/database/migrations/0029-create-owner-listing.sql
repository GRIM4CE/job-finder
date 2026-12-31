-- The posting the owner replaced, over what the alert and its listing gave
-- (record 0133): one row at most, and replacing again overwrites it.
--
-- text_hash is the SHA-256 of description, which SQLite cannot make, and is
-- null without one: a read of another text is not in use.

CREATE TABLE owner_listing (
  posting_id INTEGER PRIMARY KEY REFERENCES posting (id),
  read_status TEXT NOT NULL CHECK (read_status IN ('waiting', 'read', 'missing', 'typed')),
  url TEXT,
  description TEXT,
  text_hash TEXT,
  company_key TEXT,
  last_error TEXT CHECK (length(last_error) <= 500),
  updated_at TEXT NOT NULL
);
