import { describe, expect, test } from "vitest";
import {
  qualityPartsOf,
  readQualityPart,
  skillNameAddress,
} from "../quality-parts";

function countsOf(
  skillNameCount: number,
  reviewEntryCount: number,
  foundShare: string | undefined,
) {
  const counts = { skillNameCount, reviewEntryCount, foundShare };
  return qualityPartsOf("skill-names", counts).map(({ name, count }) => [
    name,
    count,
  ]);
}

describe("readQualityPart", () => {
  test.each([
    ["skill-names", "skill-names"],
    ["resume-reviews", "resume-reviews"],
    ["reading", "reading"],
    [undefined, "skill-names"],
    ["spending", "skill-names"],
    [["reading", "reading"], "skill-names"],
  ])("reads %j as %s", (value, part) => {
    expect(readQualityPart(value)).toBe(part);
  });
});

describe("qualityPartsOf", () => {
  test("stands the number of names and the share found beside the parts", () => {
    expect(countsOf(4, 3, "96%")).toEqual([
      ["Skill names", "4"],
      ["Resume reviews", "3"],
      ["Reading", "96%"],
    ]);
  });

  test("shows 0 names, and nothing beside Reading with too few saved jobs", () => {
    expect(countsOf(0, 0, undefined)).toEqual([
      ["Skill names", "0"],
      ["Resume reviews", "0"],
      ["Reading", undefined],
    ]);
  });

  test("gives each part its address and marks the picked one", () => {
    const parts = qualityPartsOf("reading", {
      skillNameCount: 1,
      reviewEntryCount: 0,
      foundShare: undefined,
    });

    expect(parts.map(({ href, isCurrent }) => [href, isCurrent])).toEqual([
      ["/analytics/app-quality?part=skill-names", false],
      ["/analytics/app-quality?part=resume-reviews", false],
      ["/analytics/app-quality?part=reading", true],
    ]);
  });

  test("puts a skill's name in its address, encoded", () => {
    expect(skillNameAddress("design & systems")).toBe(
      "/analytics/app-quality?part=skill-names&skill=design+%26+systems",
    );
  });
});
