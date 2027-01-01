import type { Database } from "@job-finder/database/database-connection";
import { findEarlierDismissal } from "@job-finder/database/dismissal-queries";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
  type SeededDatabase,
} from "./seeded-database.ts";

let database: Database;
let close: () => void;
let rowsOf: SeededDatabase["rowsOf"];

beforeAll(async () => {
  ({ database, close, rowsOf } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

it("has a job back on Search after it was dismissed, and one never to be shown again", () => {
  const [returned] = rowsOf(
    `SELECT id FROM posting WHERE company = 'Foxglove Interactive'
      ORDER BY id DESC`,
  ) as { id: number }[];

  expect(findEarlierDismissal(database, returned.id)).toBeDefined();
  expect(
    rowsOf(
      `SELECT posting.company FROM saved_job
         JOIN posting ON posting.id = saved_job.posting_id
        WHERE never_show_at IS NOT NULL`,
    ).map((row) => row.company),
  ).toEqual(["Nettlebed Systems"]);
});
