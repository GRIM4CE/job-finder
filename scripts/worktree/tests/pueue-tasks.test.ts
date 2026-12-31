import { describe, expect, it } from "vitest";
import {
  DEV_GROUP,
  describeTask,
  isActive,
  readTasks,
  taskFor,
  withoutCredentials,
} from "../pueue-tasks.ts";

function statusJson(tasks: readonly object[]): string {
  return JSON.stringify({
    tasks: Object.fromEntries(tasks.map((task, index) => [index, task])),
  });
}

const RUNNING = { Running: { start: "now" } };
const FAILED = { Done: { result: { Failed: 1 } } };
const KILLED = { Done: { result: "Killed" } };

describe("withoutCredentials", () => {
  it("drops every variable whose name looks like a secret, in any case", () => {
    expect(
      withoutCredentials({
        PATH: "/bin",
        ANTHROPIC_API_KEY: "x",
        github_token: "x",
        CLIENT_SECRET: "x",
        DB_PASSWORD: "x",
        AWS_CREDENTIALS: "x",
        EMPTY: undefined,
      }),
    ).toStrictEqual({ PATH: "/bin" });
  });
});

describe("readTasks", () => {
  it("reads the state and the result Pueue writes in either shape", () => {
    const tasks = readTasks(
      statusJson([
        { id: 1, path: "/a", group: DEV_GROUP, status: "Queued" },
        { id: 2, path: "/a", group: DEV_GROUP, status: FAILED },
        { id: 3, path: "/a", group: DEV_GROUP, status: KILLED },
      ]),
    );
    expect(tasks.map(describeTask)).toStrictEqual([
      "queued",
      "stopped (failed)",
      "stopped (killed)",
    ]);
  });
});

describe("taskFor", () => {
  const tasks = readTasks(
    statusJson([
      { id: 1, path: "/a", group: DEV_GROUP, status: FAILED },
      { id: 4, path: "/a", group: DEV_GROUP, status: RUNNING },
      { id: 5, path: "/a", group: "default", status: RUNNING },
      { id: 6, path: "/b", group: DEV_GROUP, status: RUNNING },
    ]),
  );

  it("takes the newest dev task that runs in the checkout", () => {
    const task = taskFor(tasks, "/a");
    expect(task?.id).toBe(4);
    expect(task !== undefined && isActive(task)).toBe(true);
  });

  it("finds nothing for a checkout with no dev task", () => {
    expect(describeTask(taskFor(tasks, "/c"))).toBe("stopped");
  });
});
