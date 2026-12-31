-- One saved version of the owner's profile (record 0011). Versions are only
-- added: no query updates or deletes a row, so a score or a filter verdict can
-- name the version it read. minimum_salary_cents is a yearly amount in US
-- dollars. Times are ISO 8601 UTC timestamps with milliseconds, as in every
-- table.

CREATE TABLE profile_version (
  id INTEGER PRIMARY KEY,
  body TEXT NOT NULL,
  minimum_salary_cents INTEGER,
  home_city TEXT,
  home_country TEXT,
  created_at TEXT NOT NULL
);
