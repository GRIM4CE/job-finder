import type { AskRow } from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { paragraphOf, topOf } from "../resume-top.ts";
import { askOf, readOf } from "./small-bank.ts";
import { type Given, pieceOf, rowOf, TITLE, topInputOf } from "./top-inputs.ts";

const INTRO = pieceOf("intro", "intro", {
  text: "{title} with 12 years of shipping web products, lately in {technologies}.",
});
const SKILLS = ["Vue.js", "GraphQL", "TypeScript", "React", "Figma"];
const startOf = (technologies: string) =>
  `${TITLE} with 12 years of shipping web products, lately in ${technologies}.`;

const topFor = (given: Given) => topOf(topInputOf(given));
const paragraphFor = (given: Given) => paragraphOf(topFor(given));

// The first sentence of a posting with these asks.
function sentenceFor(asks: readonly AskRow[], given: Partial<Given> = {}) {
  return topFor({
    pieces: [INTRO],
    skills: SKILLS,
    read: readOf(asks),
    ...given,
  }).sentence;
}

describe("the first sentence", () => {
  test("names the three heaviest technologies the skill list holds, as the list spells them", () => {
    const asks = [
      askOf(1, "vue", "preferred"),
      askOf(2, "Docker", "critical"),
      askOf(3, "typescript", "required"),
      askOf(4, "React.js", "critical"),
      askOf(5, "GraphQL", "preferred"),
    ];

    expect(sentenceFor(asks)).toEqual({
      id: "intro",
      text: startOf("React, TypeScript and Vue.js"),
      askIds: [4, 3, 1],
    });
  });

  test.each([
    [["React"], "React"],
    [["React", "TypeScript"], "React and TypeScript"],
  ])("writes %o as %s", (names, written) => {
    const asks = names.map((name, at) => askOf(at + 1, name, "required"));

    expect(sentenceFor(asks)?.text).toBe(startOf(written));
  });

  test("names no technology that is only mentioned or that the skill list lacks", () => {
    const asks = [
      askOf(1, "React", "required"),
      askOf(2, "GraphQL", "mentioned"),
      askOf(3, "Docker", "critical"),
      askOf(4, "Figma", "required", "duty"),
    ];

    expect(sentenceFor(asks)).toEqual({
      id: "intro",
      text: startOf("React"),
      askIds: [1],
    });
  });

  test("writes a name once for the two asks that come to it, and keeps both asks", () => {
    const asks = [
      askOf(1, "React", "critical"),
      askOf(2, "React.js", "critical"),
      askOf(3, "TypeScript", "required"),
      askOf(4, "GraphQL", "preferred"),
    ];

    expect(sentenceFor(asks)).toMatchObject({
      text: startOf("React, TypeScript and GraphQL"),
      askIds: [1, 2, 3, 4],
    });
  });

  test("is not there when there is no technology to name", () => {
    const asks = [
      askOf(1, "Docker", "required"),
      askOf(2, "React", "mentioned"),
    ];

    const top = topFor({
      pieces: [INTRO],
      skills: SKILLS,
      read: readOf(asks),
    });

    expect(top).not.toHaveProperty("sentence");
    expect(paragraphOf(top)).toBe("");
  });

  test("is not there without an intro entry", () => {
    const pieces = [pieceOf("opening", "opening", { text: INTRO.text })];
    const asks = [askOf(1, "React", "required")];

    expect(sentenceFor(asks, { pieces })).toBeUndefined();
  });

  test("is not there when the resume has no title for its slot", () => {
    const asks = [askOf(1, "React", "required")];

    expect(sentenceFor(asks, { title: "" })).toBeUndefined();
  });
});

const FIT_TEXTS = {
  owns: "owns features from first idea to launch",
  builds: "builds the components other teams start from",
  mentors: "mentors the engineers on a small team",
  keeps: "keeps page weight low as a product grows",
};

const fitOf = (
  id: string,
  asks: readonly string[],
  facts: Parameters<typeof pieceOf>[2] = {},
) => pieceOf("fit", id, { asks, ...facts });

