-- A model's review of a built resume, one row for each comment (record 0150).
-- review_state is null on a resume no review was asked for.
--
-- model_call gains the feature resume_review, and is rebuilt as 0035 did.

ALTER TABLE resume ADD COLUMN review_state TEXT CHECK (review_state IN ('waiting', 'done', 'over_budget', 'failed'));

CREATE TABLE review_finding (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  position INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('awkward_wording', 'weak_fit', 'missing_keyword', 'repetition')),
  about TEXT NOT NULL CHECK (about IN ('bullet', 'summary', 'keyword')),
  bank_bullet_id INTEGER REFERENCES bank_bullet (id),
  keyword TEXT,
  note TEXT NOT NULL
);

DROP INDEX model_call_created_at;

ALTER TABLE model_call RENAME TO model_call_old;

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('agency_check', 'bullet_grading', 'deep_read', 'deep_read_on_save', 'knockout_check', 'listing_reading', 'location_check', 'resume_review', 'scoring', 'skill_name_grouping')),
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
