-- The app's mark that one posting is a contract job, and the switch that hides
-- those jobs (record 0188).
--
-- model_call gains the feature contract_check, and is rebuilt as 0050 did.

CREATE TABLE contract_check (
  posting_id INTEGER PRIMARY KEY REFERENCES posting (id),
  is_contract INTEGER NOT NULL CHECK (is_contract IN (0, 1)),
  created_at TEXT NOT NULL
);

ALTER TABLE search_setting ADD COLUMN is_hiding_contracts INTEGER NOT NULL DEFAULT 0 CHECK (is_hiding_contracts IN (0, 1));

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'bullet_grading', 'contract_check', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'profile_filtering', 'resume_review', 'scoring', 'skill_name_grouping')),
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
