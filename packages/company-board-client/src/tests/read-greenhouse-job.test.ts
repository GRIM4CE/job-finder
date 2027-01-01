import { describe, expect, test } from "vitest";
import { readGreenhouseJob } from "../read-greenhouse-job.ts";
import { fixtureOf, hourOf, LISTED, yearOf } from "./board-answers.ts";

const ANSWER = fixtureOf("greenhouse-job");

function read(overrides: Record<string, unknown> = {}) {
  const job = readGreenhouseJob({ ...ANSWER, ...overrides }, LISTED);
  if (job === "gone") {
    throw new Error("The job read as gone.");
  }
  return job;
}

function range(minimum: unknown, maximum: unknown, currency = "USD") {
  return { min_cents: minimum, max_cents: maximum, currency_type: currency };
}

describe("a job from Greenhouse", () => {
  test("takes the board's title, company, place, pay, text and time", () => {
    expect(read()).toEqual({
      title: "Senior Frontend Engineer",
      company: "Maple Learning",
      locationText: "Remote, United States",
      salary: yearOf(165_000, 215_000),
      description:
        "Maple Learning makes lessons & quizzes.\n- Build the lesson editor.\n- Look after the shared parts.",
      postedAt: "2026-12-08T14:30:00.000Z",
    });
  });

  test.each([
    ["an hour under $10,000", [range(6000, 9000)], hourOf(60, 90)],
    [
      "a year from $10,000 on",
      [range(900_000, 1_000_000)],
      yearOf(9000, 10_000),
    ],
    [
      "from the lowest to the highest of several ranges",
      [range(15_000_000, 17_000_000), range(16_000_000, 19_000_000)],
      yearOf(150_000, 190_000),
    ],
    [
      "both ends from one figure",
      [range(15_000_000, null)],
      yearOf(150_000, 150_000),
    ],
    [
      "none in two currencies",
      [range(15_000_000, 17_000_000), range(10_000_000, 12_000_000, "CAD")],
      undefined,
    ],
    ["none with no figure", [range(null, null)], undefined],
    ["none with no range", [], undefined],
    ["none with no list", undefined, undefined],
  ])("has pay %s", (_what, ranges, salary) => {
    expect(read({ pay_input_ranges: ranges }).salary).toEqual(salary);
  });

  test("keeps the collection's title and place, and its name with a capital", () => {
    const job = read({
      title: null,
      company_name: undefined,
      location: null,
      first_published: undefined,
    });

    expect(job).toMatchObject({
      title: "Frontend Engineer",
      company: "Maplelearning",
      locationText: "Remote",
      postedAt: undefined,
    });
  });

  test("leaves a name the collection capitalizes as it is", () => {
    const job = readGreenhouseJob(
      { ...ANSWER, company_name: "" },
      { ...LISTED, company: "eLearning Co" },
    );

    expect(job).toMatchObject({ company: "eLearning Co" });
  });

  test.each([undefined, "", "&lt;p&gt; &lt;/p&gt;"])(
    "is gone with %j for its text",
    (content) => {
      expect(readGreenhouseJob({ ...ANSWER, content }, LISTED)).toBe("gone");
    },
  );
});
