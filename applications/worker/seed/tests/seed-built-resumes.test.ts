import type { Database } from "@job-finder/database/database-connection";
import {
  findResumeLayout,
  type SectionLayout,
} from "@job-finder/database/resume-layout-queries";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import { findTopGaps } from "@job-finder/database/top-gap-queries";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtResumeIdOf } from "../seed-owner-notes.ts";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
  type SeededDatabase,
} from "./seeded-database.ts";

let database: Database;
let close: () => void;
let rowsOf: SeededDatabase["rowsOf"];

// The lines of a summary section's one paragraph.
function linesOfSummary(section: SectionLayout | undefined) {
  return section?.kind === "paragraphs" ? section.paragraphs[0] : undefined;
}

beforeAll(async () => {
  ({ database, close, rowsOf } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

describe("the seeded database", () => {
  it("has a resume in every state over ten jobs, one built and then failed", () => {
    expect(
      rowsOf(
        `SELECT posting.company, resume.state FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          ORDER BY posting.company, resume.id`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      { company: "Fairhaven Games", state: "built" },
      { company: "Gladewater Systems", state: "built" },
      { company: "Ivywood Labs", state: "building" },
      { company: "Jasper Quay", state: "failed" },
      { company: "Linden Row Software", state: "over_budget" },
      { company: "Orchard Labs", state: "built" },
      { company: "Orchard Labs", state: "failed" },
      { company: "Pennyroyal Software", state: "built" },
      { company: "Quillon Tools", state: "built" },
      { company: "Stonebridge Data", state: "built" },
      { company: "Tidewell Energy", state: "built" },
    ]);
  });

  it("has a resume with gaps, one with every ask proven and one with no grade, in Reviewing", () => {
    expect(
      rowsOf(
        `SELECT posting.company, saved_job.status, resume.grade,
                COUNT(resume_ask.id) AS ask_count,
                COUNT(resume_ask.id)
                  FILTER (WHERE resume_ask.coverage <> 'proven') AS gap_count
           FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
           LEFT JOIN resume_ask ON resume_ask.resume_id = resume.id
          WHERE resume.state = 'built'
          GROUP BY resume.id
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toMatchObject([
      { company: "Fairhaven Games", status: "applied" },
      { company: "Gladewater Systems", status: "reviewing" },
      {
        company: "Orchard Labs",
        status: "reviewing",
        grade: "A",
        gap_count: 0,
      },
      { company: "Pennyroyal Software", status: "reviewing", grade: null },
      { company: "Quillon Tools", status: "interviewing" },
      { company: "Stonebridge Data", status: "offer" },
      { company: "Tidewell Energy", status: "interviewing" },
    ]);
  });

  it("has a resume that was filled and one with nothing to add", () => {
    // The two bullets of the bank that only the fill adds.
    const addedTo = (company: string) =>
      rowsOf(
        `SELECT DISTINCT bank_bullet.bullet_key FROM resume_bullet
           JOIN bank_bullet ON bank_bullet.id = resume_bullet.bank_bullet_id
           JOIN resume ON resume.id = resume_bullet.resume_id
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          WHERE posting.company = '${company}'
            AND resume_bullet.placement = 'page'
            AND bank_bullet.bullet_key IN
              ('lumen-weight-budget', 'lumen-late-art')
          ORDER BY bank_bullet.bullet_key`,
      ).map((row) => row.bullet_key);

    expect(addedTo("Gladewater Systems")).toEqual([
      "lumen-late-art",
      "lumen-weight-budget",
    ]);
    expect(addedTo("Orchard Labs")).toEqual([]);
  });

  it("has a resume that takes the posting's spelling of a technology", () => {
    expect(
      rowsOf(
        `SELECT DISTINCT json_extract(tweak.value, '$.before') AS "before",
                json_extract(tweak.value, '$.after') AS "after"
           FROM resume_bullet
           JOIN resume ON resume.id = resume_bullet.resume_id
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id,
                json_each(resume_bullet.tweaks) AS tweak
          WHERE posting.company = 'Orchard Labs' AND resume.state = 'built'
            AND resume_bullet.placement = 'page'
            AND json_extract(tweak.value, '$.kind') = 'swap'`,
      ).map((row) => ({ ...row })),
    ).toEqual([{ before: "React", after: "React.js" }]);
  });

  it("has the built resume's bullets graded with every match", () => {
    expect(
      rowsOf(
        `SELECT DISTINCT bullet_grade.match FROM bullet_grade
           JOIN resume_ask ON resume_ask.ask_id = bullet_grade.ask_id
           JOIN resume ON resume.id = resume_ask.resume_id
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          WHERE posting.company = 'Gladewater Systems'
          ORDER BY bullet_grade.match`,
      ).map(({ match }) => match),
    ).toEqual(["full", "none", "soft", "touches"]);
  });

  it("has PDFs on its built resumes, but for one built before the app made them", () => {
    expect(
      rowsOf(
        `SELECT posting.company, resume.page_count IS NOT NULL AS has_pages,
                COALESCE(substr(resume.pdf, 1, 4) = CAST('%PDF' AS BLOB), 0)
                  AS has_pdf
           FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          WHERE resume.state = 'built'
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      { company: "Fairhaven Games", has_pages: 1, has_pdf: 1 },
      { company: "Gladewater Systems", has_pages: 1, has_pdf: 1 },
      { company: "Orchard Labs", has_pages: 1, has_pdf: 1 },
      { company: "Pennyroyal Software", has_pages: 0, has_pdf: 0 },
      { company: "Quillon Tools", has_pages: 1, has_pdf: 1 },
      { company: "Stonebridge Data", has_pages: 1, has_pdf: 1 },
      { company: "Tidewell Energy", has_pages: 1, has_pdf: 1 },
    ]);
  });

  it("opens its resumes with a first sentence and fit phrases, and one with neither", () => {
    const tops = rowsOf(
      `SELECT posting.company,
              json_extract(resume.content, '$.summary.top.sentence.text')
                AS sentence,
              (SELECT json_group_array(json_extract(value, '$.id'))
                 FROM json_each(resume.content, '$.summary.top.fits')) AS fits,
              json_extract(resume.content, '$.summary.text') = '' AS is_empty
         FROM resume
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE resume.state = 'built'
        ORDER BY posting.company`,
    ).map(({ company, sentence, fits, is_empty }) => [
      company,
      typeof sentence === "string" ? sentence.split("lately in ")[1] : null,
      (JSON.parse(String(fits)) as string[]).join(" "),
      is_empty,
    ]);
    const three = "fit-design-systems fit-mentoring fit-performance";
    const both = "React and TypeScript.";

    expect(tops).toEqual([
      ["Fairhaven Games", both, three, 0],
      ["Gladewater Systems", both, three, 0],
      ["Orchard Labs", "React.js.", "fit-design-systems fit-mentoring", 0],
      ["Pennyroyal Software", null, "", 1],
      ["Quillon Tools", both, "fit-design-systems", 0],
      ["Stonebridge Data", both, "fit-design-systems", 0],
      ["Tidewell Energy", both, three, 0],
    ]);
  });

  it("puts two result lines under each of its summaries", () => {
    const results = rowsOf(
      `SELECT posting.company,
              (SELECT json_group_array(json_extract(value, '$.id'))
                 FROM json_each(resume.content, '$.summary.top.results')) AS ids
         FROM resume
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE resume.state = 'built'
        ORDER BY posting.company`,
    ).map(({ company, ids }) => [company, JSON.parse(String(ids)) as string[]]);
    const songPage = ["proof-song-page", "proof-agent-portal"];
    const designSystem = ["proof-design-system", "proof-agent-portal"];

    expect(results).toEqual([
      ["Fairhaven Games", songPage],
      ["Gladewater Systems", songPage],
      ["Orchard Labs", songPage],
      ["Pennyroyal Software", songPage],
      ["Quillon Tools", designSystem],
      ["Stonebridge Data", designSystem],
      ["Tidewell Energy", songPage],
    ]);
  });

  it("ends a result line with a period that its entry lacks", () => {
    const [row] = rowsOf(
      `SELECT json_extract(resume.content, '$.summary.top.results[0].text')
                AS text
         FROM resume
         JOIN saved_job ON saved_job.id = resume.saved_job_id
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE resume.state = 'built' AND posting.company = 'Gladewater Systems'`,
    );

    expect(row?.text).toBe(
      "Doubled conversion on the song page and raised its performance by cutting page weight 40%.",
    );
  });

  it("has the title and the posting's keywords bold at the top of its resumes", () => {
    // The bold words of each piece with any, in the order they are read.
    const boldIn = (company: string) => {
      const [row] = rowsOf(
        `SELECT resume.content FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          WHERE resume.state = 'built' AND posting.company = '${company}'`,
      );
      const { summary } = JSON.parse(String(row?.content)) as ResumeContent;
      const { sentence, fits = [], results = [] } = summary?.top ?? {};
      return [...(sentence ? [sentence] : []), ...fits, ...results].flatMap(
        ({ text, bold = [] }) =>
          bold.map(({ start, end }) => text.slice(start, end)),
      );
    };
    const title = "Senior Frontend Engineer";

    expect(boldIn("Gladewater Systems")).toEqual([
      title,
      "React",
      "TypeScript",
      "components",
      "mentors",
      "page weight",
      "performance",
    ]);
    expect(boldIn("Quillon Tools")).toEqual([
      title,
      "React",
      "TypeScript",
      "components",
      "design system",
    ]);
  });

  it("has one resume whose summary, role, description and two bullets the PDF broke or shrank", () => {
    const resumeId = builtResumeIdOf(database, "Gladewater Systems");
    const [summary, experience] =
      findResumeLayout(database, resumeId)?.sections ?? [];
    const [job] = experience?.kind === "entries" ? experience.entries : [];

    expect(job?.role).toBeLessThan(1);
    expect(
      [linesOfSummary(summary), job?.description].map(
        (lines = []) => lines.length >= 2,
      ),
    ).toEqual([true, true]);
    expect(job?.bullets.filter((lines) => lines.length >= 2)).toHaveLength(2);
  });

  it("keeps with each layout which must-haves its top third holds", () => {
    const topThirdOf = (company: string) =>
      findResumeLayout(database, builtResumeIdOf(database, company))?.topThird;
    const countsOf = (company: string) => {
      const topThird = topThirdOf(company);
      return [topThird?.held.length, topThird?.lower.length];
    };
    const nameOf = (askId: number) =>
      rowsOf(`SELECT name FROM ask WHERE id = ${String(askId)}`)[0]?.name;

    expect(countsOf("Orchard Labs")).toEqual([3, 0]);
    expect(countsOf("Tidewell Energy")).toEqual([5, 0]);
    expect(topThirdOf("Quillon Tools")?.lower.map(nameOf)).toEqual(["testing"]);
    expect(topThirdOf("Gladewater Systems")).toBeDefined();
    expect(topThirdOf("Fairhaven Games")).toBeDefined();
    expect(topThirdOf("Stonebridge Data")).toBeUndefined();
  });

  it("keeps with each resume what its top lacks", () => {
    const gapsOf = (company: string) =>
      findTopGaps(database, builtResumeIdOf(database, company)).map((gap) =>
        [gap.kind, gap.name, gap.bullet_key].filter(Boolean).join(" "),
      );
    const unproven = [
      "no_bullet frontend development",
      "no_bullet TypeScript",
      "no_bullet accessibility",
    ];
    const noLineForTesting = [
      ...unproven,
      "no_fit_phrase testing",
      "no_result_line testing lumen-release-suite",
      "no_bullet problem solving",
    ];
    const unprovenAlone = [
      ...unproven,
      "no_bullet communication",
      "no_bullet problem solving",
    ];

    expect(gapsOf("Quillon Tools")).toEqual(noLineForTesting);
    expect(gapsOf("Stonebridge Data")).toEqual(noLineForTesting);
    expect(gapsOf("Tidewell Energy")).toEqual(unprovenAlone);
    expect(gapsOf("Gladewater Systems")).toEqual(unprovenAlone);
    expect(gapsOf("Fairhaven Games")).toEqual(unprovenAlone);
    expect(gapsOf("Orchard Labs")).toEqual([]);
    expect(gapsOf("Pennyroyal Software")).toEqual([]);
  });

  it("keeps no lines for one resume with a PDF, and none for the one with no PDF", () => {
    expect(
      rowsOf(
        `SELECT posting.company, resume.pdf IS NOT NULL AS has_pdf
           FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
           LEFT JOIN resume_layout ON resume_layout.resume_id = resume.id
          WHERE resume.state = 'built' AND resume_layout.resume_id IS NULL
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      { company: "Pennyroyal Software", has_pdf: 0 },
      { company: "Stonebridge Data", has_pdf: 1 },
    ]);
  });

  it("has a resume with comments, one whose review has none, one failed and one skipped", () => {
    expect(
      rowsOf(
        `SELECT posting.company, resume.review_state,
                COUNT(review_finding.id) AS comment_count
           FROM resume
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
           LEFT JOIN review_finding ON review_finding.resume_id = resume.id
          WHERE resume.review_state IS NOT NULL
          GROUP BY resume.id
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toEqual(
      [
        ["Fairhaven Games", "done", 2],
        ["Gladewater Systems", "done", 3],
        ["Orchard Labs", "done", 3],
        ["Pennyroyal Software", "done", 3],
        ["Quillon Tools", "done", 0],
        ["Stonebridge Data", "failed", 0],
        ["Tidewell Energy", "over_budget", 0],
      ].map(([company, state, count]) => ({
        company,
        review_state: state,
        comment_count: count,
      })),
    );
  });

  it("has five notes on one built resume and three on another", () => {
    expect(
      rowsOf(
        `SELECT posting.company, resume.state, COUNT(*) AS note_count
           FROM owner_note
           JOIN resume ON resume.id = owner_note.resume_id
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id
          GROUP BY resume.id
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      { company: "Gladewater Systems", state: "built", note_count: 5 },
      { company: "Orchard Labs", state: "built", note_count: 3 },
    ]);
  });

  it("has a job applied to with its sent resume, built on an older copy of the bank", () => {
    expect(
      rowsOf(
        `SELECT posting.company, saved_job.status, status_event.to_status,
                bank_version.file_version, sent_resume.phone
           FROM sent_resume
           JOIN status_event ON status_event.id = sent_resume.status_event_id
           JOIN resume ON resume.id = sent_resume.resume_id
           JOIN bank_version ON bank_version.id = resume.bank_version_id
           JOIN saved_job ON saved_job.id = resume.saved_job_id
           JOIN posting ON posting.id = saved_job.posting_id`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      {
        company: "Fairhaven Games",
        status: "applied",
        to_status: "applied",
        file_version: "1.0.0",
        phone: "(555) 010-0142",
      },
    ]);
  });
});
