import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { skillNamesOf } from "../skill-names.ts";
import {
  askOf,
  bankOf,
  bulletOf,
  closeOf,
  jobOf,
  proofOf,
} from "./small-bank.ts";

const BANK = {
  ...bankOf([]),
  skills: [
    {
      name: "Tools",
      keywords: ["Playwright", "React", "Node.js", "GraphQL", "Figma"],
    },
    { name: "Skills", keywords: ["Testing", "Mentoring", "testing"] },
  ],
};

test("lists what both the read and the bank name, the heaviest first, each once", () => {
  const asks = [
    askOf(1, "graphql", "mentioned"),
    askOf(2, "testing", "preferred", "duty"),
    askOf(3, "NodeJS", "required"),
    askOf(4, "Docker", "critical"),
    askOf(5, "mentoring", "critical", "people"),
    askOf(6, "React.js", "required"),
    askOf(7, "React", "preferred"),
    askOf(8, "test automation", "required", "duty"),
  ];

  const skills = skillNamesOf(BANK, asks, technologyRulesOf([]));

  expect(skills.names).toEqual([
    "Mentoring",
    "Node.js",
    "React",
    "Testing",
    "GraphQL",
  ]);
  expect([...skills.askIds]).toEqual([5, 3, 6, 2, 7, 1]);
});

test("matches a duty by its words alone, not as a technology is", () => {
  const asks = [askOf(1, "Node", "required", "duty")];

  expect(skillNamesOf(BANK, asks, technologyRulesOf([])).names).toEqual([]);
});

test("groups the names as the file does, each in its first group, a group with none left out", () => {
  const bank = {
    ...bankOf([]),
    skills: [
      { name: "Technologies", keywords: ["React", "TypeScript", "Figma"] },
      { name: "Design", keywords: ["Sketch"] },
      { name: "Practices", keywords: ["typescript", "Testing", "Mentoring"] },
    ],
  };
  const asks = [
    askOf(1, "testing", "preferred", "duty"),
    askOf(2, "mentoring", "critical", "people"),
    askOf(3, "TypeScript", "required"),
    askOf(4, "React", "preferred"),
  ];

  const skills = skillNamesOf(bank, asks, technologyRulesOf([]));

  expect(skills.groups).toEqual([
    { name: "Technologies", skills: ["TypeScript", "React"] },
    { name: "Practices", skills: ["Mentoring", "Testing"] },
  ]);
  expect([...skills.askIds]).toEqual([2, 3, 1, 4]);
});

test("shows in one group a name two groups hold once the posting has spelled it", () => {
  const bank = {
    ...bankOf([]),
    skills: [
      { name: "Libraries", keywords: ["React"] },
      { name: "Tools", keywords: ["reactjs"] },
    ],
  };
  const quotes = JSON.stringify(["Deep ReactJS experience"]);
  const asks = [{ ...askOf(1, "React", "required"), quotes }];
  const swap = {
    id: 1,
    term: "React",
    equal_term: "ReactJS",
    created_at: "2026-12-24T12:00:00.000Z",
  };

  const skills = skillNamesOf(bank, asks, technologyRulesOf([], [swap]));

  expect(skills.groups).toEqual([{ name: "Libraries", skills: ["ReactJS"] }]);
});

function namesOf(prefix: string, count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `${prefix}${String(index + 1)}`,
  );
}

// A bank with these rows and one job, each of whose bullets has these tags.
function taggedBank(
  rows: readonly (readonly string[])[],
  bullets: Readonly<Record<string, readonly string[]>>,
) {
  const made = Object.entries(bullets).map(([id, technology]) =>
    bulletOf(id, `Built ${id}.`, { technology }),
  );
  return {
    ...bankOf([jobOf("a", made)]),
    skills: rows.map((keywords, index) => ({
      name: `Row ${String(index + 1)}`,
      keywords,
    })),
  };
}

function shownOf(...parts: Parameters<typeof skillNamesOf>) {
  return skillNamesOf(...parts).groups.map(({ skills }) => skills);
}

const NO_PAIRS = technologyRulesOf([]);

