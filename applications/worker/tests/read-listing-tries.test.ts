import type { Database } from "@job-finder/database/database-connection";
import {
  countListingFetch,
  markListingMissing,
} from "@job-finder/database/listing-queries";
import { insertDismissedJob } from "@job-finder/database/saved-job-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import type { FetchedListing } from "@job-finder/job-posting-client/listing-client";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import {
  addWaitingPosting,
  BUILT_IN_ADDRESS,
  claudeAnswer,
  claudeStub,
  dependenciesFor,
  fixtureClient,
  JOB_LISTING_ANSWER,
  LINKEDIN_ADDRESS,
  listingOf,
  NO_READER_ADDRESS,
  noReaderClient,
  NOW,
  spend,
  tasksOf,
} from "./listing-state.ts";

// Past the allowance on 11 December at a daily cap of $5, which is $55.
const OVER_ALLOWANCE_MICRODOLLARS = 55_000_000;
const NO_READER_SITE = "jobs.example.test";
const RETRY_AFTER = hoursAfter(NOW, 2);

const REFUSED: FetchedListing = {
  kind: "refused",
  reason: "The site answered 429.",
  retryAfter: RETRY_AFTER,
  status: 429,
  answerBytes: 1530,
};
const NO_ANSWER: FetchedListing = {
  kind: "refused",
  reason: "fetch failed",
  retryAfter: undefined,
  status: undefined,
  answerBytes: undefined,
};
const GONE: FetchedListing = { kind: "gone" };

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

type Client = Parameters<typeof createReadListing>[0]["client"];

function answeringWith(answer: FetchedListing): Client {
  return { fetchListing: () => Promise.resolve(answer) };
}

function read(
  postingId: number,
  client: Client,
  claude: ReturnType<typeof claudeStub> = claudeStub(),
  now: Date = NOW,
): Promise<void> {
  return createReadListing(dependenciesFor(client, claude))(database, now, {
    postingId,
  });
}

function triesOf(): unknown[] {
  return database
    .prepare("SELECT * FROM listing_try ORDER BY id")
    .all()
    .map((row) => ({ ...row }));
}

// A row with none of a refusal's three values.
function tryRow(
  postingId: number,
  site: string,
  outcome: string,
  tryNumber = 1,
) {
  return {
    id: expect.any(Number) as unknown,
    posting_id: postingId,
    site,
    try_number: tryNumber,
    outcome,
    status: null,
    answer_bytes: null,
    retry_after: null,
    tried_at: NOW.toISOString(),
  };
}

type End = {
  readonly address: string;
  readonly client: () => Client;
  readonly claude?: () => ReturnType<typeof claudeStub>;
  readonly isOverBudget?: boolean;
};

const READ_BY_READER: End = {
  address: BUILT_IN_ADDRESS,
  client: fixtureClient,
};
const OVER_BUDGET: End = {
  address: NO_READER_ADDRESS,
  client: noReaderClient,
  isOverBudget: true,
};
const answered = (answer: FetchedListing): End => ({
  address: LINKEDIN_ADDRESS,
  client: () => answeringWith(answer),
});
const claudeSays = (reply: () => ReturnType<typeof claudeStub>): End => ({
  address: NO_READER_ADDRESS,
  client: noReaderClient,
  claude: reply,
});

const READ_BY_CLAUDE = claudeSays(() =>
  claudeStub(claudeAnswer(JOB_LISTING_ANSWER)),
);
const NO_JOB_LISTING = claudeSays(() =>
  claudeStub(claudeAnswer({ ...JOB_LISTING_ANSWER, isJobListing: false })),
);
const UNUSABLE_ANSWER = claudeSays(() =>
  claudeStub(claudeAnswer({}, { stop_reason: "max_tokens" })),
);
const CLAUDE_ERROR = claudeSays(() =>
  claudeStub(new Error("The API answered 529.")),
);

// Adds the posting the end is about, and gives what runs its try.
function prepare(end: End) {
  const postingId = addWaitingPosting(database, end.address);
  if (end.isOverBudget === true) {
    spend(database, OVER_ALLOWANCE_MICRODOLLARS);
  }
  return {
    postingId,
    run: () => read(postingId, end.client(), end.claude?.()),
  };
}

