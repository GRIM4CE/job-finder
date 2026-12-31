import { describe, expect, test } from "vitest";
import { labeled, lines } from "../labeled-lines.ts";

describe("labeled", () => {
  test("puts the label before a filled value, and gives nothing for any other", () => {
    expect(labeled("Title", "Engineer")).toBe("Title: Engineer");
    expect(labeled("Title", "  ")).toBeUndefined();
    expect(labeled("Title", null)).toBeUndefined();
    expect(labeled("Title", undefined)).toBeUndefined();
  });
});

describe("lines", () => {
  test("joins the filled fields, one to a line", () => {
    expect(lines(["a", undefined, "", null, "b"])).toBe("a\nb");
  });
});
