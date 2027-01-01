import { describe, expect, test } from "vitest";
import { canonicalKey } from "../canonical-key.ts";

describe("canonicalKey", () => {
  test("joins the normalized company and title", () => {
    expect(canonicalKey("Harbor & Finch", "Product Engineer")).toBe(
      "harbor finch|product engineer",
    );
  });

  test("gives the same key for another case and spacing", () => {
    expect(canonicalKey("  HARBOR  &  FINCH ", "product engineer")).toBe(
      canonicalKey("Harbor & Finch", "Product Engineer"),
    );
  });

  test("keeps a letter with a mark", () => {
    expect(canonicalKey("MÜLLER ROBOTIK", "Project Engineer")).toBe(
      "müller robotik|project engineer",
    );
  });

  test("folds a compatibility form to its plain letters", () => {
    expect(canonicalKey("ＡＣＭＥ", "Ｅngineer")).toBe("acme|engineer");
  });

  test("keeps a plus or a hash that follows a letter or a number", () => {
    expect(canonicalKey("Acme", "C++ Developer")).toBe("acme|c++ developer");
    expect(canonicalKey("Acme", "C# Developer")).toBe("acme|c# developer");
    expect(canonicalKey("Acme", "F# Engineer")).toBe("acme|f# engineer");
    expect(canonicalKey("Acme", "Python3+ Engineer")).toBe(
      "acme|python3+ engineer",
    );
  });

  test("keeps a run of pluses and hashes after a letter", () => {
    expect(canonicalKey("Acme", "C+#+ Dialect")).toBe("acme|c+#+ dialect");
  });

  test("gives different keys to roles that differ only by a plus or a hash", () => {
    const keys = ["C Developer", "C++ Developer", "C# Developer"].map((title) =>
      canonicalKey("Acme", title),
    );

    expect(new Set(keys).size).toBe(keys.length);
  });

  test("drops a hash in front of a number and a free-standing plus", () => {
    expect(canonicalKey("Acme", "Engineer #1234")).toBe("acme|engineer 1234");
    expect(canonicalKey("Acme", "Design + Build Engineer")).toBe(
      "acme|design build engineer",
    );
    expect(canonicalKey("Acme", "+Engineer")).toBe("acme|engineer");
  });

  test("turns every other run of symbols into one space", () => {
    expect(canonicalKey("Acme, Inc.", "Engineer (Remote) - US")).toBe(
      "acme inc|engineer remote us",
    );
  });

  test("falls back to the symbols for a part made only of symbols", () => {
    expect(canonicalKey("+++", "Engineer")).toBe("+++|engineer");
    expect(canonicalKey("Acme", "  !?  ")).toBe("acme|!?");
  });

  test("gives different keys to two different symbol-only names", () => {
    expect(canonicalKey("+++", "Engineer")).not.toBe(
      canonicalKey("###", "Engineer"),
    );
    expect(canonicalKey("***", "***")).not.toBe(canonicalKey("???", "???"));
  });

  test("folds a symbol-only fallback the same way as the rest", () => {
    expect(canonicalKey("＋＋＋", "Engineer")).toBe(
      canonicalKey("+++", "Engineer"),
    );
  });
});
