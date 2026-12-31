import type { Database } from "@job-finder/database/database-connection";
import {
  listClearedSkills,
  listUnprovenAsks,
} from "@job-finder/database/growth-queries";
import {
  listCountedPostings,
  listPostingAsks,
} from "@job-finder/database/posting-ask-queries";
import { countFeedPostings } from "@job-finder/database/posting-queries";
import { findPostingReader } from "@job-finder/database/posting-reader-queries";
import { readReadingQuality } from "@job-finder/database/reading-quality-queries";
import { isSavedBeforeResumes } from "@job-finder/database/resume-queries";
import {
  findResumeLayout,
  type SectionLayout,
} from "@job-finder/database/resume-layout-queries";
import {
  END_STATUSES,
  IN_PROGRESS_STATUSES,
} from "@job-finder/database/saved-job-statuses";
import { listSuggestedSkillNames } from "@job-finder/database/suggested-skill-name-queries";
import { countUnverifiedPostings } from "@job-finder/database/unverified-posting-queries";
import { askedSkillsOf } from "@job-finder/posting-reading/asked-skills";
import { POSTING_READER_MODELS } from "@job-finder/posting-reading/read-posting";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { builtResumeIdOf } from "../seed-owner-notes.ts";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

// A passkey would close /setup, where a screen check enrolls one, and a
// session needs a passkey.
const UNSEEDED_TABLES = ["schema_migration", "passkey", "session"];

let database: Database;
let close: () => void;

function rowsOf(sql: string): Record<string, unknown>[] {
  return database.prepare(sql).all();
}

// The lines of a summary section's one paragraph.
function linesOfSummary(section: SectionLayout | undefined) {
  return section?.kind === "paragraphs" ? section.paragraphs[0] : undefined;
}

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

