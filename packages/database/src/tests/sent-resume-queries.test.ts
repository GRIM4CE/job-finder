import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../database-connection.ts";
import {
  changeSavedJobStatus,
  type SavedJobRow,
  type SavedJobStatus,
} from "../jobs/saved-job-queries.ts";
import { APPLIED_TO_STATUSES } from "../jobs/saved-job-statuses.ts";
import { rowsOf, setStatus } from "../jobs/tests/saved-job-state.ts";
import { saveOwnerPhone } from "../profile/owner-contact-queries.ts";
import {
  findBuildingResume,
  findShownResume,
  finishResume,
  startResume,
} from "../resumes/resume-queries.ts";
import {
  A_PDF,
  addBank,
  addSavedWithText,
  addSaveRead,
  NOW,
} from "../resumes/tests/resume-state.ts";
import { openTestDatabase } from "../test-database.ts";

const BUILT_WITH = A_PDF.phone;
const SAVED_SINCE = "(555) 010-0199";
const HAPPENED_AT = "2026-12-11T09:00:00.000Z";
const RECORDED_AT = "2026-12-12T10:00:00.000Z";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
  addBank(database);
});

afterEach(() => {
  database.close();
});

function addJob(): SavedJobRow {
  const job = addSavedWithText(database);
  addSaveRead(database, job.posting_id);
  return job;
}

function startBuild(job: SavedJobRow): number {
  startResume(database, {
    savedJobId: job.id,
    now: NOW,
    isBudgetIgnored: false,
  });
  return findBuildingResume(database, job.posting_id)?.id ?? 0;
}

function build(job: SavedJobRow, phone: string | null = BUILT_WITH): number {
  const resumeId = startBuild(job);
  finishResume(database, resumeId, {
    ...A_PDF,
    phone,
    state: "built",
    content: { jobs: [], projects: [] },
    grade: "A",
    bullets: [],
    asks: [],
    topGaps: [],
  });
  return resumeId;
}

// As a resume built before the app made PDFs.
function removePdf(resumeId: number): void {
  database
    .prepare(
      `UPDATE resume SET page_count = NULL, phone = NULL, pdf = NULL
        WHERE id = ?`,
    )
    .run(resumeId);
}

function move(job: SavedJobRow, status: SavedJobStatus) {
  return changeSavedJobStatus(database, {
    savedJobId: job.id,
    postingId: job.posting_id,
    status,
    at: HAPPENED_AT,
    recordedAt: RECORDED_AT,
  });
}

const sentRows = () =>
  rowsOf(database, "sent_resume").map((row) => ({ ...row }));

const keptPairs = () => sentRows().map((row) => [row.resume_id, row.phone]);

const newestEventId = () =>
  database.prepare("SELECT max(id) AS id FROM status_event").get()?.id;

