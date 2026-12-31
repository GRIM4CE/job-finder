import { describe, expect, test } from "vitest";
import { PHONE_PATTERN, readPhoneNumber } from "../read-phone-number";

// As the browser reads the field's `pattern`.
const BROWSER = new RegExp(`^(?:${PHONE_PATTERN})$`, "v");

const TAKEN = [
  "(555) 010-0142",
  "+1 555.010.0142",
  "5550100",
  "555010014200000",
  "+1 (555) 010-0142",
  "(555) 010-0142                ",
];

const REFUSED = [
  "555",
  "call me",
  "555010",
  "5550100142000000",
  "(555) 010-0142 ext. 2",
  "1+555 010 0142",
  "++1 555 010 0142",
  "555/010/0142",
  "555-010-0142,",
  "(555)   010   -   0142   ..  ()",
  "+ - . ()",
];

describe("readPhoneNumber", () => {
  test.each(TAKEN)("takes %j, trimmed and otherwise as typed", (text) => {
    expect(readPhoneNumber(text)).toEqual({
      isRefused: false,
      phone: text.trim(),
    });
    expect(BROWSER.test(text)).toBe(true);
  });

  test.each(REFUSED)("refuses %j", (text) => {
    expect(readPhoneNumber(text)).toEqual({ isRefused: true });
    expect(BROWSER.test(text)).toBe(false);
  });

  test("counts the 30 characters without the spaces around the number", () => {
    const longest = "+1 (555) 010 - 0142 ........ 2";
    expect(longest).toHaveLength(30);

    expect(readPhoneNumber(`  ${longest}  `)).toEqual({
      isRefused: false,
      phone: longest,
    });
    expect(BROWSER.test(`  ${longest}  `)).toBe(true);
    expect(readPhoneNumber(`${longest}.`)).toEqual({ isRefused: true });
    expect(BROWSER.test(`${longest}.`)).toBe(false);
  });

  test.each(["", "   "])("reads %j as no number", (text) => {
    expect(readPhoneNumber(text)).toEqual({
      isRefused: false,
      phone: undefined,
    });
    expect(BROWSER.test(text)).toBe(true);
  });
});
