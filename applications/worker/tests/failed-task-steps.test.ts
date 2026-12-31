import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import {
  type ListingRead,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { listUnverifiedPostings } from "@job-finder/database/unverified-posting-queries";
import {
  claimDueTask,
  queueTask,
  type TaskRow,
} from "@job-finder/database/task-queries";
import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { failFilterPosting } from "../filter-posting-handler.ts";
import { failReadListing } from "../read-listing-handler.ts";
import { type FailureSteps, runTick, type TaskHandlers } from "../tick.ts";
import { addWaitingPosting, listingOf, NOW } from "./listing-state.ts";

const TICK_GAP_MINUTES = 2;
const LOCK_RAN_OUT_MINUTES = 6;
const MAX_ATTEMPTS = 3;
const CRASH = "The page crashed the reader.";
const WORKER_STOPPED = "The worker stopped while it was running this task.";

const STEPS: FailureSteps = {
  read_listing: failReadListing,
  filter_posting: failFilterPosting,
};

const crash = () => Promise.reject(new Error(CRASH));
const HANDLERS: TaskHandlers = {
  poll_mail: () => Promise.resolve(),
  read_listing: crash,
  filter_posting: crash,
};

let database: Database;
let postingId: number;
let clock: Date;

beforeEach(() => {
  database = openTestDatabase();
  postingId = addWaitingPosting(database);
  clock = NOW;
});

afterEach(() => {
  database.close();
  vi.restoreAllMocks();
});

function taskOfKind(kind: string): TaskRow {
  return database
    .prepare("SELECT * FROM task WHERE kind = ? ORDER BY id LIMIT 1")
    .get(kind) as TaskRow;
}

async function tickUntilTried(kind: string, tries: number): Promise<void> {
  while (taskOfKind(kind).attempts < tries) {
    await runTick(database, clock, HANDLERS, STEPS);
    clock = minutesAfter(clock, TICK_GAP_MINUTES);
  }
}

async function tickAfterWorkerDiedThreeTimes(kind: string): Promise<void> {
  let now = NOW;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    claimDueTask(database, now, Object.keys(HANDLERS));
    now = minutesAfter(now, LOCK_RAN_OUT_MINUTES);
  }
  await runTick(database, now, HANDLERS, STEPS);
  expect(taskOfKind(kind).status).toBe("failed");
}

function readListing(overrides: Partial<ListingRead> = {}): void {
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: undefined,
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: undefined,
      industry: undefined,
      postedAt: undefined,
      ...overrides,
    },
    NOW.toISOString(),
  );
  database.prepare("DELETE FROM task WHERE kind = 'read_listing'").run();
}

function verdicts() {
  return database
    .prepare("SELECT rule, outcome, reason FROM filter_verdict ORDER BY id")
    .all();
}

function scoreTaskCount(): number {
  return (
    database
      .prepare(
        "SELECT count(*) AS total FROM task WHERE kind = 'score_posting'",
      )
      .get() as { total: number }
  ).total;
}

function readTaskCount(): number {
  return (
    database
      .prepare(
        "SELECT count(*) AS total FROM task WHERE kind = 'deep_read_posting'",
      )
      .get() as { total: number }
  ).total;
}

function passesBecauseOf(error: string) {
  return ["closed", "salary", "location"].map((rule) => ({
    rule,
    outcome: "pass",
    reason: `The check failed: ${error}`,
  }));
}

function newPostingIds(): number[] {
  return listFeedPostings(database, "new", NOW, { limit: 10 }).postings.map(
    (posting) => posting.id,
  );
}

function unverifiedPostingIds(): number[] {
  return listUnverifiedPostings(database, NOW, 10).map((posting) => posting.id);
}

function addProfile(): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
}

