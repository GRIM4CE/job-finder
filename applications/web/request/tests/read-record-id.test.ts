import { describe, expect, test } from "vitest";
import { readRecordId } from "../read-record-id";

describe("readRecordId", () => {
  test.each([
    ["1", 1],
    ["42", 42],
    ["9007199254740991", Number.MAX_SAFE_INTEGER],
  ])("reads %j as %i", (value, expected) => {
    expect(readRecordId(value)).toBe(expected);
  });

  test.each([
    ["an empty string", ""],
    ["zero", "0"],
    ["a leading zero", "01"],
    ["a plus sign", "+1"],
    ["a minus sign", "-1"],
    ["spaces around digits", " 1 "],
    ["a space inside", "1 2"],
    ["an exponent", "1e0"],
    ["a decimal", "1.0"],
    ["hexadecimal", "0x10"],
    ["words", "one"],
    ["a number beyond the safe integer range", "9007199254740992"],
    ["a very long run of digits", "1".repeat(400)],
  ])("rejects %s", (_name, value) => {
    expect(readRecordId(value)).toBeUndefined();
  });

  test.each([
    ["a missing field", null],
    ["no value", undefined],
    ["a number", 1],
    ["a list", ["1"]],
    ["a file", new File(["1"], "1.txt")],
  ])("rejects %s", (_name, value) => {
    expect(readRecordId(value)).toBeUndefined();
  });
});
