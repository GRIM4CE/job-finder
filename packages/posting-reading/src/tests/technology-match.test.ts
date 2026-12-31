import { describe, expect, test } from "vitest";
import {
  isSameTechnology,
  matchTechnology,
  spellingsOf,
  technologyRulesOf,
  type TechnologyRules,
} from "../technology-match.ts";

const RULES: TechnologyRules = {
  swaps: [{ term: "Postgres", equalTerm: "PostgreSQL" }],
  pairs: [
    {
      technology: "Next.js",
      countsFor: "React",
      strength: "proof",
      isBothWays: false,
    },
    {
      technology: "Vue",
      countsFor: "Svelte",
      strength: "close",
      isBothWays: false,
    },
    {
      technology: "Jest",
      countsFor: "Vitest",
      strength: "close",
      isBothWays: true,
    },
  ],
};

function matchOf(owned: string, asked: string, rules = technologyRulesOf([])) {
  return matchTechnology([owned], asked, rules);
}

describe("matchTechnology by name alone", () => {
  test.each([
    ["Node.js", "NodeJS"],
    ["Node.js", "Node"],
    ["NodeJS", "Node"],
    ["Node js", "node"],
    ["Node.JS", "Node"],
    ["CI/CD", "CI CD"],
    ["CI/CD", "ci-cd"],
    ["Objective-C", "objective c"],
    ["C++", "c++"],
    [".NET", "NET"],
  ])("takes %s and %s for one", (known, asked) => {
    expect(matchOf(known, asked)).toBe("full");
    expect(matchOf(asked, known)).toBe("full");
  });

  test.each([
    ["Java", "JavaScript"],
    ["C", "C++"],
    ["C", "C#"],
    ["C++", "C#"],
    ["Nodejs", "Node"],
    ["D.js", "D"],
    ["JS", "J"],
    ["React", "React Native"],
  ])("keeps %s and %s apart", (known, asked) => {
    expect(matchOf(known, asked)).toBe("none");
    expect(matchOf(asked, known)).toBe("none");
  });
});

describe("matchTechnology with rules", () => {
  test.each([
    ["a swap, one way", "Postgres", "PostgreSQL", "full"],
    ["a swap, the other way", "PostgreSQL", "Postgres", "full"],
    ["a pair that is proof", "Next.js", "React", "full"],
    ["a proof pair read backwards", "React", "Next.js", "none"],
    ["a pair that comes close", "Vue", "Svelte", "soft"],
    ["a close pair read backwards", "Svelte", "Vue", "none"],
    ["a close pair that goes both ways", "Vitest", "Jest", "soft"],
  ])("answers for %s", (_name, owned, asked, match) => {
    expect(matchOf(owned, asked, RULES)).toBe(match);
  });

  test("takes the proof over the pair that only comes close", () => {
    expect(matchTechnology(["Vue", "Svelte"], "Svelte", RULES)).toBe("full");
  });
});

describe("matchTechnology with pairs", () => {
  const pairOf = (
    technology: string,
    countsFor: string,
    strength: "proof" | "close",
    isBothWays = false,
  ) => ({ technology, countsFor, strength, isBothWays });
  const rules: TechnologyRules = {
    swaps: [],
    pairs: [
      pairOf("Next.js", "React", "proof"),
      pairOf("React", "HTML", "proof"),
      pairOf("NestJS", "Node.js", "close"),
      pairOf("React", "Vue", "close", true),
    ],
  };

  test.each([
    ["React", "HTML", "full"],
    ["HTML", "React", "none"],
    ["NestJS", "Node.js", "soft"],
    ["Node.js", "NestJS", "none"],
    ["React", "Vue", "soft"],
    ["Vue", "React", "soft"],
    // Names in a pair are compared as any other names are.
    ["Nest", "Node", "soft"],
    ["React Native", "HTML", "none"],
    ["ReactJS", "HTML", "full"],
    // Next.js proves React and React proves HTML, and pairs do not chain.
    ["Next.js", "HTML", "none"],
    // Vue comes close to React, which proves HTML.
    ["Vue", "HTML", "none"],
  ])("takes %s for %s as %s", (owned, asked, match) => {
    expect(matchTechnology([owned], asked, rules)).toBe(match);
  });

  test("takes a name of its own before a pair, and proof before close", () => {
    expect(matchTechnology(["React", "HTML"], "HTML", rules)).toBe("full");
    expect(matchTechnology(["React", "Vue"], "Vue", rules)).toBe("full");
    const both = {
      swaps: [],
      pairs: [pairOf("Vue", "HTML", "close"), pairOf("React", "HTML", "proof")],
    };
    expect(matchTechnology(["Vue", "React"], "HTML", both)).toBe("full");
  });

  test("reads the stored rows as pairs", () => {
    const rows = [
      {
        id: 1,
        technology: "React",
        counts_for: "Vue",
        strength: "close",
        is_both_ways: 1,
        created_at: "2026-12-23T12:00:00.000Z",
      },
    ] as const;

    expect(technologyRulesOf(rows)).toEqual({
      pairs: [pairOf("React", "Vue", "close", true)],
      swaps: [],
    });
  });
});

describe("isSameTechnology", () => {
  test.each([
    ["Node", "Node.js", true],
    ["React", "HTML", false],
  ])("of %s and %s is %s", (first, second, isSame) => {
    expect(isSameTechnology(first, second, [])).toBe(isSame);
  });
});

describe("matchTechnology with swaps", () => {
  const swapOf = (term: string, equalTerm: string) => ({ term, equalTerm });
  const rules: TechnologyRules = {
    swaps: [
      swapOf("K8s", "Kubernetes"),
      swapOf("Kubernetes", "Kube"),
      swapOf("reactjs", "Preact"),
    ],
    pairs: [
      {
        technology: "Kube",
        countsFor: "Docker",
        strength: "proof",
        isBothWays: false,
      },
      {
        technology: "Helm",
        countsFor: "K8s",
        strength: "close",
        isBothWays: false,
      },
    ],
  };

  test.each([
    ["K8s", "Kubernetes", "full"],
    ["Kubernetes", "K8s", "full"],
    // Through two swaps.
    ["K8s", "Kube", "full"],
    ["kube", "K8S", "full"],
    // The names in the pairs.
    ["K8s", "Docker", "full"],
    ["Helm", "Kubernetes", "soft"],
    // A row's letter case says nothing, so "reactjs" is ReactJS too.
    ["ReactJS", "Preact", "full"],
    ["React", "Preact", "full"],
    ["K8s", "Preact", "none"],
  ])("takes %s for %s as %s", (owned, asked, match) => {
    expect(matchTechnology([owned], asked, rules)).toBe(match);
  });

  test("keeps every name apart that no swap joins", () => {
    expect(isSameTechnology("Nodejs", "Node", rules.swaps)).toBe(false);
    expect(isSameTechnology("Vue", "Vue 3", rules.swaps)).toBe(false);
  });

  test("gives a name and every spelling a swap holds of it", () => {
    expect(spellingsOf("kubernetes", rules.swaps)).toEqual([
      "kubernetes",
      "K8s",
      "Kubernetes",
      "Kube",
    ]);
    expect(spellingsOf("Docker", rules.swaps)).toEqual(["Docker"]);
  });

  test("reads the stored swaps", () => {
    const rows = [
      {
        id: 1,
        term: "K8s",
        equal_term: "Kubernetes",
        created_at: "2026-12-24T12:00:00.000Z",
      },
    ];

    expect(technologyRulesOf([], rows)).toEqual({
      pairs: [],
      swaps: [swapOf("K8s", "Kubernetes")],
    });
  });
});
