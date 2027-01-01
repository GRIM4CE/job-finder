import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { askClaude, type ClaudeRequest } from "../ask-claude.ts";
import { chooseClaudeClient } from "../claude-client.ts";
import {
  createFakeClaudeClient,
  FAKE_LISTING_DESCRIPTION,
  fakePostingRead,
  fakeResumeReview,
} from "../fake-claude-client.ts";
import { NOW } from "./claude-stub.ts";

const REQUEST: ClaudeRequest = {
  feature: "listing_reading",
  model: "claude-haiku-5-5",
  effort: "low",
  maxTokens: 8000,
  system: "A system prompt.",
  userText: "A page.",
  schema: {},
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

describe("the fake Claude client", () => {
  test("answers a listing_reading request with its fixed answer and records 450 microdollars", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    const answer = await askClaude(client, REQUEST);

    expect(answer).toEqual({
      isJobListing: true,
      isOpen: true,
      locationText: "Remote, United States",
      salaryMinimum: 120_000,
      salaryMaximum: 150_000,
      salaryPeriod: "year",
      salaryCurrency: "USD",
      description: FAKE_LISTING_DESCRIPTION,
      industry: "Software",
      title: "Platform Engineer",
      company: "Kestrel Works",
    });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      {
        feature: "listing_reading",
        input_tokens: 2000,
        output_tokens: 500,
        cost_microdollars: 450,
      },
    ]);
  });

  test("answers a scoring request with 91, 86 and 88 and a sentence for each, and records 32,000 microdollars", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "scoring",
      model: "claude-opus-5-6",
    });

    expect(answer).toMatchObject({
      canDo: 91,
      wantIt: 86,
      worthApplying: 88,
      summary:
        "Own the editor and sharing features end to end in a small product team.",
      summarySections: {
        theCompany: [],
        theJob: [expect.any(String)],
        payAndBenefits: [expect.any(String), expect.any(String)],
      },
    });
    expect(answer).not.toHaveProperty("techTags");
    const { reasons } = answer as { reasons: Record<string, string> };
    expect(Object.keys(reasons).toSorted()).toEqual([
      "canDo",
      "wantIt",
      "worthApplying",
    ]);
    for (const reason of Object.values(reasons)) {
      expect(reason.trim()).not.toBe("");
    }
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      {
        feature: "scoring",
        model: "claude-opus-5-6",
        input_tokens: 3000,
        output_tokens: 1000,
        cost_microdollars: 32_000,
      },
    ]);
  });

  test("given a cachedText, reads the two blocks joined and answers with 500 input, 0 written and 2,500 read tokens", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "deep_read",
      cachedText: "<posting>\nTitle: Engineer\n\nAbout",
      userText: " the team\n</posting>",
    });

    expect(answer).toMatchObject({
      asks: expect.arrayContaining([
        expect.objectContaining({ quotes: ["About the team"] }),
      ]) as unknown,
    });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      {
        input_tokens: 500,
        output_tokens: 500,
        cache_write_tokens: 0,
        cache_read_tokens: 2500,
      },
    ]);
  });

  test("answers a deep_read request from the posting it was sent, and records 450 microdollars", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    const userText =
      "<posting>\nTitle: Engineer\nCompany: Northwind Labs\n\nAbout the team\n\nWe build.\n</posting>";

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "deep_read",
      userText,
    });

    expect(answer).toEqual(fakePostingRead(userText));
    expect(fakePostingRead(userText).asks[0]).toEqual({
      name: "frontend development",
      type: "experience",
      label: "required",
      quotes: ["About the team"],
      skill: "frontend development",
    });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      { feature: "deep_read", cost_microdollars: 450 },
    ]);
  });

  test("answers a deep_read_on_save request with the facts and one must-have more, from the last line, and records 32,000 microdollars", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    const userText =
      "<posting>\nTitle: Engineer\nCompany: Northwind Labs\n\nAbout the team\n\nWe build.\n\n</posting>";

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "deep_read_on_save",
      model: "claude-opus-5-6",
      userText,
    });

    const arrival = fakePostingRead(userText);
    expect(answer).toEqual({
      ...arrival,
      framework_lead: "react",
      job_group: "senior_frontend",
      clean_title: "Senior Frontend Engineer",
      asks: [
        ...arrival.asks,
        {
          name: "problem solving",
          type: "people",
          label: "required",
          quotes: ["We build."],
          skill: "problem solving",
        },
      ],
    });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      { feature: "deep_read_on_save", cost_microdollars: 32_000 },
    ]);
  });

  test("gives no ask, knockout or instruction for an unreadable posting", () => {
    expect(fakePostingRead("Unreadable posting", "save").asks).toEqual([]);
    expect(fakePostingRead("Unreadable posting")).toEqual({
      asks: [],
      knockouts: [],
      cares_about_ai: false,
      apply_directions: [],
      shady_requests: [],
    });
  });

  test("answers a resume_review request with a weak fit on bullet 1 and the posting's first long word the rest does not hold", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    const userText = [
      "<posting>\nWe want React engineers.\nRespect accessibility.\n</posting>",
      "BULLETS\n1. [Engineer] Built the screens our engineers use.",
    ].join("\n\n");

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "resume_review",
      model: "claude-opus-5-6",
      userText,
    });

    expect(answer).toMatchObject({
      comments: [
        { kind: "weak_fit", about: "bullet", bullet: 1, keyword: null },
        {
          kind: "missing_keyword",
          about: "keyword",
          bullet: null,
          keyword: "Respect",
        },
      ],
    });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      { feature: "resume_review", cost_microdollars: 32_000 },
    ]);
  });

  test("leaves the keyword comment out when the rest holds every long word of the posting", () => {
    const userText =
      "<posting>\nReact engineers.\n</posting>\n\nSKILLS\nRoles: Engineers";

    expect(fakeResumeReview(userText).comments).toHaveLength(1);
  });

  test.each([
    ["A frontend job.", 80],
    ["This job fits nobody who reads it.", 10],
  ])("sorts %j with a fit of %i, and records the call", async (text, fit) => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "board_sorting",
      userText: text,
    });

    expect(answer).toEqual({ isOpenToHome: "yes", ruledOut: "", fit });
    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      { feature: "board_sorting", model: "claude-haiku-5-5" },
    ]);
  });

  test("splits a post of a job board by its lines that start with Role:", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    const post = [
      "Larkspur Labs | Remote",
      "Role: Frontend Engineer | Toronto",
      "We also need a Role: in the middle of a line.",
      "Role: Jester, which fits nobody",
    ].join("\n");

    const answer = await askClaude(client, {
      ...REQUEST,
      feature: "board_sorting",
      userText: `<person>\nText.\n</person>\n\n<posting>\nDescription: ${post}\n</posting>`,
    });

    const sorted = { salary: null, isOpenToHome: "yes", ruledOut: "" };
    expect(answer).toEqual({
      company: "Larkspur Labs",
      roles: [
        { ...sorted, title: "Frontend Engineer", location: "Toronto", fit: 80 },
        {
          ...sorted,
          title: "Jester, which fits nobody",
          location: "",
          fit: 10,
        },
      ],
    });
  });

  test("throws for any other feature, and records nothing", async () => {
    const client = createFakeClaudeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    await expect(
      askClaude(client, { ...REQUEST, feature: "location_check" }),
    ).rejects.toThrow(/location_check/);

    expect(database.prepare("SELECT * FROM model_call").all()).toEqual([]);
  });
});

describe("chooseClaudeClient", () => {
  test("builds the fake client when the settings say fake, with no key", async () => {
    const client = chooseClaudeClient({
      claudeClient: "fake",
      apiKey: "",
      dailyCapDollars: 5,
    })({ database, now: NOW, postingId: undefined });

    await expect(askClaude(client, REQUEST)).resolves.toMatchObject({
      isJobListing: true,
    });
  });

  test("builds a real client with a made-up key without sending anything", () => {
    const client = chooseClaudeClient({
      claudeClient: "real",
      apiKey: "a-made-up-key",
      dailyCapDollars: 5,
    })({ database, now: NOW, postingId: undefined });

    expect(client.context.now).toBe(NOW);
    expect(Object.keys(client.messages)).toEqual(["create"]);
  });
});
