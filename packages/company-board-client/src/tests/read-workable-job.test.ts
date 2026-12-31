import { describe, expect, test } from "vitest";
import { readWorkableJob } from "../read-workable-job.ts";
import { fixtureOf, hourOf, LISTED, yearOf } from "./board-answers.ts";

const ANSWER = fixtureOf("workable-job");

function read(overrides: Record<string, unknown> = {}) {
  const job = readWorkableJob({ ...ANSWER, ...overrides }, LISTED);
  if (job === "gone") {
    throw new Error("The job read as gone.");
  }
  return job;
}

describe("a job from Workable", () => {
  test("takes its shown places, pay, three texts and time", () => {
    expect(read()).toEqual({
      title: "Senior Frontend Engineer",
      company: "Maplelearning",
      locationText: "Austin, Texas, United States; Canada (on-site)",
      salary: yearOf(165_000, 215_000),
      description:
        "Maple Learning makes lessons.\n\n- React and TypeScript.\n\nA budget for books.",
      postedAt: "2026-12-08T00:00:00.000Z",
    });
  });

  test.each([
    [
      "by the hour",
      { salary_from: 70, salary_to: 90, salary_frequency: "hour" },
      hourOf(70, 90),
    ],
    [
      "both ends from one figure",
      { salary_to: null },
      yearOf(165_000, 165_000),
    ],
    ["none by another interval", { salary_frequency: "month" }, undefined],
    ["none with no figure", { salary_from: 0, salary_to: 0 }, undefined],
    ["none with no currency", { salary_currency_iso_code: "" }, undefined],
  ])("has pay %s", (_what, overrides, salary) => {
    expect(read(overrides).salary).toEqual(salary);
  });

  test.each([
    ["remote", "Remote (remote)"],
    ["hybrid", "Remote (hybrid)"],
    ["on_site", "Remote (on-site)"],
    ["unknown", "Remote"],
  ])(
    "writes the way of working %s after the collection's place",
    (workplace, place) => {
      expect(read({ locations: [], workplace }).locationText).toBe(place);
    },
  );

  test("is gone with no text", () => {
    const answer = {
      ...ANSWER,
      description: "",
      requirements: null,
      benefits: "<p></p>",
    };

    expect(readWorkableJob(answer, LISTED)).toBe("gone");
  });
});
