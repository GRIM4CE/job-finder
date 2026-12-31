import { minutesAfter } from "@job-finder/utilities/moments";
import { beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import {
  claimDueTask,
  completeTask,
  failTask,
  findLatestFinishedTask,
  queueTask,
  type TaskRow,
} from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import { readChangeMark } from "../change-mark-queries.ts";
import { changeSavedJobStatus } from "../saved-job-queries.ts";
import { LATER, saveNew } from "./saved-job-state.ts";

const KIND = "build_resume";
const NOW = new Date("2026-12-10T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

function addTask(): void {
  queueTask(database, KIND, {}, NOW, NOW);
}

// Takes the due task, as the worker does, the given minutes after NOW. A try
// that failed waits a minute, and a lock lasts five.
function takeTask(minutes: number): TaskRow {
  const task = claimDueTask(database, minutesAfter(NOW, minutes), [KIND]);
  if (task === undefined) {
    throw new Error("No task was due.");
  }
  return task;
}

function marksAround(change: () => void) {
  const before = readChangeMark(database);
  change();
  return { before, after: readChangeMark(database) };
}

describe("readChangeMark", () => {
  test("joins the newest task, the open tasks, the tries of the queued ones and the newest move", () => {
    expect(readChangeMark(database)).toBe("0-0-0-0");
    const saved = saveNew(database, "one");
    database.exec("DELETE FROM task");
    addTask();
    addTask();
    failTask(database, takeTask(0), "Refused.", NOW);
    changeSavedJobStatus(database, {
      savedJobId: saved.id,
      postingId: saved.posting_id,
      status: "applied",
      at: LATER,
      recordedAt: LATER,
    });
    const newestMove = database
      .prepare("SELECT max(id) AS id FROM status_event")
      .get() as { id: number };

    expect(readChangeMark(database)).toBe(`2-2-1-${String(newestMove.id)}`);
  });

  test("gives another mark after a task is added", () => {
    const { before, after } = marksAround(addTask);
    expect(after).not.toBe(before);
  });

  test("gives another mark after a task is done", () => {
    addTask();
    const task = takeTask(0);
    const { before, after } = marksAround(() => {
      completeTask(database, task, NOW);
    });
    expect(after).not.toBe(before);
  });

  test("gives another mark after a task is put back for another try", () => {
    addTask();
    const task = takeTask(0);
    const { before, after } = marksAround(() => {
      failTask(database, task, "Refused.", NOW);
    });
    expect(after).not.toBe(before);
  });

  test("gives another mark after a task fails for the last time", () => {
    addTask();
    failTask(database, takeTask(0), "Refused.", NOW);
    failTask(database, takeTask(2), "Refused.", NOW);
    const task = takeTask(4);

    const { before, after } = marksAround(() => {
      failTask(database, task, "Refused.", NOW);
    });

    expect(findLatestFinishedTask(database, KIND)?.status).toBe("failed");
    expect(after).not.toBe(before);
  });

  test("gives another mark after a task whose worker stopped is failed for good", () => {
    addTask();
    takeTask(0);
    takeTask(10);
    takeTask(20);

    const { before, after } = marksAround(() => {
      claimDueTask(database, minutesAfter(NOW, 30), [KIND]);
    });

    expect(findLatestFinishedTask(database, KIND)?.status).toBe("failed");
    expect(after).not.toBe(before);
  });

  test("gives another mark after a status changes", () => {
    const saved = saveNew(database, "one");
    const { before, after } = marksAround(() => {
      changeSavedJobStatus(database, {
        savedJobId: saved.id,
        postingId: saved.posting_id,
        status: "applied",
        at: LATER,
        recordedAt: LATER,
      });
    });
    expect(after).not.toBe(before);
  });

  test("gives the same mark after a task is taken for its first try", () => {
    addTask();
    const { before, after } = marksAround(() => {
      takeTask(0);
    });
    expect(after).toBe(before);
  });

  test("gives the same mark when nothing happened", () => {
    addTask();
    saveNew(database, "one");
    const { before, after } = marksAround(() => {
      claimDueTask(database, NOW, ["another_kind"]);
    });
    expect(after).toBe(before);
  });
});
