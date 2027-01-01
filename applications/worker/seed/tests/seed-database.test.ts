import type { Database } from "@job-finder/database/database-connection";
import {
  OVER_BUDGET_SKIP_MESSAGE,
  siteAnsweredMessage,
} from "@job-finder/database/listing-errors";
import { listScoredCompanyJobs } from "@job-finder/database/company-job-queries";
import {
  listClearedSkills,
  listUnprovenAsks,
} from "@job-finder/database/growth-queries";
import {
  listCountedPostings,
  listPostingAsks,
} from "@job-finder/database/posting-ask-queries";
import { postingCutoff } from "@job-finder/database/posting-limits";
import {
  countFeedPostings,
  listFeedPostings,
} from "@job-finder/database/posting-queries";
import { findPostingReader } from "@job-finder/database/posting-reader-queries";
import { readReadingQuality } from "@job-finder/database/reading-quality-queries";
import { isSavedBeforeResumes } from "@job-finder/database/resume-queries";
import {
  END_STATUSES,
  IN_PROGRESS_STATUSES,
} from "@job-finder/database/saved-job-statuses";
import {
  countJobPageReadsByWeek,
  type WeekTries,
} from "@job-finder/database/job-page-read-counts";
import { listSuggestedSkillNames } from "@job-finder/database/suggested-skill-name-queries";
import {
  countUnverifiedPostings,
  listUnverifiedPostings,
} from "@job-finder/database/unverified-posting-queries";
import { askedSkillsOf } from "@job-finder/posting-reading/asked-skills";
import { POSTING_READER_MODELS } from "@job-finder/posting-reading/read-posting";
import { SKILL_LIST_VERSION } from "@job-finder/posting-reading/skill-list";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import { calendarDay } from "@job-finder/utilities/time-formatting";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TRIED_COMPANY } from "../seed-listing-tries.ts";
import { PICTURED_BOARD_READS, PICTURED_SITES } from "./pictured-tries.ts";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
  type SeededDatabase,
} from "./seeded-database.ts";

// A passkey would close /setup, where a screen check enrolls one, and a
// session needs a passkey.
const UNSEEDED_TABLES = ["schema_migration", "passkey", "session"];
// Leaves out the jobs seeded only to be counted on Job pages.
const NOT_TRIED_JOB = `posting.company NOT LIKE '${TRIED_COMPANY} %'`;

let database: Database;
let close: () => void;
let rowsOf: SeededDatabase["rowsOf"];

