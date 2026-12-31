import type { ListingDetails } from "@job-finder/job-posting-client/listing-details";
import { describe, expect, test } from "vitest";
import { checkClosed } from "../closed-rule.ts";

function detailsWith(isOpen: boolean | undefined): ListingDetails {
  return {
    isOpen,
    locationText: undefined,
    salary: undefined,
    description: undefined,
    industry: undefined,
    postedAt: undefined,
  };
}

describe("checkClosed", () => {
  test("filters a listing that is closed", () => {
    expect(checkClosed(detailsWith(false))).toEqual({
      outcome: "filtered",
      reason: "The listing is closed or its page is gone.",
    });
  });

  test("passes a listing that is open", () => {
    expect(checkClosed(detailsWith(true))).toEqual({
      outcome: "pass",
      reason: "The listing does not say it is closed.",
    });
  });

  test("passes a listing that does not say", () => {
    expect(checkClosed(detailsWith(undefined))).toEqual({
      outcome: "pass",
      reason: "The listing does not say it is closed.",
    });
  });
});
