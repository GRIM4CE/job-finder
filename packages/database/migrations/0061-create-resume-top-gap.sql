-- What the top of a built resume lacks: a stronger piece it had no room to use,
-- or did not have. Written once with the resume, and never changed.
--
-- ask_id is null for few_result_lines. bank_bullet_id is the bullet that could
-- carry a line, for no_result_line alone.

CREATE TABLE resume_top_gap (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  kind TEXT NOT NULL CHECK (kind IN ('no_fit_phrase', 'no_result_line', 'no_bullet', 'few_result_lines')),
  ask_id INTEGER REFERENCES ask (id),
  bank_bullet_id INTEGER REFERENCES bank_bullet (id)
);

CREATE INDEX resume_top_gap_resume_id ON resume_top_gap (resume_id);
