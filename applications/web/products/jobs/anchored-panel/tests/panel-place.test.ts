import { describe, expect, test } from "vitest";
import { panelPlaceOf, roomBesideOf, roomOnSideOf } from "../panel-place.ts";

const SCREEN = { width: 390, height: 844 };
const PANEL = { width: 336, height: 120 };
const GAP = 8;

function tagAt(left: number, top: number) {
  return { left, top, width: 80, height: 22 };
}

describe("panelPlaceOf", () => {
  test("puts the card under the tag and centered on it", () => {
    const screen = { width: 1280, height: 800 };

    expect(panelPlaceOf(tagAt(600, 200), PANEL, screen)).toEqual({
      left: 600 + 40 - 168,
      top: 200 + 22 + GAP,
      side: "under",
    });
  });

  test("shifts it to stay inside the left edge", () => {
    expect(panelPlaceOf(tagAt(24, 200), PANEL, SCREEN)).toMatchObject({
      left: GAP,
      top: 230,
      side: "under",
    });
  });

  test("shifts it to stay inside the right edge", () => {
    expect(panelPlaceOf(tagAt(290, 200), PANEL, SCREEN)).toMatchObject({
      left: 390 - GAP - 336,
      top: 230,
      side: "under",
    });
  });

  test("puts it above the tag when there is no room below", () => {
    expect(panelPlaceOf(tagAt(100, 760), PANEL, SCREEN)).toMatchObject({
      top: 760 - GAP - 120,
      side: "above",
    });
  });

  test("keeps it under while it stays 8px inside the bottom", () => {
    const lowest = 844 - GAP - 120 - GAP - 22;

    expect(panelPlaceOf(tagAt(100, lowest), PANEL, SCREEN).side).toBe("under");
    expect(panelPlaceOf(tagAt(100, lowest + 1), PANEL, SCREEN).side).toBe(
      "above",
    );
  });

  test("puts it under the tag when there is room on neither side", () => {
    const tall = { width: 336, height: 900 };

    expect(panelPlaceOf(tagAt(100, 600), tall, SCREEN)).toMatchObject({
      top: 600 + 22 + GAP,
      side: "under",
    });
  });

  test.each([0, 100, 400, 700, 822])(
    "never covers a tag at %ipx from the top",
    (top) => {
      for (const height of [40, 400, 900]) {
        const tag = tagAt(100, top);
        const place = panelPlaceOf(tag, { width: 336, height }, SCREEN);
        const isClear =
          place.top >= tag.top + tag.height + GAP ||
          place.top + height <= tag.top - GAP;

        expect(isClear).toBe(true);
      }
    },
  );
});

describe("roomOnSideOf", () => {
  test("is the room under the tag, or above it, inside the window", () => {
    const tag = tagAt(100, 700);

    expect(roomOnSideOf(tag, SCREEN, "under")).toBe(844 - 700 - 22 - 2 * GAP);
    expect(roomOnSideOf(tag, SCREEN, "above")).toBe(700 - 2 * GAP);
  });
});

describe("roomBesideOf", () => {
  test.each([
    [100, 844 - 100 - 22 - 2 * GAP],
    [700, 700 - 2 * GAP],
  ])("is the larger side of a tag %ipx from the top", (top, room) => {
    expect(roomBesideOf(tagAt(100, top), SCREEN)).toBe(room);
  });

  test("is what a card can be tall and still stay inside the window", () => {
    for (let top = 0.4; top <= SCREEN.height - 22; top += 1.3) {
      const tag = tagAt(100, top);
      const height = roomBesideOf(tag, SCREEN);
      const place = panelPlaceOf(tag, { width: 336, height }, SCREEN);

      expect(place.top).toBeGreaterThanOrEqual(GAP);
      expect(place.top + height).toBeLessThanOrEqual(SCREEN.height - GAP);
    }
  });
});
