import { describe, expect, test } from "vitest";
import { isPastDate, readHimalayasJobs } from "../read-himalayas-jobs.ts";
import {
  answeredJob,
  jobLink,
  NOW,
  secondsDaysAgo,
} from "./himalayas-answers.ts";

function read(overrides: Record<string, unknown> = {}) {
  const [job] = readHimalayasJobs([answeredJob("engineer", overrides)]);
  return job;
}

describe("readHimalayasJobs", () => {
  test("reads a job's fields, its link as given and its description as text", () => {
    expect(read()).toEqual({
      guid: jobLink("engineer"),
      url: `${jobLink("engineer")}?utm_source=api`,
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      employmentType: "Full Time",
      locationText: "Canada, Mexico",
      salary: {
        minimumCents: 16_500_000,
        maximumCents: 21_500_000,
        period: "year",
        currency: "USD",
      },
      description: "Who we are\nWe teach.",
      updatedAt: new Date("2026-12-09T12:00:00.000Z"),
      expiresAt: new Date("2027-01-09T12:00:00.000Z"),
    });
  });

  test.each([
    ["annual", 100_000, 120_000, "year", 10_000_000, 12_000_000],
    ["monthly", 10_000, 11_000, "year", 12_000_000, 13_200_000],
    ["fortnightly", 4000, 5000, "year", 10_400_000, 13_000_000],
    ["weekly", 2000, 3000, "year", 10_400_000, 15_600_000],
    ["hourly", 60, 80, "hour", 6000, 8000],
  ])(
    "reads %s pay",
    (salaryPeriod, minSalary, maxSalary, period, minimum, maximum) => {
      expect(read({ salaryPeriod, minSalary, maxSalary })?.salary).toEqual({
        minimumCents: minimum,
        maximumCents: maximum,
        period,
        currency: "USD",
      });
    },
  );

  test.each([
    ["least alone", { maxSalary: null }, 16_500_000],
    ["most alone", { minSalary: null }, 21_500_000],
  ])("takes the %s as both ends", (_which, overrides, cents) => {
    expect(read(overrides)?.salary).toMatchObject({
      minimumCents: cents,
      maximumCents: cents,
    });
  });

  test.each([
    ["no figure", { minSalary: null, maxSalary: null }],
    ["another period", { salaryPeriod: "daily" }],
    ["no period", { salaryPeriod: null }],
    ["no currency", { currency: null }],
  ])("reads no salary with %s", (_what, overrides) => {
    const job = read(overrides);

    expect(job).toBeDefined();
    expect(job?.salary).toBeUndefined();
  });

  test.each([[[]], [undefined]])(
    "says Worldwide when the job names no places (%j)",
    (locationRestrictions) => {
      expect(read({ locationRestrictions })?.locationText).toBe("Worldwide");
    },
  );

  test.each([
    ["no guid", { guid: null }],
    ["no title", { title: "  " }],
    ["no company", { companyName: undefined }],
    ["no link", { applicationLink: "" }],
    ["no description", { description: null }],
    ["a description with no text", { description: "<p> </p>" }],
  ])("passes over a job with %s and reads the others", (_what, overrides) => {
    const jobs = readHimalayasJobs([
      answeredJob("first", overrides),
      answeredJob("second"),
      "not a job",
    ]);

    expect(jobs.map((job) => job.guid)).toEqual([jobLink("second")]);
  });

  test("reads a job given twice once, by its guid", () => {
    const jobs = readHimalayasJobs([
      answeredJob("first"),
      answeredJob("second"),
      answeredJob("first"),
    ]);

    expect(jobs.map((job) => job.guid)).toEqual([
      jobLink("first"),
      jobLink("second"),
    ]);
  });
});

describe("isPastDate", () => {
  test.each([
    ["updated 8 days ago", { pubDate: secondsDaysAgo(8) }, true],
    ["updated 6 days ago", { pubDate: secondsDaysAgo(6) }, false],
    ["expired yesterday", { expiryDate: secondsDaysAgo(1) }, true],
    ["with no dates", { pubDate: null, expiryDate: undefined }, false],
  ])("says so of a job %s", (_what, overrides, isPast) => {
    const job = read(overrides);

    expect(job && isPastDate(job, NOW)).toBe(isPast);
  });
});
