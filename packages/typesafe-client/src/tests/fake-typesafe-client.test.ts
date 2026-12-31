import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { askJev, type JevAsk } from "../ask-jev.ts";
import { chooseTypeSafeClient, type JevQuestion } from "../typesafe-client.ts";
import { createFakeTypeSafeClient } from "../fake-typesafe-client.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

const QUESTION: JevQuestion = {
  type: "noul",
  instructions: "A question.",
  criteria: { true: "Yes.", false: "No." },
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function ask(location: string | undefined, feature = "location_check") {
  const client = createFakeTypeSafeClient({
    database,
    now: NOW,
    postingId: undefined,
  });
  return askJev(client, {
    feature,
    model: "jev-1.16.0",
    state: { listing: location === undefined ? {} : { location } },
    questions: {
      applicant_country_accepted: QUESTION,
      in_person_reachable: QUESTION,
    },
  } as JevAsk<"applicant_country_accepted" | "in_person_reachable">);
}

describe("the fake TypeSafe client", () => {
  test.each([
    ["Germany only", 0.05, 0.9],
    ["Remote, United States", 0.95, 0.95],
    ["Berlin", 0.9, 0.9],
    [undefined, 0.9, 0.9],
  ])("answers %s with %s and %s", async (location, accepted, reachable) => {
    const result = await ask(location);

    expect(result.answers).toEqual({
      applicant_country_accepted: accepted,
      in_person_reachable: reachable,
    });
  });

  test("reports jev-1.16.0 and 1,000 input tokens, which cost 42 microdollars", async () => {
    await ask("Germany only");

    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      {
        model: "jev-1.16.0",
        input_tokens: 1000,
        output_tokens: 0,
        cost_microdollars: 42,
      },
    ]);
  });

  test("answers only the questions it is asked", async () => {
    const client = createFakeTypeSafeClient({
      database,
      now: NOW,
      postingId: undefined,
    });

    const result = await askJev(client, {
      feature: "location_check",
      model: "jev-1.16.0",
      state: {},
      questions: { applicant_country_accepted: QUESTION },
    });

    expect(result.answers).toEqual({ applicant_country_accepted: 0.9 });
  });

  test("throws for any other feature and for a question it has no answer for", async () => {
    await expect(ask("Germany only", "scoring")).rejects.toThrow(/scoring/);
    const client = createFakeTypeSafeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    await expect(
      askJev(client, {
        feature: "location_check",
        model: "jev-1.16.0",
        state: {},
        questions: { other: QUESTION },
      }),
    ).rejects.toThrow(/other/);
  });
});

describe("chooseTypeSafeClient", () => {
  test("builds the fake client without a key when the choice is fake", async () => {
    const create = chooseTypeSafeClient({ typesafeClient: "fake", apiKey: "" });
    const client = create({ database, now: NOW, postingId: undefined });

    const answer = await client.systemOne.ask(
      { model: "jev-1.16.0", state: {}, questions: {} },
      { feature: "location_check" },
    );

    expect(answer).toMatchObject({ model: "jev-1.16.0" });
  });
});

describe("the fake TypeSafe client, for agency_check", () => {
  function askAgency(description: unknown, id = "other_employer") {
    const client = createFakeTypeSafeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    return askJev(client, {
      feature: "agency_check",
      model: "jev-1.16.0",
      state: { company: "Lumen Staffing", description },
      questions: { [id]: QUESTION },
    });
  }

  test.each([
    ["Our client is a bank.", 0.95],
    ["OUR CLIENT is a bank.", 0.95],
    ["Hire for oUr ClIeNt today.", 0.95],
    ["We build the editor.", 0.05],
    ["Our clients are law firms.", 0.95],
    [undefined, 0.05],
  ])("answers a description of %j with %s", async (description, noul) => {
    const result = await askAgency(description);

    expect(result.answers).toEqual({ other_employer: noul });
  });

  test("gives the model and usage it gives for the location check, and throws for another question", async () => {
    await askAgency("Our client is a bank.");

    expect(database.prepare("SELECT * FROM model_call").all()).toMatchObject([
      {
        feature: "agency_check",
        model: "jev-1.16.0",
        input_tokens: 1000,
        output_tokens: 0,
        cost_microdollars: 42,
      },
    ]);
    await expect(askAgency("Our client", "other")).rejects.toThrow(/other/);
  });
});

describe("the fake TypeSafe client, for contract_check", () => {
  function askContract(description: unknown, id = "contract_or_temporary") {
    const client = createFakeTypeSafeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    return askJev(client, {
      feature: "contract_check",
      model: "jev-1.16.0",
      state: { company: "Copperline Maps", description },
      questions: { [id]: QUESTION },
    });
  }

  test.each([
    ["A 6 month contract.", 0.95],
    ["A SIX MONTH CONTRACT.", 0.95],
    ["A twelve-Month Contract to hire.", 0.95],
    ["A contract of six months.", 0.05],
    ["We keep our API contracts stable.", 0.05],
    [undefined, 0.05],
  ])("answers a description of %j with %s", async (description, noul) => {
    const result = await askContract(description);

    expect(result.answers).toEqual({ contract_or_temporary: noul });
  });

  test("throws for another question", async () => {
    await expect(askContract("A month contract.", "other")).rejects.toThrow(
      /other/,
    );
  });
});

describe("the fake TypeSafe client, for knockout_check", () => {
  function askKnockout<Id extends string>(state: unknown, ids: readonly Id[]) {
    const client = createFakeTypeSafeClient({
      database,
      now: NOW,
      postingId: undefined,
    });
    return askJev(client, {
      feature: "knockout_check",
      model: "jev-1.16.0",
      state,
      questions: Object.fromEntries(ids.map((id) => [id, QUESTION])),
    } as JevAsk<Id>);
  }

  const POSTING_IDS = ["vetted", "degree", "years"] as const;
  const ITEM_IDS = ["right", "home", "granted", "vetting"] as const;

  test.each([
    ["An Approval by an Authority.", 0.95, 0.05, 0.05],
    ["A degree required here.", 0.05, 0.95, 0.05],
    ["Five years of experience.", 0.05, 0.05, 0.95],
    ["We build the editor.", 0.05, 0.05, 0.05],
  ])("answers the posting %j", async (posting, vetted, degree, years) => {
    const { answers } = await askKnockout({ posting }, POSTING_IDS);

    expect(answers).toEqual({ vetted, degree, years });
  });

  test.each([
    ["a legal status to work here", 0.95, 0.95, 0.05, 0.05],
    ["approval by an authority", 0.05, 0.05, 0.95, 0.95],
    ["harbor pilot license", 0.05, 0.05, 0.05, 0.05],
  ])("answers the item %j", async (asked, right, home, granted, vetting) => {
    const { answers } = await askKnockout({ requirement: { asked } }, ITEM_IDS);

    expect(answers).toEqual({ right, home, granted, vetting });
  });

  test("throws for a question it has no answer for", async () => {
    await expect(askKnockout({ posting: "" }, ["other"])).rejects.toThrow(
      /other/,
    );
  });
});
