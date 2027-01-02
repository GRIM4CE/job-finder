import type { TopThird } from "@job-finder/database/resume-layout-queries";
import type { ResumeContent } from "@job-finder/database/resume-queries";
import type { ResumeBank } from "@job-finder/portfolio-client/resume-bank";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { notesStateOf, resumeNotesOf } from "../resume-notes";
import { askOf, builtOf, rowOf } from "./built-resume";

const BANK: ResumeBank = {
  version: "1.0.0",
  modifiedAt: "2026-12-18",
  location: { city: "Springfield", region: "IL", countryCode: "US" },
  work: [
    {
      id: "lumen",
      name: "Lumen Audio",
      position: "Engineer",
      startDate: "2022-01",
      isOneLine: false,
      bullets: [
        {
          id: "bullet-1",
          year: 2026,
          text: "Built the player in React with Jest.",
          technology: ["React", "Jest"],
          skills: [],
          canLead: false,
        },
      ],
    },
  ],
  projects: [],
  summaries: [],
  skills: [{ name: "Tools", keywords: ["React", "Sass"] }],
  education: [],
};

const NO_RULES: TechnologyRules = { pairs: [], swaps: [] };

function notesWith(
  summary: ResumeContent["summary"],
  {
    asked = "React",
    rules = NO_RULES,
    topThird = undefined as TopThird | undefined,
  } = {},
) {
  const built = builtOf({
    content: {
      summary,
      jobs: [
        {
          heading: "Engineer",
          dates: null,
          lines: [
            { bankBulletId: 1, text: "Built the player in React with Jest." },
          ],
        },
      ],
      projects: [],
    },
    bullets: [rowOf(1, "page", 1, { match: "full" })],
    asks: [
      askOf(1, "proven", { name: asked }),
      askOf(2, "skills_only", { name: "Sass" }),
    ],
  });
  return resumeNotesOf({
    built,
    bank: BANK,
    description: "",
    rules,
    topThird,
    topGaps: [],
  });
}

describe("a resume's notes", () => {
  const top = {
    sentence: { id: "intro", text: "Builds in React and Sass.", askIds: [1] },
    fits: [],
  };
  // As a resume stored before the top's pieces holds it.
  const withOpening = (jobGroup: string | null) => ({
    text: "Builds in React and Sass.",
    opening: { jobGroup, frameworkLead: "react", frameworks: ["React"] },
  });

  test("mark the bullet's tags and the summary's skill list, and add the skills' line", () => {
    const notes = notesWith({ text: "Builds in React and Sass.", top });

    expect(
      notes.lines[1].pieces.flatMap(({ text, tone }) =>
        tone === undefined ? [] : [[text, tone]],
      ),
    ).toEqual([
      ["React", "technology"],
      ["Jest", "plain-skill"],
    ]);
    expect(notes.summary.pieces.map(({ tone }) => tone)).toEqual([
      undefined,
      "technology",
      undefined,
      "technology",
      undefined,
    ]);
    expect(notes.summary.line).toBeUndefined();
    expect(notes.skillsLine).toBe(
      "Sass is only here. No bullet on the page proves it.",
    );
  });

  test("have no line under a summary with no opening, and all else", () => {
    const notes = notesWith({ text: "Builds in React." });

    expect(notes.summary.line).toBeUndefined();
    expect(notes.summary.pieces).toHaveLength(3);
    expect(notes.lines[1].spokenText).toBe("Proves React");
    expect(notes.skillsLine).toBeDefined();
  });

  test.each(["full_stack", null])(
    "say nothing of the opening a stored resume holds for %s",
    (jobGroup) => {
      expect(notesWith(withOpening(jobGroup)).summary.line).toBeUndefined();
    },
  );
});

describe("the app's note under the summary", () => {
  const topThird: TopThird = { held: [1], lower: [] };
  const line = "The top third holds the one must-have: React.";
  const results = [{ id: "proof", text: "Built the player." }];

  test.each([
    ["a paragraph", { text: "Builds in React." }],
    ["result lines alone", { text: "", top: { fits: [], results } }],
  ])("says what the top third holds under %s", (_case, summary) => {
    expect(notesWith(summary, { topThird }).summary.line).toBe(line);
  });

  test("is not there for a layout with no top third", () => {
    expect(
      notesWith({ text: "Builds in React." }).summary.line,
    ).toBeUndefined();
  });

  test.each([
    ["none", undefined],
    ["an empty one", { text: "", top: { fits: [], results: [] } }],
  ])("is not there on a resume whose summary is %s", (_case, summary) => {
    expect(notesWith(summary, { topThird }).summary.line).toBeUndefined();
  });
});

describe("the highlights and the owner's pairs", () => {
  test.each([
    ["proof", "technology"],
    ["close", "plain-skill"],
  ] as const)("mark React for HTML by a %s pair as %s", (strength, tone) => {
    const rules: TechnologyRules = {
      swaps: [],
      pairs: [
        {
          technology: "React",
          countsFor: "HTML",
          strength,
          isBothWays: false,
        },
      ],
    };

    const notes = notesWith(
      { text: "Builds in React." },
      { asked: "HTML", rules },
    );

    for (const pieces of [notes.lines[1].pieces, notes.summary.pieces]) {
      expect(pieces).toContainEqual({ text: "React", tone });
    }
  });
});

describe("the highlights and the owner's swaps", () => {
  const rules: TechnologyRules = {
    pairs: [],
    swaps: [{ term: "React", equalTerm: "ReactJS" }],
  };
  const swapped = {
    kind: "swap",
    before: "React",
    after: "ReactJS",
    cause: "asked",
  };

  test.each([
    ["with a Tweak", [swapped]],
    ["without one", []],
  ])("mark ReactJS pale blue in a bullet and the summary %s", (_c, tweaks) => {
    const line = { bankBulletId: 1, text: "Built the player in ReactJS." };
    const built = builtOf({
      content: {
        summary: { text: "Builds in ReactJS." },
        jobs: [{ heading: "Engineer", dates: null, lines: [line] }],
        projects: [],
      },
      bullets: [
        rowOf(1, "page", 1, { match: "full", tweaks: JSON.stringify(tweaks) }),
      ],
      asks: [askOf(1, "proven", { name: "React" })],
    });

    const notes = resumeNotesOf({
      built,
      bank: BANK,
      description: "",
      rules,
      topGaps: [],
    });

    for (const pieces of [notes.lines[1].pieces, notes.summary.pieces]) {
      expect(pieces).toContainEqual({ text: "ReactJS", tone: "technology" });
    }
  });
});

describe("whether notes are on", () => {
  test.each([
    ["on", "on"],
    [undefined, "off"],
    ["off", "off"],
    [["on", "on"], "off"],
  ])("for a graded resume, notes=%o is %s", (value, state) => {
    expect(notesStateOf(value, { grade: "B" })).toBe(state);
  });

  test.each([[{ grade: null }], [undefined]])(
    "cannot be for %o, so there is no Show notes and notes=on does nothing",
    (built) => {
      expect(notesStateOf("on", built)).toBeUndefined();
    },
  );
});
