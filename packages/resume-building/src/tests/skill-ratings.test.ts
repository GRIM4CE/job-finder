import type { StoredSkillRating } from "@job-finder/database/skill-rating-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import { SKILL_LIST } from "@job-finder/posting-reading/skill-list";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import {
  missingRatingsOf,
  RATED_SKILLS,
  skillRatingOf,
} from "../skill-ratings.ts";
import {
  bankOf,
  bulletOf,
  closeOf,
  jobOf,
  proofOf,
  rulesOf,
} from "./small-bank.ts";

const TESTING = {
  key: "skill:testing",
  kind: "skill",
  name: "Testing",
} as const;

// One job with these bullets.
const bankWith = (...bullets: Parameters<typeof jobOf>[1]) =>
  bankOf([jobOf("job", bullets)]);

function stored(
  bulletKey: string,
  text: string,
  match: StoredSkillRating["match"],
  skillKey = "skill:testing",
): StoredSkillRating {
  return {
    id: 1,
    skill_key: skillKey,
    bank_bullet_id: 1,
    match,
    reason: match === "none" ? null : `Why ${bulletKey} is ${match}.`,
    created_at: "2026-12-30T12:00:00.000Z",
    bullet_key: bulletKey,
    text,
  };
}

function testingRatingOf(
  bank: ResumeBank,
  ratings: readonly StoredSkillRating[],
) {
  return skillRatingOf(TESTING, { bank, ratings, rules: rulesOf() });
}

function technologyRatingOf(
  name: string,
  bank: ResumeBank,
  rules: TechnologyRules = rulesOf(),
) {
  const asked = {
    key: `technology:${name.toLowerCase()}`,
    kind: "technology",
    name,
  } as const;
  return skillRatingOf(asked, { bank, ratings: [], rules });
}

describe("the rated names", () => {
  test("are every name of the list but the four no bullet can show", () => {
    const left = SKILL_LIST.map(({ name }) => name).filter(
      (name) => !RATED_SKILLS.some((skill) => skill.name === name),
    );

    expect(left).toEqual([
      "domain experience",
      "professional experience",
      "degree or education",
      "portfolio or work samples",
    ]);
    expect(RATED_SKILLS.map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        "startup experience",
        "computer science fundamentals",
      ]),
    );
  });

  test("are missing for each pair of a name and a wording with no rating", () => {
    const bank = bankWith(
      bulletOf("a", "Wrote tests."),
      bulletOf("b", "Wrote docs."),
    );
    const ratings = [
      stored("a", "Wrote tests.", "full"),
      stored("b", "Wrote old docs.", "none"),
    ];

    const missing = missingRatingsOf(bank, ratings);

    expect(missing).toHaveLength(RATED_SKILLS.length * 2 - 1);
    const testingOfA = missing.filter(
      ({ skill, bullet }) => skill.name === "testing" && bullet.id === "a",
    );
    expect(testingOfA).toEqual([]);
  });
});

describe("the rating of a skill", () => {
  const bank = bankWith(
    bulletOf("a", "Wrote [quick] tests [in React | in Vue]."),
    bulletOf("b", "Set up a test run."),
    bulletOf("c", "Fixed a flaky page."),
  );
  const of = (...matches: StoredSkillRating["match"][]) =>
    matches.map((match, place) => {
      const { id, text } = bank.work[0].bullets[place];
      return stored(id, text, match);
    });

  test("is Strong with a full one, and shows its words with the brackets settled and no reason", () => {
    expect(testingRatingOf(bank, of("full", "soft", "none"))).toEqual({
      rating: "strong",
      bulletCount: 1,
      bullets: [{ id: "a", words: "Wrote tests in React.", reason: null }],
    });
  });

  test("is Partial with a soft one and no full one, with what is missing", () => {
    expect(testingRatingOf(bank, of("none", "soft", "touches"))).toEqual({
      rating: "partial",
      bulletCount: 1,
      bullets: [
        { id: "b", words: "Set up a test run.", reason: "Why b is soft." },
      ],
    });
  });

  test.each([
    ["only touches", ["none", "touches", "touches"] as const],
    ["nothing", ["none", "none", "none"] as const],
  ])("is Weak with %s", (_case, matches) => {
    expect(testingRatingOf(bank, of(...matches))).toEqual({
      rating: "weak",
      isInSkillsList: false,
    });
  });

  test("is not rated with no rows, or rows of another name", () => {
    const other = stored("b", "Set up a test run.", "full", "skill:debugging");
    const unrated = { rating: "unrated", isNeverRated: false };

    expect(testingRatingOf(bank, [])).toEqual(unrated);
    expect(testingRatingOf(bank, [other])).toEqual(unrated);
  });

  test("leaves out the rows of a wording no longer in the bank", () => {
    const old = stored("a", "Wrote every test.", "full");

    expect(testingRatingOf(bank, [old])).toEqual({
      rating: "unrated",
      isNeverRated: false,
    });
    expect(
      testingRatingOf(bank, [
        old,
        stored("b", "Set up a test run.", "touches"),
      ]),
    ).toEqual({ rating: "weak", isInSkillsList: false });
  });

  test("is never made for the four names, rows or not", () => {
    const rating = skillRatingOf(
      {
        key: "skill:domain experience",
        kind: "skill",
        name: "Domain experience",
      },
      {
        bank,
        ratings: [
          stored("b", "Set up a test run.", "full", "skill:domain experience"),
        ],
        rules: rulesOf(),
      },
    );

    expect(rating).toEqual({ rating: "unrated", isNeverRated: true });
  });
});

