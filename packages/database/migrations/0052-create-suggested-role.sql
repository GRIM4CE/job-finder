-- The kinds of role Claude suggested from one copy of the resume bank, and the
-- ones the owner dismissed (record 0189).
--
-- model_call gains the feature role_suggestion, and is rebuilt as 0051 did.

CREATE TABLE suggested_role (
  id INTEGER PRIMARY KEY,
  bank_version_id INTEGER NOT NULL REFERENCES bank_version (id),
  name TEXT NOT NULL,
  why TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE dismissed_role (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  dismissed_at TEXT NOT NULL
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'bullet_grading', 'contract_check', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'profile_filtering', 'resume_review', 'role_suggestion', 'scoring', 'skill_name_grouping')),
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
