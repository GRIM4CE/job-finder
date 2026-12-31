-- A name the weekly grouping call suggested for asks named "other" (record
-- 0139). All rows of one run have the same suggested_at, and ask_ids is a JSON
-- array of ask ids.
--
-- model_call gains the feature skill_name_grouping, and is rebuilt as 0022 did.

CREATE TABLE suggested_skill_name (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  ask_ids TEXT NOT NULL,
  skill_list_version INTEGER NOT NULL,
  suggested_at TEXT NOT NULL
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'scoring', 'skill_name_grouping')),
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
