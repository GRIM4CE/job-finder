-- The owner's phone number, for the head of a resume (record 0137). It is apart
-- from the profile, so that no model is given it. id is always 1, so the table
-- holds one row at most.

CREATE TABLE owner_contact (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  phone TEXT NOT NULL,
  saved_at TEXT NOT NULL
);
