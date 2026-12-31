-- The second read a saved job's posting gets (record 0136). deep_read and
-- knockout_check gain the kind of read, the rows already there being of the
-- read made as the posting arrived, and read_comparison is new.
--
-- knockout_check is rebuilt, so that it is unique with the kind, and model_call
-- gains the feature deep_read_on_save and is rebuilt as 0022 did.

ALTER TABLE deep_read ADD COLUMN kind TEXT NOT NULL DEFAULT 'arrival'
  CHECK (kind IN ('arrival', 'save'));
ALTER TABLE deep_read ADD COLUMN framework_lead TEXT
  CHECK (framework_lead IN ('react', 'vue', 'both', 'neither'));
ALTER TABLE deep_read ADD COLUMN job_group TEXT
  CHECK (job_group IN ('senior_frontend', 'staff_frontend', 'design_systems_and_platform', 'full_stack', 'product_and_growth'));
ALTER TABLE deep_read ADD COLUMN clean_title TEXT;

DROP INDEX deep_read_done_text;

DROP INDEX deep_read_too_short_text;

CREATE UNIQUE INDEX deep_read_done_text ON deep_read (posting_id, text_hash, kind)
  WHERE state = 'done';

CREATE UNIQUE INDEX deep_read_too_short_text ON deep_read (posting_id, text_hash, kind)
  WHERE state = 'too_short';

ALTER TABLE knockout_check RENAME TO knockout_check_old;

CREATE TABLE knockout_check (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  kind TEXT NOT NULL CHECK (kind IN ('arrival', 'save')),
  text_hash TEXT NOT NULL,
  kinds TEXT NOT NULL,
  settled TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (posting_id, text_hash, kind)
);

INSERT INTO knockout_check
  (id, posting_id, kind, text_hash, kinds, settled, created_at)
SELECT id, posting_id, 'arrival', text_hash, kinds, settled, created_at
  FROM knockout_check_old;

DROP TABLE knockout_check_old;

CREATE TABLE read_comparison (
  id INTEGER PRIMARY KEY,
  deep_read_id INTEGER NOT NULL UNIQUE REFERENCES deep_read (id),
  earlier_read_id INTEGER NOT NULL REFERENCES deep_read (id),
  must_have_count INTEGER NOT NULL,
  missed_must_haves INTEGER NOT NULL,
  missed_knockouts INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'scoring')),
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
