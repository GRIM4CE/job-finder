import type { AskRow } from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { paragraphOf } from "../resume-top.ts";
import { askOf, bulletOf, readOf } from "./small-bank.ts";
import {
  fitOf,
  type Given,
  INTRO,
  onPageOf,
  pieceOf,
  proofOf,
  rowOf,
  SKILLS,
  startOf,
  topFor,
} from "./top-inputs.ts";

const paragraphFor = (given: Given) => paragraphOf(topFor(given)).text;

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
      bold: [
        { start: 0, end: 24 },
        { start: 75, end: 80 },
        { start: 82, end: 92 },
        { start: 97, end: 103 },
      ],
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
      bold: [
        { start: 0, end: 24 },
        { start: 75, end: 80 },
      ],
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
    expect(paragraphOf(top).text).toBe("");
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
    expect(paragraphOf(top).text.startsWith("Owns features")).toBe(true);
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
    expect(paragraphOf(top).text).not.toContain("**");
  });

  test("are the bank's with no swap", () => {
    expect(paragraphFor({ ...given, rules: { pairs: [], swaps: [] } })).toBe(
      "React Engineer who ships React, mostly React. Builds React screens and React Native lists.",
    );
  });
});

// The ids of the result lines chosen, in order.
const resultsFor = (given: Given) =>
  (topFor(given).results ?? []).map(({ id }) => id);

describe("which result lines may be used", () => {
  const pieces = [proofOf("both", ["a", "b"])];

  test.each([
    ["every bullet is on the page", [onPageOf("a", 1), onPageOf("b", 2)]],
    [
      "one only touches its ask",
      [onPageOf("a", 1), onPageOf("b", 2, { match: "touches" })],
    ],
    ["one of its bullets is not on the page", [onPageOf("a", 1)]],
    [
      "one of its bullets was missed",
      [onPageOf("a", 1), onPageOf("b", 2, { placement: "missed" })],
    ],
    ["none of its bullets is on the page", []],
  ])("is chosen when %s", (_case, rows) => {
    expect(resultsFor({ pieces, rows })).toEqual(["both"]);
  });

  test.each([
    ["no list of bullets", pieceOf("proof", "none")],
    ["an empty list of bullets", proofOf("empty", [])],
    ["a bullet the bank does not hold", proofOf("unknown", ["a", "gone"])],
  ])("never uses an entry with %s", (_case, piece) => {
    const given = {
      pieces: [piece],
      bullets: [bulletOf("a", "Built it.")],
      rows: [onPageOf("a", 1)],
    };

    expect(resultsFor(given)).toEqual([]);
  });

  const needy = [proofOf("needy", ["a"], { requires: ["Vue", "GraphQL"] })];
  const needyFor = (asks: readonly AskRow[], given: Partial<Given> = {}) =>
    resultsFor({
      pieces: needy,
      rows: [onPageOf("a", 1)],
      read: readOf(asks),
      ...given,
    });

  test("only when every technology it requires is asked for", () => {
    const vue = askOf(1, "Vue", "preferred");

    expect(needyFor([vue, askOf(2, "GraphQL", "required")])).toEqual(["needy"]);
    expect(needyFor([vue])).toEqual([]);
    expect(needyFor([vue, askOf(2, "GraphQL", "mentioned")])).toEqual([]);
  });

  test("with a technology asked for under a name the swaps give it", () => {
    const asks = [askOf(1, "Vue", "required"), askOf(2, "GQL", "required")];
    const rules = { pairs: [], swaps: [{ term: "GraphQL", equalTerm: "GQL" }] };

    expect(needyFor(asks)).toEqual([]);
    expect(needyFor(asks, { rules })).toEqual(["needy"]);
  });

  test.each([
    ["the id", proofOf("proof-ai-search", ["a"])],
    ["a group", proofOf("proof-search", ["a"], { groups: ["AI tools"] })],
  ])("with ai in %s only for a posting about AI", (_case, piece) => {
    const usedFor = (isAiFocused: 0 | 1) =>
      resultsFor({
        pieces: [piece],
        rows: [onPageOf("a", 1)],
        read: readOf([], { is_ai_focused: isAiFocused }),
      });

    expect(usedFor(0)).toEqual([]);
    expect(usedFor(1)).toEqual([piece.id]);
  });
});

