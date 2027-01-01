import { describe, expect, test } from "vitest";
import { readAshbyJob } from "../read-ashby-job.ts";
import {
  ASHBY_ID,
  fixtureOf,
  hourOf,
  LISTED,
  yearOf,
} from "./board-answers.ts";

const BOARD = fixtureOf("ashby-board");
const [OTHER, JOB] = BOARD.jobs as [object, Record<string, unknown>];

function read(overrides: Record<string, unknown> = {}) {
  const board = { ...BOARD, jobs: [OTHER, { ...JOB, ...overrides }] };
  const job = readAshbyJob(board, ASHBY_ID, LISTED);
  if (job === "gone") {
    throw new Error("The job read as gone.");
  }
  return job;
}

function salary(overrides: Record<string, unknown> = {}) {
  return {
    compensationType: "Salary",
    minValue: 165_000,
    maxValue: 215_000,
    currencyCode: "USD",
    interval: "1 YEAR",
    ...overrides,
  };
}

describe("a job from Ashby", () => {
  test("is found by its id, with its places, salary, text and time", () => {
    expect(read()).toEqual({
      title: "Senior Frontend Engineer",
      company: "Maplelearning",
      locationText: "Austin, Texas; Chicago, Illinois (on-site)",
      salary: yearOf(165_000, 215_000),
      description: "Build the lesson editor.",
      postedAt: "2026-12-08T14:30:00.000Z",
    });
  });

  test.each([
    [
      "by the hour",
      [salary({ minValue: 70, maxValue: 90, interval: "1 HOUR" })],
      hourOf(70, 90),
    ],
    [
      "from the lowest to the highest of several ranges",
      [salary(), salary({ minValue: 150_000, maxValue: 230_000 })],
      yearOf(150_000, 230_000),
    ],
    [
      "none in two currencies",
      [salary(), salary({ currencyCode: "CAD" })],
      undefined,
    ],
    ["none by another interval", [salary({ interval: "1 MONTH" })], undefined],
    [
      "none with no salary among the parts",
      [salary({ compensationType: "Bonus" })],
      undefined,
    ],
  ])("has pay %s", (_what, summaryComponents, expected) => {
    const job = read({ compensation: { summaryComponents } });

    expect(job.salary).toEqual(expected);
  });

  test.each([
    ["Remote", "Austin, Texas (remote)"],
    ["Hybrid", "Austin, Texas (hybrid)"],
    ["OnSite", "Austin, Texas (on-site)"],
    ["Flexible", "Austin, Texas"],
    [null, "Austin, Texas"],
  ])("writes the way of working %s", (workplaceType, place) => {
    const job = read({ secondaryLocations: [], workplaceType });

    expect(job.locationText).toBe(place);
  });

  test("is gone when the board has no job with its id", () => {
    expect(readAshbyJob({ jobs: [OTHER] }, ASHBY_ID, LISTED)).toBe("gone");
  });

  test("is gone with no text", () => {
    const board = { jobs: [{ ...JOB, descriptionPlain: "" }] };

    expect(readAshbyJob(board, ASHBY_ID, LISTED)).toBe("gone");
  });

  test("rejects an answer with no list of jobs", () => {
    expect(() => readAshbyJob({}, ASHBY_ID, LISTED)).toThrow("no list of jobs");
  });
});
