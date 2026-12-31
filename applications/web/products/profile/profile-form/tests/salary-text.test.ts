import { describe, expect, test } from "vitest";
import {
  caretAfterFormatting,
  formatSalaryText,
  SALARY_PATTERN,
} from "../salary-text";

describe("formatSalaryText", () => {
  test("groups the digits in threes and adds the dollar sign", () => {
    expect(formatSalaryText("1")).toBe("$1");
    expect(formatSalaryText("150")).toBe("$150");
    expect(formatSalaryText("1500")).toBe("$1,500");
    expect(formatSalaryText("150000")).toBe("$150,000");
    expect(formatSalaryText("1000000")).toBe("$1,000,000");
  });

  test("keeps a dollar sign and sets commas that are in the wrong place", () => {
    expect(formatSalaryText("$150,000")).toBe("$150,000");
    expect(formatSalaryText("$1,5,0000")).toBe("$150,000");
    expect(formatSalaryText("12,34")).toBe("$1,234");
  });

  test("ignores spaces at the ends", () => {
    expect(formatSalaryText("  150000 ")).toBe("$150,000");
  });

  test("groups a long amount as text, so it is not rounded", () => {
    expect(formatSalaryText("12345678901234567890")).toBe(
      "$12,345,678,901,234,567,890",
    );
  });

  test("keeps zeros as typed, so an edit never changes the amount", () => {
    expect(formatSalaryText("007")).toBe("$007");
    expect(formatSalaryText("0")).toBe("$0");
    expect(formatSalaryText("$000")).toBe("$000");
    expect(formatSalaryText("00000")).toBe("$00,000");
    expect(formatSalaryText("$00,000")).toBe("$00,000");
    expect(formatSalaryText("0150000")).toBe("$0,150,000");
  });

  test("turns a lone dollar sign, commas or spaces into nothing", () => {
    expect(formatSalaryText("$")).toBe("");
    expect(formatSalaryText(",")).toBe("");
    expect(formatSalaryText("")).toBe("");
    expect(formatSalaryText("   ")).toBe("");
  });

  test("returns any other text as it was, so it is never turned into another number", () => {
    for (const text of [
      "1.5",
      "-5",
      "120k",
      "abc",
      "$1.50",
      "1 000",
      "$ 5",
      "1e3",
      "€5",
      "$$5",
    ]) {
      expect(formatSalaryText(text)).toBe(text);
    }
  });

  test("makes text that SALARY_PATTERN accepts", () => {
    const pattern = new RegExp(`^(?:${SALARY_PATTERN})$`);
    for (const text of ["150000", "1234567", "0", "12", "999999999"]) {
      expect(pattern.test(formatSalaryText(text))).toBe(true);
    }
  });
});

describe("caretAfterFormatting", () => {
  function caretAfter(typed: string, caret: number, isForwardDelete = false) {
    return caretAfterFormatting(
      { text: typed, caret },
      formatSalaryText(typed),
      isForwardDelete,
    );
  }

  test("stays after the digit that was just typed", () => {
    expect(caretAfter("1", 1)).toBe(2);
    expect(caretAfter("1500", 4)).toBe(6);
    expect(caretAfter("$1,0005", 7)).toBe(7);
  });

  test("stays beside its digit when a digit is typed in the middle", () => {
    expect(caretAfter("$1,2934", 5)).toBe(5);
    expect(caretAfter("$1,2345,000", 3)).toBe(2);
  });

  test("moves with the digits when a comma is added or taken away before it", () => {
    expect(caretAfter("$99,9990", 5)).toBe(4);
    expect(caretAfter("$100,00", 3)).toBe(3);
  });

  test("lands after the dollar sign when no digit is before it", () => {
    expect(caretAfter("$,500", 1)).toBe(1);
  });

  test("stays at the start of the digits when the first digit is deleted, so a 2 typed there makes $200,000", () => {
    // "$100,000" with the 1 deleted, then a 2 typed in its place.
    expect(formatSalaryText("$00,000")).toBe("$00,000");
    expect(caretAfter("$00,000", 1)).toBe(1);
    expect(formatSalaryText("$200,000")).toBe("$200,000");
    expect(caretAfter("$200,000", 2)).toBe(2);
  });

  test("stays before the comma after Backspace deletes it, so the next Backspace deletes a digit", () => {
    // "$150,000" with the caret after the comma, and the comma deleted.
    expect(caretAfter("$150000", 4)).toBe(4);
  });

  test("steps past the comma after Delete removes it", () => {
    expect(caretAfter("$150000", 4, true)).toBe(5);
    expect(caretAfter("$12345", 3, true)).toBe(4);
  });

  test("keeps the zeros and the caret at the start of the digits when Delete takes the first digit of $1,000, and again on the next Delete", () => {
    // "$1,000" with the 1 deleted, then the first 0 deleted.
    expect(formatSalaryText("$,000")).toBe("$000");
    expect(caretAfter("$,000", 1, true)).toBe(1);
    expect(formatSalaryText("$00")).toBe("$00");
    expect(caretAfter("$00", 1, true)).toBe(1);
  });

  test("leaves the caret where it is in text that is not formatted", () => {
    expect(caretAfter("1.5", 2)).toBe(2);
    expect(caretAfter("120k", 4)).toBe(4);
  });
});
