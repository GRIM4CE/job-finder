import { setTimeout as delay } from "node:timers/promises";
import { setCompanyAgency } from "@job-finder/database/agency-queries";
import {
  type Database,
  openDatabase,
} from "@job-finder/database/database-connection";
import { insertFilterVerdict } from "@job-finder/database/filter-verdict-queries";
import {
  insertWaitingListing,
  markListingMissing,
  queueListingRead,
  saveListingRead,
} from "@job-finder/database/listing-queries";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import {
  insertPosting,
  type NewPosting,
  type PostingRow,
} from "@job-finder/database/posting-queries";
import {
  insertProfileVersion,
  type NewProfileVersion,
  type ProfileVersionRow,
} from "@job-finder/database/profile-version-queries";
import {
  changeSavedJobStatus,
  insertSavedJob,
  type SavedJobStatus,
} from "@job-finder/database/saved-job-queries";
import {
  calendarDay,
  serverTimeZone,
} from "@job-finder/utilities/time-formatting";
import { test as base } from "@playwright/test";
import { removeFakeResumeFile } from "./portfolio-file.ts";
import {
  removeAlertEmails,
  removeFakeBoard,
  SERVER_NUMBER,
  SERVER_URL,
  TEST_DATABASE_PATH,
} from "./test-server.ts";

const KEPT_TABLE = "schema_migration";
export const MILLISECONDS_PER_MINUTE = 60_000;
export const FAILED_CHECK_ATTEMPTS = 3;
const MIDNIGHT_WAIT_STEP_MILLISECONDS = 250;
const RESET_TIMEOUT_MILLISECONDS = 60_000;
const DAY_ZONES = [serverTimeZone(), "UTC"] as const;

// The server holds the file open at the same time: the package's own connection
// supplies the busy timeout and the WAL setting.
export function withDatabase<Result>(
  work: (database: Database) => Result,
): Result {
  const database = openDatabase(TEST_DATABASE_PATH);
  try {
    return work(database);
  } finally {
    database.close();
  }
}

// As withDatabase, for work that has to wait, such as making a PDF.
export async function withDatabaseWhile<Result>(
  work: (database: Database) => Promise<Result>,
): Promise<Result> {
  const database = openDatabase(TEST_DATABASE_PATH);
  try {
    return await work(database);
  } finally {
    database.close();
  }
}

// Every table except schema_migration, so one a later issue adds is emptied
// too. Foreign keys are off on this connection only, so the order does not
// matter.
function emptyDatabase(): void {
  withDatabase((database) => {
    database.exec("PRAGMA foreign_keys = OFF");
    const tables = database
      .prepare(
        `SELECT name FROM sqlite_schema
          WHERE type = 'table' AND name <> ? AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'`,
      )
      .all(KEPT_TABLE) as { name: string }[];
    for (const { name } of tables) {
      database.exec(`DELETE FROM "${name}"`);
    }
  });
}

// A test that must start with data seeds it in its own beforeEach, which runs
// after this reset.
export const test = base.extend<{ emptyApp: undefined }>({
  emptyApp: [
    async ({ baseURL }, use, testInformation) => {
      // A test must end on the day it starts, in the server's zone and in UTC.
      let now = new Date();
      while (
        DAY_ZONES.some(
          (zone) =>
            calendarDay(now, zone) !==
            calendarDay(
              new Date(now.getTime() + testInformation.timeout),
              zone,
            ),
        )
      ) {
        await delay(MIDNIGHT_WAIT_STEP_MILLISECONDS);
        now = new Date();
      }
      if (baseURL !== SERVER_URL) {
        throw new Error(
          `The reset empties the test database, and ${String(baseURL)} is not the test server.`,
        );
      }
      emptyDatabase();
      removeAlertEmails();
      removeFakeBoard();
      removeFakeResumeFile(SERVER_NUMBER);
      await use(undefined);
    },
    { auto: true, timeout: RESET_TIMEOUT_MILLISECONDS },
  ],
});

export function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * MILLISECONDS_PER_MINUTE).toISOString();
}

type PostingOverrides = {
  readonly key: string;
  readonly title?: string;
  readonly company?: string;
  readonly location?: string;
  readonly url?: string;
  readonly firstSeenAt?: string;
};

export function posting(overrides: PostingOverrides): NewPosting {
  return {
    canonicalKey: overrides.key,
    title: overrides.title ?? `Title ${overrides.key}`,
    company: overrides.company ?? "Northwind Labs",
    location: overrides.location,
    url: overrides.url ?? `https://jobs.example.com/${overrides.key}`,
    firstSeenAt: overrides.firstSeenAt ?? minutesAgo(1),
    lastSeenAt: minutesAgo(0),
  };
}

// "read" has also passed the filter; "unchecked" is read with no verdict yet.
// Only "read" shows in Search. "missing" shows in Unverified.
export type SeededListing = "read" | "unchecked" | "waiting" | "missing";

export function seedPassingVerdicts(
  database: Database,
  postingId: number,
): void {
  for (const rule of ["closed", "salary"] as const) {
    insertFilterVerdict(database, {
      postingId,
      profileVersionId: undefined,
      rule,
      outcome: "pass",
      reason: "Seeded as passing.",
      createdAt: new Date().toISOString(),
    });
  }
}

