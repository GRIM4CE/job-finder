import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import type { NewAsk } from "../../jobs/deep-read-queries.ts";
import {
  changeSavedJobStatus,
  type SavedJobRow,
} from "../../jobs/saved-job-queries.ts";
import { setStatus } from "../../jobs/tests/saved-job-state.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import {
  countJobsWithBuiltResume,
  listClearedSkills,
  listUnprovenAsks,
  saveClearedSkill,
} from "../growth-queries.ts";
import {
  type AskCoverage,
  findBuildingResume,
  findShownResume,
  finishResume,
  type NewResumeBullet,
  startResume,
} from "../resume-queries.ts";
import {
  A_PDF,
  addBank,
  addSavedWithText,
  addSaveRead,
  DESCRIPTION,
  NOW,
  REACT_ASK,
} from "./resume-state.ts";

let database: Database;
let bankVersionId: number;

beforeEach(() => {
  database = openTestDatabase();
  bankVersionId = addBank(database);
});

afterEach(() => {
  database.close();
});

const askNamed = (name: string, facts: Partial<NewAsk> = {}): NewAsk => ({
  ...REACT_ASK,
  name,
  quotes: [name],
  ...facts,
});

// A saved job with a save read of these asks.
function addJob(asks: readonly NewAsk[], key = "a") {
  const job = addSavedWithText(database, key);
  const { askIds } = addSaveRead(database, job.posting_id, asks);
  return { job, askIds };
}

function startBuild(job: SavedJobRow): number {
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  return findBuildingResume(database, job.posting_id)?.id ?? 0;
}

function build(
  job: SavedJobRow,
  coverages: readonly (readonly [number, AskCoverage])[],
  bullets: readonly NewResumeBullet[] = [],
  line?: { bankBulletId: number; text: string },
): number {
  const resumeId = startBuild(job);
  finishResume(database, resumeId, {
    ...A_PDF,
    state: "built",
    content: {
      jobs: [
        {
          heading: "Engineer",
          dates: null,
          lines: line === undefined ? [] : [line],
        },
      ],
      projects: [],
    },
    grade: "D",
    bullets,
    asks: coverages.map(([askId, coverage]) => ({ askId, coverage })),
    topGaps: [],
  });
  return resumeId;
}

const listedNames = () => listUnprovenAsks(database).map(({ name }) => name);

const finishedAtOf = (resumeId: number) =>
  database.prepare("SELECT finished_at FROM resume WHERE id = ?").get(resumeId)
    ?.finished_at;

describe("listUnprovenAsks", () => {
  test("gives each ask not proven, with its job, posting and what it asks", () => {
    const { job, askIds } = addJob([
      askNamed("Kubernetes", { label: "critical" }),
      askNamed("mentoring", { kind: "people", label: "preferred" }),
    ]);
    const resumeId = build(job, [
      [askIds[0], "none"],
      [askIds[1], "soft"],
    ]);

    expect(listUnprovenAsks(database)).toEqual([
      {
        askId: askIds[0],
        label: "critical",
        kind: "technology",
        name: "Kubernetes",
        position: 0,
        quotes: '["Kubernetes"]',
        postingId: job.posting_id,
        title: "Title a",
        company: "Northwind Labs",
        resumeId,
        builtAt: finishedAtOf(resumeId),
        bankVersionId,
        content: {
          jobs: [{ heading: "Engineer", dates: null, lines: [] }],
          projects: [],
        },
        description: DESCRIPTION,
        closest: undefined,
      },
      expect.objectContaining({ name: "mentoring", kind: "people" }),
    ]);
  });

  test('leaves out asks that are "other", proven or in skills only', () => {
    const { job, askIds } = addJob([
      askNamed("unlisted words", { kind: "duty", isOther: true }),
      askNamed("Proven"),
      askNamed("Listed"),
      askNamed("Missing"),
      askNamed("Close"),
    ]);
    build(job, [
      [askIds[0], "none"],
      [askIds[1], "proven"],
      [askIds[2], "skills_only"],
      [askIds[3], "none"],
      [askIds[4], "soft"],
    ]);

    expect(listedNames()).toEqual(["Missing", "Close"]);
  });

  test("leaves out an older built resume of the same job", () => {
    const { job, askIds } = addJob([askNamed("Older"), askNamed("Newer")]);
    build(job, [[askIds[0], "none"]]);
    const newer = build(job, [[askIds[1], "none"]]);

    expect(listUnprovenAsks(database)).toMatchObject([
      { name: "Newer", resumeId: newer },
    ]);
  });

  test.each(["failed", "over_budget", "building"] as const)(
    "reads the built resume under a newer one that is %s",
    (state) => {
      const { job, askIds } = addJob([askNamed("Built")]);
      const built = build(job, [[askIds[0], "none"]]);
      const newer = startBuild(job);
      if (state === "failed") {
        finishResume(database, newer, { state, lastError: "No." });
      } else if (state === "over_budget") {
        finishResume(database, newer, { state });
      }

      expect(listUnprovenAsks(database)).toMatchObject([
        { name: "Built", resumeId: built },
      ]);
    },
  );

  test("leaves out a dismissed job, and takes a job of every other status", () => {
    const statuses = [
      "saved",
      "reviewing",
      "applied",
      "interviewing",
      "offer",
      "accepted",
      "rejected",
      "no_response",
      "withdrawn",
      "dismissed",
    ];
    for (const status of statuses) {
      const { job, askIds } = addJob([askNamed(status)], status);
      build(job, [[askIds[0], "none"]]);
      setStatus(database, job.id, status);
    }

    expect(listedNames().toSorted()).toEqual(statuses.slice(0, -1).toSorted());
  });

  test("gives the line on the page that comes close, or else the missed row", () => {
    const { job, askIds } = addJob([
      askNamed("On the page"),
      askNamed("Left off"),
    ]);
    const [onPage, leftOff] = findOrAddBankBullets(database, {
      bankVersionId,
      bullets: [
        { key: "on-page", text: "Ran a queue [in Kafka]." },
        { key: "left-off", text: "Wrote a parser." },
      ],
      now: NOW,
    });
    const row = {
      entryKey: "lumen",
      position: 1,
      tweaks: [],
      reason: null,
    };
    build(
      job,
      [
        [askIds[0], "soft"],
        [askIds[1], "none"],
      ],
      [
        {
          ...row,
          bankBulletId: onPage.id,
          placement: "page",
          askId: askIds[0],
          match: "soft",
        },
        {
          ...row,
          bankBulletId: leftOff.id,
          placement: "missed",
          askId: askIds[1],
          match: "touches",
        },
      ],
      { bankBulletId: onPage.id, text: "Ran a queue." },
    );

    const [near, far] = listUnprovenAsks(database);
    expect(near.closest).toEqual({
      placement: "page",
      words: "Ran a queue.",
    });
    expect(far.closest).toMatchObject({
      placement: "missed",
      row: {
        match: "touches",
        bullet_key: "left-off",
        wording: "Wrote a parser.",
      },
    });
  });
});

