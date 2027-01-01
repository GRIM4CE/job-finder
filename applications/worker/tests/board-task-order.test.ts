import { spawnSync } from "node:child_process";
import { openDatabase } from "@job-finder/database/database-connection";
import { queueTask } from "@job-finder/database/task-queries";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createWorkerFolder,
  queueFilterTasks,
  removeWorkerFolder,
  WORKER,
  type WorkerFolder,
  workerEnvironment,
} from "./worker-process.ts";

// Before the alert's job, so the order comes from the kinds and not the queue.
const TEST_TIMEOUT_MILLISECONDS = 40_000;
const LONG_AGO = new Date("2026-12-01T12:00:00.000Z");

let worker: WorkerFolder;

beforeEach(() => {
  worker = createWorkerFolder();
});

afterEach(() => {
  removeWorkerFolder(worker);
});

function queueBoardTasks(): void {
  const database = openDatabase(worker.databasePath);
  queueTask(database, "sort_board_job", { boardJobId: 1 }, LONG_AGO, LONG_AGO);
  queueTask(database, "check_himalayas", {}, LONG_AGO, LONG_AGO);
  queueTask(database, "check_hacker_news", {}, LONG_AGO, LONG_AGO);
  database.close();
}

// One tick in a process of its own, and the kinds done so far, in that order.
function once(): unknown[] {
  spawnSync(process.execPath, [WORKER, "once"], {
    env: workerEnvironment(worker),
  });
  const database = openDatabase(worker.databasePath);
  const kinds = database
    .prepare(
      "SELECT kind FROM task WHERE status = 'done' ORDER BY finished_at, id",
    )
    .all()
    .map((row) => row.kind);
  database.close();
  return kinds;
}

test(
  "the real worker takes a waiting task of an alert's job before the checks and a sort of a board's job",
  () => {
    queueBoardTasks();
    queueFilterTasks(worker, 1);

    const taken = [once(), once(), once(), once(), once(), once()].at(-1);

    expect(taken).toEqual([
      "poll_mail",
      "filter_posting",
      // Queued by the filter, for the alert's job too.
      "read_listing",
      "check_himalayas",
      "check_hacker_news",
      "sort_board_job",
    ]);
  },
  TEST_TIMEOUT_MILLISECONDS,
);

test(
  "the real worker takes the check of companies' boards after every other task",
  () => {
    const database = openDatabase(worker.databasePath);
    queueTask(database, "check_company_boards", {}, LONG_AGO, LONG_AGO);
    database.close();

    // The mail check, the two other timed tasks and the two other boards'.
    const before = [once(), once(), once(), once(), once()].at(-1);

    expect(before).toContain("suggest_skill_names");
    expect(before).not.toContain("check_company_boards");
    expect(once().at(-1)).toBe("check_company_boards");
  },
  TEST_TIMEOUT_MILLISECONDS,
);

test(
  "the real worker looks on companies' boards before it reads a job's listing",
  () => {
    const database = openDatabase(worker.databasePath);
    // The read is queued first, so the order comes from the kinds.
    queueTask(database, "read_listing", { postingId: 1 }, LONG_AGO, LONG_AGO);
    queueTask(database, "find_on_company_boards", {}, LONG_AGO, LONG_AGO);
    database.close();

    expect([once(), once()].at(-1)).toEqual([
      "poll_mail",
      "find_on_company_boards",
    ]);
    expect(once().at(-1)).toBe("read_listing");
  },
  TEST_TIMEOUT_MILLISECONDS,
);
