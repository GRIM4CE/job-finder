import { describe, expect, test } from "vitest";
import { capitalizeFirstLetter, listedNames } from "../sentence-words.ts";

describe("listedNames", () => {
  test.each([
    [[], ""],
    [["React"], "React"],
    [["React", "Testing"], "React and Testing"],
    [
      ["React", "Design systems", "Testing"],
      "React, Design systems and Testing",
    ],
  ])("joins %o as %s", (names, written) => {
    expect(listedNames(names)).toBe(written);
  });
});

describe("capitalizeFirstLetter", () => {
  test.each([
    ["owns the API of a React app", "Owns the API of a React app"],
    ["", ""],
  ])("writes %o as %o", (words, written) => {
    expect(capitalizeFirstLetter(words)).toBe(written);
  });
});
