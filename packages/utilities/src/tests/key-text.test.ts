import { describe, expect, test } from "vitest";
import { keyText } from "../key-text.ts";

// Every case of the canonical key's tests, one part at a time.
describe("keyText", () => {
  test.each([
    ["Harbor & Finch", "harbor finch"],
    ["  HARBOR  &  FINCH ", "harbor finch"],
    ["Product Engineer", "product engineer"],
    ["MÜLLER ROBOTIK", "müller robotik"],
    ["ＡＣＭＥ", "acme"],
    ["Ｅngineer", "engineer"],
    ["C++ Developer", "c++ developer"],
    ["C# Developer", "c# developer"],
    ["C Developer", "c developer"],
    ["F# Engineer", "f# engineer"],
    ["Python3+ Engineer", "python3+ engineer"],
    ["C+#+ Dialect", "c+#+ dialect"],
    ["Engineer #1234", "engineer 1234"],
    ["Design + Build Engineer", "design build engineer"],
    ["+Engineer", "engineer"],
    ["Acme, Inc.", "acme inc"],
    ["Engineer (Remote) - US", "engineer remote us"],
    ["+++", "+++"],
    ["  !?  ", "!?"],
    ["###", "###"],
    ["***", "***"],
    ["???", "???"],
    ["＋＋＋", "+++"],
  ])("turns %s into %s", (text, key) => {
    expect(keyText(text)).toBe(key);
  });
});
