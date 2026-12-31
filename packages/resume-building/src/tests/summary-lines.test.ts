import {
  type FrameworkLead,
  JOB_GROUPS,
  type JobGroup,
} from "@job-finder/database/deep-read-queries";
import { describe, expect, test } from "vitest";
import { type SummaryInput, summaryOf } from "../summary-lines.ts";
import { askOf, bulletOf, gradeOf, readOf } from "./small-bank.ts";
import {
  type Given,
  inputOf,
  type Line,
  lineOf,
  openingOf,
  TITLE,
} from "./summary-inputs.ts";

const resultOf = (id: string, facts: Partial<Line> = {}) =>
  lineOf("result", id, facts);

function summary(given: Given): string {
  return summaryOf(inputOf(given));
}

// The ids of the lines in the paragraph, in order.
function idsOf(paragraph: string): string[] {
  return [...paragraph.matchAll(/The (\S+) line\./g)].map(([, id]) => id);
}

describe("the opening", () => {
  const lines = [
    openingOf("none", { groups: ["backend"] }),
    openingOf("any", { groups: ["frontend"] }),
    openingOf("senior", { groups: ["Senior-Frontend"] }),
    openingOf("staff", { groups: ["staff_frontend"] }),
    openingOf("design", { groups: ["design-systems"] }),
    openingOf("full", { groups: ["full stack"] }),
    openingOf("product", { groups: ["mobile", "product and growth"] }),
  ];
  const openingFor = (jobGroup: JobGroup, among: readonly Line[] = lines) =>
    idsOf(summary({ lines: among, read: readOf([], { job_group: jobGroup }) }));

  test.each(
    JOB_GROUPS.map((group, index) => [
      group,
      ["senior", "staff", "design", "full", "product"][index],
    ]),
  )("for %s is the %s line", (group, expected) => {
    expect(openingFor(group)).toEqual([expected]);
  });

  test("is the first in the file when no group fits", () => {
    const unfit = [lines[0], openingOf("other", { groups: ["mobile"] })];

    expect(openingFor("full_stack", unfit)).toEqual(["none"]);
  });

  test("of two that fit as long is the first in the file", () => {
    const tied = [
      openingOf("unfit"),
      openingOf("first", { groups: ["front-end"] }),
      openingOf("second", { groups: ["frontend"] }),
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
    const paragraph = summary({
      lines: [resultOf("result", { requires })],
      read: readOf(asks),
    });

    expect(idsOf(paragraph)).toEqual(isUsed ? ["result"] : []);
  });

  test.each([
    ["the id", resultOf("result-ai-search")],
    ["a group", resultOf("result", { groups: ["AI tools"] })],
  ])("a line with ai in %s is only for a posting about AI", (_case, line) => {
    const usedFor = (isAiFocused: 0 | 1) =>
      summary({
        lines: [line],
        read: readOf([], { is_ai_focused: isAiFocused }),
      });

    expect(usedFor(0)).toBe("");
    expect(usedFor(1)).toBe(line.text);
  });

  test("ai inside a longer word does not count", () => {
    expect(idsOf(summary({ lines: [resultOf("email-chain")] }))).toEqual([
      "email-chain",
    ]);
  });
});

describe("the results", () => {
  const asks = [
    askOf(1, "React", "required"),
    askOf(2, "TypeScript", "critical"),
  ];
  const bullets = [
    bulletOf("full", "Built forms in React.", { technology: ["React"] }),
    bulletOf("soft", "Built forms.", { technology: ["React"] }),
    bulletOf("heavy", "Typed it in TypeScript.", {
      technology: ["TypeScript"],
    }),
    bulletOf("none", "Led a team.", { technology: ["Figma"] }),
    bulletOf("other", "Led a team again.", { technology: ["Figma"] }),
  ];
  const ON_PAGE = bullets.map(({ id }) => id);
  const resultFor = (bulletId: string, facts: Partial<Line> = {}) =>
    resultOf(bulletId, { bulletId, ...facts });
  const orderOf = (lines: readonly Line[], pageIds = ON_PAGE) =>
    idsOf(summary({ lines, bullets, pageIds, read: readOf(asks) }));

  test("are two, after the opening", () => {
    const lines = [
      resultFor("none"),
      resultFor("soft"),
      resultFor("full"),
      openingOf("opening"),
    ];

    expect(orderOf(lines)).toEqual(["opening", "full", "soft"]);
  });

  test("take a bullet on the page before a better match off it", () => {
    const lines = [resultFor("heavy"), resultFor("none")];

    expect(orderOf(lines, ["none"])).toEqual(["none", "heavy"]);
  });

  test("take the better match, then the heavier ask's label", () => {
    expect(orderOf([resultFor("none"), resultFor("soft")])).toEqual([
      "soft",
      "none",
    ]);
    expect(orderOf([resultFor("soft"), resultFor("full")])).toEqual([
      "full",
      "soft",
    ]);
    expect(orderOf([resultFor("full"), resultFor("heavy")])).toEqual([
      "heavy",
      "full",
    ]);
  });

  test("then a group that fits, a headline and the file's order", () => {
    const fitting = resultFor("other", { groups: ["frontend"] });
    const headline = resultFor("other", { isHeadline: true });

    expect(orderOf([resultFor("none", { isHeadline: true }), fitting])).toEqual(
      ["other", "none"],
    );
    expect(orderOf([resultFor("none"), headline])).toEqual(["other", "none"]);
    expect(orderOf([resultFor("none"), resultFor("other")])).toEqual([
      "none",
      "other",
    ]);
  });

  // A duty or a people ask counts as its bullet's grade says.
  test("take a graded match by its level and its ask's label, a bullet that only touches as none", () => {
    const graded = [
      askOf(1, "React", "required"),
      askOf(2, "mentoring", "critical", "people"),
      askOf(3, "release planning", "preferred", "duty"),
    ];
    const lines = [
      resultFor("soft"),
      resultFor("other"),
      resultFor("none"),
      openingOf("opening"),
    ];
    const orderWith = (grades: SummaryInput["grades"]) =>
      idsOf(
        summary({
          lines,
          bullets,
          pageIds: ON_PAGE,
          read: readOf(graded),
          grades,
        }),
      );

    expect(orderWith([gradeOf(3, "none", "full")])).toEqual([
      "opening",
      "none",
      "soft",
    ]);
    expect(orderWith([gradeOf(2, "none", "soft")])).toEqual([
      "opening",
      "none",
      "soft",
    ]);
    expect(orderWith([gradeOf(3, "none", "soft")])).toEqual([
      "opening",
      "soft",
      "none",
    ]);
    expect(orderWith([gradeOf(2, "none", "touches")])).toEqual([
      "opening",
      "soft",
      "other",
    ]);
  });

  test("never take two from one bullet", () => {
    const lines = [
      resultOf("first", { bulletId: "full" }),
      resultOf("second", { bulletId: "full" }),
      resultFor("none"),
    ];

    expect(orderOf(lines)).toEqual(["first", "none"]);
  });

  test("take two that name no bullet", () => {
    expect(orderOf([resultOf("first"), resultOf("second")])).toEqual([
      "first",
      "second",
    ]);
  });

  test("are the paragraph alone when no opening may be used", () => {
    const lines = [
      openingOf("opening", { requires: ["Figma"] }),
      resultFor("full"),
      lineOf("hook", "hook"),
      lineOf("company", "company"),
      lineOf("role", "role"),
    ];

    expect(orderOf(lines)).toEqual(["full"]);
  });
});

const slotted = openingOf("slots", {
  text: "{framework}; {frameworks}; {title}.",
});

function slotsFor(
  lead: FrameworkLead,
  asked: readonly ReturnType<typeof askOf>[] = [],
  skills = ["React", "Vue", "TypeScript", "GraphQL"],
): string {
  return summary({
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
  const paragraphOf = (
    text: string,
    asked: readonly string[],
    lead: FrameworkLead = "react",
  ) =>
    summary({
      lines: [openingOf("opening", { text })],
      read: readOf(
        asked.map((name, index) => askOf(index + 1, name, "required")),
        { framework_lead: lead },
      ),
    });

  test("keep an optional phrase only when the posting asks for it", () => {
    const text = "Ships screens [in React].";

    expect(paragraphOf(text, ["React"])).toBe("Ships screens in React.");
    expect(paragraphOf(text, ["Figma"])).toBe("Ships screens.");
  });

  test("pick the side that is asked for, then the framework lead's", () => {
    const text = "Ships [React | Vue] screens.";

    expect(paragraphOf(text, ["Vue"])).toBe("Ships Vue screens.");
    expect(paragraphOf(text, [], "react")).toBe("Ships React screens.");
    expect(paragraphOf(text, [], "vue")).toBe("Ships Vue screens.");
  });

  test("are settled after a slot inside them is filled", () => {
    expect(
      summary({
        lines: [openingOf("opening", { text: "Ships [in {framework}]." })],
        read: readOf([askOf(1, "React", "required")]),
      }),
    ).toBe("Ships in React.");
  });

  test("of a result know its bullet's tags", () => {
    const paragraph = summary({
      lines: [
        resultOf("result", { bulletId: "a", text: "Sped it up [in Vue]." }),
      ],
      bullets: [bulletOf("a", "Sped it up.", { technology: ["Vue"] })],
      read: readOf([askOf(1, "Vue.js", "required")]),
    });

    expect(paragraph).toBe("Sped it up in Vue.");
  });
});
