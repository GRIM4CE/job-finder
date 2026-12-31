// How well the bank's bullets show each skill: a name of the skill list by its
// stored ratings, and a technology by rule. No database.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { StoredSkillRating } from "@job-finder/database/skill-rating-queries";
import {
  bulletsOf,
  type ResumeBank,
  type ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import type { AskedSkill } from "@job-finder/posting-reading/asked-skills";
import { type Skill, SKILL_LIST } from "@job-finder/posting-reading/skill-list";
import {
  matchTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { matchesOf, tagsOf } from "./bullet-line.ts";
import { type AskedName, settleBrackets, wordsOf } from "./bullet-wording.ts";
import { gradableBulletsOf, skillKeyOf } from "./grade-bullets.ts";
import { listedSkillsOf } from "./skill-names.ts";

// The names that no bullet can show.
const NEVER_RATED_NAMES: ReadonlySet<string> = new Set([
  "professional experience",
  "degree or education",
  "domain experience",
  "portfolio or work samples",
]);

export const RATED_SKILLS: readonly Skill[] = SKILL_LIST.filter(
  ({ name }) => !NEVER_RATED_NAMES.has(name),
);

// A page has no posting to take the framework from.
const FRAMEWORK_LEAD = "react";
const MOST_BULLETS = 3;

const NEVER_RATED_KEYS: ReadonlySet<string> = new Set(
  [...NEVER_RATED_NAMES].map((name) => skillKeyOf(name)),
);

export type MissingRating = {
  readonly skill: Skill;
  readonly bullet: ResumeBullet;
};

// A stored rating of a skill is of one wording of one bullet.
function ratingPlaceOf(skillKey: string, id: string, text: string): string {
  return JSON.stringify([skillKey, id, text]);
}

function matchesByPlace(
  ratings: readonly StoredSkillRating[],
): ReadonlyMap<string, StoredSkillRating> {
  return new Map(
    ratings.map((row) => [
      ratingPlaceOf(row.skill_key, row.bullet_key, row.text),
      row,
    ]),
  );
}

// The pairs of a rated name and a bullet of the bank with no rating.
export function missingRatingsOf(
  bank: ResumeBank,
  ratings: readonly StoredSkillRating[],
): MissingRating[] {
  const stored = matchesByPlace(ratings);
  return gradableBulletsOf(bank).flatMap((bullet) =>
    RATED_SKILLS.filter(
      ({ name }) =>
        !stored.has(ratingPlaceOf(skillKeyOf(name), bullet.id, bullet.text)),
    ).map((skill) => ({ skill, bullet })),
  );
}

// A bullet as a panel shows it. The reason says what is missing, on a bullet
// that only comes close.
export type ShownBullet = {
  readonly id: string;
  readonly words: string;
  readonly reason: string | null;
};

export type SkillRating =
  | {
      readonly rating: "strong" | "partial";
      // Every bullet that shows it, or comes close: more than those listed.
      readonly bulletCount: number;
      readonly bullets: readonly ShownBullet[];
    }
  | { readonly rating: "weak"; readonly isInSkillsList: boolean }
  | { readonly rating: "unrated"; readonly isNeverRated: boolean };

export type RatingSources = {
  readonly bank: ResumeBank;
  readonly ratings: readonly StoredSkillRating[];
  readonly rules: TechnologyRules;
};

type JudgedBullet = ShownBullet & {
  readonly year: number;
  readonly match: StoredSkillRating["match"];
};

// The gradable bullets in the bank file's order.
function bankOrderedBulletsOf(bank: ResumeBank): readonly ResumeBullet[] {
  const gradable = new Set(gradableBulletsOf(bank).map(({ id }) => id));
  return bulletsOf(bank).filter(({ id }) => gradable.has(id));
}

function shownWordsOf(
  bullet: ResumeBullet,
  asks: readonly AskedName[],
  rules: TechnologyRules,
): string {
  const tweaks = settleBrackets(bullet.text, tagsOf(bullet), {
    asks,
    rules,
    frameworkLead: FRAMEWORK_LEAD,
  });
  return wordsOf(bullet.text, tweaks);
}

// The latest year first, then the bank's order.
function listedOf(bullets: readonly JudgedBullet[]): ShownBullet[] {
  return bullets
    .toSorted((first, second) => second.year - first.year)
    .slice(0, MOST_BULLETS)
    .map(({ id, words, reason }) => ({ id, words, reason }));
}

// Strong with one full match, else Partial with one soft, else Weak.
function ratingOfBullets(
  bullets: readonly JudgedBullet[],
  isInSkillsList: boolean,
): SkillRating {
  const full = bullets.filter(({ match }) => match === "full");
  if (full.length > 0) {
    const shown = full.map((bullet) => ({ ...bullet, reason: null }));
    return {
      rating: "strong",
      bulletCount: full.length,
      bullets: listedOf(shown),
    };
  }
  const soft = bullets.filter(({ match }) => match === "soft");
  return soft.length > 0
    ? { rating: "partial", bulletCount: soft.length, bullets: listedOf(soft) }
    : { rating: "weak", isInSkillsList };
}

// From the ratings of the bank's wordings. Not rated with none of them stored.
function listNameRatingOf(
  key: string,
  { bank, ratings, rules }: RatingSources,
): SkillRating {
  if (NEVER_RATED_KEYS.has(key)) {
    return { rating: "unrated", isNeverRated: true };
  }
  const stored = matchesByPlace(ratings);
  const rated = bankOrderedBulletsOf(bank).flatMap((bullet): JudgedBullet[] => {
    const row = stored.get(ratingPlaceOf(key, bullet.id, bullet.text));
    if (row === undefined) {
      return [];
    }
    const { id, year } = bullet;
    const words = shownWordsOf(bullet, [], rules);
    return [{ id, year, words, match: row.match, reason: row.reason }];
  });
  return rated.length === 0
    ? { rating: "unrated", isNeverRated: false }
    : ratingOfBullets(rated, false);
}

// The technology as the one ask of a resume build.
function technologyAskOf(name: string): AskRow {
  return {
    id: 0,
    deep_read_id: 0,
    position: 0,
    name,
    is_other: 0,
    kind: "technology",
    label: "required",
    quotes: "[]",
  };
}

// What a resume build says of each bullet for an ask of this name.
function technologyRatingOf(
  name: string,
  { bank, rules }: RatingSources,
): SkillRating {
  const ask = technologyAskOf(name);
  const context = { asks: [ask], rules, graded: new Map() };
  const tagged = bankOrderedBulletsOf(bank).filter(
    (bullet) => matchTechnology(tagsOf(bullet), name, rules) !== "none",
  );
  const judged = tagged.map((bullet): JudgedBullet => {
    const words = shownWordsOf(bullet, [ask], rules);
    const found = matchesOf(bullet, words, context).at(0);
    const { id, year } = bullet;
    return {
      id,
      year,
      words,
      match: found?.match ?? "none",
      reason: found?.reason ?? null,
    };
  });
  const isInSkillsList =
    matchTechnology(listedSkillsOf(bank), name, rules) === "full";
  return ratingOfBullets(judged, isInSkillsList);
}

export function skillRatingOf(
  { key, kind, name }: Pick<AskedSkill, "key" | "kind" | "name">,
  sources: RatingSources,
): SkillRating {
  return kind === "technology"
    ? technologyRatingOf(name, sources)
    : listNameRatingOf(key, sources);
}
