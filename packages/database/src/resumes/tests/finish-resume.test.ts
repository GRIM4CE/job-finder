import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  listSavedJobs,
  listStatusEvents,
  type SavedJobRow,
} from "../../jobs/saved-job-queries.ts";
import { rowsOf, setStatus } from "../../jobs/tests/saved-job-state.ts";
import { findOrAddBankBullets } from "../bullet-grade-queries.ts";
import { saveOwnerPhone } from "../../profile/owner-contact-queries.ts";
import { findResumePdf } from "../resume-pdf-queries.ts";
import {
  findBuildingResume,
  findResume,
  findShownResume,
  finishResume,
  RESUME_BUILT_NOTE,
  type ResumeEnd,
  startResume,
} from "../resume-queries.ts";
import { findTopGaps, type NewTopGap } from "../top-gap-queries.ts";
import {
  A_PDF,
  addBank,
  addSavedWithText,
  addSaveRead,
  NOW,
} from "./resume-state.ts";

let database: Database;
let job: SavedJobRow;
let bankVersionId: number;
let askId: number;

beforeEach(() => {
  database = openTestDatabase();
  bankVersionId = addBank(database);
  job = addSavedWithText(database);
  askId = addSaveRead(database, job.posting_id).askId;
});

afterEach(() => {
  database.close();
});

function build(): number {
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  return findBuildingResume(database, job.posting_id)?.id ?? 0;
}

function builtEnd(
  bankBulletId?: number,
  topGaps: readonly NewTopGap[] = [],
): ResumeEnd {
  const [bullet] = findOrAddBankBullets(database, {
    bankVersionId,
    bullets: [{ key: "lumen-feed", text: "Built a feed [in React]." }],
    now: NOW,
  });
  return {
    ...A_PDF,
    state: "built",
    content: {
      jobs: [
        {
          heading: "Engineer, Lumen Audio",
          dates: "2022 to now",
          lines: [{ bankBulletId: bullet.id, text: "Built a feed in React." }],
        },
      ],
      projects: [],
    },
    grade: "B",
    bullets: [
      {
        bankBulletId: bankBulletId ?? bullet.id,
        entryKey: "lumen",
        placement: "page",
        position: 1,
        tweaks: [],
        askId,
        match: "full",
        reason: "Names React.",
      },
    ],
    asks: [{ askId, coverage: "proven" }],
    topGaps,
  };
}

function statusNow(): string {
  return String(
    (rowsOf(database, "saved_job")[0] as { status: string }).status,
  );
}