describe("the skills behind the bullets on the page", () => {
  test("go after those asked for, on the most bullets first, then in the file's order", () => {
    const bullets = [
      // A name in both kinds of tag is on one bullet.
      bulletOf("one", "Built one.", {
        technology: ["Babel", "Jest", "Vite", "React"],
        skills: ["Vite", "Sass"],
      }),
      bulletOf("two", "Built two.", { technology: ["Babel", "Jest"] }),
      bulletOf("three", "Built three.", { technology: ["Babel"] }),
    ];
    const bank = {
      ...taggedBank(
        [["Sass", "Vite", "React", "Jest", "Babel", "GraphQL"]],
        {},
      ),
      work: [jobOf("a", bullets)],
    };
    const asks = [
      askOf(1, "React", "preferred"),
      askOf(2, "GraphQL", "critical"),
    ];
    const page = new Set(["one", "two", "three"]);

    expect(shownOf(bank, asks, NO_PAIRS, page)).toEqual([
      ["GraphQL", "React", "Babel", "Jest", "Sass", "Vite"],
    ]);
  });

  test("fill the first row to 12 names and every other row to 8", () => {
    const first = namesOf("Tool", 17);
    const second = namesOf("Habit", 11);
    const bank = taggedBank([first, second], {
      one: [...first.slice(2), ...second.slice(1)],
    });
    const asks = [
      askOf(1, "Tool1", "required"),
      askOf(2, "Tool2", "required"),
      askOf(3, "Habit1", "required"),
    ];

    expect(shownOf(bank, asks, NO_PAIRS, new Set(["one"]))).toEqual([
      first.slice(0, 12),
      second.slice(0, 8),
    ]);
  });

  test("never take away a name asked for, and add none past the cap", () => {
    const names = namesOf("Tool", 16);
    const bank = taggedBank([names], { one: names });
    const asked = names.slice(0, 14);
    const asks = asked.map((name, index) => askOf(index + 1, name, "required"));

    expect(shownOf(bank, asks, NO_PAIRS, new Set(["one"]))).toEqual([asked]);
  });

  test("hold no tag that is in no row, and none of a bullet off the page", () => {
    const bank = taggedBank([["React", "Vue"]], {
      one: ["React", "Webpack"],
      two: ["Vue"],
    });

    expect(shownOf(bank, [], NO_PAIRS, new Set(["one"]))).toEqual([["React"]]);
  });

  test("hold no name that only a pair proves a tag to be", () => {
    const bank = taggedBank([["React", "HTML", "CSS"]], { one: ["React"] });
    const rules = technologyRulesOf([]);
    const pairs = [proofOf("React", "HTML"), closeOf("React", "CSS")];
    const page = new Set(["one"]);

    expect(shownOf(bank, [], { ...rules, pairs }, page)).toEqual([["React"]]);
  });

  test("count a tag that a term swap says is the name", () => {
    const bank = taggedBank([["Kubernetes"]], { one: ["K8s"] });
    const rules = {
      pairs: [],
      swaps: [{ term: "K8s", equalTerm: "Kubernetes" }],
    };

    expect(shownOf(bank, [], rules, new Set(["one"]))).toEqual([
      ["Kubernetes"],
    ]);
  });

  test("show a swapped name once, as the posting spells it", () => {
    const bank = taggedBank([["React"], ["ReactJS", "Testing"]], {
      one: ["React", "Testing"],
    });
    const quotes = JSON.stringify(["Deep ReactJS experience"]);
    const asks = [{ ...askOf(1, "React", "required"), quotes }];
    const rules = {
      pairs: [],
      swaps: [{ term: "React", equalTerm: "ReactJS" }],
    };

    expect(shownOf(bank, asks, rules, new Set(["one"]))).toEqual([
      ["ReactJS"],
      ["Testing"],
    ]);
  });

  test("answer no ask of their own", () => {
    const bank = taggedBank([["React", "Vue"]], { one: ["React", "Vue"] });
    const asks = [
      askOf(1, "React", "required"),
      askOf(2, "Angular", "required"),
    ];
    const rules = { pairs: [closeOf("Vue", "Angular")], swaps: [] };

    const skills = skillNamesOf(bank, asks, rules, new Set(["one"]));

    expect(skills.groups[0].skills).toEqual(["React", "Vue"]);
    expect(skills.names).toEqual(["React"]);
    expect([...skills.askIds]).toEqual([1]);
  });
});
