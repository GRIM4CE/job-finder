-- The company's part of canonical_key, the text before its first "|": the name
-- without case or punctuation. A virtual generated column, so nothing writes it
-- and a row never disagrees with its key. A key with no "|" is its own company.

ALTER TABLE posting ADD COLUMN company_key TEXT GENERATED ALWAYS AS (
  CASE
    WHEN instr(canonical_key, '|') = 0 THEN canonical_key
    ELSE substr(canonical_key, 1, instr(canonical_key, '|') - 1)
  END
) VIRTUAL;

CREATE INDEX posting_company_key ON posting (company_key);
