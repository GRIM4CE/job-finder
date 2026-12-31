-- A job posted again becomes a second posting with the same canonical_key
-- (record 0094), so the unique constraint on canonical_key goes. SQLite cannot
-- drop a constraint in place, and six tables refer to posting with foreign keys
-- on, so the checks are deferred to the end of this transaction while posting is
-- copied aside, dropped, made again under the same name and filled again. Every
-- row keeps its id, and company_key and its index are made again.
--
-- The import ended some keys in "|old job" and a number, to keep them unique
-- (record 0099). That ending comes off a key of three parts, so those jobs match
-- their company and title again. A key of two parts is a job with that title.

PRAGMA defer_foreign_keys = ON;

CREATE TEMP TABLE posting_copy AS
SELECT id, canonical_key, title, company, location, url, first_seen_at, last_seen_at
  FROM posting;

UPDATE posting_copy
   SET canonical_key = substr(
         rtrim(canonical_key, '0123456789'),
         1,
         length(rtrim(canonical_key, '0123456789')) - length('|old job ')
       )
 WHERE rtrim(canonical_key, '0123456789') GLOB '*|old job '
   AND length(rtrim(canonical_key, '0123456789')) < length(canonical_key)
   AND length(canonical_key) - length(replace(canonical_key, '|', '')) = 2;

DROP TABLE posting;

CREATE TABLE posting (
  id INTEGER PRIMARY KEY,
  canonical_key TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  location TEXT,
  url TEXT,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  company_key TEXT GENERATED ALWAYS AS (
    CASE
      WHEN instr(canonical_key, '|') = 0 THEN canonical_key
      ELSE substr(canonical_key, 1, instr(canonical_key, '|') - 1)
    END
  ) VIRTUAL
);

INSERT INTO posting
  (id, canonical_key, title, company, location, url, first_seen_at, last_seen_at)
SELECT id, canonical_key, title, company, location, url, first_seen_at, last_seen_at
  FROM posting_copy;

DROP TABLE posting_copy;

CREATE INDEX posting_company_key ON posting (company_key);
CREATE INDEX posting_canonical_key ON posting (canonical_key);
