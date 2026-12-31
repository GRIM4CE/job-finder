-- The app's mark for one posting (record 0095): is_agency is 1 when Jev was
-- 0.9 sure the job is for a different business, and 0 when it answered lower.
-- A posting with no row was not checked, or its check failed. The owner's choice
-- in company_agency wins over this mark when both exist.
--
-- model_call gains the feature agency_check. SQLite cannot change a CHECK in
-- place, so the table is rebuilt the way 0017 did: every row keeps its id, and
-- the index is made again. No table refers to model_call.

CREATE TABLE agency_check (
  posting_id INTEGER PRIMARY KEY REFERENCES posting (id),
  is_agency INTEGER NOT NULL CHECK (is_agency IN (0, 1)),
  created_at TEXT NOT NULL
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'listing_reading', 'location_check', 'scoring')),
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
