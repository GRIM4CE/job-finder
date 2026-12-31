import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { openDatabase } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addWaitingPosting, LINKEDIN_ADDRESS } from "./listing-state.ts";
import { RECEIVED_AT } from "./message-state.ts";
import {
  createWorkerFolder,
  doneFilterTasks,
  queueFilterTasks,
  removeWorkerFolder,
  WORKER,
  type WorkerFolder,
  workerEnvironment,
} from "./worker-process.ts";

const FAILURE_STATUS = 1;

let worker: WorkerFolder;

beforeEach(() => {
  worker = createWorkerFolder();
});

afterEach(() => {
  removeWorkerFolder(worker);
});

function runWith(argument: string): {
  status: number | null;
  stdout: string;
  stderr: string;
} {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [WORKER, argument],
    { env: workerEnvironment(worker), encoding: "utf8" },
  );
  return { status, stdout, stderr };
}

function runOnce() {
  return runWith("once");
}

describe("worker once", () => {
  test("exits 0 when the check finds nothing to read", () => {
    expect(runOnce().status).toBe(0);
  });

  test("exits non-zero when the mail check fails, so a script can see it", () => {
    writeFileSync(
      path.join(worker.messagesFolder, "no-date.eml"),
      "From: a@example.test\r\nSubject: Jobs\r\n\r\nHello\r\n",
    );

    const { status, stderr } = runOnce();

    expect(status).toBe(FAILURE_STATUS);
    expect(stderr).toContain("Job Finder worker task failed");
  });
});

describe("worker once, jobs left behind by an update", () => {
  function addPostingWithNoListing(): void {
    const database = openDatabase(worker.databasePath);
    insertPosting(database, {
      canonicalKey: "stuck",
      title: "Platform Engineer",
      company: "Northwind Labs",
      location: undefined,
      url: undefined,
      firstSeenAt: RECEIVED_AT,
      lastSeenAt: RECEIVED_AT,
    });
    database.close();
  }

  test("says how many it queued again", () => {
    addPostingWithNoListing();

    expect(runOnce().stdout).toContain(
      "Job Finder worker queued 1 stuck job again.",
    );
  });

  test("says nothing about them when there are none", () => {
    expect(runOnce().stdout).not.toContain("stuck");
  });
});

describe("worker until-idle", () => {
  const SECOND_LINKEDIN_ADDRESS =
    "https://www.linkedin.com/jobs/view/9000000002/";

  function readStatuses(): string[] {
    const database = openDatabase(worker.databasePath);
    const rows = database
      .prepare("SELECT read_status FROM listing ORDER BY id")
      .all() as { read_status: string }[];
    database.close();
    return rows.map((row) => row.read_status);
  }

  test("does three due tasks in one launch and exits 0", () => {
    queueFilterTasks(worker, 3);

    const { status } = runWith("until-idle");

    expect(doneFilterTasks(worker)).toBe(3);
    expect(status).toBe(0);
  });

  test("reads two postings of one site in one launch, with no gap between", () => {
    const database = openDatabase(worker.databasePath);
    addWaitingPosting(database, LINKEDIN_ADDRESS);
    addWaitingPosting(database, SECOND_LINKEDIN_ADDRESS);
    database.close();

    runWith("until-idle");

    expect(readStatuses()).toEqual(["read", "read"]);
  });

  test("does the task after a failed one, and exits 1", () => {
    writeFileSync(
      path.join(worker.messagesFolder, "no-date.eml"),
      "From: a@example.test\r\nSubject: Jobs\r\n\r\nHello\r\n",
    );
    queueFilterTasks(worker, 1);

    const { status, stderr } = runWith("until-idle");

    expect(doneFilterTasks(worker)).toBe(1);
    expect(status).toBe(FAILURE_STATUS);
    expect(stderr).toContain("Job Finder worker task failed");
  });

  test("with an unknown argument exits 1 and names the three arguments", () => {
    const { status, stderr } = runWith("sometimes");

    expect(status).toBe(FAILURE_STATUS);
    expect(stderr).toContain("run");
    expect(stderr).toContain("once");
    expect(stderr).toContain("until-idle");
  });
});
