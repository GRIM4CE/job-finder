import { describe, expect, test } from "vitest";
import { isTextDrag } from "../text-drag";

const PRESSED_AT = { x: 100, y: 50 };
const SELECTED = "Senior Engineer";

function clickAfterMoving(
  pixels: number,
  overrides: { readonly detail?: number; readonly selectedText?: string } = {},
) {
  return {
    detail: 1,
    selectedText: SELECTED,
    pressedAt: PRESSED_AT,
    releasedAt: { x: PRESSED_AT.x + pixels, y: PRESSED_AT.y },
    ...overrides,
  };
}

describe("isTextDrag", () => {
  test("is true for a mouse click that moved 4 pixels with text selected", () => {
    expect(isTextDrag(clickAfterMoving(4))).toBe(true);
  });

  test("measures the distance on both axes", () => {
    expect(
      isTextDrag({
        ...clickAfterMoving(0),
        releasedAt: { x: PRESSED_AT.x + 3, y: PRESSED_AT.y + 3 },
      }),
    ).toBe(true);
  });

  test("is false for a click that moved 3 pixels", () => {
    expect(isTextDrag(clickAfterMoving(3))).toBe(false);
  });

  test("is false for a click that did not move", () => {
    expect(isTextDrag(clickAfterMoving(0))).toBe(false);
  });

  test("is false for a click with nothing selected", () => {
    expect(isTextDrag(clickAfterMoving(4, { selectedText: "" }))).toBe(false);
  });

  test("is false for a click from the keyboard", () => {
    expect(isTextDrag(clickAfterMoving(4, { detail: 0 }))).toBe(false);
  });

  test("is false for a click whose press was not seen", () => {
    expect(isTextDrag({ ...clickAfterMoving(4), pressedAt: undefined })).toBe(
      false,
    );
  });
});
