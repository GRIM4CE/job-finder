import type { Database } from "@job-finder/database/database-connection";
import { recordModelCall } from "@job-finder/database/model-call-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { hoursAfter } from "@job-finder/utilities/moments";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createReadListing } from "../read-listing-handler.ts";
import {
  addWaitingPosting,
  answering,
  claudeAnswer,
  claudeStub,
  dependenciesFor,
  JOB_LISTING_ANSWER,
  listingOf,
  modelCalls,
  NO_READER_ADDRESS,
  noReaderClient,
  NOW,
  payloadsOf,
  tasksOf,
} from "./listing-state.ts";

// The allowance on 11 December at a daily cap of $5 is $55.
const ALLOWANCE_MICRODOLLARS = 55_000_000;
const SKIPPED_TEXT = "Skipped: over the model budget.";
const ERROR_LIMIT = 500;

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = addWaitingPosting(database, NO_READER_ADDRESS);
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function spend(microdollars: number, createdAt: string = NOW.toISOString()) {
  recordModelCall(database, {
    feature: "scoring",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    inputTokens: 1,
    outputTokens: 1,
    costMicrodollars: microdollars,
    postingId: undefined,
    createdAt,
  });
}

function run(
  claude: ReturnType<typeof claudeStub>,
  payload: Record<string, unknown> = { postingId },
  now: Date = NOW,
): Promise<void> {
  return createReadListing(dependenciesFor(noReaderClient(), claude))(
    database,
    now,
    payload,
  );
}

describe("over the model budget", () => {
  test("makes the listing missing at once with the skip text, makes no call, records no row and queues nothing", async () => {
    spend(ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(claude.create).not.toHaveBeenCalled();
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      reader: null,
      attempts: 1,
      last_error: SKIPPED_TEXT,
    });
    expect(modelCalls(database)).toHaveLength(1);
    expect(tasksOf(database)).toHaveLength(1);
  });

  test("is skipped when the spend is past the allowance too", async () => {
    spend(ALLOWANCE_MICRODOLLARS + 1);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(claude.create).not.toHaveBeenCalled();
    expect(listingOf(database, postingId)).toMatchObject({
      last_error: SKIPPED_TEXT,
    });
  });

  test("is skipped when the daily cap is 0, however little is spent", async () => {
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await createReadListing(dependenciesFor(noReaderClient(), claude, 0))(
      database,
      NOW,
      { postingId },
    );

    expect(claude.create).not.toHaveBeenCalled();
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      last_error: SKIPPED_TEXT,
    });
  });

  test("still calls Claude for a task that says ignoreBudget, and the call counts in the spend", async () => {
    spend(ALLOWANCE_MICRODOLLARS + 10_000_000);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude, { postingId, ignoreBudget: true });

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      reader: "claude",
    });
    expect(modelCalls(database)).toHaveLength(2);
  });

  test("is not ignored by an ignoreBudget that is not true", async () => {
    spend(ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude, { postingId, ignoreBudget: "true" });

    expect(claude.create).not.toHaveBeenCalled();
  });
});

describe("within the model budget", () => {
  test("calls Claude while the available budget is above 0, even when the call takes the spend past the allowance", async () => {
    spend(ALLOWANCE_MICRODOLLARS - 1);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
    });
    const total = database
      .prepare("SELECT sum(cost_microdollars) AS spent FROM model_call")
      .get() as { spent: number };
    expect(total.spent).toBe(ALLOWANCE_MICRODOLLARS + 449);
  });

  test("counts a quiet day's allowance forward", async () => {
    spend(ALLOWANCE_MICRODOLLARS - 1, "2026-12-02T08:00:00.000Z");
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
  });

  test("does not count last month's spend, and starts a new month fresh from December to January", async () => {
    spend(150_000_000, "2026-12-31T23:59:59.999Z");
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude, { postingId }, new Date("2027-01-01T00:00:00.000Z"));

    expect(claude.create).toHaveBeenCalledTimes(1);
  });
});

