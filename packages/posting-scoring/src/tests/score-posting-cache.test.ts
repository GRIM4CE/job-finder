import type { Database } from "@job-finder/database/database-connection";
import { openTestDatabase } from "@job-finder/database/test-database";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { scorePosting } from "../score-posting.ts";
import type { ScoringRead } from "../scoring-read-text.ts";
import {
  ANSWER,
  answeringClient,
  FULL_DETAILS,
  FULL_HOME,
  FULL_PROFILE,
  POSTING,
} from "./score-posting-state.ts";

const READ: ScoringRead = {
  required: ["React"],
  preferred: [],
  mentioned: ["Docker"],
  mustHave: ["5 years of experience"],
  notSettled: ["CS degree"],
  settled: [],
};

let database: Database;

beforeEach(() => {
  database = openTestDatabase();
});

afterEach(() => {
  database.close();
});

async function sentContent(read: ScoringRead | undefined, isCached: boolean) {
  const { client, create } = answeringClient(database, ANSWER);
  await scorePosting(client, {
    posting: POSTING,
    details: FULL_DETAILS,
    profile: FULL_PROFILE,
    home: FULL_HOME,
    bank: undefined,
    read,
    isCached,
  });
  return create.mock.calls[0][0].messages[0].content;
}

describe("scorePosting, with the prompt cache", () => {
  test.each([
    ["with a read", READ],
    ["without one", undefined],
  ])(
    "%s sends the profile's part and the rest, which joined are the text sent with no cache",
    async (_name, read) => {
      const whole = await sentContent(read, false);
      const parts = await sentContent(read, true);

      if (typeof whole !== "string" || typeof parts === "string") {
        throw new TypeError("Expected a string and two blocks.");
      }
      const [start, rest] = parts.map(({ text }) => text);
      expect(parts).toHaveLength(2);
      expect(start + rest).toBe(whole);
      expect(start).toMatch(/^<profile>\n[\s\S]*\n<\/profile>\n\n$/);
      expect(rest).toMatch(/^<posting>\n/);
      expect(rest?.includes("<read>")).toBe(read !== undefined);
    },
  );
});
