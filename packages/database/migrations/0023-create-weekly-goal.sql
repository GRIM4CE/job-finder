-- The owner's weekly application goal for Analytics (record 0103), the same on
-- every device. id is always 1, so the table holds one row at most; no row
-- means 10. The goal has no history.

CREATE TABLE weekly_goal (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  goal INTEGER NOT NULL CHECK (goal BETWEEN 1 AND 99)
);
