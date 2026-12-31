import { describe, expect, it } from "vitest";
import { isObject, isTextList } from "../type-checks.ts";

describe("isObject", () => {
  it.each([
    ["an empty object", {}],
    ["an object with fields", { name: "value", count: 2 }],
  ])("is true for %s", (_name, value) => {
    expect(isObject(value)).toBe(true);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["a list", [1, 2]],
    ["an empty list", []],
    ["a text", "text"],
    ["a number", 3],
    ["a function", () => 1],
  ])("is false for %s", (_name, value) => {
    expect(isObject(value)).toBe(false);
  });
});

describe("isTextList", () => {
  it.each([
    ["an empty list", []],
    ["a list of strings", ["a", ""]],
  ])("is true for %s", (_name, value) => {
    expect(isTextList(value)).toBe(true);
  });

  it.each([
    ["a list with a number", ["a", 1]],
    ["a list with null", [null]],
    ["a string", "a"],
    ["an object", { 0: "a" }],
    ["undefined", undefined],
  ])("is false for %s", (_name, value) => {
    expect(isTextList(value)).toBe(false);
  });
});