beforeAll(async () => {
  ({ database, close, rowsOf } = await openSeededDatabase());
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

  it("has a job from the board scored high, one scored low and one sorted out", () => {
    expect(
      rowsOf(
        `SELECT board_job.company, board_job.state,
                (SELECT worth_applying FROM score
                  WHERE score.posting_id = posting.id
                  ORDER BY score.id DESC LIMIT 1) AS worth_applying
           FROM board_job
           LEFT JOIN posting ON posting.board = board_job.board
            AND posting.company = board_job.company
          WHERE board_job.board = 'himalayas'
          ORDER BY board_job.id`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      { company: "Maple Learning", state: "added", worth_applying: 88 },
      { company: "Cobalt Kitchen", state: "added", worth_applying: 46 },
      { company: "Driftwood Games", state: "left_out", worth_applying: null },
    ]);
  });

  it("has one job in Search read from a company's board, posted over 48 hours ago", () => {
    const jobs = rowsOf(
      `SELECT listing.posting_id, listing.company_board_url, listing.posted_at
         FROM listing
         JOIN posting ON posting.id = listing.posting_id
        WHERE listing.company_board_url IS NOT NULL AND ${NOT_TRIED_JOB}`,
    );
    expect(jobs).toHaveLength(1);
    const [job] = jobs;
    const now = new Date();

    expect(Date.parse(String(job?.posted_at))).toBeLessThan(
      Date.parse(postingCutoff(now)),
    );
    const { postings } = listFeedPostings(database, "new", now, { limit: 100 });
    expect(postings.find(({ id }) => id === job?.posting_id)?.url).toBe(
      job?.company_board_url,
    );
  });

  it("has four weeks of tries for Job pages, this week with the worker's own", () => {
    const counts = countJobPageReadsByWeek(database, new Date(), "UTC");
    const earlierOf = (sites: typeof counts.sites) =>
      sites.map(({ site, weeks }) => ({ site, weeks: weeks.slice(1) }));
    const numbersOf = (weeks: WeekTries | undefined) => [
      ...Object.values(weeks?.firstTry ?? {}),
      ...Object.values(weeks?.secondTry ?? {}),
      weeks?.unreadJobCount,
    ];

    expect(earlierOf(counts.sites)).toEqual(earlierOf(PICTURED_SITES));
    const [boardNow, ...boardBefore] = counts.boardReadCounts;
    const [picturedNow = 0, ...picturedBefore] = PICTURED_BOARD_READS;
    expect(boardBefore).toEqual(picturedBefore);
    expect(boardNow).toBeGreaterThanOrEqual(picturedNow);
    for (const [index, { weeks }] of PICTURED_SITES.entries()) {
      const found = numbersOf(counts.sites[index]?.weeks[0]);
      for (const [at, least] of numbersOf(weeks[0]).entries()) {
        expect(found[at]).toBeGreaterThanOrEqual(Number(least));
      }
    }
  });

  it("shows none of those jobs in Search or in Unverified, and saves none", () => {
    const now = new Date();
    const listed = [
      ...listFeedPostings(database, "new", now, { limit: 1000 }).postings,
      ...listFeedPostings(database, "low", now, { limit: 1000 }).postings,
      ...listUnverifiedPostings(database, now, 1000),
    ];

    expect(
      listed.filter(({ company }) => company.startsWith(TRIED_COMPANY)),
    ).toEqual([]);
    expect(
      rowsOf(
        `SELECT 1 FROM saved_job
           JOIN posting ON posting.id = saved_job.posting_id
          WHERE NOT ${NOT_TRIED_JOB}`,
      ),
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
            AND posting.url NOT LIKE 'https://jobs.example.com/%'
            AND ${NOT_TRIED_JOB}`,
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
        AND posting.id NOT IN (SELECT posting_id FROM saved_job)
        AND ${NOT_TRIED_JOB}`),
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

  it("has a job LinkedIn refused with a try in about an hour, one refused with no more tries and one skipped for the budget", () => {
    const unreadOf = (company: string) =>
      rowsOf(
        `SELECT posting.url, listing.read_status, listing.last_error,
                (SELECT (julianday(task.run_after) - julianday('now')) * 24
                   FROM task
                  WHERE task.kind = 'read_listing'
                    AND task.status IN ('queued', 'running')
                    AND json_extract(task.payload, '$.postingId') = posting.id)
                  AS hours_to_try
           FROM posting
           JOIN listing ON listing.posting_id = posting.id
          WHERE posting.company = '${company}'
            AND listing.read_status <> 'read'`,
      ).map((row) => ({ ...row }));
    const linkedIn: unknown = expect.stringMatching(
      /^https:\/\/www\.linkedin\.com\//,
    );

    const [withTry] = unreadOf("Otterburn Labs");
    expect(withTry).toMatchObject({
      url: linkedIn,
      read_status: "waiting",
      last_error: siteAnsweredMessage(429),
    });
    expect(withTry?.hours_to_try).toBeGreaterThan(0.5);
    expect(withTry?.hours_to_try).toBeLessThanOrEqual(1);
    expect(unreadOf("Thistledown Apps")).toEqual([
      {
        url: linkedIn,
        read_status: "missing",
        last_error: siteAnsweredMessage(429),
        hours_to_try: null,
      },
    ]);
    expect(unreadOf("Cascadia Works")).toMatchObject([
      {
        read_status: "missing",
        last_error: OVER_BUDGET_SKIP_MESSAGE,
        hours_to_try: null,
      },
    ]);
  });

  it("keeps two jobs that fit the one with a later try, and five for another", () => {
    const fitsOf = (company: string) =>
      rowsOf(
        `SELECT board_fit.url, board_fit.title, board_fit.location,
                CAST(round(julianday('now') -
                  julianday(board_fit.first_seen_at)) AS INTEGER) AS days
           FROM board_fit
           JOIN posting ON posting.id = board_fit.posting_id
          WHERE posting.company = '${company}'
          ORDER BY board_fit.id`,
      ).map((row) => ({ ...row }));
    const fit = (id: number, days: number) => ({
      url: `https://boards.greenhouse.io/otterburnlabs/jobs/${String(id)}`,
      title: "Web Engineer",
      location: "Remote, United States",
      days,
    });

    expect(fitsOf("Otterburn Labs")).toEqual([
      fit(4_000_002, 2),
      fit(4_000_003, 9),
    ]);
    const five = fitsOf("Cascadia Works");
    expect(five).toHaveLength(5);
    expect(five.filter((row) => row.location === null)).toHaveLength(1);
    expect(five.filter((row) => row.days === null)).toHaveLength(1);
    expect(rowsOf("SELECT DISTINCT posting_id FROM board_fit")).toHaveLength(2);
  });

  it("has scored jobs at the companies of three jobs in Unverified, and of no other one", () => {
    const now = new Date();
    const daysSince = (time: string) =>
      calendarDay(now, "UTC") - calendarDay(new Date(time), "UTC");
    const unread = listUnverifiedPostings(database, now, 1000).map((job) => ({
      company: job.company,
      isOverBudget: job.last_error === OVER_BUDGET_SKIP_MESSAGE,
      mates: listScoredCompanyJobs(database, job.id),
    }));
    const matesAt = (company: string) =>
      unread.find((job) => job.company === company)?.mates ?? [];

    expect(
      unread
        .filter((job) => job.mates.length > 0)
        .map((job) => job.company)
        .toSorted(),
    ).toEqual(["Cascadia Works", "Otterburn Labs", "Thistledown Apps"]);
    expect(
      matesAt("Otterburn Labs").map((job) => [
        job.title,
        job.worth_applying,
        job.status,
        daysSince(job.status_event_at ?? ""),
      ]),
    ).toEqual([
      ["Senior Frontend Engineer", 88, "saved", 21],
      ["Product Engineer", 64, "dismissed", 60],
    ]);
    expect(
      matesAt("Thistledown Apps").map((job) => [
        job.worth_applying,
        job.status,
        daysSince(job.first_seen_at),
      ]),
    ).toEqual([[72, null, 5]]);
    const six = unread.find((job) => job.isOverBudget)?.mates ?? [];
    expect(
      six.map((job) => [
        job.worth_applying,
        job.status,
        daysSince(job.first_seen_at),
        job.location === null,
      ]),
    ).toEqual([
      [91, null, 1, true],
      [84, null, 2, false],
      [77, null, 3, false],
      [70, null, 4, false],
      [63, null, 5, false],
      [56, null, 6, false],
    ]);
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
    // Four texts, and the two contract jobs' own with their last line.
    expect(readable).toHaveLength(6);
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
