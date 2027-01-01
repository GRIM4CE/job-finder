import { describe, expect, test } from "vitest";
import { readLeverJob } from "../read-lever-job.ts";
import { fixtureOf, hourOf, LISTED, yearOf } from "./board-answers.ts";

const ANSWER = fixtureOf("lever-job");

function read(overrides: Record<string, unknown> = {}, listed = LISTED) {
  const job = readLeverJob({ ...ANSWER, ...overrides }, listed);
  if (job === "gone") {
    throw new Error("The job read as gone.");
  }
  return job;
}

function pay(overrides: Record<string, unknown>) {
  return { ...(ANSWER.salaryRange as object), ...overrides };
}

describe("a job from Lever", () => {
  test("takes the board's title, places, pay, text and time, and the collection's name", () => {
    expect(read()).toEqual({
      title: "Senior Frontend Engineer",
      company: "Maplelearning",
      locationText: "Austin, Texas; Chicago, Illinois (hybrid)",
      salary: yearOf(165_000, 215_000),
      description: [
        "Maple Learning makes lessons that teachers can change.",
        "What you would do\n- Build the lesson editor.\n- Look after the shared parts.",
        "What we offer\n- A budget for books.",
        "We meet twice a week.",
      ].join("\n\n"),
      postedAt: "2026-12-08T09:30:00.000Z",
    });
  });

  test.each([
    [
      "by the hour",
      pay({ min: 70.5, max: 90, interval: "per-hour-wage" }),
      hourOf(70.5, 90),
    ],
    ["both ends from one figure", pay({ min: null }), yearOf(215_000, 215_000)],
    [
      "none by another interval",
      pay({ interval: "per-month-salary" }),
      undefined,
    ],
    ["none with no figure", pay({ min: 0, max: null }), undefined],
    ["none with no currency", pay({ currency: null }), undefined],
    ["none with no range", undefined, undefined],
  ])("has pay %s", (_what, salaryRange, salary) => {
    expect(read({ salaryRange }).salary).toEqual(salary);
  });

  test.each([
    ["remote", "Austin, Texas (remote)"],
    ["hybrid", "Austin, Texas (hybrid)"],
    ["on-site", "Austin, Texas (on-site)"],
    ["onsite", "Austin, Texas (on-site)"],
    ["unspecified", "Austin, Texas"],
    [undefined, "Austin, Texas"],
  ])("writes the way of working %s after the place", (workplaceType, place) => {
    const job = read({
      categories: { location: "Austin, Texas" },
      workplaceType,
    });

    expect(job.locationText).toBe(place);
  });

  test.each([
    ["after the collection's place", "Lisbon", "remote", "Lisbon (remote)"],
    ["alone with a capital", undefined, "remote", "Remote"],
    ["alone as On-site", undefined, "onsite", "On-site"],
    ["not at all, with no place", undefined, "unspecified", undefined],
  ])(
    "gives the way of working %s when the board has no place",
    (_what, locationText, workplaceType, place) => {
      const job = read(
        { categories: {}, workplaceType },
        { ...LISTED, locationText },
      );

      expect(job.locationText).toBe(place);
    },
  );

  test("is gone with no text", () => {
    const answer = {
      ...ANSWER,
      descriptionPlain: "",
      lists: [],
      additionalPlain: " ",
    };

    expect(readLeverJob(answer, LISTED)).toBe("gone");
  });
});