describe("finishResume", () => {
  test("keeps the build and moves a Saved job to Reviewing with the note", () => {
    const resumeId = build();

    finishResume(database, resumeId, builtEnd(), NOW);

    expect(findShownResume(database, job.id)?.built).toMatchObject({
      id: resumeId,
      state: "built",
      finished_at: NOW.toISOString(),
      content: { jobs: [{ heading: "Engineer, Lumen Audio" }] },
      grade: "B",
      bankVersion: "1.0.0",
      bullets: [
        {
          entry_key: "lumen",
          position: 1,
          match: "full",
          wording: "Built a feed [in React].",
        },
      ],
      asks: [
        {
          ask_id: askId,
          coverage: "proven",
          label: "required",
          name: "React",
          kind: "technology",
          position: 0,
        },
      ],
    });
    expect(statusNow()).toBe("reviewing");
    expect(listStatusEvents(database, job.id)[0]).toMatchObject({
      from_status: "saved",
      to_status: "reviewing",
      at: NOW.toISOString(),
      note: RESUME_BUILT_NOTE,
    });
  });

  test("keeps the PDF, its page count and the phone number it drew", () => {
    const resumeId = build();

    finishResume(database, resumeId, builtEnd(), NOW);
    saveOwnerPhone(database, "(555) 010-0199", NOW);

    expect(findResume(database, resumeId)).toMatchObject({
      page_count: A_PDF.pageCount,
      phone: A_PDF.phone,
    });
    expect(findResumePdf(database, resumeId)).toEqual(A_PDF.pdf);
  });

  test("gives the bytes to no other read of a resume", () => {
    const resumeId = build();

    finishResume(database, resumeId, builtEnd(), NOW);
    const shown = findShownResume(database, job.id);

    expect(findResume(database, resumeId)).not.toHaveProperty("pdf");
    expect(shown?.newest).not.toHaveProperty("pdf");
    expect(shown?.built).not.toHaveProperty("pdf");
  });

  test("has no PDF for a build that did not work, or for no resume", () => {
    const resumeId = build();

    finishResume(database, resumeId, { state: "over_budget" }, NOW);

    expect(findResume(database, resumeId)).toMatchObject({
      page_count: null,
      phone: null,
    });
    expect(findResumePdf(database, resumeId)).toBeUndefined();
    expect(findResumePdf(database, resumeId + 1)).toBeUndefined();
  });

  test.each(["reviewing", "applied", "rejected"])(
    "moves no job that is in %s",
    (status) => {
      const resumeId = build();
      setStatus(database, job.id, status);

      finishResume(database, resumeId, builtEnd(), NOW);

      expect(statusNow()).toBe(status);
      expect(listStatusEvents(database, job.id)).toHaveLength(1);
    },
  );

  test.each(["saved", "applied"])(
    "moves no job in %s that had a resume before",
    (status) => {
      finishResume(database, build(), builtEnd(), NOW);
      setStatus(database, job.id, status);

      finishResume(database, build(), builtEnd(), NOW);

      expect(statusNow()).toBe(status);
      expect(listStatusEvents(database, job.id)).toHaveLength(2);
    },
  );

  test("leaves the older resume, its bullets and its asks as they were", () => {
    const first = build();
    finishResume(database, first, builtEnd(), NOW);
    const rowsOfFirst = () =>
      [
        "SELECT * FROM resume WHERE id = ?",
        "SELECT * FROM resume_bullet WHERE resume_id = ?",
        "SELECT * FROM resume_ask WHERE resume_id = ?",
      ].map((sql) => database.prepare(sql).all(first));
    const before = rowsOfFirst();

    const second = build();
    finishResume(database, second, builtEnd(), NOW);

    expect(before.map((rows) => rows.length)).toEqual([1, 1, 1]);
    expect(rowsOfFirst()).toEqual(before);
    expect(findShownResume(database, job.id)?.built?.id).toBe(second);
  });

  test("saves nothing when a part of it fails", () => {
    const resumeId = build();

    expect(() => {
      finishResume(database, resumeId, builtEnd(999), NOW);
    }).toThrow(/FOREIGN KEY/);

    expect(findShownResume(database, job.id)?.newest.state).toBe("building");
    expect(rowsOf(database, "resume_bullet")).toEqual([]);
    expect(rowsOf(database, "resume_ask")).toEqual([]);
    expect(statusNow()).toBe("saved");
  });

  test("writes the top's missing pieces with the resume", () => {
    const resumeId = build();
    const gap = { kind: "no_bullet", askId, bankBulletId: null } as const;

    finishResume(database, resumeId, builtEnd(undefined, [gap]), NOW);

    expect(findTopGaps(database, resumeId)).toMatchObject([
      { kind: "no_bullet", ask_id: askId, name: "React" },
    ]);
  });

  test("saves nothing when a missing piece cannot be written", () => {
    const resumeId = build();
    const gap = { kind: "no_bullet", askId: 999, bankBulletId: null } as const;

    expect(() => {
      finishResume(database, resumeId, builtEnd(undefined, [gap]), NOW);
    }).toThrow(/FOREIGN KEY/);

    expect(findShownResume(database, job.id)?.newest.state).toBe("building");
    expect(rowsOf(database, "resume_top_gap")).toEqual([]);
    expect(rowsOf(database, "resume_ask")).toEqual([]);
    expect(statusNow()).toBe("saved");
  });

  test.each([
    [{ state: "over_budget" } as const, null],
    [{ state: "failed", lastError: "x".repeat(600) } as const, "x".repeat(500)],
  ])("ends a build that did not work: %o", (end, lastError) => {
    finishResume(database, build(), end, NOW);

    expect(findShownResume(database, job.id)).toEqual({
      newest: expect.objectContaining({
        state: end.state,
        last_error: lastError,
        content: null,
      }) as unknown,
      built: undefined,
    });
    expect(statusNow()).toBe("saved");
  });

  test("does nothing for a row that is not building", () => {
    const resumeId = build();
    finishResume(database, resumeId, { state: "over_budget" }, NOW);

    finishResume(database, resumeId, builtEnd(), NOW);

    expect(findShownResume(database, job.id)?.newest.state).toBe("over_budget");
    expect(rowsOf(database, "resume_bullet")).toEqual([]);
  });
});

