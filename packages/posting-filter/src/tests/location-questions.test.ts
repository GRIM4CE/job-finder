import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import type {
  JevRequest,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  APPLICANT_COUNTRY_QUESTION,
  askLocationQuestions,
  IN_PERSON_QUESTION,
  LOCATION_MODEL,
} from "../location-questions.ts";

const NOW = new Date("2026-12-11T12:00:00.000Z");

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function stubClient(answers: Record<string, number>) {
  const ask = vi.fn<(request: JevRequest) => Promise<unknown>>((request) =>
    Promise.resolve({
      model: LOCATION_MODEL,
      answers: Object.fromEntries(
        Object.keys(request.questions).map((id) => [
          id,
          { type: "noul", noul: answers[id] },
        ]),
      ),
      usage: { input_tokens: 1000, output_tokens: 0 },
    }),
  );
  const client: TypeSafeClient = {
    context: { database, now: NOW, postingId: undefined },
    systemOne: { ask },
  };
  return { client, ask };
}

const ANSWERS = { applicant_country_accepted: 0.8, in_person_reachable: 0.2 };
// An invented home, not the owner's.
const HOME = { city: "Columbus", region: "Ohio", country: "United States" };

describe("askLocationQuestions", () => {
  test("sends the home and the listing's place and description, with the pinned model and both questions", async () => {
    const { client, ask } = stubClient(ANSWERS);

    await askLocationQuestions(client, HOME, {
      locationText: "Remote; USA; Applicants in USA",
      description: "A remote role.",
    });

    expect(ask).toHaveBeenCalledWith(
      {
        model: "jev-1.16.0",
        state: {
          home: HOME,
          listing: {
            location: "Remote; USA; Applicants in USA",
            description: "A remote role.",
          },
        },
        questions: {
          applicant_country_accepted: APPLICANT_COUNTRY_QUESTION,
          in_person_reachable: IN_PERSON_QUESTION,
        },
      },
      { feature: "location_check" },
    );
  });

  test("returns the two probabilities", async () => {
    const { client } = stubClient(ANSWERS);

    const answers = await askLocationQuestions(client, HOME, {
      locationText: "Remote",
      description: "A remote role.",
    });

    expect(answers).toEqual({ countryAccepted: 0.8, inPersonReachable: 0.2 });
  });

  test("leaves out each field that is not known or is blank", async () => {
    const { client, ask } = stubClient(ANSWERS);

    await askLocationQuestions(
      client,
      { ...HOME, region: undefined },
      { locationText: undefined, description: "  " },
    );

    expect(ask.mock.calls[0][0].state).toStrictEqual({
      home: { city: "Columbus", country: "United States" },
      listing: {},
    });
  });

  test("asks only the country question when the home city is not known", async () => {
    const { client, ask } = stubClient(ANSWERS);

    const answers = await askLocationQuestions(
      client,
      { ...HOME, city: undefined },
      { locationText: "Remote", description: undefined },
    );

    const [request] = ask.mock.calls[0];
    expect(Object.keys(request.questions)).toEqual([
      "applicant_country_accepted",
    ]);
    expect(request.state).toStrictEqual({
      home: { region: "Ohio", country: "United States" },
      listing: { location: "Remote" },
    });
    expect(answers).toEqual({
      countryAccepted: 0.8,
      inPersonReachable: undefined,
    });
  });

  test("words the questions and their answers as the issue sets them", () => {
    expect(APPLICANT_COUNTRY_QUESTION.instructions).toBe(
      "Does `listing` take applicants who live in `home.country`?",
    );
    expect(IN_PERSON_QUESTION.instructions).toBe(
      "Could someone who lives in `home.city`, `home.region`, `home.country` do the in-person work in `listing` without moving?",
    );
  });
});
