import type { Database } from "@job-finder/database/database-connection";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { setHidingContracts } from "@job-finder/database/search-setting-queries";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

const EVERY_MATCH = { limit: 100 };

let database: Database;
let close: () => void;

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

function matchedCompanies(): string[] {
  return listFeedPostings(
    database,
    "new",
    new Date(),
    EVERY_MATCH,
  ).postings.map((posting) => posting.company);
}

it("has two contract jobs in Matches, which Hide contracts takes out", () => {
  const before = matchedCompanies();

  setHidingContracts(database, true);
  const after = matchedCompanies();

  expect(
    before.filter((company) => !after.includes(company)).toSorted(),
  ).toEqual(["Juniper Freightworks", "Kestrel Learning"]);
  expect(before).toHaveLength(after.length + 2);
});
