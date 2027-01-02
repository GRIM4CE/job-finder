import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { ResumeLayout } from "@job-finder/database/resume-layout-queries";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { topThirdOf } from "../top-third.ts";

type Input = Parameters<typeof topThirdOf>[0];
type Row = Input["picked"][number];
type Ask = Input["asks"][number];

// The sheet's lines in order: 0 and 1 are the paragraph, 2 and 3 the result
// line, 4 and 5 the description, 6 and 7 the first bullet, 8 the second.
const CONTENT: ResumeContent = {
  summary: {
    text: "UI engineer who mentors.",
    top: {
      sentence: { id: "intro", text: "UI engineer.", askIds: [1] },
      fits: [{ id: "fit-mentoring", text: "mentors", askIds: [2] }],
      results: [{ id: "proof", text: "Moved the app to TypeScript." }],
    },
  },
  jobs: [
    {
      heading: "Engineer",
      dates: null,
      company: "Lumen Audio",
      description: "A player built with GraphQL.",
      lines: [
        { bankBulletId: 10, text: "Added tests for the player." },
        { bankBulletId: 11, text: "Led the move to a new design." },
      ],
    },
  ],
  projects: [],
  skillGroups: [{ name: "Tools", skills: ["Sass"] }],
  education: ["Springfield College, Sass"],
};

const LAYOUT: ResumeLayout = {
  sections: [
    {
      kind: "paragraphs",
      paragraphs: [["UI engineer who", "mentors."]],
      bullets: [["Moved the app to", "TypeScript."]],
    },
    {
      kind: "entries",
      entries: [
        {
          description: ["A player built with", "GraphQL."],
          bullets: [
            ["Added tests for", "the player."],
            ["Led the move to a new design."],
          ],
        },
      ],
    },
    { kind: "rows", rows: [["Sass"]] },
    { kind: "paragraphs", paragraphs: [["Springfield College, Sass"]] },
  ],
};

const LINE_COUNT = 11;

function askOf(id: number, name: string, facts: Partial<Ask> = {}): Ask {
  return {
    id,
    name,
    label: "required",
    kind: "technology",
    position: id,
    ...facts,
  };
}

const rowOf = (
  bankBulletId: number,
  askId: AskRow["id"],
  facts: Partial<Row> = {},
): Row => ({
  bankBulletId,
  askId,
  placement: "page",
  match: "full",
  ...facts,
});

function topThirdWith(
  topThirdLines: number,
  facts: Partial<Input> & Pick<Input, "asks">,
) {
  return topThirdOf({
    content: CONTENT,
    layout: LAYOUT,
    topThirdLines,
    picked: [],
    rules: { pairs: [], swaps: [] },
    ...facts,
  });
}

describe("the summary's paragraph", () => {
  const asks = [askOf(1, "React"), askOf(2, "mentoring", { kind: "people" })];

  test("holds the asks of its pieces when its first line is in", () => {
    expect(topThirdWith(1, { asks })).toEqual({ held: [1, 2], lower: [] });
  });

  test("holds none with no line in", () => {
    expect(topThirdWith(0, { asks })).toEqual({ held: [], lower: [] });
  });
});

describe("a result line and a description", () => {
  const asks = [askOf(3, "TypeScript"), askOf(4, "GraphQL")];

  test.each([
    [2, [3]],
    [3, [3]],
    [4, [3]],
    [5, [3]],
    [6, [3, 4]],
  ])(
    "hold what the result line names, and what a description names among the first %d",
    (count, held) => {
      expect(topThirdWith(count, { asks }).held).toEqual(held);
    },
  );

  test("hold a technology in the spelling a swap gives it", () => {
    const rules = {
      pairs: [],
      swaps: [{ term: "TS", equalTerm: "TypeScript" }],
    };

    const topThird = topThirdWith(4, { asks: [askOf(3, "TS")], rules });

    expect(topThird.held).toEqual([3]);
  });

  test("hold no duty or people skill by its name", () => {
    const people = [askOf(3, "TypeScript", { kind: "people" })];

    expect(topThirdWith(4, { asks: people }).held).toEqual([]);
  });
});

