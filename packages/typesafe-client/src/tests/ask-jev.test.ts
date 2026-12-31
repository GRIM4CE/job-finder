import type { Database } from "@job-finder/database/database-connection";
import { insertPosting } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { askJev, type JevAsk } from "../ask-jev.ts";
import { createRealTypeSafeClient } from "../typesafe-client.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");
const API_KEY = "a-made-up-key";

const REQUEST: JevAsk<"first" | "second"> = {
  feature: "location_check",
  model: "jev-1.16.0",
  state: { listing: { location: "Remote" } },
  questions: {
    first: {
      type: "noul",
      instructions: "Is it the first?",
      criteria: { true: "It is.", false: "It is not." },
    },
    second: {
      type: "noul",
      instructions: "Is it the second?",
      criteria: { true: "It is.", false: "It is not." },
    },
  },
};

function body(overrides: Record<string, unknown> = {}): unknown {
  return {
    model: "jev-1.16.0",
    answers: {
      first: { type: "noul", noul: 0.25 },
      second: { type: "noul", noul: 0.75 },
    },
    usage: { input_tokens: 1000, output_tokens: 12 },
    ...overrides,
  };
}

let database: Database;
let postingId: number;

beforeEach(() => {
  database = openTestDatabase();
  postingId = insertPosting(database, {
    canonicalKey: "a",
    title: "Title",
    company: "Northwind Labs",
    location: undefined,
    url: undefined,
    firstSeenAt: NOW.toISOString(),
    lastSeenAt: NOW.toISOString(),
  }).id;
});

afterEach(() => {
  vi.unstubAllGlobals();
  database.close();
});

function stubFetch(...replies: (Response | Error)[]) {
  const queue = [...replies];
  const fetchStub = vi.fn<typeof fetch>(() => {
    const next = queue.shift();
    if (next === undefined) {
      return Promise.reject(new Error("The stub has no more replies."));
    }
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status });
}

function clientOf(hasPosting = true) {
  return createRealTypeSafeClient(API_KEY, {
    database,
    now: NOW,
    postingId: hasPosting ? postingId : undefined,
  });
}

function rows() {
  return database.prepare("SELECT * FROM model_call").all();
}

describe("askJev", () => {
  test("posts the model, the state and the questions with the key to the System One endpoint", async () => {
    const fetchStub = stubFetch(json(body()));

    await askJev(clientOf(), REQUEST);

    expect(fetchStub).toHaveBeenCalledTimes(1);
    const [address, init] = fetchStub.mock.calls[0];
    expect(address).toBe("https://api.typesafe.ai/v1/systemone");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      model: "jev-1.16.0",
      state: REQUEST.state,
      questions: REQUEST.questions,
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  test("records a model_call row with provider typesafe, and returns the model and the probabilities", async () => {
    stubFetch(json(body()));

    const result = await askJev(clientOf(), REQUEST);

    expect(result).toEqual({
      model: "jev-1.16.0",
      answers: { first: 0.25, second: 0.75 },
    });
    expect(rows()).toEqual([
      {
        id: 1,
        feature: "location_check",
        provider: "typesafe",
        model: "jev-1.16.0",
        input_tokens: 1000,
        output_tokens: 12,
        cache_write_tokens: null,
        cache_read_tokens: null,
        cost_microdollars: 42,
        posting_id: postingId,
        created_at: NOW.toISOString(),
      },
    ]);
  });

  test("rounds a fraction of a microdollar up", async () => {
    stubFetch(json(body({ usage: { input_tokens: 1001, output_tokens: 0 } })));

    await askJev(clientOf(), REQUEST);

    expect(rows()).toMatchObject([{ cost_microdollars: 43 }]);
  });

  test("records the model that answered, and no posting when the client has none", async () => {
    stubFetch(json(body()));

    await askJev(clientOf(false), REQUEST);

    expect(rows()).toMatchObject([{ model: "jev-1.16.0", posting_id: null }]);
  });

  test.each([
    ["a 429", () => new Response("Slow down.", { status: 429 }), /429/],
    ["a 500", () => new Response("Broken.", { status: 500 }), /500/],
    [
      "a missing noul",
      () => json(body({ answers: { first: { type: "noul", noul: 0.5 } } })),
      /second/,
    ],
    [
      "a noul that is not a number",
      () =>
        json(
          body({
            answers: {
              first: { type: "noul", noul: "high" },
              second: { type: "noul", noul: 0.5 },
            },
          }),
        ),
      /first/,
    ],
    [
      "a model with no price",
      () => json(body({ model: "jev-9.9.9" })),
      /jev-9.9.9/,
    ],
    ["a network error", () => new Error("The network is down."), /network/],
  ])("on %s throws and records no row", async (_name, reply, message) => {
    stubFetch(reply());

    await expect(askJev(clientOf(), REQUEST)).rejects.toThrow(message);

    expect(rows()).toEqual([]);
  });

  test("says the answer was not JSON when a success answer is not JSON", async () => {
    stubFetch(new Response("<html>", { status: 200 }));

    await expect(askJev(clientOf(), REQUEST)).rejects.toThrow(
      "TypeSafe's answer was not JSON.",
    );
    expect(rows()).toEqual([]);
  });

  test("puts the status and the first 500 characters of the response text in the error", async () => {
    stubFetch(new Response("x".repeat(600), { status: 503 }));

    await expect(askJev(clientOf(), REQUEST)).rejects.toThrow(
      `TypeSafe returned 503: ${"x".repeat(500)}`,
    );
    stubFetch(new Response("x".repeat(600), { status: 503 }));
    await expect(askJev(clientOf(), REQUEST)).rejects.toThrow(
      expect.not.stringContaining("x".repeat(501)),
    );
  });

  test("never puts the key in an error message", async () => {
    stubFetch(new Response("Denied.", { status: 401 }));

    await expect(askJev(clientOf(), REQUEST)).rejects.toThrow(
      expect.not.stringContaining(API_KEY),
    );
  });

  test("throws for a model with no price before sending anything", async () => {
    const fetchStub = stubFetch(json(body()));

    await expect(
      askJev(clientOf(), { ...REQUEST, model: "jev-latest" }),
    ).rejects.toThrow(/jev-latest/);

    expect(fetchStub).not.toHaveBeenCalled();
  });
});
