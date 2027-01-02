import { describe, expect, test } from "vitest";
import { skillsLineOf, topThirdLineOf } from "../section-notes";
import { askOf } from "./built-resume";

describe("the line under the skills", () => {
  const only = (id: number, name: string) => askOf(id, "skills_only", { name });

  test("is for one name", () => {
    expect(skillsLineOf([only(1, "Node.js"), askOf(2, "none")])).toBe(
      "Node.js is only here. No bullet on the page proves it.",
    );
  });

  test("is for two, the heavier first", () => {
    const asks = [
      askOf(1, "skills_only", { name: "Node.js", label: "preferred" }),
      askOf(2, "skills_only", { name: "Charts", label: "required" }),
    ];

    expect(skillsLineOf(asks)).toBe(
      "Charts and Node.js are only here. No bullet on the page proves them.",
    );
  });

  test("is for three", () => {
    const asks = [only(1, "A"), only(2, "B"), only(3, "C")];

    expect(skillsLineOf(asks)).toBe(
      "A, B and C are only here. No bullet on the page proves them.",
    );
  });

  test.each([[[]], [[askOf(1, "proven"), askOf(2, "none")]]])(
    "is not there for %o",
    (asks) => {
      expect(skillsLineOf(asks)).toBeUndefined();
    },
  );
});

describe("the line about the top third", () => {
  const NAMES = [
    "React",
    "TypeScript",
    "Ownership",
    "Accessibility",
    "Testing",
    "Performance",
    "Mentoring",
    "Charts",
    "Node.js",
    "GraphQL",
    "Sass",
    "Vite",
  ];
  const asks = NAMES.map((name, at) => askOf(at + 1, "proven", { name }));

  // The first `held` of these names are held, and the rest are lower.
  function lineOf(held: number, lower: number) {
    const ids = asks.slice(0, held + lower).map(({ ask_id: id }) => id);
    return topThirdLineOf(
      { held: ids.slice(0, held), lower: ids.slice(held) },
      asks,
    );
  }

  test.each([
    [
      3,
      2,
      "The top third holds 3 of the 5 must-haves: React, TypeScript and Ownership. Accessibility and Testing come lower on the page.",
    ],
    [
      2,
      1,
      "The top third holds 2 of the 3 must-haves: React and TypeScript. Ownership comes lower on the page.",
    ],
    [
      1,
      2,
      "The top third holds 1 of the 3 must-haves: React. TypeScript and Ownership come lower on the page.",
    ],
    [
      3,
      0,
      "The top third holds all 3 must-haves: React, TypeScript and Ownership.",
    ],
    [
      0,
      3,
      "The top third holds none of the 3 must-haves. React, TypeScript and Ownership come lower on the page.",
    ],
    [1, 0, "The top third holds the one must-have: React."],
    [0, 1, "The one must-have, React, comes lower on the page."],
    [
      4,
      0,
      "The top third holds all 4 must-haves: React, TypeScript, Ownership and 1 more.",
    ],
    [
      1,
      4,
      "The top third holds 1 of the 5 must-haves: React. TypeScript, Ownership, Accessibility and 1 more come lower on the page.",
    ],
    [
      4,
      8,
      "The top third holds 4 of the 12 must-haves: React, TypeScript, Ownership and 1 more. Testing, Performance, Mentoring and 5 more come lower on the page.",
    ],
  ])("with %d held and %d lower", (held, lower, line) => {
    expect(lineOf(held, lower)).toBe(line);
  });

  test("names the asks as the page shows them, in the stored order", () => {
    const shown = [
      askOf(1, "proven", { name: "ui design", kind: "duty" }),
      askOf(2, "proven", { name: "mentoring", kind: "people" }),
    ];

    expect(topThirdLineOf({ held: [2, 1], lower: [] }, shown)).toBe(
      "The top third holds all 2 must-haves: Mentoring and UI design.",
    );
  });

  test("is not there with no must-have in either list", () => {
    expect(lineOf(0, 0)).toBeUndefined();
  });

  test("is not there with no stored answer", () => {
    expect(topThirdLineOf(undefined, asks)).toBeUndefined();
  });
});
