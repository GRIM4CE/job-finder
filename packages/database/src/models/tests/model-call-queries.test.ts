import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Database } from "../../database-connection.ts";
import { insertPosting } from "../../jobs/posting-queries.ts";
import { openTestDatabase } from "../../test-database.ts";
import {
  countMonthCalls,
  findLatestCacheUse,
  type ModelCallFeature,
  type NewModelCall,
  recordModelCall,
  sumMonthSpend,
} from "../model-call-queries.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function call(overrides: Partial<NewModelCall> = {}): NewModelCall {
  return {
    feature: "listing_reading",
    provider: "anthropic",
    model: "claude-haiku-5-5",
    inputTokens: 2000,
    outputTokens: 500,
    costMicrodollars: 450,
    postingId: undefined,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function addPostingRow(): number {
  return insertPosting(database, {
    canonicalKey: "a",
    title: "Title",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  }).id;
}

describe("recordModelCall", () => {
  test("inserts a row with every column and returns it", () => {
    const postingId = addPostingRow();

    const row = recordModelCall(database, call({ postingId }));

    expect(row).toEqual({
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
    });
  });

  test("stores a token count or a posting that is undefined as null", () => {
    const row = recordModelCall(
      database,
      call({ inputTokens: undefined, outputTokens: undefined }),
    );

    expect(row).toMatchObject({
      input_tokens: null,
      output_tokens: null,
      posting_id: null,
    });
  });

  test("stores the tokens written to the prompt cache and read from it", () => {
    const row = recordModelCall(
      database,
      call({ cacheWriteTokens: 3000, cacheReadTokens: 0 }),
    );

    expect(row).toMatchObject({
      cache_write_tokens: 3000,
      cache_read_tokens: 0,
    });
  });

  test("refuses a feature or a provider the contract does not name", () => {
    expect(() =>
      recordModelCall(
        database,
        call({ feature: "chatting" as ModelCallFeature }),
      ),
    ).toThrow(/CHECK/);
    expect(() =>
      recordModelCall(database, call({ provider: "openai" as never })),
    ).toThrow(/CHECK/);
  });

  test("refuses a posting that does not exist", () => {
    expect(() => recordModelCall(database, call({ postingId: 99 }))).toThrow(
      /FOREIGN KEY/,
    );
  });
});

describe("sumMonthSpend", () => {
  test("is 0 for an empty table", () => {
    expect(sumMonthSpend(database, NOW)).toBe(0);
  });

  test("adds the cost of every call in the UTC month of now", () => {
    recordModelCall(database, call({ costMicrodollars: 450 }));
    recordModelCall(
      database,
      call({
        feature: "scoring",
        costMicrodollars: 1_000_000,
        createdAt: "2026-12-01T00:00:00.000Z",
      }),
    );
    recordModelCall(
      database,
      call({
        costMicrodollars: 7,
        createdAt: "2026-12-31T23:59:59.999Z",
      }),
    );

    expect(sumMonthSpend(database, NOW)).toBe(1_000_457);
  });

  test("leaves out the last moment of the month before and the first moment of the month after", () => {
    recordModelCall(
      database,
      call({
        costMicrodollars: 100,
        createdAt: "2026-11-30T23:59:59.999Z",
      }),
    );
    recordModelCall(
      database,
      call({ costMicrodollars: 200, createdAt: "2027-01-01T00:00:00.000Z" }),
    );
    recordModelCall(database, call({ costMicrodollars: 5 }));

    expect(sumMonthSpend(database, NOW)).toBe(5);
  });

  test("reads December as ending at the start of the next January, and January as starting there", () => {
    recordModelCall(
      database,
      call({ costMicrodollars: 300, createdAt: "2026-12-31T23:59:59.999Z" }),
    );
    recordModelCall(
      database,
      call({ costMicrodollars: 40, createdAt: "2027-01-01T00:00:00.000Z" }),
    );

    expect(sumMonthSpend(database, new Date("2026-12-31T23:59:59.999Z"))).toBe(
      300,
    );
    expect(sumMonthSpend(database, new Date("2027-01-01T00:00:00.000Z"))).toBe(
      40,
    );
  });

  test("reads the month in UTC, whatever the clock's own zone", () => {
    recordModelCall(
      database,
      call({ costMicrodollars: 9, createdAt: "2026-12-01T00:30:00.000Z" }),
    );

    expect(sumMonthSpend(database, new Date("2026-12-01T00:30:00.000Z"))).toBe(
      9,
    );
    expect(sumMonthSpend(database, new Date("2026-11-30T23:30:00.000Z"))).toBe(
      0,
    );
  });
});

describe("countMonthCalls", () => {
  test("is 0 for an empty table", () => {
    expect(countMonthCalls(database, NOW, "listing_reading")).toBe(0);
  });

  test("counts only the feature's calls in the UTC month of now", () => {
    recordModelCall(database, call());
    recordModelCall(database, call({ createdAt: "2026-12-01T00:00:00.000Z" }));
    recordModelCall(database, call({ feature: "scoring" }));
    recordModelCall(database, call({ createdAt: "2026-11-30T23:59:59.999Z" }));
    recordModelCall(database, call({ createdAt: "2027-01-01T00:00:00.000Z" }));

    expect(countMonthCalls(database, NOW, "listing_reading")).toBe(2);
    expect(countMonthCalls(database, NOW, "scoring")).toBe(1);
    expect(countMonthCalls(database, NOW, "location_check")).toBe(0);
  });
});

describe("findLatestCacheUse", () => {
  const EARLIER = "2026-12-11T11:58:00.000Z";

  function scoring(overrides: Partial<NewModelCall>): void {
    recordModelCall(database, call({ feature: "scoring", ...overrides }));
  }

  test("is undefined with no call of the feature", () => {
    recordModelCall(database, call({ cacheReadTokens: 2500 }));

    expect(findLatestCacheUse(database, "scoring")).toBeUndefined();
  });

  test.each([
    ["wrote to the cache", { cacheWriteTokens: 3000, cacheReadTokens: 0 }],
    ["read from it", { cacheWriteTokens: 0, cacheReadTokens: 2500 }],
  ])("gives the time of the newest call that %s", (_name, counts) => {
    scoring({ ...counts, createdAt: NOW.toISOString() });
    scoring({ createdAt: EARLIER });

    expect(findLatestCacheUse(database, "scoring")).toBe(NOW.toISOString());
  });

  test.each([
    ["no counts", {}],
    ["counts of 0", { cacheWriteTokens: 0, cacheReadTokens: 0 }],
  ])(
    "is undefined when the newest call has %s, though an older one used the cache",
    (_name, counts) => {
      scoring({ cacheReadTokens: 2500, createdAt: EARLIER });
      scoring({ ...counts, createdAt: NOW.toISOString() });

      expect(findLatestCacheUse(database, "scoring")).toBeUndefined();
    },
  );
});
