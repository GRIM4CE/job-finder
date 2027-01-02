// The fixtures' bullets fit one PDF line each, and other tests share them, so
// the seed lengthens one built resume's own texts.
import type { Database } from "@job-finder/database/database-connection";
import { insertResumeLayout } from "@job-finder/database/resume-layout-queries";
import {
  type BuiltResume,
  findNewestBuiltResume,
  findResume,
  type ResumeContent,
  type ResumeEntry,
} from "@job-finder/database/resume-queries";
import { makeResumePdf } from "@job-finder/resume-pdf/make-resume-pdf";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { sheetOf } from "@job-finder/resume-building/resume-sheet";
import { topThirdOf } from "@job-finder/resume-building/top-third";
import { builtResumeIdOf } from "./seed-owner-notes.ts";

const SUMMARY_WORDS =
  " Cut page weight by 40% and built the design system four product teams start from. Comfortable leading a small team and teaching it to test what it ships.";
const ROLE_WORDS = ", Design Systems and the Listening Experience Team";
const DESCRIPTION_WORDS =
  " I work with design, data and the mobile teams to ship one thing each week.";
const BULLET_WORDS =
  ", with tokens for color and type and a review step that caught 30 accessibility faults before release.";
const LONG_BULLETS = 2;

function longerJob(job: ResumeEntry): ResumeEntry {
  return {
    ...job,
    heading: `${job.heading}${ROLE_WORDS}`,
    description: `${job.description ?? ""}${DESCRIPTION_WORDS}`,
    lines: job.lines.map((line, index) =>
      index < LONG_BULLETS
        ? { ...line, text: `${line.text.replace(/\.$/, "")}${BULLET_WORDS}` }
        : line,
    ),
  };
}

function longerContent(content: ResumeContent): ResumeContent {
  const { summary, jobs } = content;
  const [first, ...rest] = jobs;
  if (summary === undefined || first === undefined) {
    throw new Error("The seed found no summary or no job to lengthen.");
  }
  return {
    ...content,
    summary: { ...summary, text: `${summary.text}${SUMMARY_WORDS}` },
    jobs: [longerJob(first), ...rest],
  };
}

type MadePdf = Extract<
  Awaited<ReturnType<typeof makeResumePdf>>,
  { kind: "made" }
>;

// As a build does, for the new PDF, from the rows and asks the resume keeps.
function topThirdFor(
  database: Database,
  { bullets, asks }: BuiltResume,
  content: ResumeContent,
  { layout, topThirdLines }: MadePdf,
) {
  return topThirdOf({
    content,
    layout,
    topThirdLines,
    picked: bullets.map((row) => ({
      bankBulletId: row.bank_bullet_id,
      placement: row.placement,
      askId: row.ask_id,
      match: row.match,
    })),
    asks: asks.map((ask) => ({ ...ask, id: ask.ask_id })),
    rules: readTechnologyRules(database),
  });
}

// Draws the PDF again, on the same row, so that its review, notes and asks stay.
export async function seedLongLines(
  database: Database,
  company: string,
): Promise<void> {
  const resumeId = builtResumeIdOf(database, company);
  const savedJobId = findResume(database, resumeId)?.saved_job_id ?? 0;
  const built = findNewestBuiltResume(database, savedJobId);
  if (built === undefined) {
    throw new Error(`The seed found no built resume of ${company}.`);
  }
  const content = longerContent(built.content);
  const result = await makeResumePdf({
    sheet: sheetOf(content, built.phone ?? undefined),
    createdAt: built.created_at,
  });
  if (result.kind !== "made") {
    throw new Error(`The seed could not make the PDF of ${company}.`);
  }
  database
    .prepare(
      "UPDATE resume SET content = ?, pdf = ?, page_count = ? WHERE id = ?",
    )
    .run(JSON.stringify(content), result.pdf, result.pageCount, resumeId);
  database
    .prepare("DELETE FROM resume_layout WHERE resume_id = ?")
    .run(resumeId);
  const topThird = topThirdFor(database, built, content, result);
  insertResumeLayout(database, resumeId, { ...result.layout, topThird });
}
