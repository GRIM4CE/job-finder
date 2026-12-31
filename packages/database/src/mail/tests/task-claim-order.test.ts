import { minutesAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { claimDueTask, queueTask, type TaskRow } from "../task-queries.ts";

const KINDS = ["poll_mail", "filter_posting", "score_posting", "read_listing"];
const NOW = new Date("2026-12-12T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function minutesFrom(minutes: number): Date {
  return minutesAfter(NOW, minutes);
}

function queue(kind: string, dueMinutes: number, name: string = kind): void {
  queueTask(database, kind, { name }, minutesFrom(dueMinutes), NOW);
}

function readTask(name: string): TaskRow {
  return database
    .prepare("SELECT * FROM task WHERE payload = ?")
    .get(JSON.stringify({ name })) as TaskRow;
}

describe("claimDueTask, the order of kinds", () => {
  test("takes the kinds in the order given, even when the last one is the oldest", () => {
    queue("read_listing", -40);
    queue("score_posting", -30);
    queue("filter_posting", -20);
    queue("poll_mail", -10);

    const claims = KINDS.map(
      (): string | undefined => claimDueTask(database, NOW, KINDS)?.kind,
    );

    expect(claims).toEqual(KINDS);
    expect(claimDueTask(database, NOW, KINDS)).toBeUndefined();
  });

  test("takes two tasks of one kind earliest due first", () => {
    queue("read_listing", -5, "later");
    queue("read_listing", -30, "earlier");

    expect(claimDueTask(database, NOW, KINDS)?.payload).toBe(
      JSON.stringify({ name: "earlier" }),
    );
    expect(claimDueTask(database, NOW, KINDS)?.payload).toBe(
      JSON.stringify({ name: "later" }),
    );
  });

  test("a running task whose lock ran out takes its kind's place", () => {
    queue("read_listing", -30, "stuck");
    claimDueTask(database, minutesFrom(-30), KINDS);
    queue("read_listing", -10, "waiting");
    queue("filter_posting", -1);

    expect(claimDueTask(database, NOW, KINDS)?.kind).toBe("filter_posting");
    expect(claimDueTask(database, NOW, KINDS)?.payload).toBe(
      JSON.stringify({ name: "stuck" }),
    );
  });
});

describe("claimDueTask, a held task", () => {
  test("is passed over and left exactly as it was", () => {
    queue("read_listing", -30, "held");
    queue("read_listing", -10, "free");
    const before = readTask("held");

    const taken = claimDueTask(
      database,
      NOW,
      KINDS,
      undefined,
      (task) => task.id === before.id,
    );

    expect(taken?.payload).toBe(JSON.stringify({ name: "free" }));
    expect(readTask("held")).toEqual(before);
  });

  test("lets a task of a later kind go ahead", () => {
    queue("read_listing", -30, "held");
    queue("score_posting", -1);

    const taken = claimDueTask(
      database,
      NOW,
      KINDS,
      undefined,
      (task) => task.kind === "read_listing",
    );

    expect(taken?.kind).toBe("score_posting");
  });

  test("finds nothing when every due task is held", () => {
    queue("read_listing", -30);

    expect(
      claimDueTask(database, NOW, KINDS, undefined, () => true),
    ).toBeUndefined();
  });
});