describe("Claude returns details", () => {
  test("sets the listing read with the details, the claude reader and the time, and queues nothing", async () => {
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      reader: "claude",
      attempts: 1,
      is_open: 1,
      location_text: "Remote, United States",
      salary_minimum_cents: 12_000_000,
      salary_maximum_cents: 15_000_000,
      salary_period: "year",
      salary_currency: "USD",
      description: "A hand-made job description for tests.",
      industry: "Software",
      last_error: null,
      read_at: NOW.toISOString(),
    });
    expect(tasksOf(database)).toHaveLength(1);
  });

  test("records one cost row, for the posting, with the handler's time", async () => {
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    expect(modelCalls(database)).toEqual([
      {
        id: 1,
        feature: "listing_reading",
        provider: "anthropic",
        model: "claude-haiku-5-5",
        input_tokens: 2000,
        output_tokens: 500,
        cache_write_tokens: null,
        cache_read_tokens: null,
        cost_microdollars: 450,
        posting_id: postingId,
        created_at: NOW.toISOString(),
      },
    ]);
  });

  test("gives Claude the page's title and text in a listing element that names the address", async () => {
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);

    const [params] = claude.create.mock.calls[0];
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.messages[0].content).toBe(
      `<listing url="${NO_READER_ADDRESS}">An invented job page.</listing>`,
    );
  });

  test("makes the call outside any transaction", async () => {
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));
    let isInTransaction: boolean | undefined;
    claude.create.mockImplementationOnce(() => {
      isInTransaction = database.isTransaction;
      return Promise.resolve(claudeAnswer(JOB_LISTING_ANSWER));
    });

    await run(claude);

    expect(isInTransaction).toBe(false);
  });
});

describe("Claude finds no job listing", () => {
  test("makes the listing missing at once with its error, and queues nothing", async () => {
    const claude = claudeStub(
      claudeAnswer({ ...JOB_LISTING_ANSWER, isJobListing: false }),
    );

    await run(claude);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      reader: null,
      attempts: 1,
      last_error: "Claude found no job listing on the page.",
    });
    expect(tasksOf(database)).toHaveLength(1);
    expect(modelCalls(database)).toHaveLength(1);
  });
});

describe("an answer that cannot be used", () => {
  test.each([
    ["a refusal", claudeAnswer({}, { stop_reason: "refusal" })],
    ["a cut-off answer", claudeAnswer({}, { stop_reason: "max_tokens" })],
    [
      "text that is not JSON",
      claudeAnswer({}, { content: [{ type: "text", text: "Sorry." }] }),
    ],
  ])(
    "after %s makes the listing missing at once, records the cost and queues nothing",
    async (_name, reply) => {
      await run(claudeStub(reply));

      expect(listingOf(database, postingId)).toMatchObject({
        read_status: "missing",
        attempts: 1,
        last_error: "Claude's answer could not be used.",
      });
      expect(tasksOf(database)).toHaveLength(1);
      expect(modelCalls(database)).toHaveLength(1);
    },
  );
});

