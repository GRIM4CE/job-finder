import type { BuiltResume } from "@job-finder/database/resume-queries";
import { type TechnologyRules } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { namedSkillsOf } from "../named-skills";
import { askOf } from "./built-resume";

const NO_RULES: TechnologyRules = { pairs: [], swaps: [] };

type Given = {
  readonly asks?: BuiltResume["asks"];
  readonly bankNames?: readonly string[];
  readonly rules?: TechnologyRules;
};

// The marked words of a line, each with its tone.
function marksOf(
  line: string,
  { asks = [], bankNames = [], rules = NO_RULES }: Given,
) {
  const pieces = namedSkillsOf(line, { asks, bankNames, rules });
  expect(pieces.map(({ text }) => text).join("")).toBe(line);
  return pieces.flatMap(({ text, tone }) =>
    tone === undefined ? [] : [[text, tone]],
  );
}

const technology = (name: string, id = 1) => askOf(id, "proven", { name });
const duty = (name: string, id = 2) =>
  askOf(id, "proven", { name, kind: "duty" });
const people = (name: string, id = 3) =>
  askOf(id, "proven", { name, kind: "people" });

describe("the tone of a skill's name", () => {
  test("is by what the name is: a technology, a skill or neither", () => {
    const marks = marksOf("Led React work, mentoring and testing in Jest.", {
      asks: [technology("React"), duty("testing"), people("mentoring")],
      bankNames: ["Jest", "Vue"],
    });

    expect(marks).toEqual([
      ["React", "technology"],
      ["mentoring", "skill"],
      ["testing", "skill"],
      ["Jest", "plain-skill"],
    ]);
  });

  test("is a technology's for a tag that is the same as one asked for", () => {
    const given = { asks: [technology("Node.js")], bankNames: ["NodeJS"] };

    expect(marksOf("Ran NodeJS services.", given)).toEqual([
      ["NodeJS", "technology"],
    ]);
  });

  test("leaves out an ask that is only mentioned", () => {
    const asks = [askOf(1, "none", { name: "GraphQL", label: "mentioned" })];

    expect(marksOf("Added GraphQL.", { asks })).toEqual([]);
    expect(marksOf("Added GraphQL.", { asks, bankNames: ["GraphQL"] })).toEqual(
      [["GraphQL", "plain-skill"]],
    );
  });

  test("of a tag that names a duty in another case is a skill's", () => {
    const given = { asks: [duty("seo")], bankNames: ["SEO"] };

    expect(marksOf("Fixed SEO.", given)).toEqual([["SEO", "skill"]]);
  });
});

describe("the words found with a swap of React and ReactJS", () => {
  const rules: TechnologyRules = {
    pairs: [],
    swaps: [{ term: "React", equalTerm: "ReactJS" }],
  };
  const asks = [technology("React")];

  test.each([
    ["a line that says ReactJS", "Built ReactJS screens.", []],
    ["a bank name beside it", "Built ReactJS screens.", ["React"]],
  ])("mark ReactJS as the technology asked for: %s", (_case, line, names) => {
    expect(marksOf(line, { asks, bankNames: names, rules })).toEqual([
      ["ReactJS", "technology"],
    ]);
  });

  test("mark every spelling of a bank name that is not asked for", () => {
    expect(
      marksOf("React and ReactJS.", { bankNames: ["ReactJS"], rules }),
    ).toEqual([
      ["React", "plain-skill"],
      ["ReactJS", "plain-skill"],
    ]);
  });

  test("leave ReactJS unmarked with no swap", () => {
    expect(marksOf("Built ReactJS screens.", { asks })).toEqual([]);
  });
});

describe("the words found", () => {
  test("are whole words", () => {
    const given = { asks: [technology("Java")] };

    expect(marksOf("Wrote JavaScript and Java8.", given)).toEqual([]);
    expect(marksOf("Wrote Java, too.", given)).toEqual([
      ["Java", "technology"],
    ]);
  });

  test("are found for a short name in its own case only", () => {
    const given = { asks: [technology("Go")] };

    expect(marksOf("Go and go.", given)).toEqual([["Go", "technology"]]);
  });

  test("are the longer of two that overlap", () => {
    const given = {
      asks: [duty("design systems"), technology("React Native", 4)],
      bankNames: ["design", "React", "systems thinking"],
    };

    expect(marksOf("React Native design systems thinking.", given)).toEqual([
      ["React Native", "technology"],
      ["design", "plain-skill"],
      ["systems thinking", "plain-skill"],
    ]);
  });

  test("are each place a name stands, as the line writes them", () => {
    const line = "React  and design\n systems, then React’s “design systems”.";
    const given = { asks: [technology("React"), duty("design systems")] };

    expect(marksOf(line, given)).toEqual([
      ["React", "technology"],
      ["design\n systems", "skill"],
      ["React", "technology"],
      ["design systems", "skill"],
    ]);
  });

  test("are none for an empty name", () => {
    expect(marksOf("A line.", { bankNames: [""] })).toEqual([]);
  });
});
