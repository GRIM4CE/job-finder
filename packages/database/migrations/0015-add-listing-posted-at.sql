-- When the job was posted, as its own page says: an ISO 8601 UTC timestamp with
-- milliseconds, as in every table. Null when the page does not say, and for a
-- listing read before this migration. A posting's age then counts from
-- posting.first_seen_at.

ALTER TABLE listing ADD COLUMN posted_at TEXT;
