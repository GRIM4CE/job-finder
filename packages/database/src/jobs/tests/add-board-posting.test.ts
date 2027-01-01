import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { type Database, runInTransaction } from "../../database-connection.ts";
import { openTestDatabase } from "../../test-database.ts";
import { addBoardPosting, isKnownBoardJob } from "../add-board-posting.ts";
import { dismissForGood } from "../dismissal-queries.ts";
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

function isKnown(
  url: string,
  now: Date,
  {
    title = "Senior Frontend Engineer",
    postedAt,
  }: { title?: string; postedAt?: string } = {},
) {
  return isKnownBoardJob(
    database,
    { company: "Maple Learning", title, url, postedAt },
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

      expect(
        isKnown(RELISTED_LINK, askedAt, { title: "Staff Frontend Engineer" }),
      ).toBe(false);
    },
  );

  test.each([
    [
      "dismissed from Search",
      (id: number) => insertDismissedJob(database, id, AT),
    ],
    ["dismissed after it was saved", (id: number) => move(id, ["dismissed"])],
  ])(
    "lets a job %s back under a new link once it is posted after the dismissal",
    (_name, decide) => {
      decide(add());
      const later = hoursAfter(NOW, 72);

      expect(
        isKnown(RELISTED_LINK, later, {
          postedAt: hoursAfter(NOW, 1).toISOString(),
        }),
      ).toBe(false);
      expect(isKnown(RELISTED_LINK, later, { postedAt: AT })).toBe(true);
      expect(
        isKnown(JOB_LINK, later, {
          postedAt: hoursAfter(NOW, 1).toISOString(),
        }),
      ).toBe(true);
    },
  );

  test("lets a dismissed job with no posted date back 30 days after the dismissal", () => {
    insertDismissedJob(database, add(), AT);

    expect(isKnown(RELISTED_LINK, hoursAfter(NOW, 30 * 24 - 1))).toBe(true);
    expect(isKnown(RELISTED_LINK, hoursAfter(NOW, 30 * 24))).toBe(false);
  });

  test("measures from the last dismissal of a job that came back", () => {
    insertDismissedJob(database, add(), AT);
    const returned = addBoardPosting(
      database,
      boardPosting({ url: RELISTED_LINK }),
      hoursAfter(NOW, 24),
    );
    insertDismissedJob(database, returned, hoursAfter(NOW, 30).toISOString());
    const thirdLink = `${JOB_LINK}&again`;
    const asked = hoursAfter(NOW, 90);

    expect(
      isKnown(thirdLink, asked, {
        postedAt: hoursAfter(NOW, 26).toISOString(),
      }),
    ).toBe(true);
    expect(
      isKnown(thirdLink, asked, {
        postedAt: hoursAfter(NOW, 31).toISOString(),
      }),
    ).toBe(false);
  });

  test("never lets a job back that was dismissed for good", () => {
    dismissForGood(database, add(), AT);

    expect(
      isKnown(RELISTED_LINK, hoursAfter(NOW, 365 * 24), {
        postedAt: hoursAfter(NOW, 364 * 24).toISOString(),
      }),
    ).toBe(true);
  });
});
