-- The owner's choice for a company (record 0095): whether its jobs come from an
-- agency. company_key is posting.company_key, so a choice covers every posting
-- of the company, earlier and later ones. A company the owner never chose for
-- has no row; a row with is_agency 0 is a choice of No.

CREATE TABLE company_agency (
  company_key TEXT PRIMARY KEY,
  is_agency INTEGER NOT NULL CHECK (is_agency IN (0, 1)),
  updated_at TEXT NOT NULL
);