describe("the order of the result lines", () => {
  const read = readOf([
    askOf(1, "testing", "preferred", "duty"),
    askOf(2, "mentoring", "required", "people"),
    askOf(3, "performance", "critical", "duty"),
    askOf(4, "Docker", "mentioned"),
  ]);
  const rows = [
    onPageOf("preferred", 1),
    onPageOf("required", 2),
    onPageOf("critical", 3),
    onPageOf("mentioned", 4),
    onPageOf("soft", 3, { match: "soft" }),
    onPageOf("soft-required", 2, { match: "soft" }),
    onPageOf("second-required", 2),
  ];
  const orderOf = (...keys: readonly string[]) =>
    resultsFor({ pieces: keys.map((key) => proofOf(key, [key])), rows, read });

  test.each([
    [
      ["required", "critical"],
      ["critical", "required"],
    ],
    [
      ["preferred", "required"],
      ["required", "preferred"],
    ],
    [
      ["soft", "preferred"],
      ["preferred", "soft"],
    ],
    [
      ["soft", "mentioned"],
      ["soft", "mentioned"],
    ],
    [
      ["mentioned", "soft"],
      ["soft", "mentioned"],
    ],
    [
      ["required", "second-required"],
      ["required", "second-required"],
    ],
    [
      ["second-required", "required"],
      ["second-required", "required"],
    ],
  ])("takes %o as %o, the heaviest first", (inFile, taken) => {
    expect(orderOf(...inFile)).toEqual(taken);
  });

  test("puts one that only comes close after every full proof and before one that does neither", () => {
    expect(orderOf("mentioned", "soft", "preferred")).toEqual([
      "preferred",
      "soft",
    ]);
    expect(orderOf("mentioned", "soft-required", "soft")).toEqual([
      "soft",
      "soft-required",
    ]);
  });

  test("counts an ask that a bullet off the page proves", () => {
    const pieces = [
      proofOf("required", ["required"]),
      proofOf("critical", ["critical"]),
    ];
    const offPage = rowOf(3, { bulletKey: "critical", placement: "missed" });
    const given = { pieces, read, rows: [onPageOf("required", 2), offPage] };

    expect(resultsFor(given)).toEqual(["critical", "required"]);
  });

  test("keeps the file's order inside one label, however many asks a line proves", () => {
    const asks = [
      askOf(1, "mentoring", "required", "people"),
      askOf(2, "hiring", "required", "people"),
      askOf(3, "testing", "preferred", "duty"),
    ];
    const proven = [
      onPageOf("one", 2),
      onPageOf("many", 1),
      onPageOf("many", 2),
      onPageOf("many", 3),
    ];
    const pieces = [proofOf("one", ["one"]), proofOf("many", ["many"])];

    expect(resultsFor({ pieces, rows: proven, read: readOf(asks) })).toEqual([
      "one",
      "many",
    ]);
  });

  test("fills the second place with the first other line in the file that may be used", () => {
    const pieces = [
      proofOf("needy", ["mentioned"], { requires: ["Vue"] }),
      proofOf("plain", ["bare"]),
      proofOf("later", ["mentioned"]),
      proofOf("proving", ["critical"]),
    ];

    expect(resultsFor({ pieces, rows, read })).toEqual(["proving", "plain"]);
  });

  test("keeps at most two", () => {
    expect(orderOf("preferred", "soft", "required", "critical")).toEqual([
      "critical",
      "required",
    ]);
  });

  test("weighs an entry by the heaviest ask one of its bullets proves", () => {
    const pieces = [
      proofOf("required", ["required"]),
      proofOf("one-of-two", ["soft", "critical"]),
    ];

    expect(resultsFor({ pieces, rows, read })).toEqual([
      "one-of-two",
      "required",
    ]);
  });

  test("passes over one that shares a bullet with one taken first", () => {
    const pieces = [
      proofOf("later-but-lighter", ["critical", "preferred"]),
      proofOf("first", ["critical"]),
      proofOf("third", ["preferred"]),
      proofOf("fourth", ["required"]),
    ];
    const chosen = resultsFor({ pieces, rows, read });

    expect(chosen).toEqual(["later-but-lighter", "fourth"]);
    expect(resultsFor({ pieces: pieces.slice(1), rows, read })).toEqual([
      "first",
      "fourth",
    ]);
  });
});

describe("the words of a result line", () => {
  const lineOf = (text: string, given: Partial<Given> = {}) =>
    topFor({
      pieces: [proofOf("line", ["a"], { text })],
      rows: [onPageOf("a", 1)],
      ...given,
    }).results;

  test.each([
    ["Cut **page weight** by 40%"],
    ["Cut **page weight** by 40%."],
    ["Cut page weight by **40%**."],
    ["Cut page weight by **40%.**"],
  ])("have no marks and end in one period: %s", (text) => {
    expect(lineOf(text)).toEqual([
      { id: "line", text: "Cut page weight by 40%." },
    ]);
  });

  test("take the posting's spelling, as the paragraph does", () => {
    const react = {
      ...askOf(1, "React", "required"),
      quotes: JSON.stringify(["Deep ReactJS experience"]),
    };
    const given = {
      skills: ["React"],
      read: readOf([react]),
      rules: { pairs: [], swaps: [{ term: "React", equalTerm: "ReactJS" }] },
    };

    expect(lineOf("Rebuilt it in **React**", given)).toEqual([
      { id: "line", text: "Rebuilt it in ReactJS." },
    ]);
  });
});

describe("the asks a result line is stored with", () => {
  const read = readOf([
    askOf(1, "testing", "preferred", "duty"),
    askOf(2, "mentoring", "critical", "people"),
    askOf(3, "React", "required"),
    askOf(4, "hiring", "required", "people"),
  ]);
  const lineOf = (given: Partial<Given>, asks?: readonly string[]) =>
    topFor({
      pieces: [proofOf("line", ["a"], { asks })],
      read,
      ...given,
    }).results?.[0];

  test("are the duties and people skills its asks name, heaviest first, with its bullet off the page", () => {
    const line = lineOf({}, ["Testing", "mentoring", "React"]);

    expect(line?.askIds).toEqual([2, 1]);
  });

  test("leave out an ask that only its bullets prove", () => {
    const given = { rows: [onPageOf("a", 4)] };

    expect(lineOf(given, ["mentoring"])?.askIds).toEqual([2]);
    expect(lineOf(given)).not.toHaveProperty("askIds");
  });
});

test("a result line is no part of the paragraph", () => {
  const top = topFor({
    pieces: [proofOf("line", ["a"])],
    rows: [onPageOf("a", 1)],
  });

  expect(top.results).toHaveLength(1);
  expect(paragraphOf(top).text).toBe("");
});
