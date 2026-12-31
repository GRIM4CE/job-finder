import { describe, expect, it } from "vitest";
import { splitBrackets } from "../bracket-pieces";

function plain(text: string) {
  return { text, isBracketed: false };
}

function bracketed(text: string) {
  return { text, isBracketed: true };
}

describe("splitBrackets", () => {
  it.each([
    ["no bracket", "Cut page weight.", [plain("Cut page weight.")]],
    [
      "one bracket",
      "Built a feed [in React].",
      [plain("Built a feed "), bracketed("[in React]"), plain(".")],
    ],
    [
      "two brackets",
      "Built [a | the] feed [in React].",
      [
        plain("Built "),
        bracketed("[a | the]"),
        plain(" feed "),
        bracketed("[in React]"),
        plain("."),
      ],
    ],
    [
      "a bracket at the start",
      "[React | Vue] components.",
      [bracketed("[React | Vue]"), plain(" components.")],
    ],
    [
      "a bracket at the end",
      "A feed [in React]",
      [plain("A feed "), bracketed("[in React]")],
    ],
    ["an unclosed bracket", "A feed [in React.", [plain("A feed [in React.")]],
    [
      "an unclosed bracket before a closed one",
      "A [feed [in React].",
      [plain("A [feed "), bracketed("[in React]"), plain(".")],
    ],
  ])("splits text with %s", (_name, text, pieces) => {
    expect(splitBrackets(text)).toEqual(pieces);
  });
});