describe("findShownResume", () => {
  test("holds each ask's quotes and each bullet's id in the file", () => {
    finishResume(database, build(), builtEnd(), NOW);

    const built = findShownResume(database, job.id)?.built;

    expect(built?.bullets[0]?.bullet_key).toBe("lumen-feed");
    expect(JSON.parse(built?.asks[0]?.quotes ?? "null")).toEqual(
      expect.any(Array),
    );
  });

  test.each([
    ["stored with its text alone", "Builds UI."],
    ["stored as an object", { text: "Builds UI." }],
  ])("reads a summary %s", (_case, summary) => {
    finishResume(database, build(), builtEnd(), NOW);
    database
      .prepare("UPDATE resume SET content = ?")
      .run(JSON.stringify({ summary, jobs: [], projects: [] }));

    const built = findShownResume(database, job.id)?.built;

    expect(built?.content.summary).toEqual({ text: "Builds UI." });
  });

  test("is undefined with no row", () => {
    expect(findShownResume(database, job.id)).toBeUndefined();
  });

  test("keeps the built one beside a newer row", () => {
    const first = build();
    finishResume(database, first, builtEnd(), NOW);
    const second = build();

    const shown = findShownResume(database, job.id);

    expect(shown?.newest.id).toBe(second);
    expect(shown?.built?.id).toBe(first);
  });

  test("reads as it did after a new bank copy is pulled", () => {
    finishResume(database, build(), builtEnd(), NOW);
    const before = findShownResume(database, job.id);

    addBank(database, "2.0.0");

    expect(findShownResume(database, job.id)).toEqual(before);
  });
});

test("a list row holds the newest build's state", () => {
  const stateOf = () =>
    listSavedJobs(database, "saved", { limit: 10 })[0]?.resume_state;
  expect(stateOf()).toBeNull();

  const resumeId = build();
  expect(stateOf()).toBe("building");

  finishResume(database, resumeId, { state: "over_budget" }, NOW);
  expect(stateOf()).toBe("over_budget");

  build();
  expect(stateOf()).toBe("building");
});

function listedResume() {
  const [row] = listSavedJobs(database, "saved", { limit: 10 });
  return row && [row.resume_state, row.resume_error, row.has_built_resume];
}

function fail(resumeId: number, lastError: string): void {
  finishResume(database, resumeId, { state: "failed", lastError }, NOW);
}

test("a list row holds the newest build's reason, and whether any is built", () => {
  fail(build(), "The AI did not answer.");
  expect(listedResume()).toEqual(["failed", "The AI did not answer.", 0]);

  finishResume(database, build(), builtEnd(), NOW);
  fail(build(), "The job has nothing to build from.");
  setStatus(database, job.id, "saved");

  expect(listedResume()).toEqual([
    "failed",
    "The job has nothing to build from.",
    1,
  ]);
});

test("a build started again that fails again leaves two failed rows, the newer one's reason shown", () => {
  fail(build(), "The AI did not answer.");
  fail(build(), "The AI gave an answer that could not be used.");

  expect(rowsOf(database, "resume")).toMatchObject([
    { state: "failed", last_error: "The AI did not answer." },
    {
      state: "failed",
      last_error: "The AI gave an answer that could not be used.",
    },
  ]);
  expect(listedResume()).toEqual([
    "failed",
    "The AI gave an answer that could not be used.",
    0,
  ]);
  expect(findShownResume(database, job.id)?.newest.last_error).toBe(
    "The AI gave an answer that could not be used.",
  );
});

test("a second build with the same wordings adds no bank_bullet row", () => {
  const add = (text: string) =>
    findOrAddBankBullets(database, {
      bankVersionId,
      bullets: [{ key: "lumen-feed", text }],
      now: NOW,
    })[0].id;
  const first = add("Built a feed.");

  expect(add("Built a feed.")).toBe(first);
  expect(rowsOf(database, "bank_bullet")).toHaveLength(1);
  expect(add("Built the feed.")).not.toBe(first);
  expect(rowsOf(database, "bank_bullet")).toHaveLength(2);
});
