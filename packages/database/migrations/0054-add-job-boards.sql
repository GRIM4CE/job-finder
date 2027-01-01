-- Jobs from a board, a source other than alert email. posting.board names the
-- board of a posting added from one and is null for one from an alert.
-- board_job holds each job a board listed that passed the title rules, which is
-- what keeps a job from being sorted twice.
--
-- model_call gains the feature board_sorting, and is rebuilt as 0052 did, with
-- the cache counts that 0053 added.

ALTER TABLE posting ADD COLUMN board TEXT
  CHECK (board IN ('himalayas', 'hacker_news', 'company_board'));

CREATE TABLE board_job (
  id INTEGER PRIMARY KEY,
  board TEXT NOT NULL CHECK (board IN ('himalayas', 'hacker_news', 'company_board')),
  board_key TEXT NOT NULL,
  url TEXT NOT NULL,
  title TEXT,
  company TEXT,
  location_text TEXT,
  salary_minimum_cents INTEGER,
  salary_maximum_cents INTEGER,
  salary_period TEXT CHECK (salary_period IN ('year', 'hour')),
  salary_currency TEXT,
  description TEXT,
  posted_at TEXT,
  found_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('waiting', 'added', 'left_out', 'failed')),
  answer TEXT,
  UNIQUE (board, board_key)
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'board_sorting', 'bullet_grading', 'contract_check', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'profile_filtering', 'resume_review', 'role_suggestion', 'scoring', 'skill_name_grouping')),
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'typesafe')),
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_microdollars INTEGER NOT NULL,
  posting_id INTEGER REFERENCES posting (id),
  created_at TEXT NOT NULL,
  cache_write_tokens INTEGER,
  cache_read_tokens INTEGER
);

INSERT INTO model_call
  (id, feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at, cache_write_tokens, cache_read_tokens)
SELECT id, feature, provider, model, input_tokens, output_tokens, cost_microdollars, posting_id, created_at, cache_write_tokens, cache_read_tokens
  FROM model_call_old;

DROP TABLE model_call_old;

CREATE INDEX model_call_created_at ON model_call (created_at);
