import type { Database } from "@job-finder/database/database-connection";
import type { CountedPosting } from "@job-finder/database/posting-ask-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import {
  findFilterSetToStore,
  findNewestFilterSet,
  insertFilterSet,
  markFilterSetReady,
  saveFilterMatch,
} from "@job-finder/database/profile-filter-queries";
import { queueProfileFilterTask } from "@job-finder/database/profile-filter-task";
import type { ProfilePicks } from "@job-finder/database/profile-picks";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { readFilterState } from "../filter-state.ts";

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
let counted: CountedPosting[];

function addPosting(): CountedPosting {
  const posting = {
    title: "Engineer",
    company: "Northwind Labs",
    description: "An invented posting.",
  };
  const { id } = insertPosting(database, {
    ...posting,
    canonicalKey: `posting-${String(Math.random())}`,
    location: undefined,
    url: undefined,
    firstSeenAt: AT,
    lastSeenAt: AT,
  });
  return { id, ...posting };
}

beforeEach(() => {
  database = openTestDatabase();
  counted = Array.from({ length: 10 }, addPosting);
});

afterEach(() => {
  database.close();
});

// Saving a version queues the task.
function addVersion(picks: Partial<ProfilePicks>, salary?: number): void {
  insertProfileVersion(database, {
    body: "What I want",
    minimumSalaryCents: salary,
    picks: { ...NO_PICKS, ...picks },
    createdAt: AT,
  });
}

const endTasks = () => {
  database.exec("DELETE FROM task");
};

function store() {
  const needed = findFilterSetToStore(database);
  if (needed === undefined) {
    throw new Error("No set is to be stored.");
  }
  return insertFilterSet(database, needed, NOW);
}

// Every posting given, sorted under the newest set's first filter.
function sort(postings: readonly CountedPosting[] = counted): void {
  const filterSetId = findNewestFilterSet(database)?.id ?? 0;
  for (const { id: postingId, description: text } of postings) {
    saveFilterMatch(
      database,
      { filterSetId, postingId, text, matches: [1] },
      NOW,
    );
  }
}

// A set for the roles wanted, sorted and ready, with no task left.
function makeReady(...rolesWanted: string[]): void {
  addVersion({ rolesWanted });
  const { id } = store();
  sort();
  markFilterSetReady(database, id, NOW);
  endTasks();
}

function shown() {
  const { filters, line } = readFilterState(database, counted);
  return { rows: filters.map(({ name }) => name), line };
}

describe("with no role wanted and no industry preferred", () => {
  test("there is no row and no line with no set ever stored, also with a task queued", () => {
    expect(shown()).toEqual({ rows: [], line: undefined });

    addVersion({});

    expect(shown()).toEqual({ rows: [], line: undefined });
  });

  test("the old rows are gone at once, and the line goes with the empty set", () => {
    makeReady("Frontend");
    addVersion({});

    expect(shown()).toEqual({ rows: [], line: "being_made" });

    store();
    endTasks();

    expect(shown()).toEqual({ rows: [], line: undefined });
  });
});

describe("the line while the filters are worked out", () => {
  test("stands with no rows the first time, before and after the set is stored", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    expect(shown()).toEqual({ rows: [], line: "being_made" });

    store();
    database.exec("UPDATE task SET status = 'running'");

    expect(shown()).toEqual({ rows: [], line: "being_made" });
  });

  test("stands under the older rows until the newer set is ready", () => {
    makeReady("Frontend");
    addVersion({ rolesWanted: ["Design systems"] });
    expect(shown()).toEqual({ rows: ["Frontend"], line: "being_made" });

    const { id } = store();
    sort(counted.slice(1));
    expect(shown()).toEqual({ rows: ["Frontend"], line: "being_made" });

    sort();
    markFilterSetReady(database, id, NOW);
    expect(shown()).toEqual({ rows: ["Design systems"], line: undefined });
  });
});

describe("the line once the filters could not be worked out", () => {
  test("stands with no rows and no task open", () => {
    addVersion({ rolesWanted: ["Frontend"] });
    endTasks();

    expect(shown()).toEqual({ rows: [], line: "failed" });
  });

  test("stands under the older rows with a set still to store", () => {
    makeReady("Frontend");
    addVersion({ rolesWanted: ["Design systems"] });
    endTasks();

    expect(shown()).toEqual({ rows: ["Frontend"], line: "failed" });
  });

  test("stands with a job left to sort, and not while a task waits to sort it", () => {
    makeReady("Frontend");
    counted = [...counted, addPosting()];

    expect(shown()).toEqual({ rows: ["Frontend"], line: "failed" });

    queueProfileFilterTask(database, NOW, { isBudgetIgnored: false });

    expect(shown()).toEqual({ rows: ["Frontend"], line: undefined });
  });
});

test("there is no line with every job sorted, also after a change of salary", () => {
  makeReady("Frontend");
  addVersion({ rolesWanted: ["Frontend"] }, 15_000_000);

  expect(shown()).toEqual({ rows: ["Frontend"], line: undefined });
});