describe("keepSentResume", () => {
  test("adds a row for the move with the newest built resume and its number", () => {
    const job = addJob();
    build(job);
    const newest = build(job);
    saveOwnerPhone(database, SAVED_SINCE, NOW);

    move(job, "applied");

    expect(sentRows()).toEqual([
      {
        id: 1,
        resume_id: newest,
        status_event_id: newestEventId(),
        phone: BUILT_WITH,
        created_at: RECORDED_AT,
      },
    ]);
  });

  test.each([
    ["the number saved now", "with no PDF", true, SAVED_SINCE, SAVED_SINCE],
    ["no number", "with no PDF and none saved", true, undefined, null],
    ["no number", "whose PDF drew none", false, SAVED_SINCE, null],
  ])(
    "keeps %s for a resume %s",
    (_kept, _resume, isWithoutPdf, saved, phone) => {
      const job = addJob();
      const resumeId = build(job, null);
      if (isWithoutPdf) {
        removePdf(resumeId);
      }
      saveOwnerPhone(database, saved, NOW);

      move(job, "applied");

      expect(keptPairs()).toEqual([[resumeId, phone]]);
    },
  );

  test.each([
    ["no build", () => undefined],
    ["only a build under way", startBuild],
    [
      "only a failed build",
      (job: SavedJobRow) => {
        const state = "failed" as const;
        finishResume(database, startBuild(job), { state, lastError: "No." });
      },
    ],
  ])("adds nothing with %s, and the job moves", (_case, arrange) => {
    const job = addJob();
    arrange(job);

    expect(move(job, "applied")?.status).toBe("applied");
    expect(sentRows()).toEqual([]);
  });

  test("adds a second row with the newer resume after a second Applied from Reviewing", () => {
    const job = addJob();
    const first = build(job);
    move(job, "applied");
    const [firstRow] = sentRows();
    move(job, "reviewing");
    const second = build(job, SAVED_SINCE);

    move(job, "applied");

    expect(sentRows()).toEqual([
      firstRow,
      expect.objectContaining({
        resume_id: second,
        phone: SAVED_SINCE,
        status_event_id: newestEventId(),
      }),
    ]);
    expect(firstRow).toMatchObject({ resume_id: first, phone: BUILT_WITH });
  });

  test("keeps the resume and number of the job's newest row on a move to Applied from Rejected", () => {
    const job = addJob();
    const sent = build(job);
    removePdf(sent);
    saveOwnerPhone(database, BUILT_WITH, NOW);
    move(job, "applied");
    move(job, "rejected");
    build(job, SAVED_SINCE);
    saveOwnerPhone(database, SAVED_SINCE, NOW);

    move(job, "applied");

    expect(keptPairs()).toEqual([
      [sent, BUILT_WITH],
      [sent, BUILT_WITH],
    ]);
  });

  test("keeps the newest built resume on a move to Applied from Rejected with no row", () => {
    const job = addJob();
    build(job);
    const newest = build(job);
    move(job, "rejected");

    move(job, "applied");

    expect(keptPairs()).toEqual([[newest, BUILT_WITH]]);
  });

  test("adds no row on a move to any status but Applied", () => {
    const job = addJob();
    build(job);
    const others: readonly SavedJobStatus[] = [
      "saved",
      "interviewing",
      "offer",
      "accepted",
      "rejected",
      "no_response",
      "withdrawn",
      "dismissed",
      "reviewing",
    ];
    for (const status of others) {
      expect(move(job, status)?.status).toBe(status);
    }
    expect(sentRows()).toEqual([]);

    move(job, "applied");
    move(job, "interviewing");

    expect(sentRows()).toHaveLength(1);
  });
});

describe("findShownResume of a job with a sent resume", () => {
  const APPLIED_TO = [
    "applied",
    "interviewing",
    "offer",
    "accepted",
    "rejected",
    "no_response",
    "withdrawn",
  ] as const;

  // Applied to with one resume, then built again.
  function addSentJob() {
    const job = addJob();
    const sent = build(job);
    move(job, "applied");
    const newer = build(job, SAVED_SINCE);
    return { job, sent, newer };
  }

  test("counts the seven statuses from Applied on as applied to", () => {
    expect(APPLIED_TO_STATUSES).toEqual(APPLIED_TO);
  });

  test.each(APPLIED_TO)("gives the sent resume while it is %s", (status) => {
    const { job, sent, newer } = addSentJob();
    move(job, status);

    const shown = findShownResume(database, job.id);

    expect(shown?.built?.id).toBe(sent);
    expect(shown?.sent).toMatchObject({ resume_id: sent, phone: BUILT_WITH });
    expect(shown?.newest.id).toBe(newer);
  });

  test.each(["saved", "reviewing"] as const)(
    "gives the newest built resume once it is %s",
    (status) => {
      const { job, newer } = addSentJob();
      move(job, status);

      const shown = findShownResume(database, job.id);

      expect(shown?.built?.id).toBe(newer);
      expect(shown?.sent).toBeUndefined();
    },
  );

  test("gives the newest built resume for an applied job with no row", () => {
    const job = addJob();
    build(job);
    // As a job marked Applied before sent resumes were kept.
    setStatus(database, job.id, "applied");
    const newer = build(job);

    const shown = findShownResume(database, job.id);

    expect(shown?.built?.id).toBe(newer);
    expect(shown?.sent).toBeUndefined();
  });
});
