import { describe, expect, test } from "vitest";
import { topOf } from "../resume-top.ts";
import { skillNamesOf } from "../skill-names.ts";
import { descriptionOf } from "../summary-lines.ts";
import {
  askOf,
  bankOf,
  bulletOf,
  closeOf,
  jobOf,
  pageOf,
  pick,
  proofOf,
  readOf,
  rowsOf,
  rulesOf,
} from "./small-bank.ts";
import { pieceOf, topInputOf } from "./top-inputs.ts";

// The row of the one bullet for the one ask.
function rowFor(
  asked: string,
  text: string,
  tags: readonly string[],
  ...pairs: Parameters<typeof rulesOf>
) {
  const bank = bankOf([
    jobOf("a", [bulletOf("one", text, { technology: tags })]),
  ]);
  const picking = pick(
    bank,
    [askOf(1, asked, "required")],
    [],
    rulesOf(...pairs),
  );
  const [{ match, reason }] = rowsOf(picking, "one");
  return { match, reason };
}

const REACT_PROVES_HTML = proofOf("React", "HTML");
const REACT_CLOSE_VUE = closeOf("React", "Vue");

describe("a bullet tagged with what a pair counts from", () => {
  test("is picked for the ask as a full match with a proof pair", () => {
    const bank = bankOf([
      jobOf("a", [bulletOf("old", "Led a team.", { canLead: true })]),
      jobOf("b", [bulletOf("other", "Led a team again.")]),
      jobOf("c", [
        bulletOf("react", "Built forms in React.", { technology: ["React"] }),
      ]),
    ]);
    const asks = [askOf(1, "HTML", "critical")];

    expect(pageOf(pick(bank, asks))).not.toContain("react");
    const picking = pick(bank, asks, [], rulesOf(REACT_PROVES_HTML));
    expect(pageOf(picking)).toContain("react");
    expect(picking.asks).toEqual([{ askId: 1, coverage: "proven" }]);
  });

  test.each([
    [
      "full, by a proof pair",
      "HTML",
      "Built forms in React.",
      REACT_PROVES_HTML,
      { match: "full", reason: "Names React, which proves HTML." },
    ],
    [
      "soft, by a proof pair, the words not naming the tag",
      "HTML",
      "Built forms.",
      REACT_PROVES_HTML,
      {
        match: "soft",
        reason: "Used React, which proves HTML, but the line does not name it.",
      },
    ],
    [
      "soft, by a close pair, the words naming the tag",
      "Vue",
      "Built forms in React.",
      REACT_CLOSE_VUE,
      { match: "soft", reason: "Names React, which comes close to Vue." },
    ],
    [
      "soft, by a close pair, the words not naming the tag",
      "Vue",
      "Built forms.",
      REACT_CLOSE_VUE,
      { match: "soft", reason: "Used React, which comes close to Vue." },
    ],
  ])("says so when it is %s", (_name, asked, text, pair, row) => {
    expect(rowFor(asked, text, ["React"], pair)).toEqual(row);
  });

  test("names the ask alone when its words name it, whichever tag proves it", () => {
    const row = rowFor("HTML", "Wrote the HTML.", ["React"], REACT_PROVES_HTML);

    expect(row).toEqual({ match: "full", reason: "Names HTML." });
  });

  test("speaks of a close pair though its words name the ask", () => {
    const row = rowFor("Vue", "Moved off Vue.", ["React"], REACT_CLOSE_VUE);

    expect(row).toEqual({
      match: "soft",
      reason: "Used React, which comes close to Vue.",
    });
  });

  test("reads a tag and a pair's names by the usual spellings", () => {
    const row = rowFor(
      "Node",
      "Built an API with Express.",
      ["Express"],
      proofOf("ExpressJS", "Node.js"),
    );

    expect(row).toEqual({
      match: "full",
      reason: "Names Express, which proves Node.",
    });
  });
});

describe("several tags of one bullet", () => {
  const PROVES_CSS = [proofOf("React", "CSS"), proofOf("SCSS", "CSS")];

  test("takes the tag the line names over an earlier one it does not", () => {
    const row = rowFor(
      "CSS",
      "Styled it in SCSS.",
      ["React", "SCSS"],
      ...PROVES_CSS,
    );

    expect(row).toEqual({
      match: "full",
      reason: "Names SCSS, which proves CSS.",
    });
  });

  test("of two that match as well takes the first tag", () => {
    const row = rowFor(
      "CSS",
      "Styled React screens in SCSS.",
      ["SCSS", "React"],
      ...PROVES_CSS,
    );

    expect(row.reason).toBe("Names SCSS, which proves CSS.");
  });

  test("takes the ask's own name before a proof pair", () => {
    const tags = ["React", "CSS"];

    expect(rowFor("CSS", "Styled React screens.", tags, ...PROVES_CSS)).toEqual(
      {
        match: "full",
        reason: "Names React, which proves CSS.",
      },
    );
    expect(rowFor("CSS", "Built screens.", tags, ...PROVES_CSS)).toEqual({
      match: "soft",
      reason: "Used CSS, but the line does not name it.",
    });
  });

  test("takes a proof pair before a close one, when both only come close", () => {
    const row = rowFor(
      "CSS",
      "Built screens.",
      ["Sass", "React"],
      closeOf("Sass", "CSS"),
      proofOf("React", "CSS"),
    );

    expect(row).toEqual({
      match: "soft",
      reason: "Used React, which proves CSS, but the line does not name it.",
    });
  });

  test("takes the full proof before a close pair the line names", () => {
    const row = rowFor(
      "CSS",
      "Styled it in Sass and React.",
      ["Sass", "React"],
      closeOf("Sass", "CSS"),
      proofOf("React", "CSS"),
    );

    expect(row.reason).toBe("Names React, which proves CSS.");
  });

  test("stays full when the line names the ask and a tag is the same thing", () => {
    const row = rowFor("Node.js", "Built it on Node.js.", ["React", "Node"]);

    expect(row).toEqual({ match: "full", reason: "Names Node.js." });
  });
});

