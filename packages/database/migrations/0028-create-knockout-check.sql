-- What a second model found in a posting's text about what could rule the owner
-- out (record 0131): one row for a text, made only after a done read of it.
--
-- model_call gains the feature knockout_check, and is rebuilt as 0022 did.

CREATE TABLE knockout_check (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  text_hash TEXT NOT NULL,
  kinds TEXT NOT NULL,
  settled TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (posting_id, text_hash)
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'deep_read', 'knockout_check', 'listing_reading', 'location_check', 'scoring')),
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'typesafe')),
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_microdollars INTEGER NOT NULL,
  posting_id INTEGER REFERENCES posting (id),
  created_at TEXT NOT NULL
);

INSERT INTO model_call
  (id, feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at)
SELECT id, feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at
  FROM model_call_old;

DROP TABLE model_call_old;

CREATE INDEX model_call_created_at ON model_call (created_at);