// A "waiting" listing has no read task queued, so a worker run leaves it as it
// is.
function seedListing(
  database: Database,
  postingId: number,
  state: SeededListing,
): void {
  insertWaitingListing(database, postingId, new Date().toISOString());
  if (state === "read" || state === "unchecked") {
    saveListingRead(
      database,
      postingId,
      {
        reader: "built_in",
        isOpen: true,
        locationText: undefined,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description: undefined,
        industry: undefined,
        postedAt: undefined,
      },
      new Date().toISOString(),
    );
    if (state === "read") {
      seedPassingVerdicts(database, postingId);
    }
  } else if (state === "missing") {
    markListingMissing(database, postingId, "No reader could read the page.");
  }
}

export function seedPostings(
  postings: readonly NewPosting[],
  listing: SeededListing = "read",
): PostingRow[] {
  return withDatabase((database) =>
    postings.map((newPosting) => {
      const row = insertPosting(database, newPosting);
      seedListing(database, row.id, listing);
      return row;
    }),
  );
}

// As the mail check leaves one: waiting, with a read_listing task due now.
export function seedPostingToRead(newPosting: NewPosting): PostingRow {
  return withDatabase((database) => {
    const row = insertPosting(database, newPosting);
    insertWaitingListing(database, row.id, new Date().toISOString());
    const now = new Date();
    queueListingRead(database, row.id, now, now);
    return row;
  });
}

// As the worker leaves one after a read: with a filter_posting task due now.
export function seedPostingToFilter(
  newPosting: NewPosting,
  locationText: string,
  description: string | undefined = undefined,
): PostingRow {
  return withDatabase((database) => {
    const row = insertPosting(database, newPosting);
    const now = new Date().toISOString();
    insertWaitingListing(database, row.id, now);
    saveListingRead(
      database,
      row.id,
      {
        reader: "built_in",
        isOpen: true,
        locationText,
        salaryMinimumCents: undefined,
        salaryMaximumCents: undefined,
        salaryPeriod: undefined,
        salaryCurrency: undefined,
        description,
        industry: undefined,
        postedAt: undefined,
      },
      now,
    );
    return row;
  });
}

export const EARLIER_PULL = "2026-11-03T09:05:00.000Z";

// Moves the newest bank copy's time well into the past, so that a row that shows
// another time, or a press that touches it, can be seen.
export function setEarlierPullTime(): void {
  withDatabase((database) => {
    database
      .prepare(
        "UPDATE bank_version SET pulled_at = ? WHERE id = (SELECT max(id) FROM bank_version)",
      )
      .run(EARLIER_PULL);
  });
}

// More than a month's model budget.
export const ALL_OF_THE_ALLOWANCE = 200_000_000;

export function seedModelSpend(
  costMicrodollars: number,
  callCount: number,
): void {
  withDatabase((database) => {
    const share = Math.floor(costMicrodollars / callCount);
    for (let call = 0; call < callCount; call += 1) {
      recordModelCall(database, {
        feature: "listing_reading",
        provider: "anthropic",
        model: "claude-haiku-5-5",
        inputTokens: 2000,
        outputTokens: 500,
        costMicrodollars:
          call === callCount - 1 ? costMicrodollars - share * call : share,
        postingId: undefined,
        createdAt: new Date().toISOString(),
      });
    }
  });
}

export function seedCompanyAgency(postingId: number, isAgency: boolean): void {
  withDatabase((database) => {
    const now = new Date().toISOString();
    setCompanyAgency(database, { postingId, isAgency, now });
  });
}

export function seedSavedJobs(postings: readonly NewPosting[]): void {
  withDatabase((database) => {
    for (const newPosting of postings) {
      const { id } = insertPosting(database, newPosting);
      seedListing(database, id, "read");
      insertSavedJob(database, id, new Date().toISOString());
    }
  });
}

let seededHistoryCount = 0;

// The saved job's id. A move is dated by its own `at`, oldest first.
export function seedApplicationHistory(
  moves: readonly { status: SavedJobStatus; at: string }[],
): number {
  seededHistoryCount += 1;
  const key = `history-${String(seededHistoryCount)}`;
  return withDatabase((database) => {
    const { id: postingId } = insertPosting(database, posting({ key }));
    seedListing(database, postingId, "read");
    const saved = insertSavedJob(database, postingId, minutesAgo(0));
    if (saved === undefined) {
      throw new Error("the posting was not saved");
    }
    for (const { status, at } of moves) {
      changeSavedJobStatus(database, {
        savedJobId: saved.id,
        postingId,
        status,
        at,
        recordedAt: at,
      });
    }
    return saved.id;
  });
}

export function seedProfileVersion(
  overrides: Partial<NewProfileVersion> = {},
): ProfileVersionRow {
  return withDatabase((database) =>
    insertProfileVersion(database, {
      body: "Ten years building web products.",
      minimumSalaryCents: 15_000_000,
      createdAt: new Date().toISOString(),
      ...overrides,
    }),
  );
}

// A version saved while Profile still asked for a home.
export function seedTypedHomeVersion(body: string): void {
  withDatabase((database) => {
    database
      .prepare(
        `INSERT INTO profile_version
           (body, minimum_salary_cents, home_city, home_country, created_at)
         VALUES (?, 15000000, 'Springfield', 'United States', ?)`,
      )
      .run(body, new Date().toISOString());
  });
}

export function seedListingIndustry(postingId: number, industry: string): void {
  withDatabase((database) => {
    database
      .prepare("UPDATE listing SET industry = ? WHERE posting_id = ?")
      .run(industry, postingId);
  });
}

export function listProfileVersions(): ProfileVersionRow[] {
  return withDatabase(
    (database) =>
      database
        .prepare("SELECT * FROM profile_version ORDER BY id")
        .all() as ProfileVersionRow[],
  );
}