describe("a read_listing task that fails for good", () => {
  test("after the third crash makes the listing missing with the error, and the posting shows in Unverified", async () => {
    await tickUntilTried("read_listing", MAX_ATTEMPTS);

    expect(taskOfKind("read_listing")).toMatchObject({
      status: "failed",
      last_error: CRASH,
    });
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      last_error: CRASH,
    });
    expect(unverifiedPostingIds()).toEqual([postingId]);
    expect(newPostingIds()).toEqual([]);
  });

  test("after one and two crashes leaves the listing waiting", async () => {
    await tickUntilTried("read_listing", 1);
    expect(listingOf(database, postingId).read_status).toBe("waiting");

    await tickUntilTried("read_listing", 2);
    expect(listingOf(database, postingId).read_status).toBe("waiting");
    expect(newPostingIds()).toEqual([]);
    expect(unverifiedPostingIds()).toEqual([]);
  });

  test("when the worker died in the third try makes the listing missing", async () => {
    await tickAfterWorkerDiedThreeTimes("read_listing");

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      last_error: WORKER_STOPPED,
    });
    expect(unverifiedPostingIds()).toEqual([postingId]);
    expect(newPostingIds()).toEqual([]);
  });

  test("leaves a listing that is already read as it is", async () => {
    readListing();
    queueTask(database, "read_listing", { postingId }, NOW, NOW);

    await tickUntilTried("read_listing", MAX_ATTEMPTS);

    expect(listingOf(database, postingId).read_status).toBe("read");
  });
});

describe("a filter_posting task that fails for good", () => {
  beforeEach(() => {
    readListing();
  });

  test("after the third crash gives each rule a pass that says the check failed, queues the read, and the posting shows in New", async () => {
    addProfile();

    await tickUntilTried("filter_posting", MAX_ATTEMPTS);

    expect(verdicts()).toEqual(passesBecauseOf(CRASH));
    expect(readTaskCount()).toBe(1);
    expect(scoreTaskCount()).toBe(0);
    expect(newPostingIds()).toEqual([postingId]);
  });

  test("after one and two crashes stores no verdict", async () => {
    await tickUntilTried("filter_posting", 2);

    expect(verdicts()).toEqual([]);
  });

  test("when the worker died in the third try gives each rule a pass, queues the read, and the posting shows in New", async () => {
    addProfile();

    await tickAfterWorkerDiedThreeTimes("filter_posting");

    expect(verdicts()).toEqual(passesBecauseOf(WORKER_STOPPED));
    expect(readTaskCount()).toBe(1);
    expect(scoreTaskCount()).toBe(0);
    expect(newPostingIds()).toEqual([postingId]);
  });

  test("keeps a filtered verdict, so the posting stays out of New and no score is queued", async () => {
    addProfile();
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule: "closed",
      outcome: "filtered",
      reason: "The listing is closed.",
      createdAt: NOW.toISOString(),
    });

    await tickUntilTried("filter_posting", MAX_ATTEMPTS);

    expect(newPostingIds()).toEqual([]);
    expect(scoreTaskCount()).toBe(0);
  });

  test("cuts the reason to 500 characters", () => {
    failFilterPosting(database, NOW, { postingId }, "x".repeat(800));

    expect(verdicts()).toHaveLength(3);
    expect((verdicts()[0] as { reason: string }).reason).toHaveLength(500);
  });

  test("run twice changes nothing the second time", () => {
    addProfile();
    failFilterPosting(database, NOW, { postingId }, CRASH);
    failFilterPosting(database, NOW, { postingId }, CRASH);

    expect(verdicts()).toHaveLength(3);
    expect(readTaskCount()).toBe(1);
    expect(scoreTaskCount()).toBe(0);
  });
});

describe("a failure step", () => {
  test("is not run after a first or second failed attempt, and gets the payload and error after the third", async () => {
    const step = vi.fn();

    for (const tries of [1, 2, 3]) {
      while (taskOfKind("read_listing").attempts < tries) {
        await runTick(database, clock, HANDLERS, { read_listing: step });
        clock = minutesAfter(clock, TICK_GAP_MINUTES);
      }
      expect(step).toHaveBeenCalledTimes(tries === MAX_ATTEMPTS ? 1 : 0);
    }
    expect(step).toHaveBeenCalledWith(
      database,
      expect.any(Date),
      { postingId },
      CRASH,
    );
  });

  test("that throws leaves the task failed, and the next tick runs the next task", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    database.prepare("DELETE FROM task").run();
    queueTask(database, "read_listing", {}, NOW, NOW);
    const other = vi.fn(() => Promise.resolve());

    await tickUntilTried("read_listing", MAX_ATTEMPTS);
    expect(taskOfKind("read_listing").status).toBe("failed");

    queueTask(database, "other", {}, clock, clock);
    await runTick(database, clock, { ...HANDLERS, other }, STEPS);
    expect(other).toHaveBeenCalledOnce();
  });
});
