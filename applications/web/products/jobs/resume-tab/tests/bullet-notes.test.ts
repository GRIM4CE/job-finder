import type {
  BuiltResume,
  BuiltResumeBullet,
  Tweak,
} from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { bulletNotesOf, listedNames } from "../bullet-notes";
import { askOf, builtOf, rowOf } from "./built-resume";

const LINE_ID = 1;
const OTHER_ID = 2;
// The year the resumes of these tests were built.
const BUILT_YEAR = 2026;
const DESCRIPTION = [
  "- Own our <b>design</b> system. We want someone to own it.",
  "- Build screens in React.",
  "- Write tests for React.",
].join("\n");

type Given = {
  readonly asks?: BuiltResume["asks"];
  readonly rows: readonly BuiltResumeBullet[];
  // The line's words on the page.
  readonly text?: string;
  // The years of the line's bullet and of the other one.
  readonly years?: readonly [number, number];
  // The lines of the job, the noted one among them.
  readonly lineIds?: readonly number[];
};

function notesOf({
  asks = [],
  rows,
  text = "Built 4 screens.",
  years = [BUILT_YEAR, BUILT_YEAR],
  lineIds = [LINE_ID],
}: Given) {
  const notes = bulletNotesOf(
    { bankBulletId: LINE_ID, text },
    {
      built: builtOf({ asks, bullets: rows }, lineIds),
      years: new Map([
        ["bullet-1", years[0]],
        ["bullet-2", years[1]],
      ]),
      description: DESCRIPTION,
      tags: new Map(),
    },
  );
  if (notes === undefined) {
    throw new Error("The line has no notes.");
  }
  return notes;
}

const onPage = (askId: number, match: "full" | "soft") =>
  rowOf(LINE_ID, "page", askId, { match, reason: `Reason ${String(askId)}.` });

const DESIGN = askOf(1, "proven", {
  label: "critical",
  kind: "duty",
  name: "design systems",
  quotes: JSON.stringify(["design</b> system"]),
});
const REACT = askOf(2, "proven", {
  label: "required",
  name: "React",
  quotes: JSON.stringify(["screens in React", "tests for React"]),
});
const TESTING = askOf(3, "soft", {
  label: "preferred",
  kind: "duty",
  name: "testing",
});

describe("the dots of a bullet", () => {
  const asks = [TESTING, REACT, DESIGN];

  test("go Critical, Required, Preferred, and are said in words", () => {
    const rows = [onPage(2, "full"), onPage(3, "soft"), onPage(1, "full")];

    const { asks: dots, spokenText } = notesOf({ asks, rows });

    expect(dots.map(({ kind, strength }) => [kind, strength])).toEqual([
      ["skill", "strong"],
      ["technology", "strong"],
      ["skill", "pale"],
    ]);
    expect(spokenText).toBe(
      "Proves Design systems and React, comes close to Testing",
    );
  });

  test("say what is proven first, whatever its label", () => {
    const rows = [onPage(1, "soft"), onPage(2, "full"), onPage(3, "full")];

    const { asks: dots, spokenText } = notesOf({ asks, rows });

    expect(dots.map(({ name }) => name)).toEqual([
      "Design systems",
      "React",
      "Testing",
    ]);
    expect(spokenText).toBe(
      "Proves React and Testing, comes close to Design systems",
    );
  });

  test("of one it only comes close to are said without Proves", () => {
    const notes = notesOf({ asks, rows: [onPage(3, "soft")] });

    expect(notes.spokenText).toBe("Comes close to Testing");
  });

  test("go by the read's order within a label", () => {
    const tools = [askOf(1, "proven"), askOf(2, "proven", { position: 0 })];
    const rows = [onPage(1, "full"), onPage(2, "full")];

    const notes = notesOf({ asks: tools, rows });

    expect(notes.asks.map(({ name }) => name)).toEqual(["Tool 2", "Tool 1"]);
  });

  test.each([
    [["React"], "React"],
    [["React", "Testing"], "React and Testing"],
    [
      ["React", "Design systems", "Testing"],
      "React, Design systems and Testing",
    ],
  ])("join %o as %s", (names, written) => {
    expect(listedNames(names)).toBe(written);
  });
});

describe("the card", () => {
  test("has the reason of the bullet's own ask, then each ask with its lines", () => {
    const rows = [onPage(1, "full"), onPage(2, "soft")];

    const notes = notesOf({ asks: [DESIGN, REACT], rows });

    expect(notes.reason).toBe("Reason 1.");
    expect(notes.asks).toMatchObject([
      {
        name: "Design systems",
        label: "Critical",
        verdict: "Proves it",
        lines: ["Own our <b>design</b> system."],
      },
      {
        name: "React",
        label: "Required",
        verdict: "Comes close",
        lines: ["Build screens in React.", "Write tests for React."],
      },
    ]);
  });

  const noAsk = rowOf(LINE_ID, "page", 0, {
    ask_id: null,
    match: null,
    reason: null,
  });

  test("says why a bullet that only makes up the three is there", () => {
    const notes = notesOf({
      asks: [REACT],
      rows: [noAsk],
      lineIds: [LINE_ID, OTHER_ID],
    });

    expect(notes).toMatchObject({
      reason: "Here so that this job has three bullets.",
      asks: [],
      spokenText: "",
      pickedOver: undefined,
    });
  });

  test("says why a bullet with no ask that is alone in its entry is there", () => {
    const notes = notesOf({ asks: [REACT], rows: [noAsk] });

    expect(notes.reason).toBe("Here so that this job has a bullet.");
  });

  test("is nothing for a line with no row", () => {
    const sources = {
      built: builtOf({}, [LINE_ID]),
      years: new Map(),
      description: "",
      tags: new Map(),
    };

    expect(
      bulletNotesOf({ bankBulletId: LINE_ID, text: "A line." }, sources),
    ).toBeUndefined();
  });
});

