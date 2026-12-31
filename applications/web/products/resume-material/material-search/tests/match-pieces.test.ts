import { describe, expect, it } from "vitest";
import { splitBrackets } from "../../material-list/bracket-pieces";
import { markMatches } from "../match-pieces";

// Each piece as written in a sketch: {} around a marked one, and the bracketed
// ones are those that the text's own brackets cut out.
function sketch(text: string, searchText: string) {
  return markMatches(splitBrackets(text), searchText).map((piece) => [
    piece.isMatch ? `{${piece.text}}` : piece.text,
    piece.isBracketed,
  ]);
}

function marked(text: string, searchText: string) {
  return markMatches(splitBrackets(text), searchText)
    .filter((piece) => piece.isMatch)
    .map((piece) => piece.text);
}

describe("markMatches", () => {
  it("marks every match, in any letter case", () => {
    expect(sketch("React, then REACT and react", "rEACt")).toEqual([
      ["{React}", false],
      [", then ", false],
      ["{REACT}", false],
      [" and ", false],
      ["{react}", false],
    ]);
  });

  it("marks two matches that touch", () => {
    expect(marked("hahaha", "ha")).toEqual(["ha", "ha", "ha"]);
  });

  it.each([
    ["banana", "ana", ["b", "{anana}"]],
    ["aaa", "aa", ["{aaa}"]],
    ["hahaha", "haha", ["{hahaha}"]],
  ])(
    "marks overlapping places in %s as one run",
    (text, searchText, pieces) => {
      expect(sketch(text, searchText)).toEqual(
        pieces.map((piece) => [piece, false]),
      );
    },
  );

  it("marks overlapping places across brackets' edges, each side still its own", () => {
    expect(sketch("[la]-[la]-[la]", "la]-[la")).toEqual([
      ["[", true],
      ["{la]}", true],
      ["{-}", false],
      ["{[la]}", true],
      ["{-}", false],
      ["{[la}", true],
      ["]", true],
    ]);
  });

  it("keeps the offsets of overlapping places among characters of two code units", () => {
    // Deseret's long I, which only a match by code point reads in either case.
    const [capital, small] = ["\u{10400}", "\u{10428}"];

    expect(
      sketch(`İ ${capital}${small}${capital}!`, `${small}${small}`),
    ).toEqual([
      ["İ ", false],
      [`{${capital}${small}${capital}}`, false],
      ["!", false],
    ]);
  });

  it("marks a match in a bracket", () => {
    expect(sketch("A feed [in React].", "react")).toEqual([
      ["A feed ", false],
      ["[in ", true],
      ["{React}", true],
      ["]", true],
      [".", false],
    ]);
  });

  it("marks a match across a bracket's edge, each side still its own", () => {
    expect(sketch("The song page [in React].", "page [in")).toEqual([
      ["The song ", false],
      ["{page }", false],
      ["{[in}", true],
      [" React]", true],
      [".", false],
    ]);
  });

  it("marks a match that runs over a whole bracket", () => {
    expect(sketch("A [b] c", "a [b] c")).toEqual([
      ["{A }", false],
      ["{[b]}", true],
      ["{ c}", false],
    ]);
  });

  it.each([
    ["an opening parenthesis", "Ran (and owned) it", "(", ["("]],
    ["a plus", "A+ work in C++", "+", ["+", "+", "+"]],
    ["two pluses", "Wrote C++ daily", "c++", ["C++"]],
    ["a dot, as itself only", "Nextxjs, then Next.js", "next.js", ["Next.js"]],
  ])("takes %s as plain text", (_name, text, searchText, runs) => {
    expect(marked(text, searchText)).toEqual(runs);
  });

  it("takes every character a regular expression reads as plain text", () => {
    const odd = String.raw`^$\.*+?(){}|`;

    expect(marked(`a ${odd} b`, odd)).toEqual([odd]);
    expect(marked("Keys [a-z] here", "[a-z]")).toEqual(["[a-z]"]);
  });

  it("marks the right letters after one that lowercasing makes longer", () => {
    expect(sketch("İİ React app", "react")).toEqual([
      ["İİ ", false],
      ["{React}", false],
      [" app", false],
    ]);
  });

  it("marks what was typed without the spaces around it", () => {
    expect(marked("A React app", "  react \n")).toEqual(["React"]);
  });

  it.each([
    ["empty", ""],
    ["all spaces", "   "],
  ])("marks nothing for text that is %s", (_name, searchText) => {
    expect(sketch("A feed [in React].", searchText)).toEqual([
      ["A feed ", false],
      ["[in React]", true],
      [".", false],
    ]);
  });
});
