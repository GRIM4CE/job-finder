import {
  type FrameworkLead,
  JOB_GROUPS,
  type JobGroup,
} from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { descriptionOf } from "../summary-lines.ts";
import { askOf, bulletOf, readOf } from "./small-bank.ts";
import {
  type Given,
  inputOf,
  type Line,
  lineOf,
  TITLE,
} from "./summary-inputs.ts";

const roleOf = (id: string, facts: Partial<Line> = {}) =>
  lineOf("role", id, { workId: "a", ...facts });

// The description of the job, which here is its role sentence. Empty with none.
function description(given: Given): string {
  return descriptionOf(inputOf(given), "a") ?? "";
}

// The ids of the lines in the description, in order.
function idsOf(words: string): string[] {
  return [...words.matchAll(/The (\S+) line\./g)].map(([, id]) => id);
}

describe("the role sentence", () => {
  const lines = [
    roleOf("none", { groups: ["backend"] }),
    roleOf("any", { groups: ["frontend"] }),
    roleOf("senior", { groups: ["Senior-Frontend"] }),
    roleOf("staff", { groups: ["staff_frontend"] }),
    roleOf("design", { groups: ["design-systems"] }),
    roleOf("full", { groups: ["full stack"] }),
    roleOf("product", { groups: ["mobile", "product and growth"] }),
  ];
  const openingFor = (jobGroup: JobGroup, among: readonly Line[] = lines) =>
    idsOf(
      description({ lines: among, read: readOf([], { job_group: jobGroup }) }),
    );

  test.each(
    JOB_GROUPS.map((group, index) => [
      group,
      ["senior", "staff", "design", "full", "product"][index],
    ]),
  )("for %s is the %s line", (group, expected) => {
    expect(openingFor(group)).toEqual([expected]);
  });

  test("is the first in the file when no group fits", () => {
    const unfit = [lines[0], roleOf("other", { groups: ["mobile"] })];

    expect(openingFor("full_stack", unfit)).toEqual(["none"]);
  });

  test("of two that fit as long is the first in the file", () => {
    const tied = [
      roleOf("unfit"),
      roleOf("first", { groups: ["front-end"] }),
      roleOf("second", { groups: ["frontend"] }),
    ];

    expect(openingFor("senior_frontend", tied)).toEqual(["first"]);
  });
});

describe("which lines may be used", () => {
  const asks = [
    askOf(1, "React", "required"),
    askOf(2, "mentoring", "preferred", "people"),
    askOf(3, "GraphQL", "mentioned"),
  ];

  test.each([
    ["asked for", ["React", "Mentoring"], true],
    ["not asked for", ["React", "Vue"], false],
    ["only mentioned", ["GraphQL"], false],
  ])("a line whose requires are %s", (_case, requires, isUsed) => {
    const words = description({
      lines: [roleOf("role", { requires })],
      read: readOf(asks),
    });

    expect(idsOf(words)).toEqual(isUsed ? ["role"] : []);
  });

  test.each([
    ["the id", roleOf("role-ai-search")],
    ["a group", roleOf("role", { groups: ["AI tools"] })],
  ])("a line with ai in %s is only for a posting about AI", (_case, line) => {
    const usedFor = (isAiFocused: 0 | 1) =>
      description({
        lines: [line],
        read: readOf([], { is_ai_focused: isAiFocused }),
      });

    expect(usedFor(0)).toBe("");
    expect(usedFor(1)).toBe(line.text);
  });

  test("ai inside a longer word does not count", () => {
    expect(idsOf(description({ lines: [roleOf("email-chain")] }))).toEqual([
      "email-chain",
    ]);
  });
});

const slotted = roleOf("slots", {
  text: "{framework}; {frameworks}; {title}.",
});

function slotsFor(
  lead: FrameworkLead,
  asked: readonly ReturnType<typeof askOf>[] = [],
  skills = ["React", "Vue", "TypeScript", "GraphQL"],
): string {
  return description({
    lines: [slotted],
    skills,
    read: readOf(asked, { framework_lead: lead }),
  });
}

describe("the slots", () => {
  test.each([
    ["react", `React; React and Vue; ${TITLE}.`],
    ["vue", `Vue; Vue and React; ${TITLE}.`],
    ["both", `Vue; Vue and React; ${TITLE}.`],
  ] as const)("are filled for a %s lead", (lead, expected) => {
    expect(slotsFor(lead, [askOf(1, "TypeScript", "critical")])).toBe(expected);
  });

  test("take with neither the two heaviest technologies the bank holds", () => {
    const asked = [
      askOf(1, "GraphQL", "preferred"),
      askOf(2, "Docker", "critical"),
      askOf(3, "TypeScript", "required"),
      askOf(4, "React", "preferred"),
    ];

    expect(slotsFor("neither", asked)).toBe(
      `TypeScript; TypeScript and GraphQL; ${TITLE}.`,
    );
  });

  test.each([
    ["TypeScript", "TypeScript; TypeScript and Vue"],
    ["Vue", "Vue; Vue and React"],
    ["React", "React; React and Vue"],
  ])("fill what is missing beside %s alone", (name, expected) => {
    expect(slotsFor("neither", [askOf(1, name, "required")])).toBe(
      `${expected}; ${TITLE}.`,
    );
  });

  test("take Vue and React with no such technology, mentioned ones included", () => {
    const asked = [
      askOf(1, "TypeScript", "mentioned"),
      askOf(2, "Docker", "critical"),
      askOf(3, "GraphQL", "required", "duty"),
    ];

    expect(slotsFor("neither", asked)).toBe(`Vue; Vue and React; ${TITLE}.`);
  });

  test("spell a technology as the bank has it", () => {
    expect(slotsFor("react", [], ["Vue.js", "ReactJS"])).toBe(
      `ReactJS; ReactJS and Vue.js; ${TITLE}.`,
    );
  });
});

describe("the brackets", () => {
  const roleWith = (
    text: string,
    asked: readonly string[],
    lead: FrameworkLead = "react",
  ) =>
    description({
      lines: [roleOf("role", { text })],
      read: readOf(
        asked.map((name, index) => askOf(index + 1, name, "required")),
        { framework_lead: lead },
      ),
    });

  test("keep an optional phrase only when the posting asks for it", () => {
    const text = "Ships screens [in React].";

    expect(roleWith(text, ["React"])).toBe("Ships screens in React.");
    expect(roleWith(text, ["Figma"])).toBe("Ships screens.");
  });

  test("pick the side that is asked for, then the framework lead's", () => {
    const text = "Ships [React | Vue] screens.";

    expect(roleWith(text, ["Vue"])).toBe("Ships Vue screens.");
    expect(roleWith(text, [], "react")).toBe("Ships React screens.");
    expect(roleWith(text, [], "vue")).toBe("Ships Vue screens.");
  });

  test("are settled after a slot inside them is filled", () => {
    expect(
      description({
        lines: [roleOf("role", { text: "Ships [in {framework}]." })],
        read: readOf([askOf(1, "React", "required")]),
      }),
    ).toBe("Ships in React.");
  });

  test("of a line with a bullet know its tags", () => {
    const words = description({
      lines: [roleOf("role", { bulletId: "a", text: "Sped it up [in Vue]." })],
      bullets: [bulletOf("a", "Sped it up.", { technology: ["Vue"] })],
      read: readOf([askOf(1, "Vue.js", "required")]),
    });

    expect(words).toBe("Sped it up in Vue.");
  });
});
