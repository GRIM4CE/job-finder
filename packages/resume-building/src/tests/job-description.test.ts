import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { describe, expect, test } from "vitest";
import { resumeContentOf } from "../resume-content.ts";
import { descriptionOf } from "../summary-lines.ts";
import { askOf, bulletOf, readOf } from "./small-bank.ts";
import { type Given, inputOf, type Line, lineOf } from "./summary-inputs.ts";

const companyOf = (id: string, facts: Partial<Line> = {}) =>
  lineOf("company", id, { workId: "a", ...facts });

const roleOf = (id: string, facts: Partial<Line> = {}) =>
  lineOf("role", id, { workId: "a", ...facts });

const description = (given: Given) => descriptionOf(inputOf(given), "a");

describe("a job's description", () => {
  test("is the company sentence, then the role sentence", () => {
    const lines = [roleOf("role"), companyOf("company")];

    expect(description({ lines })).toBe("The company line. The role line.");
  });

  test("takes the first company line in the file", () => {
    const lines = [companyOf("first"), companyOf("second")];

    expect(description({ lines })).toBe("The first line.");
  });

  test("takes the role sentence of the group that fits the job best", () => {
    const lines = [
      roleOf("backend", { groups: ["backend"] }),
      roleOf("any", { groups: ["frontend"] }),
      roleOf("senior", { groups: ["Senior-Frontend"] }),
    ];

    expect(description({ lines })).toBe("The senior line.");
  });

  test("takes the first role line in the file when no group fits", () => {
    const lines = [
      roleOf("backend", { groups: ["backend"] }),
      roleOf("mobile", { groups: ["mobile"] }),
    ];

    expect(description({ lines })).toBe("The backend line.");
  });

  test.each([
    ["company", companyOf("company")],
    ["role", roleOf("role")],
  ])("is the %s sentence when there is no other", (id, line) => {
    expect(description({ lines: [line] })).toBe(`The ${id} line.`);
  });

  test("is none when no company or role line is the job's", () => {
    const lines = [
      companyOf("elsewhere", { workId: "b" }),
      roleOf("unnamed", { workId: undefined }),
      lineOf("result", "result", { workId: "a" }),
      lineOf("opening", "opening", { workId: "a" }),
    ];

    expect(description({ lines })).toBeUndefined();
  });

  test("leaves out a line that requires what the posting does not ask for", () => {
    const lines = [
      companyOf("vue", { requires: ["Vue"] }),
      roleOf("react", { requires: ["React"] }),
    ];
    const read = readOf([askOf(1, "React", "required")]);

    expect(description({ lines, read })).toBe("The react line.");
  });

  test("settles a bracket and a slot as the summary's lines do", () => {
    const lines = [
      companyOf("company", { text: "Ships screens [in Vue]." }),
      roleOf("role", { text: "Leads {framework} work as {title}." }),
    ];
    const read = readOf([askOf(1, "React", "required")]);

    expect(description({ lines, read, skills: ["React"] })).toBe(
      "Ships screens. Leads React work as Senior Frontend Engineer.",
    );
  });

  test("is in the posting's spelling of a swapped term", () => {
    const quotes = JSON.stringify(["Deep ReactJS experience"]);
    const input = inputOf({
      lines: [companyOf("company", { text: "Ships React screens." })],
      read: readOf([{ ...askOf(1, "React", "required"), quotes }]),
      skills: ["React"],
    });
    const swap = {
      id: 1,
      term: "React",
      equal_term: "ReactJS",
      created_at: "2026-12-24T12:00:00.000Z",
    };
    const rules = technologyRulesOf([], [swap]);

    expect(descriptionOf({ ...input, rules }, "a")).toBe(
      "Ships ReactJS screens.",
    );
  });

  test("stands on the job's entry, and on no project's", () => {
    const { bank, read, rules } = inputOf({
      lines: [companyOf("company")],
      bullets: [bulletOf("b", "Built apps.")],
    });
    const picked = [
      ["b", "a"],
      ["p", "Trail Map"],
    ].map(([bulletKey, entryKey], index) => ({
      bulletKey,
      entryKey,
      bankBulletId: index + 1,
      placement: "page" as const,
      position: 1,
      tweaks: [],
      askId: null,
      match: null,
      reason: null,
    }));
    const project = {
      name: "Trail Map",
      bullets: [bulletOf("p", "Drew maps.")],
    };

    const content = resumeContentOf({
      bank: { ...bank, projects: [project] },
      picked,
      matches: new Map(),
      read,
      rules,
    });

    expect(content.jobs.map((job) => job.description)).toEqual([
      "The company line.",
    ]);
    expect(content.projects).toHaveLength(1);
    expect(content.projects[0].description).toBeUndefined();
  });
});
