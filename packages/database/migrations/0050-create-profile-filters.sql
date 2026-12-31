-- The filters of Improve your resume as each change of the profile's picks left
-- them, and the filters each counted posting was sorted under (record 0180).
--
-- model_call gains the feature profile_filtering, and is rebuilt as 0041 did.

CREATE TABLE profile_filter_set (
  id INTEGER PRIMARY KEY,
  profile_version_id INTEGER NOT NULL UNIQUE REFERENCES profile_version (id),
  filters TEXT NOT NULL,
  ready_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE posting_filter_match (
  id INTEGER PRIMARY KEY,
  filter_set_id INTEGER NOT NULL REFERENCES profile_filter_set (id),
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  text_hash TEXT NOT NULL,
  matches TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (filter_set_id, posting_id)
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'bullet_grading', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'profile_filtering', 'resume_review', 'scoring', 'skill_name_grouping')),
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
