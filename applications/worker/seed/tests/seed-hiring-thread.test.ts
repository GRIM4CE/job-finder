import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
  type SeededDatabase,
} from "./seeded-database.ts";

let close: () => void;
let rowsOf: SeededDatabase["rowsOf"];

beforeAll(async () => {
  ({ close, rowsOf } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

describe("the seeded hiring thread", () => {
  it("has a hiring thread with a post of two roles and a post of one", () => {
    expect(
      rowsOf(
        `SELECT posting.company, posting.title, posting.url
           FROM posting WHERE board = 'hacker_news'
          ORDER BY posting.company, posting.title`,
      ).map((row) => ({ ...row })),
    ).toEqual([
      {
        company: "Lanternfish Software",
        title: "Product Engineer",
        url: "https://news.ycombinator.com/item?id=900001",
      },
      {
        company: "Lanternfish Software",
        title: "Senior Frontend Engineer",
        url: "https://news.ycombinator.com/item?id=900001",
      },
      {
        company: "Pebblemark Studio",
        title: "Design Systems Engineer",
        url: "https://news.ycombinator.com/item?id=900002",
      },
    ]);
  });
});