describe("any other error from the Claude call", () => {
  test("on the 1st, 2nd and 3rd try keeps the listing waiting, counts the try, keeps the message and queues the next try 1, 4 and 19 hours on", async () => {
    const hours = [1, 4, 19];
    let now = NOW;
    for (const [index, wait] of hours.entries()) {
      await run(
        claudeStub(new Error(`The API answered 529 (${String(index)}).`)),
        { postingId },
        now,
      );

      expect(listingOf(database, postingId)).toMatchObject({
        read_status: "waiting",
        attempts: index + 1,
        last_error: `The API answered 529 (${String(index)}).`,
      });
      expect(tasksOf(database).at(-1)?.run_after).toBe(
        hoursAfter(now, wait).toISOString(),
      );
      now = hoursAfter(now, wait);
    }
    expect(tasksOf(database)).toHaveLength(4);
    expect(modelCalls(database)).toEqual([]);
  });

  test("on the 4th try makes the listing missing, with attempts 4 and the error, and queues nothing", async () => {
    let now = NOW;
    for (const wait of [1, 4, 19]) {
      await run(claudeStub(new Error("The API is down.")), { postingId }, now);
      now = hoursAfter(now, wait);
    }

    await run(
      claudeStub(new Error("The API is still down.")),
      { postingId },
      now,
    );

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      attempts: 4,
      last_error: "The API is still down.",
    });
    expect(tasksOf(database)).toHaveLength(4);
  });

  test("cuts the message to 500 characters", async () => {
    await run(claudeStub(new Error("x".repeat(800))));

    expect((listingOf(database, postingId).last_error as string).length).toBe(
      ERROR_LIMIT,
    );
  });

  test("queues the next try with the same ignoreBudget as the task that failed", async () => {
    await run(claudeStub(new Error("The API is down.")), {
      postingId,
      ignoreBudget: true,
    });
    await run(claudeStub(new Error("The API is down.")), { postingId });

    expect(payloadsOf(database)).toEqual([
      { postingId },
      { postingId, ignoreBudget: true },
      { postingId },
    ]);
  });

  test("lets a later try that carries ignoreBudget run past the allowance", async () => {
    await run(claudeStub(new Error("The API is down.")), {
      postingId,
      ignoreBudget: true,
    });
    spend(ALLOWANCE_MICRODOLLARS * 2);
    const next = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(next, payloadsOf(database).at(-1) as Record<string, unknown>);

    expect(next.create).toHaveBeenCalledTimes(1);
    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "read",
      attempts: 2,
    });
  });
});

describe("running twice", () => {
  test("calls Claude once and stores nothing twice", async () => {
    const claude = claudeStub(
      claudeAnswer(JOB_LISTING_ANSWER),
      claudeAnswer({ ...JOB_LISTING_ANSWER, description: "A second one." }),
    );

    await run(claude);
    await run(claude);

    expect(claude.create).toHaveBeenCalledTimes(1);
    expect(modelCalls(database)).toHaveLength(1);
    expect(database.prepare("SELECT * FROM listing").all()).toHaveLength(1);
    expect(listingOf(database, postingId)).toMatchObject({
      attempts: 1,
      description: "A hand-made job description for tests.",
    });
  });

  test("calls nothing for a listing that was skipped", async () => {
    spend(ALLOWANCE_MICRODOLLARS);
    const claude = claudeStub(claudeAnswer(JOB_LISTING_ANSWER));

    await run(claude);
    await run(claude);

    expect(claude.create).not.toHaveBeenCalled();
    expect(listingOf(database, postingId)).toMatchObject({ attempts: 1 });
  });

  test("stores nothing when the listing stopped waiting while Claude was reading", async () => {
    const claude = claudeStub();
    claude.create.mockImplementationOnce(() => {
      database
        .prepare(
          "UPDATE listing SET read_status = 'missing', last_error = 'Ended meanwhile.' WHERE posting_id = ?",
        )
        .run(postingId);
      return Promise.resolve(claudeAnswer(JOB_LISTING_ANSWER));
    });

    await run(claude);

    expect(listingOf(database, postingId)).toMatchObject({
      read_status: "missing",
      reader: null,
      description: null,
      last_error: "Ended meanwhile.",
    });
  });
});

describe("a refused page on a task that says ignoreBudget", () => {
  test("queues the next try with the same ignoreBudget", async () => {
    await createReadListing(
      dependenciesFor(answering({ status: 503 }), claudeStub()),
    )(database, NOW, { postingId, ignoreBudget: true });

    expect(payloadsOf(database)).toEqual([
      { postingId },
      { postingId, ignoreBudget: true },
    ]);
  });
});