describe("the time of each ask's resume", () => {
  test("is the finished_at of the resume the ask comes from", () => {
    const first = addJob([askNamed("Kafka")], "a");
    const second = addJob([askNamed("Vue")], "b");
    const times = [
      "2026-01-05T08:00:00.000Z",
      "2026-02-06T09:00:00.000Z",
    ] as const;
    const resumeIds = [first, second].map(({ job, askIds }) =>
      build(job, [[askIds[0], "none"]]),
    );
    for (const [place, resumeId] of resumeIds.entries()) {
      database
        .prepare("UPDATE resume SET finished_at = ? WHERE id = ?")
        .run(times[place], resumeId);
    }

    expect(
      listUnprovenAsks(database).map(({ name, builtAt }) => [name, builtAt]),
    ).toEqual([
      ["Kafka", times[0]],
      ["Vue", times[1]],
    ]);
  });
});

describe("the cleared skills", () => {
  const FIRST = "2026-12-01T10:00:00.000Z";
  const LATER = "2026-12-02T11:30:00.500Z";
  const kafka = {
    kind: "technology",
    name: "kafka",
    clearedAt: FIRST,
  } as const;

  test("are none before a press", () => {
    expect(listClearedSkills(database)).toEqual([]);
  });

  test("hold a row for each kind and name", () => {
    saveClearedSkill(database, kafka);
    saveClearedSkill(database, { ...kafka, kind: "skill" });

    expect(listClearedSkills(database)).toMatchObject([
      { kind: "technology", name: "kafka", cleared_at: FIRST },
      { kind: "skill", name: "kafka", cleared_at: FIRST },
    ]);
  });

  test("move the time of a skill cleared again, and add no row", () => {
    saveClearedSkill(database, kafka);
    const [first] = listClearedSkills(database);

    saveClearedSkill(database, { ...kafka, clearedAt: LATER });

    expect(listClearedSkills(database)).toEqual([
      { id: first.id, kind: "technology", name: "kafka", cleared_at: LATER },
    ]);
  });

  test("keep one row when the same press is saved twice", () => {
    saveClearedSkill(database, kafka);
    saveClearedSkill(database, kafka);

    expect(listClearedSkills(database)).toMatchObject([{ cleared_at: FIRST }]);
  });
});

describe("listUnprovenAsks of a job that is applied to", () => {
  test("reads the newest built resume, not the older one that was sent", () => {
    const { job, askIds } = addJob([askNamed("Kafka"), askNamed("Vue")]);
    build(job, [[askIds[0], "none"]]);
    changeSavedJobStatus(database, {
      savedJobId: job.id,
      postingId: job.posting_id,
      status: "applied",
      at: NOW.toISOString(),
      recordedAt: NOW.toISOString(),
    });
    const newer = build(job, [[askIds[1], "none"]]);

    expect(findShownResume(database, job.id)?.built?.id).not.toBe(newer);
    expect(listUnprovenAsks(database)).toMatchObject([
      { name: "Vue", resumeId: newer },
    ]);
  });
});

describe("countJobsWithBuiltResume", () => {
  test("is 0 with no build that is done", () => {
    const { job } = addJob([REACT_ASK]);
    finishResume(database, startBuild(job), {
      state: "failed",
      lastError: "No.",
    });

    expect(countJobsWithBuiltResume(database)).toBe(0);
  });

  test("is 1 with one, and 0 once its job is dismissed", () => {
    const { job, askIds } = addJob([REACT_ASK]);
    build(job, [[askIds[0], "proven"]]);
    expect(countJobsWithBuiltResume(database)).toBe(1);
    expect(listUnprovenAsks(database)).toEqual([]);

    setStatus(database, job.id, "dismissed");

    expect(countJobsWithBuiltResume(database)).toBe(0);
  });

  test("counts each job once, and not one dismissed or with no built resume", () => {
    const [twice, once, dismissed] = ["a", "b", "c"].map((key) =>
      addJob([REACT_ASK], key),
    );
    addJob([REACT_ASK], "d");
    for (const { job, askIds } of [twice, twice, once, dismissed]) {
      build(job, [[askIds[0], "none"]]);
    }
    setStatus(database, dismissed.job.id, "dismissed");

    expect(countJobsWithBuiltResume(database)).toBe(2);
  });
});
