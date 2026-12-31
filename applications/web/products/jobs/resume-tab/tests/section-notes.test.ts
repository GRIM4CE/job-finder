import type { JobGroup } from "@job-finder/database/deep-read-queries";
import type { ResumeOpening } from "@job-finder/database/resume-queries";
import { describe, expect, test } from "vitest";
import { openingLineOf, skillsLineOf } from "../section-notes";
import { askOf } from "./built-resume";

const GROUP = "senior_frontend" satisfies JobGroup;

function lineOf(
  frameworkLead: ResumeOpening["frameworkLead"],
  frameworks: ResumeOpening["frameworks"],
  jobGroup: JobGroup | null = GROUP,
) {
  return openingLineOf({ jobGroup, frameworkLead, frameworks });
}

const START = "The opening for senior frontend jobs";

describe("the line under the summary", () => {
  test.each([
    ["senior_frontend", "senior frontend jobs"],
    ["staff_frontend", "staff frontend jobs"],
    ["design_systems_and_platform", "design systems and platform jobs"],
    ["full_stack", "full-stack jobs"],
    ["product_and_growth", "product and growth jobs"],
  ] as const)("calls %s %s", (group, words) => {
    expect(lineOf("neither", [], group)).toBe(`The opening for ${words}.`);
  });

  test.each([
    ["react", ["React"], "with React because the posting leads with it"],
    ["react", ["React", "Vue"], "with React because the posting leads with it"],
    ["vue", ["Vue"], "with Vue because the posting leads with it"],
    ["vue", ["React", "Vue"], "with Vue because the posting leads with it"],
    [
      "both",
      ["React", "Vue"],
      "with Vue and React because the posting asks for both",
    ],
    [
      "both",
      ["Vue", "React"],
      "with Vue and React because the posting asks for both",
    ],
    ["both", ["Vue"], "with Vue because the posting asks for it"],
    ["both", ["React"], "with React because the posting asks for it"],
  ] as const)("for a lead of %s that names %o says %s", (lead, named, part) => {
    expect(lineOf(lead, named)).toBe(`${START}, ${part}.`);
  });

  test.each([
    ["react", ["Vue"]],
    ["react", []],
    ["vue", ["React"]],
    ["both", []],
    ["neither", ["React", "Vue"]],
    [null, ["React"]],
  ] as const)("for a lead of %s that names %o has no part", (lead, named) => {
    expect(lineOf(lead, named)).toBe(`${START}.`);
  });

  test("says when no group fitted, and ends there", () => {
    expect(lineOf("react", ["React"], null)).toBe(
      "The first opening in the bank, because none is for this kind of job.",
    );
  });

  test("is not there for a summary with no opening", () => {
    expect(openingLineOf(undefined)).toBeUndefined();
  });
});

describe("the line under the skills", () => {
  const only = (id: number, name: string) => askOf(id, "skills_only", { name });

  test("is for one name", () => {
    expect(skillsLineOf([only(1, "Node.js"), askOf(2, "none")])).toBe(
      "Node.js is only here. No bullet on the page proves it.",
    );
  });

  test("is for two, the heavier first", () => {
    const asks = [
      askOf(1, "skills_only", { name: "Node.js", label: "preferred" }),
      askOf(2, "skills_only", { name: "Charts", label: "required" }),
    ];

    expect(skillsLineOf(asks)).toBe(
      "Charts and Node.js are only here. No bullet on the page proves them.",
    );
  });

  test("is for three", () => {
    const asks = [only(1, "A"), only(2, "B"), only(3, "C")];

    expect(skillsLineOf(asks)).toBe(
      "A, B and C are only here. No bullet on the page proves them.",
    );
  });

  test.each([[[]], [[askOf(1, "proven"), askOf(2, "none")]]])(
    "is not there for %o",
    (asks) => {
      expect(skillsLineOf(asks)).toBeUndefined();
    },
  );
});
