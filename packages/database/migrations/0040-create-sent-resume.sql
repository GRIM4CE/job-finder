-- The resume that was sent with a move to Applied, and the phone number it went
-- with (record 0149). A status event has one at most.

CREATE TABLE sent_resume (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  status_event_id INTEGER NOT NULL UNIQUE REFERENCES status_event (id),
  phone TEXT,
  created_at TEXT NOT NULL
);