describe("a try", () => {
  test.each([
    ["read by the site's own reader", READ_BY_READER, "built_in", "read"],
    ["read by Claude", READ_BY_CLAUDE, NO_READER_SITE, "read"],
    ["of a page that is gone", answered(GONE), "linkedin", "gone"],
    ["that got no answer", answered(NO_ANSWER), "linkedin", "failed"],
    ["past the allowance", OVER_BUDGET, NO_READER_SITE, "failed"],
    [
      "of a page that is no job listing",
      NO_JOB_LISTING,
      NO_READER_SITE,
      "failed",
    ],
    [
      "with an answer that cannot be used",
      UNUSABLE_ANSWER,
      NO_READER_SITE,
      "failed",
    ],
    ["that Claude failed on", CLAUDE_ERROR, NO_READER_SITE, "failed"],
  ])("%s keeps one row", async (_name, end, site, outcome) => {
    const { postingId, run } = prepare(end);
    countListingFetch(database, postingId);

    await run();

    expect(triesOf()).toEqual([tryRow(postingId, site, outcome, 2)]);
  });

  test("that is refused keeps the status, the size and the wait", async () => {
    const { postingId, run } = prepare(answered(REFUSED));

    await run();

    expect(triesOf()).toEqual([
      {
        ...tryRow(postingId, "linkedin", "refused"),
        status: 429,
        answer_bytes: 1530,
        retry_after: RETRY_AFTER.toISOString(),
      },
    ]);
  });

  test("that is refused first and read second keeps two rows, numbered 1 and 2", async () => {
    const postingId = addWaitingPosting(database, BUILT_IN_ADDRESS);
    const later = hoursAfter(NOW, 1);

    await read(postingId, answeringWith({ ...REFUSED, retryAfter: undefined }));
    await read(postingId, fixtureClient(), claudeStub(), later);

    expect(triesOf()).toEqual([
      {
        ...tryRow(postingId, "built_in", "refused"),
        status: 429,
        answer_bytes: 1530,
      },
      {
        ...tryRow(postingId, "built_in", "read", 2),
        tried_at: later.toISOString(),
      },
    ]);
  });
});

describe("no row is kept", () => {
  test("for a listing with no address or a dismissed posting", async () => {
    const noAddress = addWaitingPosting(database, null);
    const dismissed = addWaitingPosting(database, LINKEDIN_ADDRESS);
    insertDismissedJob(database, dismissed, NOW.toISOString());
    const client = { fetchListing: vi.fn() };

    await read(noAddress, client);
    await read(dismissed, client);

    expect(client.fetchListing).not.toHaveBeenCalled();
    expect(triesOf()).toEqual([]);
  });

  test("for a page that arrives when the listing is no longer waiting", async () => {
    const postingId = addWaitingPosting(database, LINKEDIN_ADDRESS);
    const client = {
      fetchListing: () => {
        markListingMissing(database, postingId, "Ended by another read.");
        return Promise.resolve(REFUSED);
      },
    };

    await read(postingId, client);

    expect(triesOf()).toEqual([]);
  });

  test("for Claude's answer when the listing is no longer waiting", async () => {
    const postingId = addWaitingPosting(database, NO_READER_ADDRESS);
    const claude = claudeStub();
    claude.create.mockImplementationOnce(() => {
      markListingMissing(database, postingId, "Ended by another read.");
      return Promise.resolve(claudeAnswer(JOB_LISTING_ANSWER));
    });

    await read(postingId, noReaderClient(), claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(triesOf()).toEqual([]);
  });
});

function refuseEveryRow(): void {
  database.exec(
    `CREATE TRIGGER refuse_try BEFORE INSERT ON listing_try
     BEGIN SELECT RAISE(ABORT, 'No row today.'); END`,
  );
}

describe("when the row cannot be stored", () => {
  test.each([
    ["the site's own reader read the page", READ_BY_READER],
    ["the page is gone", answered(GONE)],
    ["the site refused", answered(REFUSED)],
    ["no answer came", answered(NO_ANSWER)],
    ["the allowance would be passed", OVER_BUDGET],
  ])(
    "after %s, the listing and its tasks are as before the try",
    async (_name, end) => {
      const { postingId, run } = prepare(end);
      const listing = listingOf(database, postingId);
      const tasks = tasksOf(database);
      refuseEveryRow();

      await expect(run()).rejects.toThrow("No row today.");

      expect(listingOf(database, postingId)).toEqual(listing);
      expect(tasksOf(database)).toEqual(tasks);
    },
  );

  test.each([
    ["Claude read the page", READ_BY_CLAUDE],
    ["Claude found no job listing", NO_JOB_LISTING],
    ["the answer cannot be used", UNUSABLE_ANSWER],
    ["Claude failed", CLAUDE_ERROR],
  ])(
    "after %s, the listing keeps its status and error and the try it counted",
    async (_name, end) => {
      const { postingId, run } = prepare(end);
      const listing = listingOf(database, postingId);
      const tasks = tasksOf(database);
      refuseEveryRow();

      await expect(run()).rejects.toThrow("No row today.");

      expect(listingOf(database, postingId)).toEqual({
        ...listing,
        attempts: 1,
      });
      expect(tasksOf(database)).toEqual(tasks);
    },
  );
});
