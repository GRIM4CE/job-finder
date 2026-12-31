import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import type {
  JevRequest,
  TypeSafeClient,
} from "@job-finder/typesafe-client/typesafe-client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { askContractQuestion } from "../contract-check.ts";

const NOW = new Date("2026-12-30T12:00:00.000Z");
const POSTING = {
  company: "Copperline Maps",
  title: "Design Engineer",
  location: "Remote",
};
const DESCRIPTION = "A six month contract to build the editor.";

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

function stubClient(probability: number) {
  const ask = vi.fn<(request: JevRequest) => Promise<unknown>>(() =>
    Promise.resolve({
      model: "jev-1.16.0",
      answers: {
        contract_or_temporary: { type: "noul", noul: probability },
      },
      usage: { input_tokens: 1000, output_tokens: 0 },
    }),
  );
  const client: TypeSafeClient = {
    context: { database, now: NOW, postingId: undefined },
    systemOne: { ask },
  };
  return { client, ask };
}

describe("askContractQuestion", () => {
  test("sends the company, title and description alone, with the question as it was tried, on the pinned model, for the feature contract_check", async () => {
    const { client, ask } = stubClient(0.95);

    await askContractQuestion(client, POSTING, DESCRIPTION);

    expect(ask.mock.calls).toStrictEqual([
      [
        {
          model: "jev-1.16.0",
          state: {
            company: "Copperline Maps",
            title: "Design Engineer",
            description: DESCRIPTION,
          },
          questions: {
            contract_or_temporary: {
              type: "noul",
              instructions:
                "Does the posting say that this job is a contract or temporary position?",
              criteria: {
                true: "The posting says the person is hired for a contract, a fixed number of months, freelance work, or as an independent contractor, including contract-to-hire.",
                false:
                  "The posting describes a permanent or full-time employee position, or says nothing about the kind of employment. Words such as API contracts, government contracts, contractors the company also uses, or a legal note that this is no employment contract are about something else.",
              },
            },
          },
        },
        { feature: "contract_check" },
      ],
    ]);
  });

  test.each([
    [0.9, true],
    [1, true],
    [0.89, false],
    [0.27, false],
    [0, false],
  ])("a probability of %s gives %s", async (probability, isContract) => {
    const { client } = stubClient(probability);

    await expect(
      askContractQuestion(client, POSTING, DESCRIPTION),
    ).resolves.toBe(isContract);
  });
});
