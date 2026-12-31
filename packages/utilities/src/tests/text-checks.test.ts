import { describe, expect, it } from "vitest";
import { isFilled, trimmedText, wordsAsWritten } from "../text-checks.ts";

describe("isFilled", () => {
  it.each([
    ["a letter", "a"],
    ["a letter between spaces", " a "],
  ])("is true for %s", (_name, text) => {
    expect(isFilled(text)).toBe(true);
  });

  it.each([
    ["an empty text", ""],
    ["only spaces", "  "],
    ["null", null],
    ["undefined", undefined],
  ])("is false for %s", (_name, text) => {
    expect(isFilled(text)).toBe(false);
  });
});

describe("trimmedText", () => {
  it("returns the text without the spaces around it", () => {
    expect(trimmedText(" a ")).toBe("a");
  });

  it.each([
    ["an empty text", ""],
    ["only spaces", "  "],
    ["null", null],
    ["undefined", undefined],
    ["a number", 3],
    ["a list", ["a"]],
  ])("is undefined for %s", (_name, value) => {
    expect(trimmedText(value)).toBeUndefined();
  });
});

describe("wordsAsWritten", () => {
  it.each([
    ["in another letter case", "We use GraphQL daily.", "graphql", "GraphQL"],
    [
      "across runs of spaces",
      "Own the design  \n tokens.",
      "design tokens",
      "design  \n tokens",
    ],
    [
      "that ask for runs of spaces",
      "Own design tokens.",
      " design   tokens ",
      "design tokens",
    ],
    ["that hold pattern characters", "Some C++ and Node.js.", "c++", "C++"],
    ["between signs", "Java, then more.", "java", "Java"],
  ])("finds words %s as the text writes them", (_name, text, words, found) => {
    expect(wordsAsWritten(text, words)).toBe(found);
  });

  it.each([
    ["has a letter after them", "We write JavaScript.", "Java"],
    ["has a letter before them", "We search Google.", "gle"],
    ["has a digit after them", "We run ES2024.", "ES"],
    ["has a letter outside A to Z after them", "Our caf\u00e9s.", "caf"],
    ["does not hold them", "We write Go.", "Rust"],
    ["holds a sign the words take as a wildcard", "Nodexjs.", "node.js"],
    ["is searched for no word", "Anything.", "  "],
  ])("finds nothing when the text %s", (_name, text, words) => {
    expect(wordsAsWritten(text, words)).toBeUndefined();
  });
});
