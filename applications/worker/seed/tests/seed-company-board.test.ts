import type { Database } from "@job-finder/database/database-connection";
import { postingCutoff } from "@job-finder/database/posting-limits";
import { listFeedPostings } from "@job-finder/database/posting-queries";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

describe("the seeded company board", () => {
  it("has one job from it on Search, scored, under the name its board gives", () => {
    expect(
      rowsOf(
        `SELECT board_job.state, posting.company, posting.url,
                listing.posted_at IS NOT NULL AS has_posted_time,
                (SELECT worth_applying FROM score
                  WHERE score.posting_id = posting.id
                  ORDER BY score.id DESC LIMIT 1) AS worth_applying
           FROM board_job
           JOIN posting ON posting.board = board_job.board
            AND posting.url = board_job.url
           JOIN listing ON listing.posting_id = posting.id
          WHERE board_job.board = 'company_board'`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      {
        state: "added",
        company: "Harbor Lantern",
        url: "https://job-boards.greenhouse.io/harborlanternco/jobs/4000000001",
        has_posted_time: 1,
        worth_applying: 88,
      },
    ]);
  });
});

describe("the seeded alert job read from a company's board", () => {
  it("is the one such job, on Search, though posted over 48 hours ago", () => {
    const jobs = rowsOf(
      `SELECT posting_id, company_board_url, posted_at FROM listing
        WHERE company_board_url IS NOT NULL`,
    );
    expect(jobs).toHaveLength(1);
    const [job] = jobs;
    const now = new Date();

    expect(Date.parse(String(job?.posted_at))).toBeLessThan(
      Date.parse(postingCutoff(now)),
    );
    const { postings } = listFeedPostings(database, "new", now, { limit: 100 });
    expect(postings.find(({ id }) => id === job?.posting_id)?.url).toBe(
      job?.company_board_url,
    );
  });
});
