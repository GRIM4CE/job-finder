import type { Database } from "@job-finder/database/database-connection";
import { sumMonthSpend } from "@job-finder/database/model-call-queries";
import { insertPosting } from "@job-finder/database/posting-queries";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  askClaude,
  type ClaudeRequest,
  UnusableAnswerError,
} from "../ask-claude.ts";
import { answerOf, NOW, stubClient } from "./claude-stub.ts";

const SCHEMA = {
  type: "object",
  properties: { isJobListing: { type: "boolean" } },
  required: ["isJobListing"],
  additionalProperties: false,
};

const REQUEST: ClaudeRequest = {
  feature: "listing_reading",
  model: "claude-haiku-5-5",
  effort: "low",
  maxTokens: 8000,
  system: "A system prompt.",
  userText: "A page.",
  schema: SCHEMA,
};

const CACHED_USAGE = {
  input_tokens: 500,
  output_tokens: 1000,
  cache_creation_input_tokens: 3000,
  cache_read_input_tokens: 5000,
};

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
  database.close();
});

function rows() {
  return database.prepare("SELECT * FROM model_call").all();
}

describe("askClaude", () => {
  test("calls messages.create with the model, the limit, the system prompt, one user message and the JSON schema, and leaves thinking unset", async () => {
    const { client, create } = stubClient(database, [
      answerOf({ isJobListing: true }),
    ]);

    await askClaude(client, REQUEST);

    expect(create).toHaveBeenCalledTimes(1);
    const [params, details] = create.mock.calls[0];
    expect(params).toEqual({
      model: "claude-haiku-5-5",
      max_tokens: 8000,
      system: "A system prompt.",
      messages: [{ role: "user", content: "A page." }],
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: SCHEMA },
      },
    });
    expect(params).not.toHaveProperty("thinking");
    expect(details).toEqual({ feature: "listing_reading" });
  });

  test("with a cachedText sends it and the user text as two blocks, the first marked for the cache", async () => {
    const { client, create } = stubClient(database, [answerOf({})]);

    await askClaude(client, { ...REQUEST, cachedText: "A start. " });

    expect(create.mock.calls[0][0].messages).toEqual([
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "A start. ",
            cache_control: { type: "ephemeral" },
          },
          { type: "text", text: "A page." },
        ],
      },
    ]);
  });

  test.each([
    ["an answer that is used", "end_turn", "fulfilled"],
    ["an answer that cannot be used", "refusal", "rejected"],
  ])(
    "records the four counts Anthropic gave, and their cost, for %s",
    async (_name, stopReason, status) => {
      const { client } = stubClient(database, [
        answerOf({}, { stop_reason: stopReason, usage: CACHED_USAGE }),
      ]);

      const [outcome] = await Promise.allSettled([askClaude(client, REQUEST)]);

      expect(outcome.status).toBe(status);
      expect(rows()).toMatchObject([
        {
          input_tokens: 500,
          output_tokens: 1000,
          cache_write_tokens: 3000,
          cache_read_tokens: 5000,
          cost_microdollars: 975,
        },
      ]);
    },
  );

  test("counts a cached call in the month's spend at its own price", async () => {
    const { client } = stubClient(database, [
      answerOf(
        {},
        {
          usage: {
            input_tokens: 500,
            output_tokens: 1000,
            cache_creation_input_tokens: 0,
            cache_read_input_tokens: 2500,
          },
        },
      ),
    ]);

    await askClaude(client, { ...REQUEST, model: "claude-opus-5-6" });

    expect(sumMonthSpend(database, NOW)).toBe(22_500);
  });

  test("records a model_call row with the tokens, cost, posting and time, and returns the parsed answer", async () => {
    const { client } = stubClient(
      database,
      [answerOf({ isJobListing: true })],
      postingId,
    );

    const answer = await askClaude(client, REQUEST);

    expect(answer).toEqual({ isJobListing: true });
    expect(rows()).toEqual([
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

  test("records no posting when the client has none", async () => {
    const { client } = stubClient(database, [answerOf({})]);

    await askClaude(client, REQUEST);

    expect(rows()).toMatchObject([{ posting_id: null }]);
  });

  test.each([
    ["a refusal", answerOf({}, { stop_reason: "refusal" })],
    ["a max_tokens stop", answerOf({}, { stop_reason: "max_tokens" })],
    [
      "a schema_enforcement_failed stop with valid JSON",
      answerOf(
        { isJobListing: true },
        { stop_reason: "schema_enforcement_failed" },
      ),
    ],
    [
      "text that is not JSON",
      answerOf({}, { content: [{ type: "text", text: "Not JSON." }] }),
    ],
    ["an answer with no text", answerOf({}, { content: [] })],
  ])(
    "on %s records the row and throws UnusableAnswerError",
    async (_name, reply) => {
      const { client } = stubClient(database, [reply], postingId);

      await expect(askClaude(client, REQUEST)).rejects.toBeInstanceOf(
        UnusableAnswerError,
      );

      expect(rows()).toMatchObject([
        { cost_microdollars: 450, posting_id: postingId },
      ]);
    },
  );

  test("on an SDK error records no row and passes the error on unchanged", async () => {
    const failure = new Error("The API answered 529.");
    const { client } = stubClient(database, [failure]);

    await expect(askClaude(client, REQUEST)).rejects.toBe(failure);

    expect(rows()).toEqual([]);
  });

  test("throws for a model with no price before sending anything", async () => {
    const { client, create } = stubClient(database, [answerOf({})]);

    await expect(
      askClaude(client, { ...REQUEST, model: "claude-sonnet-5-5" }),
    ).rejects.toThrow(/claude-sonnet-5-5/);

    expect(create).not.toHaveBeenCalled();
    expect(rows()).toEqual([]);
  });
});
