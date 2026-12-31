-- A saved job's resume (records 0136 and 0137). bank_bullet holds one wording
-- of one bullet. A resume row is added when a build is asked for and finished
-- once, and resume_bullet and resume_ask hold what a built one picked.

CREATE TABLE bank_bullet (
  id INTEGER PRIMARY KEY,
  bullet_key TEXT NOT NULL,
  text TEXT NOT NULL,
  first_bank_version_id INTEGER NOT NULL REFERENCES bank_version (id),
  created_at TEXT NOT NULL,
  UNIQUE (bullet_key, text)
);

CREATE TABLE resume (
  id INTEGER PRIMARY KEY,
  saved_job_id INTEGER NOT NULL REFERENCES saved_job (id),
  deep_read_id INTEGER REFERENCES deep_read (id),
  bank_version_id INTEGER NOT NULL REFERENCES bank_version (id),
  state TEXT NOT NULL CHECK (state IN ('building', 'built', 'over_budget', 'failed')),
  last_error TEXT,
  content TEXT,
  grade TEXT CHECK (grade IN ('A', 'B', 'C', 'D')),
  created_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE INDEX resume_saved_job_id ON resume (saved_job_id);

CREATE UNIQUE INDEX resume_building_saved_job ON resume (saved_job_id)
  WHERE state = 'building';

CREATE TABLE resume_bullet (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  bank_bullet_id INTEGER NOT NULL REFERENCES bank_bullet (id),
  placement TEXT NOT NULL CHECK (placement IN ('page', 'missed')),
  entry_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  tweaks TEXT NOT NULL,
  ask_id INTEGER REFERENCES ask (id),
  match TEXT CHECK (match IN ('full', 'soft', 'touches')),
  reason TEXT
);

CREATE INDEX resume_bullet_resume_id ON resume_bullet (resume_id);

CREATE TABLE resume_ask (
  id INTEGER PRIMARY KEY,
  resume_id INTEGER NOT NULL REFERENCES resume (id),
  ask_id INTEGER NOT NULL REFERENCES ask (id),
  coverage TEXT NOT NULL CHECK (coverage IN ('proven', 'soft', 'skills_only', 'none')),
  UNIQUE (resume_id, ask_id)
);