describe("the skills section beside pairs", () => {
  const bank = {
    ...bankOf([]),
    skills: [{ name: "Tools", keywords: ["React", "Vue"] }],
  };
  const asks = [askOf(1, "HTML", "required")];

  test("lists what proves an ask, and not what only comes close", () => {
    const rules = rulesOf(REACT_PROVES_HTML, closeOf("Vue", "HTML"));
    const skills = skillNamesOf(bank, asks, rules);

    expect(skills.names).toEqual(["React"]);
    expect([...skills.askIds]).toEqual([1]);
  });
});

describe("the brackets of a bullet beside pairs", () => {
  const lineFor = (
    text: string,
    asked: string,
    ...pairs: Parameters<typeof rulesOf>
  ) => {
    const bank = bankOf([
      jobOf("a", [
        bulletOf("one", text, { technology: ["Angular", "React", "Vue"] }),
      ]),
    ]);
    const asks = [askOf(1, asked, "required")];
    return rowsOf(pick(bank, asks, [], rulesOf(...pairs)), "one")[0];
  };

  test("keep a phrase that names what proves an ask", () => {
    const row = lineFor("Built screens [in React].", "HTML", REACT_PROVES_HTML);

    expect(row.tweaks).toMatchObject([{ kind: "bracket_kept" }]);
    expect(row.reason).toBe("Names React, which proves HTML.");
  });

  test("pick the side that proves an ask", () => {
    const row = lineFor(
      "Built [Angular | React] screens.",
      "HTML",
      REACT_PROVES_HTML,
    );

    expect(row.tweaks).toMatchObject([{ after: "React", cause: "asked" }]);
  });

  test("pick the side that names the ask over one that only proves it", () => {
    const row = lineFor(
      "Built [Angular | React] screens.",
      "React",
      proofOf("Angular", "React"),
    );

    expect(row.tweaks).toMatchObject([{ after: "React", cause: "asked" }]);
    expect(row.reason).toBe("Names React.");
  });

  test("keep no phrase for a pair that only comes close", () => {
    const row = lineFor("Built screens [in React].", "Vue", REACT_CLOSE_VUE);

    expect(row.tweaks).toMatchObject([{ kind: "bracket_dropped" }]);
  });
});

const HELD_NAMES = ["React", "Vue", "Svelte"];

describe("the first sentence beside pairs", () => {
  test("names what the posting asks for, not what would prove it", () => {
    const intro = pieceOf("intro", "intro", { text: "{technologies}." });
    const sentenceFor = (asked: string) =>
      topOf(
        topInputOf({
          pieces: [intro],
          skills: HELD_NAMES,
          read: readOf([askOf(1, asked, "required")]),
          rules: rulesOf(proofOf("Svelte", "HTML")),
        }),
      ).sentence;

    expect(sentenceFor("HTML")).toBeUndefined();
    expect(sentenceFor("Svelte")?.text).toBe("Svelte.");
  });
});

describe("a job's description beside pairs", () => {
  type Line = ReturnType<typeof bankOf>["summaries"][number];
  const lineOf = (
    kind: string,
    id: string,
    facts: Partial<Line> = {},
  ): Line => ({
    kind,
    id,
    groups: [],
    text: `The ${id} line.`,
    workId: "a",
    ...facts,
  });

  // The description for a posting that asks for one technology.
  const descriptionFor = (
    asked: string,
    lines: readonly Line[],
    rules: ReturnType<typeof rulesOf>,
  ) =>
    descriptionOf(
      {
        bank: {
          ...bankOf([jobOf("a", [])]),
          summaries: lines,
          skills: [{ name: "Tools", keywords: HELD_NAMES }],
        },
        read: readOf([askOf(1, asked, "required")], {
          framework_lead: "neither",
        }),
        rules,
        title: "Frontend Engineer",
      },
      "a",
    );

  test("uses no line that requires what only a pair proves", () => {
    const lines = [
      lineOf("company", "react", { requires: ["React"] }),
      lineOf("role", "next", { requires: ["Next.js"] }),
    ];
    const rules = rulesOf(proofOf("Next.js", "React"));

    expect(descriptionFor("Next.js", lines, rules)).toBe("The next line.");
  });

  test("fills a slot with what the posting names, not what would prove it", () => {
    const lines = [lineOf("role", "slot", { text: "{framework}." })];
    const rules = rulesOf(proofOf("Svelte", "HTML"));

    expect(descriptionFor("HTML", lines, rules)).toBe("Vue.");
  });

  test("keeps no phrase that names only what would prove an ask", () => {
    const lines = [
      lineOf("role", "phrase", { text: "Ships screens [in React]." }),
    ];
    const rules = rulesOf(REACT_PROVES_HTML);

    expect(descriptionFor("HTML", lines, rules)).toBe("Ships screens.");
  });
});
