import { describe, expect, test } from "vitest";
import { isEntryListFull, removeEntryName, withEntry } from "../entry-list.ts";

const HELD = ["Frontend"];
const NINETEEN = Array.from(
  { length: 19 },
  (_value, index) => `Entry ${String(index + 1)}`,
);

describe("withEntry", () => {
  test("adds what is typed at the end, trimmed", () => {
    expect(withEntry(HELD, "  Design systems \t")).toEqual([
      "Frontend",
      "Design systems",
    ]);
  });

  test.each(["", "   "])("adds nothing for the empty text %o", (typed) => {
    expect(withEntry(HELD, typed)).toBe(HELD);
  });

  test.each(["Frontend", "frontend", " FRONTEND "])(
    "adds nothing for %o, which is already held in another letter case",
    (typed) => {
      expect(withEntry(HELD, typed)).toBe(HELD);
    },
  );

  test("adds an entry of 60 characters and none of 61", () => {
    const longest = "a".repeat(60);

    expect(withEntry([], longest)).toEqual([longest]);
    expect(withEntry([], `${longest}a`)).toEqual([]);
  });

  test("takes a twentieth entry and no twenty-first", () => {
    const full = withEntry(NINETEEN, "Twentieth");

    expect(full).toHaveLength(20);
    expect(withEntry(full, "Twenty-first")).toBe(full);
  });
});

describe("isEntryListFull", () => {
  test("is so at 20 entries and not at 19", () => {
    expect(isEntryListFull(NINETEEN)).toBe(false);
    expect(isEntryListFull([...NINETEEN, "Twentieth"])).toBe(true);
  });
});

describe("removeEntryName", () => {
  test("names the button that removes an entry", () => {
    expect(removeEntryName("Frontend")).toBe("Remove Frontend");
  });
});
