import { type ChildProcess, spawn } from "node:child_process";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  createWorkerFolder,
  doneFilterTasks,
  queueFilterTasks,
  removeWorkerFolder,
  WORKER,
  type WorkerFolder,
  workerEnvironment,
} from "./worker-process.ts";

const FILTER_TASK_COUNT = 4;
const FINISH_WITHIN_MILLISECONDS = 20_000;
const POLL_MILLISECONDS = 100;
const TEST_TIMEOUT_MILLISECONDS = 40_000;

let worker: WorkerFolder;
let child: ChildProcess | undefined;

beforeEach(() => {
  worker = createWorkerFolder();
});

// A test that fails must still end the worker it started.
afterEach(() => {
  if (child !== undefined && child.exitCode === null) {
    child.kill("SIGKILL");
  }
  child = undefined;
  removeWorkerFolder(worker);
});

async function waitForAllFilterTasks(): Promise<number> {
  const deadline = Date.now() + FINISH_WITHIN_MILLISECONDS;
  while (doneFilterTasks(worker) < FILTER_TASK_COUNT && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
  }
  return doneFilterTasks(worker);
}

function exitStatusOf(process: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => {
    process.once("exit", (code) => {
      resolve(code);
    });
  });
}

test(
  "the real worker in run mode finishes four due filter tasks within 20 seconds, and SIGTERM then ends it with status 0",
  async () => {
    queueFilterTasks(worker, FILTER_TASK_COUNT);
    child = spawn(process.execPath, [WORKER, "run"], {
      env: workerEnvironment(worker),
      stdio: "ignore",
    });
    const exit = exitStatusOf(child);

    const done = await waitForAllFilterTasks();
    child.kill("SIGTERM");

    expect(done).toBe(FILTER_TASK_COUNT);
    expect(await exit).toBe(0);
  },
  TEST_TIMEOUT_MILLISECONDS,
);
