import { describe, expect, test } from "vitest";
import {
  comparedText,
  findQuote,
  linesOf,
  postingLinesOf,
  spacedText,
} from "../posting-text.ts";

const DESCRIPTION = [
  "What you will do",
  "- Build the team’s “shared” components – and keep them fast.",
  "- Review   pull requests",
  "and mentor newer engineers.",
  "- Review pull requests every day.",
].join("\n");

describe("linesOf", () => {
  test("splits on every kind of line break and keeps blank lines", () => {
    expect(linesOf("a\nb\r\nc\rd\n\ne")).toEqual(["a", "b", "c", "d", "", "e"]);
  });
});

describe("comparedText and spacedText", () => {
  test("make quotes straight, dashes hyphens and runs of spaces one", () => {
    const text = "  The team’s “Shared”   kit — v2 – new ";

    expect(comparedText(text)).toBe(`the team's "shared" kit - v2 - new`);
    expect(spacedText(text)).toBe(` The team's "Shared" kit - v2 - new `);
  });

  test("lowers a capital sigma the same way at the end of a word", () => {
    expect(comparedText("ΟΔΟΣ ΣΑΣ")).toBe("οδοσ σασ");
  });
});

describe("findQuote", () => {
  test("returns the description's own text for a quote with other quotes, dashes, case and spaces", () => {
    expect(
      findQuote(DESCRIPTION, `build the TEAM'S "shared"   components - and`),
    ).toEqual({
      ownText: "Build the team’s “shared” components – and",
      lineIndexes: [1],
    });
  });

  test("drops the punctuation and bullets at the two ends of a quote", () => {
    expect(findQuote(DESCRIPTION, '•  "keep them fast.";: -*')).toEqual({
      ownText: "keep them fast",
      lineIndexes: [1],
    });
  });

  test("gives every line that holds it", () => {
    expect(findQuote(DESCRIPTION, "pull requests")?.lineIndexes).toEqual([
      2, 4,
    ]);
  });

  test("looks across lines only when no line holds it, and keeps the break as a space", () => {
    expect(findQuote(DESCRIPTION, "pull requests and mentor")).toEqual({
      ownText: "pull requests and mentor",
      lineIndexes: [2],
    });
    expect(findQuote("Lead the\n\n  design work", "lead the design")).toEqual({
      ownText: "Lead the design",
      lineIndexes: [0],
    });
  });

  test("keeps its place in a text where lowercase is longer", () => {
    expect(
      findQuote("İstanbul office, React work", "react work")?.ownText,
    ).toBe("React work");
  });

  test.each([
    ["a quote the text does not hold", "Run the data warehouse"],
    ["one character", "a"],
    ["only punctuation", " .,;:- "],
    ["one character between punctuation", "- a."],
  ])("is undefined for %s", (_name, quote) => {
    expect(findQuote(DESCRIPTION, quote)).toBeUndefined();
  });
});

const POSTING = [
  "About the role",
  "- Our design system serves four teams. We want someone to own it.",
  "  • Own our React design system and its accessibility.  ",
  "* Use a modern stack, e.g. React and Vite, i.e. no legacy code. Ship weekly.",
  "- Mentor two engineers. Lead the design",
  "reviews every week.",
].join("\n");

describe("postingLinesOf", () => {
  test("gives the whole sentence for a quote of a few words", () => {
    expect(postingLinesOf(["someone to own"], POSTING)).toEqual([
      "We want someone to own it.",
    ]);
  });

  test("gives two sentences for a skill asked for in two places, in the posting's order", () => {
    expect(
      postingLinesOf(["React design system", "Our design system"], POSTING),
    ).toEqual([
      "Our design system serves four teams.",
      "Own our React design system and its accessibility.",
    ]);
  });

  test("gives a sentence for every line that holds one quote", () => {
    expect(postingLinesOf(["design system"], POSTING)).toEqual([
      "Our design system serves four teams.",
      "Own our React design system and its accessibility.",
    ]);
  });

  test("gives the sentences of one line in the order of the line", () => {
    expect(postingLinesOf(["own it", "four teams"], POSTING)).toEqual([
      "Our design system serves four teams.",
      "We want someone to own it.",
    ]);
  });

  test("gives one sentence for two quotes in it", () => {
    expect(
      postingLinesOf(["React design system", "its accessibility"], POSTING),
    ).toEqual(["Own our React design system and its accessibility."]);
  });

  test("shows a sentence that the posting repeats once", () => {
    const repeated = "- Write tests.\nWhat you need\n* write   TESTS.";

    expect(postingLinesOf(["write tests"], repeated)).toHaveLength(1);
  });

  test('does not cut after "e.g." or "i.e."', () => {
    expect(postingLinesOf(["React and Vite"], POSTING)).toEqual([
      "Use a modern stack, e.g. React and Vite, i.e. no legacy code.",
    ]);
  });

  test("gives the whole line for a quote over two sentences", () => {
    expect(postingLinesOf(["four teams. We want"], POSTING)).toEqual([
      "Our design system serves four teams. We want someone to own it.",
    ]);
  });

  test("gives the whole line where a quote over a line break starts", () => {
    expect(postingLinesOf(["Lead the design reviews"], POSTING)).toEqual([
      "Mentor two engineers. Lead the design",
    ]);
  });

  test.each(["- ", "• ", "* ", "   - "])(
    'takes "%s" off the start of a line',
    (start) => {
      expect(postingLinesOf(["React"], `${start}React in production.`)).toEqual(
        ["React in production."],
      );
    },
  );

  test("gives a quote the description no longer holds as it was saved, after the others", () => {
    expect(
      postingLinesOf(["Run the warehouse", "someone to own"], POSTING),
    ).toEqual(["We want someone to own it.", "Run the warehouse"]);
  });

  test("gives the posting's own text, not the quote's", () => {
    expect(
      postingLinesOf(["THE TEAM'S  KIT"], "- Keep the team’s kit – tidy."),
    ).toEqual(["Keep the team’s kit – tidy."]);
  });
});

describe("findQuote on text written to slow it down", () => {
  const MANY = 60_000;
  const LONGEST_MILLISECONDS = 1000;

  test("answers fast on a long run of marks", () => {
    const start = performance.now();

    expect(findQuote("x", `a${",".repeat(MANY)}b`)).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(LONGEST_MILLISECONDS);
  });

  test("answers fast on a long run of spaces in a quote over two lines", () => {
    const start = performance.now();
    const spaces = " ".repeat(MANY);

    expect(findQuote(`one\ntwo${spaces}three`, "one two three")).toEqual({
      ownText: `one two${spaces}three`,
      lineIndexes: [0],
    });
    expect(performance.now() - start).toBeLessThan(LONGEST_MILLISECONDS);
  });
});
