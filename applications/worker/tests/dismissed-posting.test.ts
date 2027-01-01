import type { Database } from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import { saveListingRead } from "@job-finder/database/listing-queries";
import { insertProfileVersion } from "@job-finder/database/profile-version-queries";
import {
  insertDismissedJob,
  insertSavedJob,
} from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { createFakeTypeSafeClient } from "@job-finder/typesafe-client/fake-typesafe-client";
import type { TypeSafeClientFactory } from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createFilterPosting } from "../filter-posting-handler.ts";
import { createReadListing } from "../read-listing-handler.ts";
import { createScorePosting } from "../score-posting-handler.ts";
import { storeBank } from "./bank-state.ts";
import {
  addWaitingPosting,
  claudeAnswer,
  claudeStub,
  dependenciesFor,
  fixtureClient,
  listingOf,
  NOW,
} from "./listing-state.ts";

const SCORE = {
  ruledOut: [],
  canDo: 91,
  wantIt: 86,
  worthApplying: 88,
  reasons: { canDo: "a", wantIt: "b", worthApplying: "c" },
  summary: "Own the editor.",
  summarySections: {
    theCompany: [],
    theJob: ["Own the editor."],
    payAndBenefits: [],
  },
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

type State = "dismissed" | "saved";

function markPosting(postingId: number, state: State): void {
  const now = NOW.toISOString();
  if (state === "dismissed") {
    insertDismissedJob(database, postingId, now);
  } else {
    insertSavedJob(database, postingId, now);
  }
}

function addProfile(): void {
  insertProfileVersion(database, {
    body: "Ten years building web products.",
    minimumSalaryCents: undefined,
    createdAt: NOW.toISOString(),
  });
}

function readPosting(): number {
  const postingId = addWaitingPosting(database);
  saveListingRead(
    database,
    postingId,
    {
      reader: "built_in",
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimumCents: undefined,
      salaryMaximumCents: undefined,
      salaryPeriod: undefined,
      salaryCurrency: undefined,
      description: "Build the editor.",
      industry: "Software",
      postedAt: undefined,
    },
    NOW.toISOString(),
  );
  return postingId;
}

function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
}

const STORED_TABLES = [
  "listing",
  "filter_verdict",
  "score",
  "model_call",
  "agency_check",
  "task",
] as const;

function storedRows() {
  return Object.fromEntries(
    STORED_TABLES.map((table) => [table, rowsOf(table)]),
  );
}

function readTasks(): unknown[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'deep_read_posting'")
    .all();
}

function scoreTasks(): unknown[] {
  return database
    .prepare("SELECT * FROM task WHERE kind = 'score_posting'")
    .all();
}

describe("read_listing", () => {
  test("for a dismissed posting ends done: no fetch, no model call, nothing stored or queued", async () => {
    const postingId = addWaitingPosting(database);
    markPosting(postingId, "dismissed");
    const client = fixtureClient();
    const claude = claudeStub();
    const stored = storedRows();

    await createReadListing(dependenciesFor(client, claude))(database, NOW, {
      postingId,
    });

    expect(client.fetchListing).not.toHaveBeenCalled();
    expect(claude.create).not.toHaveBeenCalled();
    expect(storedRows()).toEqual(stored);
  });

  test("for a saved posting reads the listing", async () => {
    const postingId = addWaitingPosting(database);
    markPosting(postingId, "saved");
    const client = fixtureClient();

    await createReadListing(dependenciesFor(client))(database, NOW, {
      postingId,
    });

    expect(client.fetchListing).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
    });
  });
});

describe("filter_posting", () => {
  function factory() {
    return vi.fn<TypeSafeClientFactory>(createFakeTypeSafeClient);
  }

  function filter(
    createTypeSafeClient: TypeSafeClientFactory,
    postingId: number,
  ) {
    return createFilterPosting({ createTypeSafeClient, dailyCapDollars: 5 })(
      database,
      NOW,
      { postingId },
    );
  }

  test("for a dismissed posting ends done: no model call, nothing stored or queued", async () => {
    addProfile();
    const postingId = readPosting();
    markPosting(postingId, "dismissed");
    const createTypeSafeClient = factory();
    const stored = storedRows();

    await filter(createTypeSafeClient, postingId);

    expect(createTypeSafeClient).not.toHaveBeenCalled();
    expect(storedRows()).toEqual(stored);
  });

  test("for a saved posting stores the verdicts, asks about the location and queues the read", async () => {
    addProfile();
    storeBank(database);
    const postingId = readPosting();
    markPosting(postingId, "saved");
    const createTypeSafeClient = factory();

    await filter(createTypeSafeClient, postingId);

    expect(createTypeSafeClient).toHaveBeenCalledTimes(3);
    expect(rowsOf("filter_verdict")).toHaveLength(3);
    expect(readTasks()).toHaveLength(1);
    expect(scoreTasks()).toEqual([]);
  });
});

describe("score_posting", () => {
  function readyPosting(): number {
    addProfile();
    const postingId = readPosting();
    for (const rule of ["closed", "salary", "location"] as const) {
      insertFilterVerdict(database, {
        postingId,
        profileVersionId: undefined,
        rule,
        outcome: "pass",
        reason: "Passes.",
        createdAt: NOW.toISOString(),
      });
    }
    return postingId;
  }

  function score(claude: ReturnType<typeof claudeStub>, postingId: number) {
    return createScorePosting({
      createClaudeClient: claude.createClaudeClient,
      dailyCapDollars: 5,
    })(database, NOW, { postingId });
  }

  test("for a dismissed posting ends done: no model call, nothing stored or queued", async () => {
    const postingId = readyPosting();
    markPosting(postingId, "dismissed");
    const claude = claudeStub(claudeAnswer(SCORE));
    const stored = storedRows();

    await score(claude, postingId);

    expect(claude.create).not.toHaveBeenCalled();
    expect(storedRows()).toEqual(stored);
  });

  test("for a dismissed posting with no profile still ends without an error", async () => {
    const postingId = addWaitingPosting(database);
    markPosting(postingId, "dismissed");

    await expect(score(claudeStub(), postingId)).resolves.toBeUndefined();
  });

  test("for a saved posting stores the score", async () => {
    const postingId = readyPosting();
    markPosting(postingId, "saved");
    const claude = claudeStub(claudeAnswer(SCORE));

    await score(claude, postingId);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(rowsOf("score")).toHaveLength(1);
  });
});