describe("the rating of a technology", () => {
  const react = { technology: ["React"] };

  test("is Strong when the words name it", () => {
    const bank = bankWith(bulletOf("a", "Built screens in React.", react));

    expect(technologyRatingOf("React", bank)).toEqual({
      rating: "strong",
      bulletCount: 1,
      bullets: [{ id: "a", words: "Built screens in React.", reason: null }],
    });
  });

  test("is Strong when only a bracket names it, which the words then keep", () => {
    const bank = bankWith(
      bulletOf("a", "Built screens [in React].", react),
      bulletOf("b", "Shared [Vue | React] parts.", {
        technology: ["React", "Vue"],
      }),
    );

    expect(technologyRatingOf("React", bank)).toMatchObject({
      rating: "strong",
      bulletCount: 2,
      bullets: [
        { words: "Built screens in React." },
        { words: "Shared React parts." },
      ],
    });
  });

  test("is Strong when a pair proves it", () => {
    const bank = bankWith(bulletOf("a", "Built screens in React.", react));

    expect(
      technologyRatingOf("HTML", bank, rulesOf(proofOf("React", "HTML"))),
    ).toMatchObject({ rating: "strong", bulletCount: 1 });
  });

  test("is Partial when a pair only comes close", () => {
    const bank = bankWith(bulletOf("a", "Built screens in React.", react));

    expect(
      technologyRatingOf("Preact", bank, rulesOf(closeOf("React", "Preact"))),
    ).toEqual({
      rating: "partial",
      bulletCount: 1,
      bullets: [
        {
          id: "a",
          words: "Built screens in React.",
          reason: "Names React, which comes close to Preact.",
        },
      ],
    });
  });

  test("is Partial when a bullet used it and does not name it", () => {
    const bank = bankWith(bulletOf("a", "Built the screens.", react));

    expect(technologyRatingOf("React", bank)).toEqual({
      rating: "partial",
      bulletCount: 1,
      bullets: [
        {
          id: "a",
          words: "Built the screens.",
          reason: "Used React, but the line does not name it.",
        },
      ],
    });
  });

  test("is Weak when it is only in the skills list", () => {
    const bank = {
      ...bankWith(bulletOf("a", "Built the screens.", react)),
      skills: [{ name: "Tools", keywords: ["Docker"] }],
    };

    expect(technologyRatingOf("Docker", bank)).toEqual({
      rating: "weak",
      isInSkillsList: true,
    });
  });

  test("is Weak when it is nowhere in the bank", () => {
    const bank = bankWith(bulletOf("a", "Built the screens.", react));

    expect(technologyRatingOf("Kubernetes", bank)).toEqual({
      rating: "weak",
      isInSkillsList: false,
    });
  });

  test("settles a choice between React and Vue for React when the technology leaves it open", () => {
    const bank = bankWith(
      bulletOf("a", "Wrote TypeScript for [Vue | React] parts.", {
        technology: ["TypeScript", "React", "Vue"],
      }),
    );

    expect(technologyRatingOf("TypeScript", bank)).toMatchObject({
      bullets: [{ words: "Wrote TypeScript for React parts." }],
    });
    expect(technologyRatingOf("Vue", bank)).toMatchObject({
      bullets: [{ words: "Wrote TypeScript for Vue parts." }],
    });
  });
});

describe("a panel's bullets", () => {
  // The older job is first in the file, so the file's order is not the page's.
  const bank = bankOf([
    jobOf(
      "older",
      [
        bulletOf("a", "Wrote test a.", { year: 2020 }),
        bulletOf("b", "Wrote test b.", { year: 2024 }),
      ],
      { startDate: "2015-01" },
    ),
    jobOf(
      "latest",
      [
        bulletOf("c", "Wrote test c.", { year: 2022 }),
        bulletOf("d", "Wrote test d.", { year: 2024 }),
      ],
      { startDate: "2023-01" },
    ),
  ]);

  test.each(["full", "soft"] as const)(
    "are at most three %s ones, the latest year first, then the bank's order",
    (match) => {
      const ratings = bank.work.flatMap(({ bullets }) =>
        bullets.map(({ id, text }) => stored(id, text, match)),
      );

      const rating = testingRatingOf(bank, ratings);

      expect(rating).toMatchObject({ bulletCount: 4 });
      expect(rating).toHaveProperty("bullets", [
        expect.objectContaining({ id: "b" }),
        expect.objectContaining({ id: "d" }),
        expect.objectContaining({ id: "c" }),
      ]);
    },
  );
});
