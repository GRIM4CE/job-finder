import { describe, expect, test } from "vitest";
import { companyLineOf, datesOf } from "../bank-entries.ts";
import { jobOf } from "./small-bank.ts";

const jobWith = (facts: Parameters<typeof jobOf>[2]) => jobOf("a", [], facts);

describe("a job's dates", () => {
  test.each([
    ["both months", "2018-01", "2022-02", "January 2018 – February 2022"],
    ["an open end", "2022-03", undefined, "March 2022 – Present"],
    ["a start and end in one month", "2018-05-02", "2018-05", "May 2018"],
    ["an end alone", undefined, "2014-06", "June 2014"],
    ["one year alone", "2015", "2015", "2015"],
    ["a year at each end", "2012", "2014", "2012 – 2014"],
    ["a year and a month", "2015", "2017-11", "2015 – November 2017"],
    ["none", undefined, undefined, null],
    ["blanks", "", " ", null],
  ])("of %s", (_case, startDate, endDate, expected) => {
    expect(datesOf(jobWith({ startDate, endDate }))).toBe(expected);
  });
});

describe("a job's company line", () => {
  test.each([
    ["with a location", "Springfield, IL – Remote"],
    ["with a blank one", "  "],
    ["with none", undefined],
  ])("%s", (_case, location) => {
    expect(companyLineOf(jobWith({ name: "Lumen Audio", location }))).toBe(
      location?.trim() ? `Lumen Audio, ${location}` : "Lumen Audio",
    );
  });
});