describe("the seeded database", () => {
  it("has a row in every table", () => {
    const tables = rowsOf(
      `SELECT name FROM sqlite_schema
        WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
        ORDER BY name`,
    )
      .map((row) => String(row.name))
      .filter((table) => !UNSEEDED_TABLES.includes(table));
    const emptyTables = tables.filter(
      (table) => rowsOf(`SELECT 1 FROM "${table}" LIMIT 1`).length === 0,
    );
    expect(
      emptyTables,
      `These tables are empty: ${emptyTables.join(", ")}. Add seed data for them in applications/worker/seed/.`,
    ).toEqual([]);
  });

  it("holds two copies of the resume bank", () => {
    expect(
      rowsOf("SELECT file_version FROM bank_version ORDER BY id").map(
        (row) => row.file_version,
      ),
    ).toEqual(["1.0.0", "1.1.0"]);
  });

  it("checks the mailed jobs' locations against the home in the bank", () => {
    expect(
      rowsOf(
        `SELECT 1 FROM filter_verdict
          WHERE rule = 'location' AND reason = 'No home in the resume bank.'`,
      ),
    ).toEqual([]);
    // The seed's own postings have invented verdicts; the mailed ones do not.
    expect(
      rowsOf(
        `SELECT 1 FROM filter_verdict
           JOIN posting ON posting.id = filter_verdict.posting_id
          WHERE filter_verdict.rule = 'location'
            AND posting.url NOT LIKE 'https://jobs.example.com/%'`,
      ),
    ).not.toEqual([]);
  });

  it("has a check with a kind the read lists no item of, and one with a settled item", () => {
    expect(
      rowsOf("SELECT 1 FROM knockout_check WHERE kinds <> '[]'"),
    ).not.toEqual([]);
    expect(
      rowsOf("SELECT 1 FROM knockout_check WHERE settled <> '[]'"),
    ).not.toEqual([]);
  });

  it("has a saved job in every status", () => {
    const seededStatuses = new Set(
      rowsOf("SELECT DISTINCT status FROM saved_job").map((row) =>
        String(row.status),
      ),
    );
    const missing = [
      ...IN_PROGRESS_STATUSES,
      ...END_STATUSES,
      "dismissed",
    ].filter((status) => !seededStatuses.has(status));
    expect(
      missing,
      `No saved job has the status ${missing.join(", ")}. Add seed data for it in applications/worker/seed/.`,
    ).toEqual([]);
  });

  it("has a read in every state, a queued one and a posting with neither", () => {
    expect(
      rowsOf("SELECT DISTINCT state FROM deep_read ORDER BY state").map(
        (row) => row.state,
      ),
    ).toEqual(["done", "failed", "over_budget", "too_short"]);
    const companiesWhere = (condition: string) =>
      rowsOf(
        `SELECT posting.company FROM posting
           JOIN listing ON listing.posting_id = posting.id
          WHERE ${condition}`,
      ).map((row) => row.company);
    const hasRead = `EXISTS (
      SELECT 1 FROM deep_read WHERE deep_read.posting_id = posting.id)`;
    const hasTask = `EXISTS (
      SELECT 1 FROM task WHERE task.kind = 'deep_read_posting'
         AND json_extract(task.payload, '$.postingId') = posting.id)`;
    const hasPassed = `listing.read_status = 'read' AND NOT EXISTS (
      SELECT 1 FROM filter_verdict
       WHERE filter_verdict.posting_id = posting.id
         AND filter_verdict.outcome = 'filtered')`;
    expect(
      companiesWhere(`NOT ${hasRead} AND ${hasTask}
        AND EXISTS (SELECT 1 FROM task WHERE task.status = 'queued'
          AND json_extract(task.payload, '$.postingId') = posting.id)`),
    ).toEqual(["Bellweather Apps"]);
    expect(
      companiesWhere(`${hasPassed} AND NOT ${hasRead} AND NOT ${hasTask}
        AND posting.id NOT IN (SELECT posting_id FROM saved_job)`),
    ).toEqual(["Crestline Media"]);
  });

  it("has an unread job with a later try, one with no more tries, one with no link and a saved one", () => {
    const companiesWhere = (condition: string) =>
      rowsOf(
        `SELECT posting.company FROM posting
           JOIN listing ON listing.posting_id = posting.id
          WHERE listing.read_status <> 'read' AND ${condition}
          ORDER BY posting.id`,
      ).map((row) => row.company);
    expect(
      companiesWhere(`listing.read_status = 'waiting'
        AND listing.last_error IS NOT NULL
        AND EXISTS (SELECT 1 FROM task WHERE task.kind = 'read_listing'
          AND task.status = 'queued' AND task.run_after > '${new Date().toISOString()}'
          AND json_extract(task.payload, '$.postingId') = posting.id)`),
    ).toEqual(["Otterburn Labs"]);
    expect(
      companiesWhere(`listing.read_status = 'missing'
        AND posting.id NOT IN (SELECT posting_id FROM owner_listing)`),
    ).toContain("Thistledown Apps");
    expect(companiesWhere("posting.url IS NULL")).toEqual(["Quarrystone Apps"]);
    expect(
      companiesWhere("posting.id IN (SELECT posting_id FROM saved_job)"),
    ).toEqual(["Sorrelfield Software"]);
  });

  it("has one replaced job, filtered, read and scored from the typed text", () => {
    expect(
      rowsOf(
        `SELECT posting.company, listing.read_status AS listing_status,
                owner_listing.read_status,
                (SELECT state FROM deep_read
                  WHERE deep_read.posting_id = posting.id
                    AND deep_read.text_hash = owner_listing.text_hash) AS state,
                EXISTS (SELECT 1 FROM score
                         WHERE score.posting_id = posting.id) AS is_scored
           FROM owner_listing
           JOIN posting ON posting.id = owner_listing.posting_id
           JOIN listing ON listing.posting_id = posting.id
          WHERE owner_listing.read_status = 'typed'`,
      ),
    ).toEqual([
      {
        company: "Marlowe Systems",
        listing_status: "missing",
        read_status: "typed",
        state: "done",
        is_scored: 1,
      },
    ]);
  });

  it("has a save read with its comparison for two jobs still in Saved", () => {
    expect(
      rowsOf(
        `SELECT posting.company, saved_job.status, deep_read.state,
                EXISTS (SELECT 1 FROM read_comparison
                         WHERE deep_read_id = deep_read.id) AS is_compared
           FROM deep_read
           JOIN posting ON posting.id = deep_read.posting_id
           JOIN saved_job ON saved_job.posting_id = posting.id
          WHERE deep_read.kind = 'save' AND deep_read.state = 'done'
            AND saved_job.status = 'saved'
          ORDER BY posting.company`,
      ).map((row) => ({ ...row })),
    ).toEqual(
      ["Ivywood Labs", "Jasper Quay"].map((company) => ({
        company,
        status: "saved",
        state: "done",
        is_compared: 1,
      })),
    );
  });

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
      { company: "Orchard Labs", status: "reviewing", grade: "A" },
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

  it("has a job saved before the app built resumes", () => {
    const [job] = rowsOf(
      `SELECT saved_job.id, saved_job.posting_id FROM saved_job
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE posting.company = 'Havenridge Software'`,
    ) as { id: number; posting_id: number }[];

    expect(job).toBeDefined();
    expect(isSavedBeforeResumes(database, job)).toBe(true);
  });

  it("gives App quality 20 saved jobs, those saved longest ago, under Haiku picked before their first reads", () => {
    const { reader, savedAt } = findPostingReader(database);
    expect(reader).toBe("haiku");
    expect(
      readReadingQuality(database, {
        model: POSTING_READER_MODELS.haiku,
        since: savedAt,
      }).savedJobCount,
    ).toBe(20);
    expect(
      rowsOf(
        `SELECT 1 FROM (SELECT posting_id FROM saved_job
                         WHERE status <> 'dismissed'
                         ORDER BY saved_at LIMIT 20) AS oldest
          WHERE NOT EXISTS (
            SELECT 1 FROM read_comparison
              JOIN deep_read ON deep_read.id = read_comparison.deep_read_id
             WHERE deep_read.posting_id = oldest.posting_id)`,
      ),
    ).toEqual([]);
  });

  it("has a skill cleared from Growth, asked for by no resume built since", () => {
    const cleared = listClearedSkills(database);
    expect(cleared).toMatchObject([
      { kind: "skill", name: "domain experience" },
    ]);
    const asks = listUnprovenAsks(database).filter(
      ({ name }) => name === "domain experience",
    );

    expect(asks.length).toBeGreaterThan(0);
    expect(
      asks.filter(({ builtAt }) => builtAt > cleared[0].cleared_at),
    ).toEqual([]);
  });

  it("has a skill in each group that under one counted job in ten asks for, for Improve your resume's small tiles", () => {
    const countedCount = listCountedPostings(database).length;
    const skills = askedSkillsOf(
      listPostingAsks(database),
      readTechnologyRules(database).swaps,
    );
    const rare = skills.filter(
      ({ asks }) =>
        new Set(asks.map((ask) => ask.postingId)).size / countedCount < 0.1,
    );

    expect(new Set(rare.map(({ group }) => group))).toEqual(
      new Set(["work", "people", "technology", "background"]),
    );
    expect(rare.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        "Terraform",
        "Data engineering and analytics",
        "Ownership and autonomy",
        "Degree or education",
      ]),
    );
  });

  it("has four suggested skill names, each on asks named other of two postings or more", () => {
    expect(
      listSuggestedSkillNames(database, SKILL_LIST_VERSION).map(
        ({ name, asks }) => [
          name,
          new Set(asks.map((ask) => ask.postingId)).size,
        ],
      ),
    ).toEqual([
      ["design partnership", 5],
      ["release planning", 4],
      ["end-to-end delivery", 3],
      ["peer review", 2],
    ]);
  });

  it("has one job for each state of a link: being read, read for no description and read", () => {
    expect(
      rowsOf(
        `SELECT posting.company, owner_listing.read_status,
                owner_listing.last_error,
                owner_listing.description IS NOT NULL AS has_text,
                (SELECT group_concat(status) FROM task
                  WHERE kind = 'read_owner_listing'
                    AND json_extract(payload, '$.postingId') = posting.id)
                  AS link_task,
                EXISTS (SELECT 1 FROM score
                         WHERE score.posting_id = posting.id) AS is_scored
           FROM owner_listing
           JOIN posting ON posting.id = owner_listing.posting_id
          WHERE owner_listing.url IS NOT NULL
          ORDER BY owner_listing.posting_id`,
      ),
    ).toEqual([
      {
        company: "Fernhollow Studio",
        read_status: "waiting",
        last_error: null,
        has_text: 0,
        link_task: "queued",
        is_scored: 0,
      },
      {
        company: "Saltmarsh Robotics",
        read_status: "missing",
        last_error: "The page had no description.",
        has_text: 0,
        link_task: "done",
        is_scored: 0,
      },
      {
        company: "Kestrel Works",
        read_status: "read",
        last_error: null,
        has_text: 1,
        link_task: "done",
        is_scored: 1,
      },
    ]);
  });

  it("has one posting with too little text to be read", () => {
    expect(
      rowsOf(
        `SELECT posting.company FROM deep_read
           JOIN posting ON posting.id = deep_read.posting_id
          WHERE deep_read.state = 'too_short'`,
      ).map((row) => row.company),
    ).toEqual(["Wrenfield Digital"]);
  });

  it("has descriptions of 700 characters or more that give each label, a knockout of each kind and an instruction of each kind", () => {
    // The seed's own postings, which have its addresses, not the mailed ones.
    const descriptions = rowsOf(
      `SELECT DISTINCT listing.description FROM listing
         JOIN posting ON posting.id = listing.posting_id
        WHERE posting.url LIKE 'https://jobs.example.com/%'
          AND listing.description IS NOT NULL`,
    ).map((row) => String(row.description));
    const readable = descriptions.filter(
      (description) => description.length >= 700,
    );
    // Three texts, and the two contract jobs' own with their last line.
    expect(readable).toHaveLength(5);
    // The two lines of the posting that is too short to be read.
    expect(descriptions).toHaveLength(readable.length + 1);
    expect(
      rowsOf("SELECT DISTINCT label FROM ask ORDER BY label").map(
        (row) => row.label,
      ),
    ).toEqual(["critical", "mentioned", "preferred", "required"]);
    const kindsIn = (column: "instructions" | "knockouts") =>
      rowsOf(
        `SELECT DISTINCT json_extract(item.value, '$.kind') AS kind
           FROM deep_read, json_each(deep_read.${column}) AS item
          ORDER BY kind`,
      ).map((row) => row.kind);
    expect(kindsIn("knockouts")).toEqual(["degree", "other", "years"]);
    expect(kindsIn("instructions")).toEqual(["how_to_apply", "suspicious"]);
  });

  it("shows postings in Matches, Low scores and Unverified, and filters some out", () => {
    const now = new Date();
    expect(countFeedPostings(database, "new", now)).toBeGreaterThan(0);
    expect(countFeedPostings(database, "low", now)).toBeGreaterThan(0);
    expect(countUnverifiedPostings(database, now)).toBeGreaterThan(0);
    expect(
      rowsOf(
        `SELECT DISTINCT rule FROM filter_verdict WHERE outcome = 'filtered'
          ORDER BY rule`,
      ).map((row) => row.rule),
    ).toEqual(["closed", "location", "salary"]);
  });
});
