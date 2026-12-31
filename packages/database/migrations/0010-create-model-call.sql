-- One row for each call to a model (record 0081): the cost log the rolling
-- monthly allowance is measured against. A call whose answer could not be used
-- still has a row, because it still cost money. Money is millionths of a
-- dollar, never a float. posting_id is the posting the call was made for, null
-- for a call that is not about one. Times are ISO 8601 UTC timestamps with
-- milliseconds, as in every table; the allowance reads the UTC calendar month
-- of created_at.

CREATE TABLE model_call (
  id INTEGER PRIMARY KEY,
  feature TEXT NOT NULL CHECK (feature IN ('listing_reading', 'location_check', 'scoring')),
  provider TEXT NOT NULL CHECK (provider IN ('anthropic', 'typesafe')),
  model TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  cost_microdollars INTEGER NOT NULL,
  posting_id INTEGER REFERENCES posting (id),
  created_at TEXT NOT NULL
);

CREATE INDEX model_call_created_at ON model_call (created_at);
