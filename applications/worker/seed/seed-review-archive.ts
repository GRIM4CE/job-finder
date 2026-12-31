import type { Database } from "@job-finder/database/database-connection";
import { addOwnerNote } from "@job-finder/database/owner-note-queries";
import { builtResumeIdOf } from "./seed-owner-notes.ts";
import { daysAgo } from "./seed-time.ts";

// Invented. A keyword flagged on two resumes was archived with a note on a
// whole resume, and a third resume's review has flagged it since.
const KEYWORD = "Kubernetes";
const ARCHIVED_DAYS_AGO = 6;
const NOTED_DAYS_AGO = 7;
const ARCHIVED_COMMENTS = [
  [
    "Gladewater Systems",
    "The posting asks for it under its tools, and no bullet does.",
  ],
  ["Orchard Labs", "It is in the first line of the posting and in no bullet."],
] as const;
const SINCE_COMMENT = [
  "Pennyroyal Software",
  "The posting names it twice, and the resume never does.",
] as const;
const ARCHIVED_NOTE = [
  "Orchard Labs",
  "The dates and the job titles do not line up.",
] as const;

// After the review's own comments on the resume's card.
function addKeywordComment(
  database: Database,
  [company, note]: readonly [string, string],
  archiveId: number | null,
): void {
  database
    .prepare(
      `INSERT INTO review_finding
         (resume_id, position, kind, about, keyword, note, archive_id)
       SELECT resume_id, max(position) + 1, 'missing_keyword', 'keyword', ?, ?, ?
         FROM review_finding WHERE resume_id = ? GROUP BY resume_id`,
    )
    .run(KEYWORD, note, archiveId, builtResumeIdOf(database, company));
}

// Written as the rows stand, because "Archive all" would take the whole list.
export function seedReviewArchive(database: Database): void {
  const { id } = database
    .prepare("INSERT INTO review_archive (created_at) VALUES (?) RETURNING id")
    .get(daysAgo(ARCHIVED_DAYS_AGO)) as { id: number };
  for (const comment of ARCHIVED_COMMENTS) {
    addKeywordComment(database, comment, id);
  }
  addKeywordComment(database, SINCE_COMMENT, null);
  const [company, note] = ARCHIVED_NOTE;
  const resumeId = builtResumeIdOf(database, company);
  const whole = {
    resumeId,
    note,
    about: "resume",
    bankBulletId: null,
  } as const;
  addOwnerNote(database, whole, new Date(daysAgo(NOTED_DAYS_AGO)));
  database
    .prepare(
      "UPDATE owner_note SET archive_id = ? WHERE resume_id = ? AND note = ?",
    )
    .run(id, resumeId, note);
}
