CREATE TABLE resume_layout (
  resume_id INTEGER PRIMARY KEY REFERENCES resume (id),
  layout TEXT NOT NULL
);
