-- A pull is saved by the file's version alone (record 0130), so no content is
-- compared and the hash has no reader.

ALTER TABLE bank_version DROP COLUMN content_hash;
