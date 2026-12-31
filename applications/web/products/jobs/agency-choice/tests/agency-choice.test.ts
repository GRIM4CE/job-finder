import { describe, expect, test } from "vitest";
import { AGENCY_NO, AGENCY_YES, readAgencyChoice } from "../agency-choice";

describe("readAgencyChoice", () => {
  test("reads yes as true and no as false", () => {
    expect(readAgencyChoice(AGENCY_YES)).toBe(true);
    expect(readAgencyChoice(AGENCY_NO)).toBe(false);
  });

  test.each(["", "maybe", "Yes", "NO", "true", "1", " yes"])(
    "reads %j as no choice, so it changes nothing",
    (value) => {
      expect(readAgencyChoice(value)).toBeUndefined();
    },
  );
});