describe("Picked over", () => {
  const offPage = (facts: Partial<BuiltResumeBullet> = {}) =>
    rowOf(OTHER_ID, "missed", 2, {
      match: "full",
      wording: "Moved 3 tools [in React].",
      tweaks: JSON.stringify([
        {
          kind: "bracket_kept",
          before: "[in React]",
          after: "in React",
          cause: "asked",
        },
      ] satisfies Tweak[]),
      ...facts,
    });
  const pickedOver = (given: Partial<Given> & { other?: BuiltResumeBullet }) =>
    notesOf({
      asks: [REACT],
      rows: [onPage(2, "full"), given.other ?? offPage()],
      ...given,
    }).pickedOver;

  test("shows the other bullet's words", () => {
    expect(pickedOver({})?.words).toBe("Moved 3 tools in React.");
  });

  test.each([
    [
      "only comes close where this one proves it",
      {
        other: offPage({ match: "soft", wording: "Moved tools." }),
        years: [BUILT_YEAR, 2017],
      },
      "It only comes close to React.",
    ],
    [
      "is from before the last five years",
      { other: offPage({ wording: "Moved tools." }), years: [2021, 2020] },
      "It is from 2020.",
    ],
    ["has no number", { other: offPage({ wording: "Moved tools." }) }, ""],
  ] as const)("says why one that %s lost", (_case, given, line) => {
    expect(pickedOver(given)?.why).toBe(line || "It has no number in it.");
  });

  test.each([
    ["both are as old", { years: [2015, 2016] }],
    ["this one has no number either", { text: "Built screens." }],
    ["both have a number", {}],
  ] as const)("says it was the better fit when %s", (_case, given) => {
    const other = offPage(
      "text" in given ? { wording: "Moved tools." } : undefined,
    );

    expect(pickedOver({ ...given, other })?.why).toBe(
      "This one was the better fit for the rest of the job.",
    );
  });

  test("counts five years back from the year of the build", () => {
    const why = (year: number) =>
      pickedOver({ years: [BUILT_YEAR, year] })?.why;

    expect(why(2021)).toBe(
      "This one was the better fit for the rest of the job.",
    );
    expect(why(2020)).toBe("It is from 2020.");
  });

  test.each([
    ["only touches the ask", offPage({ match: "touches" })],
    ["is for another ask", offPage({ ask_id: 1 })],
    ["is on the page", offPage({ placement: "page", bank_bullet_id: 3 })],
  ])("leaves out a bullet that %s", (_case, other) => {
    expect(pickedOver({ other })).toBeUndefined();
  });
});

describe("Changed", () => {
  function changesOf(...tweaks: Tweak[]) {
    const row = rowOf(LINE_ID, "page", 1, { tweaks: JSON.stringify(tweaks) });
    return notesOf({ rows: [row] }).changes;
  }

  const choice = (cause: Tweak["cause"]): Tweak => ({
    kind: "choice_picked",
    before: "[React | Vue]",
    after: "React",
    cause,
  });
  const phrase = (
    kind: Tweak["kind"],
    cause: Tweak["cause"],
    after = "",
  ): Tweak => ({ kind, before: "[in React]", after, cause });

  test.each([
    [choice("asked"), "Picked React over Vue."],
    [choice("framework_lead"), "Picked React over Vue."],
    [choice("first_side"), "Picked React over Vue."],
    [phrase("bracket_kept", "asked", "in React"), 'Kept "in React".'],
    [
      phrase("bracket_dropped", "not_asked"),
      'Left out "in React", which the posting does not ask for.',
    ],
    [
      phrase("bracket_dropped", "repeated"),
      'Left out "in React", which the line above says.',
    ],
  ])("says %o as %s", (tweak, line) => {
    expect(changesOf(tweak)).toEqual([line]);
  });

  test("has a line for each bracket and then one for each swap", () => {
    const swap: Tweak = {
      kind: "swap",
      before: "React",
      after: "React.js",
      cause: "asked",
    };

    expect(
      changesOf(
        choice("asked"),
        phrase("bracket_kept", "asked", "in React"),
        swap,
      ),
    ).toEqual([
      "Picked React over Vue.",
      'Kept "in React".',
      "Wrote React.js for React, as the posting does.",
    ]);
  });

  test("names every side left of a choice of three", () => {
    const three = { ...choice("asked"), before: "[Vue | React | Angular]" };

    expect(changesOf(three)).toEqual(["Picked React over Vue and Angular."]);
  });
});
