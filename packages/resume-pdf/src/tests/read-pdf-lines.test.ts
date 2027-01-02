import { describe, expect, test } from "vitest";
import { STYLES, type TextStyle } from "../layout-measures.ts";
import { readPdfLines } from "../read-pdf-lines.ts";
import { newPage } from "./pdf-drawing.ts";

const REGULAR = STYLES.body;
const SEMIBOLD = STYLES.groupName;

// The lines read of texts drawn on one baseline, each so far after the one
// before it.
async function readOf(
  ...runs: readonly (readonly [string, TextStyle, gap?: number])[]
): Promise<string[]> {
  const page = newPage();
  let x = 72;
  for (const [text, style, gap = 0] of runs) {
    x += gap;
    page.write(text, style, x);
    x += page.widthOf(text, style);
  }
  const { lines } = await readPdfLines(await page.end());
  return lines.map(({ text }) => text);
}

describe("readPdfLines on one baseline", () => {
  test("reads a bold word and the comma after it as one line's text", async () => {
    expect(await readOf(["React", SEMIBOLD], [", and more.", REGULAR])).toEqual(
      ["React, and more."],
    );
  });

  test("joins runs of two fonts that touch within half a point", async () => {
    expect(await readOf(["compon", SEMIBOLD], ["ents", REGULAR, 0.4])).toEqual([
      "components",
    ]);
  });

  test.each([
    ["the gap of a space", 2.24],
    ["more than half a point", 0.8],
  ])("keeps a run of another font apart after %s", async (_case, gap) => {
    expect(
      await readOf(["Languages:", SEMIBOLD], ["Git, Vite", REGULAR, gap]),
    ).toEqual(["Languages:", "Git, Vite"]);
  });

  test("keeps a bold word apart from the words and the space before it", async () => {
    expect(
      await readOf(
        ["Lately in ", REGULAR],
        ["React", SEMIBOLD],
        [", then.", REGULAR],
      ),
    ).toEqual(["Lately in", "React, then."]);
  });

  test("joins runs of one font over a gap", async () => {
    expect(await readOf(["Git,", REGULAR], ["Vite", REGULAR, 12])).toEqual([
      "Git, Vite",
    ]);
  });
});
