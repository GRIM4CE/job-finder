import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { savePosting } from "../../jobs/save-posting.ts";
import { insertDismissedJob } from "../../jobs/saved-job-queries.ts";
import {
  addPosting,
  rowsOf,
  setStatus,
} from "../../jobs/tests/saved-job-state.ts";
import {
  findBuildingResume,
  isSavedBeforeResumes,
  queueResumeBuild,
  startResume,
} from "../resume-queries.ts";
import {
  addBank,
  addSavedWithText,
  addSaveRead,
  DESCRIPTION,
  NOW,
  setDescription,
  tasksOf,
} from "./resume-state.ts";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function start(savedJobId: number, isBudgetIgnored = false): boolean {
  return startResume(database, { savedJobId, now: NOW, isBudgetIgnored });
}

// A posting with text, saved the way the app saves one.
function saveWithText() {
  const { id } = addPosting(database, "new");
  setDescription(database, id, DESCRIPTION);
  database.exec("DELETE FROM task");
  savePosting(database, id, NOW);
  const [saved] = rowsOf(database, "saved_job") as { id: number }[];
  return { id: saved.id, posting_id: id };
}

describe("startResume", () => {
  test("adds a building row on the newest bank copy and queues the save read", () => {
    addBank(database, "1.0.0");
    const newest = addBank(database, "1.1.0");
    const job = addSavedWithText(database);

    expect(start(job.id)).toBe(true);

    expect(findBuildingResume(database, job.posting_id)).toMatchObject({
      saved_job_id: job.id,
      bank_version_id: newest,
      deep_read_id: null,
      state: "building",
      created_at: NOW.toISOString(),
      finished_at: null,
    });
    expect(tasksOf(database)).toEqual([
      {
        kind: "read_saved_posting",
        payload: JSON.stringify({ postingId: job.posting_id }),
      },
    ]);
  });

  test("queues the build when the save read is done", () => {
    addBank(database);
    const job = addSavedWithText(database);
    const { deepReadId } = addSaveRead(database, job.posting_id);

    start(job.id);

    const resume = findBuildingResume(database, job.posting_id);
    expect(resume?.deep_read_id).toBe(deepReadId);
    expect(tasksOf(database)).toEqual([
      { kind: "sort_by_profile_filters", payload: "{}" },
      {
        kind: "build_resume",
        payload: JSON.stringify({ resumeId: resume?.id }),
      },
    ]);
  });

  test.each(["read_saved_posting", "build_resume"])(
    "puts an ignored budget into what it queues, a %s",
    (kind) => {
      addBank(database);
      const job = addSavedWithText(database);
      if (kind === "build_resume") {
        addSaveRead(database, job.posting_id);
      }

      start(job.id, true);

      const task = tasksOf(database).at(-1);
      expect(task?.kind).toBe(kind);
      expect(JSON.parse(String(task?.payload))).toMatchObject({
        ignoreBudget: true,
      });
    },
  );

  test("queues no second save read while one waits", () => {
    const job = saveWithText();
    addBank(database);

    start(job.id);

    expect(tasksOf(database).map(({ kind }) => kind)).toEqual([
      "read_saved_posting",
      "sort_by_profile_filters",
    ]);
  });

  test("gives a build its read once, and queues it once", () => {
    addBank(database);
    const job = addSavedWithText(database);
    start(job.id);
    database.exec("DELETE FROM task");
    const { deepReadId } = addSaveRead(database, job.posting_id);
    const resume = findBuildingResume(database, job.posting_id);
    const build = { deepReadId, now: NOW, isBudgetIgnored: false };

    queueResumeBuild(database, resume?.id ?? 0, build);
    queueResumeBuild(database, resume?.id ?? 0, build);

    expect(tasksOf(database).map(({ kind }) => kind)).toEqual([
      "sort_by_profile_filters",
      "build_resume",
    ]);
  });

  test.each([
    ["no bank copy has been pulled", () => undefined],
    [
      "the posting has no text",
      (job: { posting_id: number }) => {
        addBank(database);
        setDescription(database, job.posting_id, " ");
      },
    ],
    [
      "the job is dismissed",
      (job: { id: number }) => {
        addBank(database);
        setStatus(database, job.id, "dismissed");
      },
    ],
  ])("adds nothing when %s", (_case, arrange) => {
    const job = addSavedWithText(database);
    arrange(job);

    expect(start(job.id)).toBe(false);

    expect(rowsOf(database, "resume")).toEqual([]);
    expect(tasksOf(database)).toEqual([]);
  });

  test("adds nothing while a build of the job is building", () => {
    addBank(database);
    const job = addSavedWithText(database);
    start(job.id);

    expect(start(job.id)).toBe(false);

    expect(rowsOf(database, "resume")).toHaveLength(1);
    expect(tasksOf(database)).toHaveLength(1);
  });
});

describe("a save", () => {
  test("starts a resume with a bank copy pulled", () => {
    addBank(database);

    const { posting_id: postingId } = saveWithText();

    expect(findBuildingResume(database, postingId)).toBeDefined();
    expect(tasksOf(database).map(({ kind }) => kind)).toEqual([
      "read_saved_posting",
      "sort_by_profile_filters",
    ]);
  });

  test("queues the save read and adds no resume with no bank copy", () => {
    saveWithText();

    expect(rowsOf(database, "resume")).toEqual([]);
    expect(tasksOf(database).map(({ kind }) => kind)).toEqual([
      "read_saved_posting",
      "sort_by_profile_filters",
    ]);
  });

  test("adds nothing at all for a dismissed posting", () => {
    addBank(database);
    const { id } = addPosting(database, "gone");
    insertDismissedJob(database, id, NOW.toISOString());
    database.exec("DELETE FROM task");

    savePosting(database, id, NOW);

    expect(rowsOf(database, "resume")).toEqual([]);
    expect(tasksOf(database)).toEqual([]);
  });
});

describe("isSavedBeforeResumes", () => {
  const isBefore = () => {
    const job = addSavedWithText(database);
    return { job, check: () => isSavedBeforeResumes(database, job) };
  };

  test("is true of a job with no resume, save read or task", () => {
    expect(isBefore().check()).toBe(true);
  });

  test("is false with a resume", () => {
    addBank(database);
    const { job, check } = isBefore();
    start(job.id);

    expect(check()).toBe(false);
  });

  test("is false with a save read", () => {
    const { job, check } = isBefore();
    addSaveRead(database, job.posting_id);

    expect(check()).toBe(false);
  });

  test.each(["queued", "running", "done"])(
    "answers for a %s read_saved_posting task",
    (status) => {
      const job = saveWithText();
      database.prepare("UPDATE task SET status = ?").run(status);

      expect(isSavedBeforeResumes(database, job)).toBe(status === "done");
    },
  );

  test("is false when the listing was read after the job was saved", () => {
    const { job, check } = isBefore();
    database
      .prepare("UPDATE listing SET read_at = ? WHERE posting_id = ?")
      .run(NOW.toISOString(), job.posting_id);

    expect(check()).toBe(false);
  });
});
