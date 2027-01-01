import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { type Database, runInTransaction } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { addBoardPosting, isKnownBoardJob } from "../add-board-posting.ts";
import {
  changeSavedJobStatus,
  insertDismissedJob,
  insertSavedJob,
  type SavedJobStatus,
} from "../saved-job-queries.ts";
import {
  boardPosting,
  JOB_LINK,
  NOW,
  RELISTED_LINK,
} from "./board-job-state.ts";

const AT = NOW.toISOString();
const PAST_THE_LIFETIME = hoursAfter(NOW, 49);

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function add(): number {
  return addBoardPosting(database, boardPosting(), NOW);
}

function rowsOf(table: string): unknown[] {
  return database.prepare(`SELECT * FROM ${table}`).all();
}

describe("addBoardPosting", () => {
  test("adds the posting with its board and its place", () => {
    const id = add();

    expect(rowsOf("posting")).toMatchObject([
      {
        id,
        canonical_key: "maple learning|senior frontend engineer",
        title: "Senior Frontend Engineer",
        company: "Maple Learning",
        location: "Canada, Mexico",
        url: JOB_LINK,
        first_seen_at: AT,
        last_seen_at: AT,
        board: "himalayas",
      },
    ]);
  });

  test("adds a read and open listing that no reader read", () => {
    const id = add();

    expect(rowsOf("listing")).toMatchObject([
      {
        posting_id: id,
        read_status: "read",
        reader: null,
        is_open: 1,
        location_text: "Canada, Mexico",
        salary_minimum_cents: 16_500_000,
        salary_maximum_cents: 21_500_000,
        salary_period: "year",
        salary_currency: "USD",
        description: "Build the lesson editor.",
        posted_at: null,
        read_at: AT,
      },
    ]);
  });

  test("adds a sighting that names the board and no email, and queues the filter", () => {
    const id = add();

    expect(rowsOf("sighting")).toMatchObject([
      {
        posting_id: id,
        email_message_id: null,
        source: "himalayas",
        source_url: JOB_LINK,
        location: "Canada, Mexico",
        seen_at: AT,
      },
    ]);
    expect(rowsOf("task")).toMatchObject([
      { kind: "filter_posting", payload: JSON.stringify({ postingId: id }) },
    ]);
  });

  test("leaves nothing behind when the caller's transaction rolls back", () => {
    expect(() =>
      runInTransaction(database, () => {
        add();
        throw new Error("the job's state could not be saved");
      }),
    ).toThrow();

    expect(rowsOf("posting")).toEqual([]);
    expect(rowsOf("task")).toEqual([]);
  });
});

function move(postingId: number, statuses: readonly SavedJobStatus[]): void {
  const saved = insertSavedJob(database, postingId, AT);
  for (const status of statuses) {
    changeSavedJobStatus(database, {
      savedJobId: saved?.id ?? 0,
      postingId,
      status,
      at: AT,
      recordedAt: AT,
    });
  }
}

type State = {
  readonly state: string;
  readonly decide: (postingId: number) => void;
  readonly askedAt: Date;
  // Whether the job is known under a link the app has not seen.
  readonly isKnownRelisted: boolean;
};

const STATES: readonly State[] = [
  {
    state: "on Search",
    decide: () => undefined,
    askedAt: NOW,
    isKnownRelisted: true,
  },
  {
    state: "dismissed from Search",
    decide: (id) => insertDismissedJob(database, id, AT),
    askedAt: PAST_THE_LIFETIME,
    isKnownRelisted: true,
  },
  {
    state: "dismissed after it was saved",
    decide: (id) => move(id, ["dismissed"]),
    askedAt: PAST_THE_LIFETIME,
    isKnownRelisted: true,
  },
  {
    state: "saved",
    decide: (id) => move(id, []),
    askedAt: PAST_THE_LIFETIME,
    isKnownRelisted: true,
  },
  {
    state: "applied",
    decide: (id) => move(id, ["applied"]),
    askedAt: PAST_THE_LIFETIME,
    isKnownRelisted: true,
  },
  {
    state: "rejected",
    decide: (id) => move(id, ["applied", "rejected"]),
    askedAt: NOW,
    isKnownRelisted: false,
  },
  {
    state: "past its 48 hours and undecided",
    decide: () => undefined,
    askedAt: PAST_THE_LIFETIME,
    isKnownRelisted: false,
  },
];

function isKnown(url: string, now: Date, title = "Senior Frontend Engineer") {
  return isKnownBoardJob(
    database,
    { company: "Maple Learning", title, url },
    now,
  );
}

describe("isKnownBoardJob", () => {
  test("is false when no posting has the company and title", () => {
    expect(isKnown(JOB_LINK, NOW)).toBe(false);
  });

  test.each(STATES)(
    "knows a job $state under its own link, and under a new one as it should",
    ({ decide, askedAt, isKnownRelisted }) => {
      decide(add());

      expect(isKnown(JOB_LINK, askedAt)).toBe(true);
      expect(isKnown(RELISTED_LINK, askedAt)).toBe(isKnownRelisted);
    },
  );

  test.each(STATES)(
    "takes another title of the same company as new when one is $state",
    ({ decide, askedAt }) => {
      decide(add());

      expect(isKnown(RELISTED_LINK, askedAt, "Staff Frontend Engineer")).toBe(
        false,
      );
    },
  );
});
