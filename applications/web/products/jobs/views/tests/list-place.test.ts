import { afterEach, describe, expect, test, vi } from "vitest";
import { readPlace, scrollTopOf, writePlace } from "../list-place";

const ADDRESS = "/?view=new";

const PLACE = {
  scrollTop: 900,
  cards: [
    { job: "/jobs/1", top: -20 },
    { job: "/jobs/2", top: 150 },
  ],
};

// A storage that holds what it is given, as the tab's does.
function stubStorage(overrides: Partial<Storage> = {}) {
  const items = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    ...overrides,
  });
  return items;
}

function refuse(): never {
  throw new Error("The storage is blocked.");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("scrollTopOf", () => {
  test("puts the first kept card that is still drawn where it stood", () => {
    const drawn = [
      { job: "/jobs/1", top: 280 },
      { job: "/jobs/2", top: 450 },
    ];

    expect(scrollTopOf(PLACE, drawn, 100)).toBe(400);
  });

  test("goes on to the next kept card when the first has left the list", () => {
    const drawn = [
      { job: "/jobs/3", top: 0 },
      { job: "/jobs/2", top: 450 },
    ];

    expect(scrollTopOf(PLACE, drawn, 100)).toBe(400);
  });

  test("takes the kept distance from the top when no kept card is left", () => {
    expect(scrollTopOf(PLACE, [{ job: "/jobs/3", top: 0 }], 100)).toBe(900);
  });
});

describe("readPlace", () => {
  test("reads back what was written for the same address alone", () => {
    stubStorage();
    writePlace(ADDRESS, PLACE);

    expect(readPlace(ADDRESS)).toEqual(PLACE);
    expect(readPlace("/?view=new&page=2")).toBeUndefined();
  });

  test("gives no place when the storage is empty", () => {
    stubStorage();

    expect(readPlace(ADDRESS)).toBeUndefined();
  });

  test("gives no place when the storage throws on read", () => {
    stubStorage({ getItem: refuse });

    expect(readPlace(ADDRESS)).toBeUndefined();
  });

  test.each([
    ["text that is not JSON", "here"],
    ["a number", "4"],
    ["null", "null"],
    ["a list", "[]"],
    ["no cards", `{"scrollTop":4}`],
    ["a distance that is text", `{"scrollTop":"4","cards":[]}`],
    ["a card with no top", `{"scrollTop":4,"cards":[{"job":"/jobs/1"}]}`],
    ["a card that is null", `{"scrollTop":4,"cards":[null]}`],
  ])("gives no place when the storage holds %s", (_name, text) => {
    stubStorage({ getItem: () => text });

    expect(readPlace(ADDRESS)).toBeUndefined();
  });
});

describe("writePlace", () => {
  test("raises no error when the storage throws on write", () => {
    stubStorage({ setItem: refuse });

    expect(() => {
      writePlace(ADDRESS, PLACE);
    }).not.toThrow();
  });
});
