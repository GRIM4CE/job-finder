import type { SuggestedSkillName } from "@job-finder/database/suggested-skill-name-queries";
import { describe, expect, test } from "vitest";
import {
  findSkillName,
  postingCountText,
  shownSkillNamesOf,
  skillNamesCopyText,
} from "../skill-names-text";

function ask(postingId: number, company: string, line: string) {
  return {
    postingId,
    company,
    description: `About the role.\n- ${line}\n- Something else.`,
    quotes: [line],
  };
}

const AGENCIES = "Manage two outside agencies and review their work.";
const CONTACT = "Be the main contact for our design vendor.";

const SUGGESTED: readonly SuggestedSkillName[] = [
  {
    name: "ui writing",
    asks: [
      ask(5, "Harbor Mill", "Write the words on our screens."),
      ask(6, "Larkspur Games", "Name our buttons well."),
    ],
  },
  {
    name: "vendor management",
    asks: [
      ask(1, "Pinecrest Software", AGENCIES),
      ask(2, "Fieldnote", CONTACT),
      // A second ask of the first posting.
      ask(1, "Pinecrest Software", "Keep our vendors on schedule."),
      ask(3, "Tidewater Travel", "Work with outside developers."),
    ],
  },
  {
    name: "customer calls",
    asks: [
      ask(7, "Northwind Labs", "Join customer calls."),
      ask(8, "Brightline Banking", "Speak with customers."),
    ],
  },
];

const shown = shownSkillNamesOf(SUGGESTED);

describe("shownSkillNamesOf", () => {
  test("puts the most postings first, then sorts by name, and writes each as a skill", () => {
    expect(
      shown.map((skillName) => [
        skillName.shownName,
        postingCountText(skillName),
      ]),
    ).toEqual([
      ["Vendor management", "3 postings"],
      ["Customer calls", "2 postings"],
      ["UI writing", "2 postings"],
    ]);
  });

  test("shows the first ask alone of a posting with several, in the order given", () => {
    expect(shown[0].postings).toEqual([
      { postingId: 1, line: AGENCIES, company: "Pinecrest Software" },
      { postingId: 2, line: CONTACT, company: "Fieldnote" },
      {
        postingId: 3,
        line: "Work with outside developers.",
        company: "Tidewater Travel",
      },
    ]);
  });

  test("shows the whole line of the posting that holds the quote", () => {
    const [skillName] = shownSkillNamesOf([
      {
        name: "vendor care",
        asks: [
          {
            ...ask(1, "Fieldnote", CONTACT),
            quotes: ["main contact"],
          },
        ],
      },
    ]);

    expect(skillName.postings[0].line).toBe(CONTACT);
  });
});

describe("skillNamesCopyText", () => {
  test("gives each name with its count and a line for each posting, with an empty line between names", () => {
    expect(skillNamesCopyText(shown.slice(0, 2))).toBe(
      [
        "Vendor management, 3 postings",
        `- ${AGENCIES} (Pinecrest Software)`,
        `- ${CONTACT} (Fieldnote)`,
        "- Work with outside developers. (Tidewater Travel)",
        "",
        "Customer calls, 2 postings",
        "- Join customer calls. (Northwind Labs)",
        "- Speak with customers. (Brightline Banking)",
      ].join("\n"),
    );
  });
});

describe("a name left with one posting", () => {
  const left = shownSkillNamesOf([
    { name: "vendor care", asks: [ask(1, "Fieldnote", CONTACT)] },
  ]);

  test("says 1 posting beside the name and in the Copy text", () => {
    expect(postingCountText(left[0])).toBe("1 posting");
    expect(skillNamesCopyText(left)).toBe(
      `Vendor care, 1 posting\n- ${CONTACT} (Fieldnote)`,
    );
  });
});

describe("findSkillName", () => {
  test("finds the name the address holds", () => {
    expect(findSkillName(shown, "ui writing")?.shownName).toBe("UI writing");
  });

  test.each([
    ["no value", undefined],
    ["a name that is not there", "localization"],
    ["the name as written on screen", "UI writing"],
    ["two values", ["ui writing", "customer calls"]],
  ])("finds nothing for %s", (_what, value) => {
    expect(findSkillName(shown, value)).toBeUndefined();
  });
});
