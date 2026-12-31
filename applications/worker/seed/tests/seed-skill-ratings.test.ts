import type { Database } from "@job-finder/database/database-connection";
import {
  listCountedPostings,
  listPostingAsks,
} from "@job-finder/database/posting-ask-queries";
import { listSkillRatings } from "@job-finder/database/skill-rating-queries";
import { readNewestBank } from "@job-finder/portfolio-client/stored-bank";
import { askedSkillsOf } from "@job-finder/posting-reading/asked-skills";
import { readTechnologyRules } from "@job-finder/posting-reading/technology-match";
import {
  missingRatingsOf,
  type SkillRating,
  skillRatingOf,
} from "@job-finder/resume-building/skill-ratings";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
  openSeededDatabase,
  SEED_TIMEOUT_MILLISECONDS,
} from "./seeded-database.ts";

// A large tile's share of the counted jobs, as the page sizes it.
const LEAST_LARGE_SHARE = 0.1;

let database: Database;
let close: () => void;

beforeAll(async () => {
  ({ database, close } = await openSeededDatabase());
}, SEED_TIMEOUT_MILLISECONDS);

afterAll(() => {
  close();
});

// The kind of tile a rating draws.
function kindOf(rating: SkillRating): string {
  if (rating.rating !== "strong") {
    return rating.rating;
  }
  return rating.bulletCount === 1 ? "strong, one bullet" : "strong, more";
}

it("rates the newest bank's bullets, with a large tile of each kind on Improve your resume", () => {
  const bank = readNewestBank(database);
  if (bank === undefined) {
    throw new Error("The seed pulled no bank.");
  }
  const rules = readTechnologyRules(database);
  const ratings = listSkillRatings(database);
  const countedCount = listCountedPostings(database).length;
  const largeKinds = askedSkillsOf(listPostingAsks(database), rules.swaps)
    .filter(({ asks }) => {
      const jobs = new Set(asks.map(({ postingId }) => postingId));
      return jobs.size / countedCount >= LEAST_LARGE_SHARE;
    })
    .map((asked) => kindOf(skillRatingOf(asked, { bank, ratings, rules })));

  expect(missingRatingsOf(bank, ratings)).toEqual([]);
  expect(new Set(largeKinds)).toEqual(
    new Set([
      "strong, one bullet",
      "strong, more",
      "partial",
      "weak",
      "unrated",
    ]),
  );
});
