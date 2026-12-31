-- A built resume keeps its PDF, its page count and the phone number it drew
-- (record 0146). All three are null on a row that is not built and on one built
-- before this. pdf stays the last column, so that reading the others skips it.

ALTER TABLE resume ADD COLUMN page_count INTEGER;
ALTER TABLE resume ADD COLUMN phone TEXT;
ALTER TABLE resume ADD COLUMN pdf BLOB;
