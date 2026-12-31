-- What a model read a posting to ask for (record 0131). Rows are only added:
-- the read in use is the posting's newest row in state done.
--
-- model_call gains the feature deep_read, and is rebuilt as 0022 did.

CREATE TABLE deep_read (
  id INTEGER PRIMARY KEY,
  posting_id INTEGER NOT NULL REFERENCES posting (id),
  state TEXT NOT NULL CHECK (state IN ('done', 'too_short', 'over_budget', 'failed')),
  model TEXT NOT NULL,
  skill_list_version INTEGER NOT NULL,
  text_hash TEXT NOT NULL,
  is_ai_focused INTEGER CHECK (is_ai_focused IN (0, 1)),
  knockouts TEXT,
  instructions TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX deep_read_posting_id ON deep_read (posting_id);

CREATE UNIQUE INDEX deep_read_done_text ON deep_read (posting_id, text_hash)
  WHERE state = 'done';

CREATE UNIQUE INDEX deep_read_too_short_text ON deep_read (posting_id, text_hash)
  WHERE state = 'too_short';

CREATE TABLE ask (
  id INTEGER PRIMARY KEY,
  deep_read_id INTEGER NOT NULL REFERENCES deep_read (id),
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  is_other INTEGER NOT NULL CHECK (is_other IN (0, 1)),
  kind TEXT NOT NULL CHECK (kind IN ('technology', 'duty', 'people')),
  label TEXT NOT NULL CHECK (label IN ('critical', 'required', 'preferred', 'mentioned')),
  quotes TEXT NOT NULL,
  UNIQUE (deep_read_id, position)
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'deep_read', 'listing_reading', 'location_check', 'scoring')),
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
