import { describe, expect, test } from "vitest";
import { openingFactsOf } from "../summary-lines.ts";
import { readOf } from "./small-bank.ts";
import { inputOf, type Line, openingOf } from "./summary-inputs.ts";

describe("what is kept of the opening", () => {
  const factsOf = (
    facts: Partial<Line>,
    read: Parameters<typeof readOf>[1],
    skills: readonly string[] = [],
  ) =>
    openingFactsOf(
      inputOf({
        lines: [openingOf("one", { groups: ["full stack"], ...facts })],
        read: readOf([], read),
        skills,
      }),
    );

  test("is the job group, the lead and the frameworks its words name", () => {
    const facts = factsOf(
      { text: "A {title} who builds in {frameworks}." },
      { job_group: "full_stack", framework_lead: "both" },
    );

    expect(facts).toEqual({
      jobGroup: "full_stack",
      frameworkLead: "both",
      frameworks: ["React", "Vue"],
    });
  });

  test.each([
    ["a filled slot", "Builds in {framework}.", ["Vue"]],
    ["the bank's own words", "Builds in React.", ["React"]],
    ["neither", "Builds screens.", []],
  ])("names the frameworks of %s", (_case, text, frameworks) => {
    const facts = factsOf({ text }, { framework_lead: "vue" });

    expect(facts?.frameworks).toEqual(frameworks);
  });

  test("names a framework as the bank spells it", () => {
    const facts = factsOf(
      { text: "Builds in {framework}." },
      { framework_lead: "react" },
      ["ReactJS"],
    );

    expect(facts?.frameworks).toEqual(["React"]);
  });

  test("has no job group when no opening is for the job's, and needs one", () => {
    expect(factsOf({}, { job_group: "staff_frontend" })?.jobGroup).toBeNull();
    expect(openingFactsOf(inputOf({ lines: [] }))).toBeUndefined();
  });
});
