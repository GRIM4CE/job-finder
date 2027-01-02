import { describe, expect, test } from "vitest";
import {
  askOf,
  bankOf,
  bulletOf,
  jobOf,
  pageOf,
  pick,
  rowsOf,
} from "./small-bank.ts";

type Line = [string, string, string[]?];

const REACT = askOf(1, "React", "critical");
// Every line of jobWith comes close to it, so that a latest job takes three.
const TOOL = askOf(9, "Jira", "preferred");

// One job whose lines come out in the order given: each later than the next.
function jobWith(...lines: Line[]) {
  return bankOf([
    jobOf(
      "a",
      lines.map(([id, text, technology = []], index) =>
        bulletOf(id, text, {
          technology: [...technology, TOOL.name],
          year: 2019 - index,
        }),
      ),
    ),
  ]);
}

function wordsKept(picking: ReturnType<typeof pick>, id: string) {
  return rowsOf(picking, id)[0].tweaks.map(({ after }) => after);
}

describe("the order of a job's lines", () => {
  test("goes full, soft and none, by the heavier ask", () => {
    const bank = bankOf([
      jobOf("a", [
        bulletOf("plain", "Ran the weekly review.", { year: 2026 }),
        bulletOf("redux", "Kept the state.", {
          technology: ["Redux"],
          year: 2025,
        }),
        bulletOf("graph", "Served it over GraphQL.", {
          technology: ["GraphQL"],
          year: 2024,
        }),
        bulletOf("react", "Built forms in React.", {
          technology: ["React"],
          year: 2014,
        }),
      ]),
    ]);
    const asks = [
      REACT,
      askOf(2, "GraphQL", "required"),
      askOf(3, "Redux", "preferred"),
    ];

    expect(pageOf(pick(bank, asks))).toEqual(["react", "graph", "redux"]);
  });

  test("puts one that can lead first of those equal for first place", () => {
    const react = { technology: ["React"] };
    const bank = bankOf([
      jobOf("a", [
        bulletOf("newer", "Built forms in React.", { ...react, year: 2024 }),
        bulletOf("lead", "Led the move to React.", {
          ...react,
          year: 2014,
          canLead: true,
        }),
        bulletOf("graph", "Led the GraphQL move.", {
          technology: ["GraphQL"],
          canLead: true,
        }),
      ]),
    ]);

    const picking = pick(bank, [REACT, askOf(2, "GraphQL", "required")]);

    // The two React lines are not neighbors: the next one changes places.
    expect(pageOf(picking)).toEqual(["lead", "graph", "newer"]);
  });
});

describe("a line that repeats the one above", () => {
  test("drops the phrase that does", () => {
    const bank = jobWith(
      ["first", "Built the editor in React.", ["React"]],
      ["second", "Built the inbox [in React].", ["React"]],
    );

    const picking = pick(bank, [REACT]);

    expect(rowsOf(picking, "second")).toEqual([
      expect.objectContaining({
        match: "soft",
        tweaks: [
          {
            kind: "bracket_dropped",
            before: "[in React]",
            after: "",
            cause: "repeated",
          },
        ],
      }),
    ]);
  });

  test("still matches in full the ask of the phrase it dropped", () => {
    const bank = jobWith(
      ["first", "Built the editor in React.", ["React"]],
      ["second", "Built the inbox [in React].", ["React"]],
    );

    expect(pick(bank, [REACT]).matches.get("second")).toMatchObject([
      { ask: REACT, match: "full" },
    ]);
  });

  test("changes places with the next when it has no phrase to drop", () => {
    const bank = jobWith(
      ["first", "Built the editor in React.", ["React"]],
      ["second", "Built the inbox in React.", ["React"]],
      ["third", "Wrote the style guide."],
    );

    expect(pageOf(pick(bank, [REACT, TOOL]))).toEqual([
      "first",
      "third",
      "second",
    ]);
  });

  test("stays when the next one repeats it too", () => {
    const bank = jobWith(
      ["first", "Built the editor in React.", ["React"]],
      ["second", "Built the inbox in React.", ["React"]],
      ["third", "Built the search in React.", ["React"]],
    );

    expect(pageOf(pick(bank, [REACT]))).toEqual(["first", "second", "third"]);
  });

  test("keeps a phrase that is the only proof of an ask", () => {
    const bank = jobWith(
      ["first", "Moved the app to React.", ["React"]],
      [
        "second",
        "Built the inbox [with React and TypeScript].",
        ["React", "TypeScript"],
      ],
    );

    const picking = pick(bank, [REACT, askOf(2, "TypeScript", "required")]);

    expect(wordsKept(picking, "second")).toEqual(["with React and TypeScript"]);
  });

  test("keeps a phrase when the line would repeat without it", () => {
    const bank = jobWith(
      ["first", "Cut load time by 40% in React.", ["React"]],
      ["second", "Cut errors by 40% [in React].", ["React"]],
    );

    expect(wordsKept(pick(bank, [REACT]), "second")).toEqual(["in React"]);
  });

  test.each([
    ["the same number", "Cut errors by 40%.", ["a", "c", "b"]],
    ["40% and 40", "Trained 40 engineers.", ["a", "b", "c"]],
    ["3,000 and 3", "Served 40,000 users.", ["a", "b", "c"]],
  ])("counts %s as written", (_name, second, order) => {
    const bank = jobWith(
      ["a", "Cut load time by 40%."],
      ["b", second],
      ["c", "Wrote the style guide."],
    );

    expect(pageOf(pick(bank, [TOOL]))).toEqual(order);
  });

  test("takes no number from the name of a tag", () => {
    const bank = jobWith(
      ["a", "Built 3 tools for the team."],
      ["b", "Moved 2 apps to Vue 3.", ["Vue 3"]],
      ["c", "Wrote the style guide."],
    );

    expect(pageOf(pick(bank, [TOOL]))).toEqual(["a", "b", "c"]);
  });

  test.each([
    [
      "two names of one tag family",
      "Mentored 3 engineers.",
      "Moved the app from Vue 2 to Vue 3.",
      ["Vue 2", "Vue 3"],
    ],
    [
      "a name with its digits in a word",
      "Hired 15 people.",
      "Moved from Vue 3 to ES2015.",
      ["Vue 3", "ES2015"],
    ],
  ])("takes no number from %s", (_name, above, below, tags) => {
    const bank = jobWith(
      ["a", above],
      ["b", below, tags],
      ["c", "Wrote the style guide."],
    );

    expect(pageOf(pick(bank, [TOOL]))).toEqual(["a", "b", "c"]);
  });
});
