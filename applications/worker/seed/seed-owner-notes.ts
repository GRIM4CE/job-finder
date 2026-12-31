import type { Database } from "@job-finder/database/database-connection";
import { addOwnerNote } from "@job-finder/database/owner-note-queries";

// Invented, the oldest first, on the built resume of each company.
const NOTES: readonly (readonly [company: string, notes: readonly string[]])[] =
  [
    [
      "Gladewater Systems",
      [
        "Two bullets for four years at Keystone Realty looks light.",
        "Lead the summary with the design system.",
        "Ask a friend whether the video feed bullet belongs here.",
      ],
    ],
    ["Orchard Labs", ["Reads well. Check the dates before sending it."]],
  ];

// Invented, on lines of the same resumes. A note on a bullet is on the one the
// seed's own reviews comment on, which both resumes print.
const LINE_NOTES = [
  {
    company: "Gladewater Systems",
    about: "bullet",
    note: "This job is about internal tools. Lead with what the design system did for them.",
  },
  {
    company: "Gladewater Systems",
    about: "summary",
    note: "Opens with UI work, and this posting wants platform work.",
  },
  {
    company: "Orchard Labs",
    about: "bullet",
    note: "Says little about tools again.",
  },
] as const;

// The bullet that the review of one company's resume comments on.
function reviewedBulletOf(database: Database, company: string): number {
  const finding = database
    .prepare(
      `SELECT bank_bullet_id FROM review_finding
        WHERE resume_id = ? AND about = 'bullet'`,
    )
    .get(builtResumeIdOf(database, company)) as
    { bank_bullet_id: number } | undefined;
  if (finding === undefined) {
    throw new Error(`The seed found no reviewed bullet of ${company}.`);
  }
  return finding.bank_bullet_id;
}

export function builtResumeIdOf(database: Database, company: string): number {
  const resume = database
    .prepare(
      `SELECT resume.id FROM resume
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE posting.company = ? AND resume.state = 'built'`,
    )
    .get(company) as { id: number } | undefined;
  if (resume === undefined) {
    throw new Error(`The seed found no built resume of ${company}.`);
  }
  return resume.id;
}

export function seedOwnerNotes(database: Database): void {
  for (const [company, notes] of NOTES) {
    const resumeId = builtResumeIdOf(database, company);
    for (const note of notes) {
      const whole = { about: "resume", bankBulletId: null } as const;
      addOwnerNote(database, { resumeId, note, ...whole }, new Date());
    }
  }
  const bullet = reviewedBulletOf(database, "Gladewater Systems");
  for (const { company, about, note } of LINE_NOTES) {
    const resumeId = builtResumeIdOf(database, company);
    const bankBulletId = about === "bullet" ? bullet : null;
    addOwnerNote(database, { resumeId, note, about, bankBulletId }, new Date());
  }
}
