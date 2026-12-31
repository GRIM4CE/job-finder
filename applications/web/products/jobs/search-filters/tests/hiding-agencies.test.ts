import { describe, expect, test } from "vitest";
import { HIDING_OFF, HIDING_ON, readHidingChoice } from "../hiding-agencies";

describe("readHidingChoice", () => {
  test("reads on as true and off as false", () => {
    expect(readHidingChoice(HIDING_ON)).toBe(true);
    expect(readHidingChoice(HIDING_OFF)).toBe(false);
  });

  test.each(["", "maybe", "ON", "true", "1", " on"])(
    "reads %j as no choice, so it changes nothing",
    (value) => {
      expect(readHidingChoice(value)).toBeUndefined();
    },
  );
});
