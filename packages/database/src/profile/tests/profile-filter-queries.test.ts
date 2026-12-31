import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertDeepRead } from "../../jobs/deep-read-queries.ts";
import { savePosting } from "../../jobs/save-posting.ts";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  type SavedJobRow,
  type SavedJobStatus,
} from "../../jobs/saved-job-queries.ts";
import { addPosting } from "../../jobs/tests/saved-job-state.ts";
import { claimDueTask } from "../../mail/task-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  findFilterSetToStore,
  findNewestFilterSet,
  findNewestReadyFilterSet,
  insertFilterSet,
  listFilterMatches,
  listUnsortedPostings,
  markFilterSetReady,
  matchesOf,
  saveFilterMatch,
} from "../profile-filter-queries.ts";
import {
  hasOpenProfileFilterTask,
  queueProfileFilterTask,
  SORT_BY_PROFILE_FILTERS_TASK_KIND,
} from "../profile-filter-task.ts";
import type { ProfilePicks } from "../profile-picks.ts";
import { insertProfileVersion } from "../profile-version-queries.ts";

const AT = "2026-12-30T12:00:00.000Z";
const NOW = new Date(AT);
const NO_PICKS: ProfilePicks = {
  rolesWanted: [],
  rolesRuledOut: [],
  industriesPreferred: [],
  industriesRuledOut: [],
  technologiesWanted: [],
  technologiesRuledOut: [],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function addVersion(picks: Partial<ProfilePicks> | undefined) {
  return insertProfileVersion(database, {
    body: "What I want",
    minimumSalaryCents: undefined,
    picks: picks === undefined ? undefined : { ...NO_PICKS, ...picks },
    createdAt: AT,
  });
}

function filterTasks() {
  return database
    .prepare(
      "SELECT payload, status, run_after FROM task WHERE kind = ? ORDER BY id",
    )
    .all(SORT_BY_PROFILE_FILTERS_TASK_KIND)
    .map((row) => ({ ...row }));
}

function clearTasks() {
  database.exec("DELETE FROM task");
}

// A posting with its causes' tasks cleared away.
function addUnsaved(key = "one"): number {
  const { id } = addPosting(database, key);
  clearTasks();
  return id;
}

function save(postingId: number): SavedJobRow {
  const saved = savePosting(database, postingId, NOW);
  if (saved === undefined) {
    throw new Error("The posting was not saved.");
  }
  clearTasks();
  return saved;
}

function move(saved: SavedJobRow, status: SavedJobStatus) {
  return changeSavedJobStatus(database, {
    savedJobId: saved.id,
    postingId: saved.posting_id,
    status,
    at: AT,
    recordedAt: AT,
  });
}

function readDone(postingId: number, textHash = "a-hash") {
  return insertDeepRead(database, {
    state: "done",
    postingId,
    model: "a-model",
    skillListVersion: 1,
    textHash,
    createdAt: AT,
    isAiFocused: false,
    knockouts: [],
    instructions: [],
    asks: [],
  });
}

const ONE_QUEUED = [{ payload: "{}", status: "queued", run_after: AT }];

describe("what queues the sorting", () => {
  test("a new profile version queues one task, due at once", () => {
    addVersion({ rolesWanted: ["Frontend"] });

    expect(filterTasks()).toEqual(ONE_QUEUED);
  });

  test("a saved job queues one task", () => {
    savePosting(database, addUnsaved(), NOW);

    expect(filterTasks()).toEqual(ONE_QUEUED);
  });

  test("a saved job dismissed queues one task, and so does one brought back", () => {
    const saved = save(addUnsaved());

    move(saved, "dismissed");

    expect(filterTasks()).toEqual(ONE_QUEUED);

    clearTasks();
    move(saved, "saved");

    expect(filterTasks()).toEqual(ONE_QUEUED);
  });

  test("a move between two other statuses queues none", () => {
    const saved = save(addUnsaved());

    move(saved, "applied");
    move(saved, "rejected");

    expect(filterTasks()).toEqual([]);
  });

  test("a done read of a saved posting queues one task", () => {
    const { posting_id: postingId } = save(addUnsaved());

    readDone(postingId);

    expect(filterTasks()).toEqual(ONE_QUEUED);

    // The same read again adds nothing, so it queues nothing.
    clearTasks();
    readDone(postingId);

    expect(filterTasks()).toEqual([]);
  });

  test("a read that is not done queues none", () => {
    const { posting_id: postingId } = save(addUnsaved());

    insertDeepRead(database, {
      state: "too_short",
      postingId,
      model: "a-model",
      skillListVersion: 1,
      textHash: "a-hash",
      createdAt: AT,
    });

    expect(filterTasks()).toEqual([]);
  });

  test("a done read of a posting that is not saved queues none", () => {
    readDone(addUnsaved("unsaved"));
    const dismissed = addUnsaved("dismissed");
    insertDismissedJob(database, dismissed, AT);
    readDone(dismissed);

    expect(filterTasks()).toEqual([]);
  });

  test("a second cause while one is queued adds none, and one that is running does not stop a new one", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    addVersion({ rolesWanted: ["Design systems"] });

    expect(filterTasks()).toEqual(ONE_QUEUED);
    expect(hasOpenProfileFilterTask(database)).toBe(true);

    claimDueTask(database, NOW, [SORT_BY_PROFILE_FILTERS_TASK_KIND]);
    savePosting(database, addPosting(database, "one").id, NOW);

    expect(filterTasks()).toMatchObject([
      { status: "running" },
      { status: "queued" },
    ]);
  });

  test("queueing past the budget marks the one queued and makes it due", () => {
    queueProfileFilterTask(database, new Date("2026-12-30T13:00:00.000Z"), {
      isBudgetIgnored: false,
    });

    queueProfileFilterTask(database, NOW, { isBudgetIgnored: true });

    expect(filterTasks()).toEqual([
      { payload: '{"ignoreBudget":true}', status: "queued", run_after: AT },
    ]);
  });
});