describe("a result line stored with an ask it names", () => {
  const content: ResumeContent = {
    ...CONTENT,
    summary: {
      text: "",
      top: {
        fits: [],
        results: [
          { id: "proof", text: "Moved the app to TypeScript.", askIds: [5] },
        ],
      },
    },
  };
  const asks = [
    askOf(5, "testing", { kind: "duty" }),
    askOf(6, "leadership", { kind: "people" }),
  ];

  test("holds it when its first line is in", () => {
    expect(topThirdWith(3, { content, asks }).held).toEqual([5]);
  });

  test("holds it with its bullet off the page", () => {
    const picked = [rowOf(20, 5, { placement: "missed" })];

    expect(topThirdWith(3, { content, asks, picked }).held).toEqual([5]);
  });

  test("holds it, and the technology it names, wholly below the top third", () => {
    const named = [askOf(3, "TypeScript"), ...asks];
    const picked = [rowOf(11, 5)];

    expect(topThirdWith(2, { content, asks: named, picked })).toEqual({
      held: [3, 5],
      lower: [],
    });
  });

  test("holds a technology on a later line of it that the third cuts off", () => {
    const named = [askOf(3, "TypeScript")];

    expect(topThirdWith(3, { content, asks: named }).held).toEqual([3]);
  });

  test("does not hold an ask that only a bullet proves", () => {
    const picked = [rowOf(11, 6)];

    expect(topThirdWith(3, { content, asks, picked })).toEqual({
      held: [5],
      lower: [6],
    });
  });
});

// The third ends inside the result line, and the description's first line holds
// "player".
test("a result line cut by the third brings in nothing after it", () => {
  const asks = [askOf(4, "player"), askOf(6, "leadership", { kind: "people" })];
  const picked = [rowOf(10, 4), rowOf(10, 6)];

  expect(topThirdWith(3, { asks, picked })).toEqual({
    held: [],
    lower: [4, 6],
  });
});

test("a result line stored without asks holds only what it names", () => {
  const asks = [askOf(3, "TypeScript"), askOf(5, "testing", { kind: "duty" })];

  expect(topThirdWith(4, { asks, picked: [rowOf(11, 5)] })).toEqual({
    held: [3],
    lower: [5],
  });
});

describe("a bullet", () => {
  const asks = [
    askOf(5, "testing", { kind: "duty" }),
    askOf(6, "leadership", { kind: "people" }),
  ];
  const picked = [rowOf(10, 5), rowOf(10, 6)];

  test("holds each ask it fully proves when its first line is in", () => {
    expect(topThirdWith(7, { asks, picked })).toEqual({
      held: [5, 6],
      lower: [],
    });
  });

  test("leaves them lower when only the lines above it are in", () => {
    expect(topThirdWith(6, { asks, picked })).toEqual({
      held: [],
      lower: [5, 6],
    });
  });

  test.each([
    ["only comes close", { match: "soft" }],
    ["is off the page", { placement: "missed" }],
  ] as const)("neither holds nor has lower an ask when it %s", (_case, row) => {
    const topThird = topThirdWith(LINE_COUNT, {
      asks,
      picked: [rowOf(10, 5, row)],
    });

    expect(topThird).toEqual({ held: [], lower: [] });
  });
});

test("the skills and the education hold nothing", () => {
  const topThird = topThirdWith(LINE_COUNT, { asks: [askOf(7, "Sass")] });

  expect(topThird).toEqual({ held: [], lower: [] });
});

test("only a must-have is listed, each list with the heaviest first", () => {
  const asks = [
    askOf(1, "React"),
    askOf(2, "mentoring", { kind: "people", label: "critical" }),
    askOf(5, "testing", { kind: "duty" }),
    askOf(6, "leadership", { kind: "people", label: "critical" }),
    askOf(8, "Rust", { label: "preferred" }),
    askOf(9, "Go", { label: "mentioned" }),
  ];
  const picked = [rowOf(11, 5), rowOf(11, 6), rowOf(11, 8), rowOf(11, 9)];

  expect(topThirdWith(1, { asks, picked })).toEqual({
    held: [2, 1],
    lower: [6, 5],
  });
});
