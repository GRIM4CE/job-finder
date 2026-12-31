import { describe, expect, test } from "vitest";
import { skillNamesOf } from "../skill-names.ts";
import { summaryOf } from "../summary-lines.ts";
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

describe("the summary beside pairs", () => {
  type Line = ReturnType<typeof bankOf>["summaries"][number];
  const lineOf = (
    kind: string,
    id: string,
    facts: Partial<Line> = {},
  ): Line => ({ kind, id, groups: [], text: `The ${id} line.`, ...facts });

  // The paragraph for a posting that asks for one technology. Every bullet is
  // on the page.
  const paragraphFor = (
    asked: string,
    lines: readonly Line[],
    rules: ReturnType<typeof rulesOf>,
    bullets: readonly ReturnType<typeof bulletOf>[] = [],
  ) =>
    summaryOf({
      bank: {
        ...bankOf([jobOf("a", bullets)]),
        summaries: lines,
        skills: [{ name: "Tools", keywords: ["React", "Vue", "Svelte"] }],
      },
      read: readOf([askOf(1, asked, "required")], {
        framework_lead: "neither",
      }),
      rules,
      grades: [],
      pageIds: new Set(bullets.map(({ id }) => id)),
      title: "Frontend Engineer",
    });

  test("uses no line that requires what only a pair proves", () => {
    const lines = [
      lineOf("result", "react", { requires: ["React"] }),
      lineOf("result", "next", { requires: ["Next.js"] }),
    ];
    const rules = rulesOf(proofOf("Next.js", "React"));

    expect(paragraphFor("Next.js", lines, rules)).toBe("The next line.");
  });

  test("orders its results by the match each bullet has through the pairs", () => {
    const bullets = [
      bulletOf("led", "Led a team.", { technology: ["Figma"] }),
      bulletOf("react", "Built forms in React.", { technology: ["React"] }),
    ];
    const lines = bullets.map(({ id }) =>
      lineOf("result", id, { bulletId: id }),
    );

    expect(paragraphFor("HTML", lines, rulesOf(), bullets)).toBe(
      "The led line. The react line.",
    );
    expect(
      paragraphFor("HTML", lines, rulesOf(REACT_PROVES_HTML), bullets),
    ).toBe("The react line. The led line.");
  });

  test("fills a slot with what the posting names, not what would prove it", () => {
    const lines = [lineOf("opening", "slot", { text: "{framework}." })];
    const rules = rulesOf(proofOf("Svelte", "HTML"));

    expect(paragraphFor("HTML", lines, rules)).toBe("Vue.");
  });

  test("keeps no phrase that names only what would prove an ask", () => {
    const lines = [
      lineOf("opening", "phrase", { text: "Ships screens [in React]." }),
    ];
    const rules = rulesOf(REACT_PROVES_HTML);

    expect(paragraphFor("HTML", lines, rules)).toBe("Ships screens.");
  });
});
