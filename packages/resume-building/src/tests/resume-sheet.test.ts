import { describe, expect, test } from "vitest";
import { sheetOf } from "../resume-sheet.ts";

const ENTRY = {
  heading: "Senior UI Engineer, Lumen Audio",
  dates: "2022 to now",
  lines: [{ bankBulletId: 1, text: "Cut page weight by 40%." }],
};
const PROJECT = { ...ENTRY, heading: "Trail Map", dates: null };
const EARLIER = [
  { heading: "Developer, Harbor Print", dates: "2014 to 2016" },
  { heading: "Designer, Harbor Print", dates: null },
];

const PHONE = "(555) 010-0142";
const HEADER = {
  name: "Sample Person",
  place: "Springfield, IL",
  links: ["sample.person@example.com", "example.com/sample-person"],
};

function headingsOf(content: Parameters<typeof sheetOf>[0]): string[] {
  return sheetOf(content, undefined).sections.map(({ heading }) => heading);
}

describe("sheetOf", () => {
  test("shows the jobs and projects alone of a resume that has no more", () => {
    const sheet = sheetOf({ jobs: [ENTRY], projects: [PROJECT] }, PHONE);

    expect(sheet).toEqual({
      name: undefined,
      title: undefined,
      contacts: [],
      sections: [
        {
          kind: "entries",
          heading: "Professional experience",
          entries: [ENTRY],
        },
        { kind: "entries", heading: "Projects", entries: [PROJECT] },
      ],
    });
  });

  test("leaves out each section with nothing in it", () => {
    const content = {
      header: { links: [] },
      title: "",
      summary: { text: "" },
      jobs: [],
      projects: [],
      earlierRoles: [],
      skills: [],
      education: [],
    };

    expect(sheetOf(content, undefined)).toEqual({
      name: undefined,
      title: undefined,
      contacts: [],
      sections: [],
    });
  });

  test("gives the paragraph of a resume stored before the top's pieces", () => {
    const stored = `{
      "summary": {
        "text": "UI engineer who turns rough ideas into shipped screens.",
        "opening": {
          "jobGroup": "senior_frontend",
          "frameworkLead": "react",
          "frameworks": ["React"]
        }
      },
      "jobs": [],
      "projects": []
    }`;

    const content = JSON.parse(stored) as Parameters<typeof sheetOf>[0];

    expect(sheetOf(content, undefined).sections).toEqual([
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: ["UI engineer who turns rough ideas into shipped screens."],
      },
    ]);
  });

  const RESULTS = [
    { id: "proof-feed", text: "Doubled conversion on a song page." },
    { id: "proof-portal", text: "Replaced the agent portal in six weeks." },
  ];
  const withTop = (text: string, results = RESULTS) => ({
    summary: { text, top: { fits: [], results } },
    jobs: [],
    projects: [],
  });
  const LINES = RESULTS.map(({ text }) => text);

  test("carries the result lines under the summary's paragraph, in their order", () => {
    expect(sheetOf(withTop("UI engineer."), undefined).sections).toStrictEqual([
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: ["UI engineer."],
        bullets: LINES,
      },
    ]);
  });

  test("has a Summary section with a result line and no paragraph", () => {
    expect(sheetOf(withTop(""), undefined).sections).toStrictEqual([
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: [],
        bullets: LINES,
      },
    ]);
  });

  test.each([
    ["stored before the result lines", { text: "UI engineer." }],
    ["with no result line", withTop("UI engineer.", []).summary],
    [
      "stored with a top and no results",
      { text: "UI engineer.", top: { fits: [] } },
    ],
  ])("gives a resume %s a Summary section with no bullets", (_, summary) => {
    const content = { summary, jobs: [], projects: [] };

    expect(sheetOf(content, undefined).sections).toStrictEqual([
      {
        kind: "paragraphs",
        heading: "Summary",
        paragraphs: ["UI engineer."],
      },
    ]);
  });

  const span = [{ start: 0, end: 2 }];

  test("has the Summary's bold spans, by paragraph and by result line", () => {
    const top = {
      sentence: { id: "intro", text: "UI engineer.", bold: span },
      fits: [],
      results: [RESULTS[0], { ...RESULTS[1], bold: span }],
    };
    const content = {
      summary: { text: "UI engineer.", top },
      jobs: [],
      projects: [],
    };

    expect(sheetOf(content, undefined).sections).toMatchObject([
      { bold: { paragraphs: [span], bullets: [[], span] } },
    ]);
  });

  test("puts the place before the links, as text", () => {
    const sheet = sheetOf(
      {
        header: HEADER,
        title: "Senior Frontend Engineer",
        jobs: [],
        projects: [],
      },
      undefined,
    );

    expect(sheet.name).toBe("Sample Person");
    expect(sheet.title).toBe("Senior Frontend Engineer");
    expect(sheet.contacts).toEqual([
      "Springfield, IL",
      "sample.person@example.com",
      "example.com/sample-person",
    ]);
  });

  test("puts the phone number after the place and before the email", () => {
    const content = { header: HEADER, jobs: [], projects: [] };

    expect(sheetOf(content, PHONE).contacts).toEqual([
      "Springfield, IL",
      PHONE,
      "sample.person@example.com",
      "example.com/sample-person",
    ]);
  });

  test("starts the row with the phone number when there is no place", () => {
    const header = { links: ["sample.person@example.com"] };

    expect(sheetOf({ header, jobs: [], projects: [] }, PHONE).contacts).toEqual(
      [PHONE, "sample.person@example.com"],
    );
  });

  test("puts the sections in the sheet's order, education after the earlier roles", () => {
    const job = {
      ...ENTRY,
      heading: "Senior UI Engineer",
      company: "Lumen Audio, Springfield, IL – Remote",
      dates: "March 2022 – Present",
    };
    const content = {
      education: ["Bachelor of Fine Arts, Graphic design, Northfield State"],
      skillGroups: [
        { name: "Technologies", skills: ["React", "TypeScript"] },
        { name: "Practices", skills: ["Testing"] },
      ],
      earlierRoles: [
        { role: "Developer", company: "Harbor Print, Springfield, IL" },
      ],
      projects: [PROJECT],
      jobs: [job],
      summary: { text: "UI engineer." },
    };

    expect(headingsOf(content)).toEqual([
      "Summary",
      "Professional experience",
      "Projects",
      "Skills",
      "Earlier experience",
      "Education",
    ]);
    expect(sheetOf(content, undefined).sections.slice(-3)).toEqual([
      {
        kind: "skills",
        heading: "Skills",
        lines: [
          { label: "Technologies:", names: "React, TypeScript" },
          { label: "Practices:", names: "Testing" },
        ],
      },
      {
        kind: "roles",
        heading: "Earlier experience",
        lines: [
          { label: "Developer,", names: "Harbor Print, Springfield, IL" },
        ],
      },
      {
        kind: "paragraphs",
        heading: "Education",
        paragraphs: content.education,
      },
    ]);
  });

  test("shows a resume built before the earlier roles with the words it stored", () => {
    const content = {
      jobs: [ENTRY],
      projects: [],
      education: ["Bachelor of Fine Arts, Northfield State"],
      earlierJobs: EARLIER,
      skills: ["React", "Testing"],
    };

    expect(sheetOf(content, undefined).sections).toEqual([
      {
        kind: "entries",
        heading: "Professional experience",
        entries: [ENTRY],
      },
      {
        kind: "skills",
        heading: "Skills",
        lines: [{ label: undefined, names: "React, Testing" }],
      },
      {
        kind: "paragraphs",
        heading: "Education & additional experience",
        paragraphs: [
          "Bachelor of Fine Arts, Northfield State",
          "Developer, Harbor Print (2014 to 2016)",
          "Designer, Harbor Print",
        ],
      },
    ]);
  });

  test("leaves out Skills when a new build has no group to show", () => {
    const content = { jobs: [ENTRY], projects: [], skillGroups: [] };

    expect(headingsOf(content)).toEqual(["Professional experience"]);
  });
});
