-- The summary of the job in four lists (record 0092), from the same Claude call
-- as the score: a JSON object of four lists of short text, theJob,
-- whatTheyNeed, niceToHave and payAndBenefits. It is null for a score made
-- before this migration, and nothing fills it in later.

ALTER TABLE score ADD COLUMN summary_sections TEXT;
