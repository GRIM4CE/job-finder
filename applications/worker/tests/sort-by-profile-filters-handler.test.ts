import type { Database } from "@job-finder/database/database-connection";
import {
  filtersOf,
  listFilterMatches,
  matchesOf,
} from "@job-finder/database/profile-filter-queries";
import { queueProfileFilterTask } from "@job-finder/database/profile-filter-task";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { runTick, type TaskHandlers } from "../tick.ts";
import { NOW } from "./listing-state.ts";
import { drainTasks, drainThroughRetries } from "./replaced-state.ts";
import {
  addCounted,
  addMany,
  addPosting,
  addVersion,
  AT,
  dismiss,
  newestSet,
  PICKS,
  readPosting,
  recordingSorter,
  sortedIds,
  sortTasks,
} from "./profile-filter-state.ts";

let database: Database;
let handlers: TaskHandlers;
// The posting of each call, in order.
let calls: number[];
let failing: Set<number>;

beforeEach(() => {
  database = openTestDatabase();
  ({ calls, failing, handlers } = recordingSorter());
});

afterEach(() => {
  database.close();
});

const tick = () => runTick(database, NOW, handlers);
const setCount = () =>
  database.prepare("SELECT count(*) AS total FROM profile_filter_set").get()
    ?.total;

describe("the set a run stores", () => {
  test("is one for a changed list of roles or industries or another order, and none for a changed salary or technology", async () => {
    addVersion(database, PICKS);
    await drainTasks(database, handlers);
    expect(setCount()).toBe(1);

    addVersion(
      database,
      { ...PICKS, technologiesWanted: ["React"] },
      15_000_000,
    );
    await drainTasks(database, handlers);
    expect(setCount()).toBe(1);

    addVersion(database, {
      ...PICKS,
      rolesWanted: ["Design systems", "Frontend"],
    });
    await drainTasks(database, handlers);
    expect(setCount()).toBe(2);

    addVersion(database, { rolesWanted: ["Design systems", "Frontend"] });
    await drainTasks(database, handlers);
    expect(setCount()).toBe(3);
    expect(filtersOf(newestSet(database))).toEqual([
      { row: "kind", name: "Design systems" },
      { row: "kind", name: "Frontend" },
    ]);
  });

  test.each([
    ["no picks", undefined],
    ["both lists empty", {}],
  ])(
    "is none for a version with %s when there was none, with no call",
    async (_name, picks) => {
      addCounted(database);
      addVersion(database, picks);

      await drainTasks(database, handlers);

      expect(setCount()).toBe(0);
      expect(calls).toEqual([]);
    },
  );

  test.each([
    ["no picks", undefined],
    ["both lists empty", {}],
  ])(
    "is an empty one, ready at once, for a version with %s after one with filters",
    async (_name, picks) => {
      addCounted(database);
      addVersion(database, PICKS);
      await drainTasks(database, handlers);
      calls.length = 0;

      addVersion(database, picks);
      await drainTasks(database, handlers);

      expect(setCount()).toBe(2);
      expect(newestSet(database)).toMatchObject({
        filters: "[]",
        ready_at: AT,
      });
      expect(calls).toEqual([]);
    },
  );

  test("marks the one before ready first, when nothing is left under it", async () => {
    const broken = addCounted(database);
    failing.add(broken);
    addVersion(database, PICKS);
    await drainThroughRetries(database, handlers);
    const first = newestSet(database).id;
    dismiss(database, broken);
    addVersion(database, { rolesWanted: ["Frontend"] });

    await drainTasks(database, handlers);

    expect(newestSet(database).id).not.toBe(first);
    expect(
      database
        .prepare("SELECT ready_at FROM profile_filter_set WHERE id = ?")
        .get(first)?.ready_at,
    ).toBe(AT);
  });
});

describe("a run's sorting", () => {
  test("sorts each counted posting once, the newest first, and nothing that is not counted", async () => {
    const older = addCounted(database);
    const unread = addPosting(database);
    insertSavedJob(database, unread, AT);
    const dismissed = addPosting(database);
    insertDismissedJob(database, dismissed, AT);
    readPosting(database, dismissed);
    readPosting(database, addPosting(database));
    const newer = addCounted(
      database,
      "Keep the accounts of an invented bank.",
    );
    addVersion(database, PICKS);

    await drainTasks(database, handlers);

    expect(calls).toEqual([newer, older]);
    expect(sortedIds(database)).toEqual([older, newer]);
    expect(
      new Map(
        listFilterMatches(database, newestSet(database).id).map((match) => [
          match.posting_id,
          matchesOf(match),
        ]),
      ),
    ).toEqual(
      new Map([
        [older, [1, 3]],
        [newer, []],
      ]),
    );
    expect(newestSet(database).ready_at).toBe(AT);
  });

  test("makes no call when run again", async () => {
    addMany(database, 2);
    addVersion(database, PICKS);
    await drainTasks(database, handlers);
    calls.length = 0;

    queueProfileFilterTask(database, NOW, { isBudgetIgnored: false });
    await drainTasks(database, handlers);

    expect(calls).toEqual([]);
    expect(sortTasks(database).map(({ status }) => status)).toEqual([
      "done",
      "done",
    ]);
  });

  test("sorts a posting again when its text changed, and replaces its row", async () => {
    const [, changed] = addMany(database, 2);
    addVersion(database, PICKS);
    await drainTasks(database, handlers);
    calls.length = 0;
    database
      .prepare("UPDATE listing SET description = ? WHERE posting_id = ?")
      .run("Keep the accounts of an invented bank.", changed);

    queueProfileFilterTask(database, NOW, { isBudgetIgnored: false });
    await drainTasks(database, handlers);

    expect(calls).toEqual([changed]);
    expect(sortedIds(database)).toHaveLength(2);
    expect(
      listFilterMatches(database, newestSet(database).id).find(
        (match) => match.posting_id === changed,
      ),
    ).toMatchObject({ matches: "[]" });
  });

  test("stores 25 and queues itself again until all are sorted, and is ready only then", async () => {
    addMany(database, 52);
    addVersion(database, PICKS);

    await tick();
    expect(calls).toHaveLength(25);
    expect(newestSet(database).ready_at).toBeNull();
    expect(sortTasks(database)).toMatchObject([
      { status: "done" },
      { status: "queued" },
    ]);

    await tick();
    expect(calls).toHaveLength(50);
    expect(newestSet(database).ready_at).toBeNull();

    await drainTasks(database, handlers);
    expect(calls).toHaveLength(52);
    expect(new Set(calls).size).toBe(52);
    expect(newestSet(database).ready_at).toBe(AT);
    expect(sortTasks(database)).toHaveLength(3);
  });

  test("queues nothing after exactly 25", async () => {
    addMany(database, 25);
    addVersion(database, PICKS);

    await drainTasks(database, handlers);

    expect(sortTasks(database)).toHaveLength(1);
    expect(newestSet(database).ready_at).toBe(AT);
  });
});
