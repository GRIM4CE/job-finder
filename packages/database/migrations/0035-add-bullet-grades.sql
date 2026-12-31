-- How well one wording of a bank bullet shows one duty or people ask of a save
-- read (record 0137). A row is never changed.
--
-- model_call gains the feature bullet_grading, and is rebuilt as 0022 did.

CREATE TABLE bullet_grade (
  id INTEGER PRIMARY KEY,
  ask_id INTEGER NOT NULL REFERENCES ask (id),
  bank_bullet_id INTEGER NOT NULL REFERENCES bank_bullet (id),
  match TEXT NOT NULL CHECK (match IN ('full', 'soft', 'touches', 'none')),
  reason TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (ask_id, bank_bullet_id)
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'bullet_grading', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'scoring', 'skill_name_grouping')),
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
