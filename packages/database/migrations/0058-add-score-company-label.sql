-- A few words on what the company makes, sells or does, from the scoring call.
-- Null when the score has no label.

ALTER TABLE score ADD COLUMN company_label TEXT;