// The ids of the fit phrases chosen, in order.
const fitsFor = (given: Given) => topFor(given).fits.map(({ id }) => id);

describe("which fit phrases are used", () => {
  const pieces = [fitOf("mentors", ["mentoring"])];
  const asks = [askOf(1, "Mentoring", "required", "people")];

  test.each([
    ["a row on the page proves its ask", [rowOf(1)], ["mentors"]],
    ["the row is a soft match", [rowOf(1, { match: "soft" })], []],
    ["the row only touches it", [rowOf(1, { match: "touches" })], []],
    ["the bullet is off the page", [rowOf(1, { placement: "missed" })], []],
    ["no bullet has the ask", [], []],
  ])("when %s", (_case, rows, used) => {
    expect(fitsFor({ pieces, rows, read: readOf(asks) })).toEqual(used);
  });

  test("not for an ask that is only mentioned", () => {
    const read = readOf([askOf(1, "mentoring", "mentioned", "people")]);

    expect(fitsFor({ pieces, rows: [rowOf(1)], read })).toEqual([]);
  });

  test("not for an ask only the skill list answers", () => {
    const given = { pieces, skills: ["Mentoring"], read: readOf(asks) };

    expect(fitsFor(given)).toEqual([]);
  });

  test("whatever its groups and requires say", () => {
    const other = fitOf("mentors", ["mentoring"], {
      groups: ["backend"],
      requires: ["Figma"],
    });
    const given = { pieces: [other], rows: [rowOf(1)], read: readOf(asks) };

    expect(fitsFor(given)).toEqual(["mentors"]);
  });

  test.each([
    ["the id", fitOf("fit-ai-search", ["mentoring"])],
    ["a group", fitOf("fit-search", ["mentoring"], { groups: ["AI tools"] })],
  ])("with ai in %s only for a posting about AI", (_case, piece) => {
    const usedFor = (isAiFocused: 0 | 1) =>
      fitsFor({
        pieces: [piece],
        rows: [rowOf(1)],
        read: readOf(asks, { is_ai_focused: isAiFocused }),
      });

    expect(usedFor(0)).toEqual([]);
    expect(usedFor(1)).toEqual([piece.id]);
  });

  test("and a first sentence about AI only for a posting about AI", () => {
    const pieces = [{ ...INTRO, groups: ["ai"] }];
    const react = [askOf(1, "React", "required")];
    const usedFor = (isAiFocused: 0 | 1) =>
      sentenceFor(react, {
        pieces,
        read: readOf(react, { is_ai_focused: isAiFocused }),
      });

    expect(usedFor(0)).toBeUndefined();
    expect(usedFor(1)?.id).toBe("intro");
  });
});

describe("the order of the fit phrases", () => {
  const asks = [
    askOf(1, "testing", "preferred", "duty"),
    askOf(2, "mentoring", "required", "people"),
    askOf(3, "performance", "critical", "duty"),
    askOf(4, "accessibility", "required", "duty"),
  ];
  const rows = asks.map(({ id }) => rowOf(id));
  const read = readOf(asks);

  test("is critical, required, preferred, the file's order inside each, at most three", () => {
    const pieces = [
      fitOf("preferred", ["testing"]),
      fitOf("required-first", ["accessibility"]),
      fitOf("critical", ["performance"]),
      fitOf("required-second", ["mentoring"]),
    ];

    expect(fitsFor({ pieces, rows, read })).toEqual([
      "critical",
      "required-first",
      "required-second",
    ]);
    expect(fitsFor({ pieces: pieces.slice(0, 2), rows, read })).toEqual([
      "required-first",
      "preferred",
    ]);
  });

  test("counts a phrase by its heaviest proven ask, and keeps the proven ones", () => {
    const pieces = [
      fitOf("required", ["mentoring"]),
      fitOf("both", ["testing", "performance", "teaching"]),
    ];

    expect(topFor({ pieces, rows, read }).fits).toMatchObject([
      { id: "both", askIds: [3, 1] },
      { id: "required", askIds: [2] },
    ]);
  });

  test("does not count a heavier ask that no bullet proves", () => {
    const pieces = [
      fitOf("unproven-critical", ["performance", "testing"]),
      fitOf("required", ["mentoring"]),
    ];
    const proven = [rowOf(1), rowOf(2)];

    expect(topFor({ pieces, rows: proven, read }).fits).toMatchObject([
      { id: "required", askIds: [2] },
      { id: "unproven-critical", askIds: [1] },
    ]);
  });
});