function store() {
  const needed = findFilterSetToStore(database);
  if (needed === undefined) {
    throw new Error("No set is to be stored.");
  }
  return insertFilterSet(database, needed, NOW);
}

describe("the set to store", () => {
  test("holds the roles wanted and then the industries preferred, in the owner's order and words", () => {
    const version = addVersion({
      rolesWanted: ["Frontend", "Design systems"],
      rolesRuledOut: ["Management"],
      industriesPreferred: ["Health"],
      technologiesWanted: ["React"],
    });

    expect(findFilterSetToStore(database)).toEqual({
      profileVersionId: version.id,
      filters: [
        { row: "kind", name: "Frontend" },
        { row: "kind", name: "Design systems" },
        { row: "industry", name: "Health" },
      ],
    });
  });

  test.each([
    ["no picks", undefined],
    ["two empty lists", {}],
  ])("is none for a version with %s and no set", (_name, picks) => {
    addVersion(picks);

    expect(findFilterSetToStore(database)).toBeUndefined();
  });

  test("is an empty one, ready at once, when both lists are emptied", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    store();
    addVersion(undefined);

    expect(store()).toMatchObject({ filters: "[]", ready_at: AT });
    expect(findFilterSetToStore(database)).toBeUndefined();
  });

  test("is not ready until it is marked, and the page's set stays the one before", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    const first = store();
    expect(findNewestReadyFilterSet(database)).toBeUndefined();
    markFilterSetReady(database, first.id, NOW);
    addVersion({ rolesWanted: ["Design systems"] });
    const second = store();

    expect(findNewestFilterSet(database)?.id).toBe(second.id);
    expect(findNewestReadyFilterSet(database)?.id).toBe(first.id);
  });

  test("keeps the time it was first ready", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    const { id } = store();
    markFilterSetReady(database, id, NOW);

    markFilterSetReady(database, id, new Date("2026-12-31T12:00:00.000Z"));

    expect(findNewestReadyFilterSet(database)?.ready_at).toBe(AT);
  });
});

describe("the postings left to sort", () => {
  const counted = (id: number, description: string) => ({
    id,
    title: "Engineer",
    company: "Northwind Labs",
    description,
  });

  test("are those with no match in the set, or one of another text", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    const set = store();
    const postingId = addUnsaved();
    const postings = [counted(postingId, "The text.")];
    expect(listUnsortedPostings(database, set, postings)).toEqual(postings);

    saveFilterMatch(
      database,
      { filterSetId: set.id, postingId, text: "The text.", matches: [1] },
      NOW,
    );

    expect(listUnsortedPostings(database, set, postings)).toEqual([]);
    const changed = [counted(postingId, "Another text.")];
    expect(listUnsortedPostings(database, set, changed)).toEqual(changed);

    saveFilterMatch(
      database,
      { filterSetId: set.id, postingId, text: "Another text.", matches: [] },
      NOW,
    );

    expect(listFilterMatches(database, set.id).map(matchesOf)).toEqual([[]]);
  });

  test("are none under a set with no filter", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    store();
    addVersion(undefined);

    expect(
      listUnsortedPostings(database, store(), [counted(1, "The text.")]),
    ).toEqual([]);
  });
});