describe("the fit sentence", () => {
  const asks = Object.keys(FIT_TEXTS).map((name, at) =>
    askOf(at + 1, name, "required", "duty"),
  );
  const rows = asks.map(({ id }) => rowOf(id));
  const phrases = Object.entries(FIT_TEXTS).map(([name, text]) =>
    fitOf(name, [name], { text }),
  );

  test.each([
    [1, "Owns features from first idea to launch."],
    [
      2,
      "Owns features from first idea to launch and builds the components other teams start from.",
    ],
    [
      3,
      "Owns features from first idea to launch, builds the components other teams start from and mentors the engineers on a small team.",
    ],
  ])("of %i phrases reads as stated, with no I", (count, sentence) => {
    const given = {
      pieces: phrases.slice(0, count),
      rows,
      read: readOf(asks),
    };

    expect(paragraphFor(given)).toBe(sentence);
    expect(paragraphFor(given)).not.toMatch(/\bI\b/);
  });

  test("starts with a capital, and the phrase kept has the file's letter", () => {
    const top = topFor({ pieces: phrases, rows, read: readOf(asks) });

    expect(top.fits[0]).toEqual({
      id: "owns",
      text: FIT_TEXTS.owns,
      askIds: [1],
    });
    expect(paragraphOf(top).startsWith("Owns features")).toBe(true);
  });

  const react = askOf(9, "React", "required");
  const both = {
    pieces: [INTRO, ...phrases.slice(0, 1)],
    skills: SKILLS,
    read: readOf([...asks, react]),
  };

  test("follows the first sentence after one space", () => {
    expect(paragraphFor({ ...both, rows })).toBe(
      `${startOf("React")} Owns features from first idea to launch.`,
    );
  });

  test("is not there when no phrase may be used, so the first sentence stands alone", () => {
    expect(paragraphFor(both)).toBe(startOf("React"));
    expect(topFor(both).fits).toEqual([]);
  });

  test("stands alone when there is no first sentence", () => {
    const given = { pieces: phrases.slice(0, 1), rows, read: readOf(asks) };

    expect(topFor(given)).not.toHaveProperty("sentence");
    expect(paragraphFor(given)).toBe(
      "Owns features from first idea to launch.",
    );
  });
});

describe("the words of the top", () => {
  const reactAsk = {
    ...askOf(1, "React", "required"),
    quotes: JSON.stringify(["Deep ReactJS experience"]),
  };
  const given: Given = {
    pieces: [
      pieceOf("intro", "intro", {
        text: "{title} who ships {technologies}, mostly React.",
      }),
      fitOf("screens", ["React"], {
        text: "builds **React screens** and **React Native** lists",
      }),
    ],
    skills: ["React", "React Native"],
    read: readOf([reactAsk]),
    rows: [rowOf(1)],
    title: "React Engineer",
    rules: { pairs: [], swaps: [{ term: "React", equalTerm: "ReactJS" }] },
  };

  test("have no marks, and take the posting's spelling but for the title and a longer listed name", () => {
    const top = topFor(given);

    expect(top.sentence?.text).toBe(
      "React Engineer who ships ReactJS, mostly ReactJS.",
    );
    expect(top.fits[0].text).toBe(
      "builds ReactJS screens and React Native lists",
    );
    expect(paragraphOf(top)).not.toContain("**");
  });

  test("are the bank's with no swap", () => {
    expect(paragraphFor({ ...given, rules: { pairs: [], swaps: [] } })).toBe(
      "React Engineer who ships React, mostly React. Builds React screens and React Native lists.",
    );
  });
});
