import { readFileSync } from "node:fs";
import type { TermSwapRow } from "@job-finder/database/technology-rule-queries";
import {
  readResumeBank,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import { technologyRulesOf } from "@job-finder/posting-reading/technology-match";
import { expect, test } from "vitest";
import { type ResumeContent, resumeContentOf } from "../resume-content.ts";
import { sheetOf } from "../resume-sheet.ts";
import {
  askOf,
  bankOf,
  bulletOf,
  gradeOf,
  jobOf,
  pick,
  readOf,
} from "./small-bank.ts";

test("lists the jobs latest first, then the projects, each line once", () => {
  // Each bullet has a technology of its own to be the best for.
  const react = (other: string) => ({ technology: ["React", other] });
  const bank = bankOf(
    [
      jobOf(
        "older",
        [bulletOf("a", "Built [React | Vue] forms.", react("Jest"))],
        { startDate: "2018-01", endDate: "2018-11" },
      ),
      jobOf(
        "latest",
        [bulletOf("b", "Served React over GraphQL.", react("GraphQL"))],
        { startDate: "2022-03" },
      ),
      jobOf("empty", [], { startDate: "2023-01" }),
      jobOf(
        "middle",
        [bulletOf("c", "Built tables in React.", react("Sass"))],
        { startDate: "2019-02", endDate: "2022-02" },
      ),
    ],
    [
      {
        name: "Trail Map",
        bullets: [bulletOf("d", "Drew maps in React.", react("Redux"))],
      },
    ],
  );
  const picking = pick(bank, [
    askOf(1, "React", "critical"),
    askOf(2, "GraphQL", "required"),
    askOf(3, "Jest", "preferred"),
    askOf(4, "Sass", "preferred"),
    askOf(5, "Redux", "preferred"),
  ]);
  const ids: Record<string, number> = { a: 11, b: 12, c: 13, d: 14 };
  const picked = picking.bullets.map((row) => ({
    ...row,
    bankBulletId: ids[row.bulletKey],
  }));

  const content = resumeContentOf({
    bank,
    picked,
    matches: picking.matches,
    read: readOf(),
    rules: technologyRulesOf([]),
  });

  expect(content.jobs).toEqual([
    {
      heading: "Engineer",
      company: "The latest company",
      dates: "March 2022 – Present",
      lines: [{ bankBulletId: 12, text: "Served React over GraphQL." }],
    },
    {
      heading: "Engineer",
      company: "The middle company",
      dates: "February 2019 – February 2022",
      lines: [{ bankBulletId: 13, text: "Built tables in React." }],
    },
    {
      heading: "Engineer",
      company: "The older company",
      dates: "January 2018 – November 2018",
      lines: [{ bankBulletId: 11, text: "Built React forms." }],
    },
  ]);
  expect(content.projects).toEqual([
    {
      heading: "Trail Map",
      dates: null,
      lines: [{ bankBulletId: 14, text: "Drew maps in React." }],
    },
  ]);
});

const contentOf = (
  bank: ResumeBank,
  read = readOf(),
  picked: Parameters<typeof resumeContentOf>[0]["picked"] = [],
) =>
  resumeContentOf({
    bank,
    picked,
    matches: new Map(),
    read,
    rules: technologyRulesOf([]),
  });

function fixtureBank(name: string): ResumeBank {
  const path = `../../../portfolio-client/fixtures/${name}.json`;
  const reading = readResumeBank(
    readFileSync(new URL(path, import.meta.url), "utf8"),
  );
  if (!reading.isRead) {
    throw new Error(`The fixture was refused: ${reading.failure}.`);
  }
  return reading.bank;
}

test("heads a resume from the first fixture with the name and the place alone", () => {
  expect(contentOf(fixtureBank("first-published-resume")).header).toEqual({
    name: "Sample Person",
    place: "Springfield, IL",
    links: [],
  });
});

test("adds the email, the site and each profile's address, without https", () => {
  expect(contentOf(fixtureBank("republished-resume")).header).toEqual({
    name: "Sample Person",
    place: "Springfield, IL",
    links: [
      "sample.person@example.com",
      "example.com",
      "example.com/sample-person",
    ],
  });
});

test("leaves out of the header what the bank holds only as blanks", () => {
  const bank = {
    ...bankOf([]),
    owner: {
      name: " ",
      url: "http://example.com",
      profiles: [{}, { url: "" }],
    },
    location: { city: "", region: "IL", countryCode: "US" },
  };

  expect(contentOf(bank).header).toEqual({
    name: undefined,
    place: "IL",
    links: ["http://example.com"],
  });
});

test("titles the resume from the read, else from the latest job's position", () => {
  const bank = bankOf([
    jobOf("undated", [], { startDate: undefined, position: "Printer" }),
    jobOf("older", [], { startDate: "2018-01", position: "Developer" }),
    jobOf("latest", [], { startDate: "2022-03", position: "UI Engineer" }),
  ]);

  expect(contentOf(bank).title).toBe("Senior Frontend Engineer");
  expect(contentOf(bank, readOf([], { clean_title: null })).title).toBe(
    "UI Engineer",
  );
});

test("lists the jobs with no line on the page, the latest first, undated last", () => {
  const react = { technology: ["React"] };
  const bank = bankOf([
    jobOf("first-undated", [], { startDate: undefined, isOneLine: true }),
    jobOf("old", [], {
      startDate: "2012-01",
      endDate: "2014-06",
      isOneLine: true,
    }),
    // It has bullets in the bank, and none is picked.
    jobOf("unpicked", [bulletOf("u", "Led a team.")], {
      startDate: "2014-02",
      endDate: "2014-11",
    }),
    jobOf("second-undated", [], { startDate: undefined, isOneLine: true }),
    jobOf("written", [bulletOf("w", "Built React forms.", react)], {
      startDate: "2022-03",
    }),
    jobOf("another", [bulletOf("x", "Built React tables.", react)], {
      startDate: "2020-01",
    }),
    jobOf("third", [bulletOf("y", "Filed papers.")], { startDate: "2016-01" }),
  ]);
  const picking = pick(bank, [askOf(1, "React", "critical")]);
  const picked = picking.bullets
    .filter(({ bulletKey }) => ["w", "x"].includes(bulletKey))
    .map((row) => ({ ...row, bankBulletId: row.bulletKey === "w" ? 1 : 2 }));

  const content = contentOf(bank, readOf(), picked);

  expect(content.jobs.map((job) => [job.heading, job.company])).toEqual([
    ["Engineer", "The written company"],
    ["Engineer", "The another company"],
  ]);
  expect(content.earlierRoles).toEqual([
    { role: "Engineer", company: "The third company" },
    { role: "Engineer", company: "The unpicked company" },
    { role: "Engineer", company: "The old company" },
    { role: "Engineer", company: "The first-undated company" },
    { role: "Engineer", company: "The second-undated company" },
  ]);
  expect(content).not.toHaveProperty("earlierJobs");
});

const INTRO = {
  id: "intro",
  kind: "intro",
  groups: [],
  text: "{title} who works in {technologies}.",
};

test("has a line for each school, the skills asked for and the summary", () => {
  const bank = {
    ...bankOf([]),
    skills: [{ name: "Tools", keywords: ["Figma", "React"] }],
    summaries: [INTRO],
    education: [
      {
        studyType: "Bachelor of Fine Arts",
        area: "Graphic design",
        institution: "Northfield State University",
        location: "Springfield, IL",
      },
      {
        studyType: "",
        area: "Printing",
        institution: "Harbor College",
        location: "",
      },
    ],
  };

  const content = contentOf(bank, readOf([askOf(1, "React", "required")]));

  expect(content.summary?.text).toBe(
    "Senior Frontend Engineer who works in React.",
  );
  expect(content.skillGroups).toEqual([{ name: "Tools", skills: ["React"] }]);
  expect(content).not.toHaveProperty("skills");
  expect(content.education).toEqual([
    "Bachelor of Fine Arts, Graphic design, Northfield State University, Springfield, IL",
    "Printing, Harbor College",
  ]);
});

// A job with one bullet for React and one that is graded full for mentoring.
const TOP_BANK = {
  ...bankOf([
    jobOf("a", [
      bulletOf("w", "Built React forms.", { technology: ["React"] }),
      bulletOf("m", "Mentored two engineers."),
    ]),
  ]),
  skills: [{ name: "Tools", keywords: ["React"] }],
};

function topContentOf(summaries: ResumeBank["summaries"]): ResumeContent {
  const bank = { ...TOP_BANK, summaries };
  const asks = [
    askOf(1, "React", "required"),
    askOf(2, "mentoring", "required", "people"),
  ];
  const picked = pick(bank, asks, [gradeOf(2, "m", "full")]).bullets.map(
    (row, at) => ({ ...row, bankBulletId: at + 1 }),
  );
  return contentOf(bank, readOf(asks), picked);
}

test("has the paragraph and the pieces it was made of, and no opening", () => {
  const content = topContentOf([
    INTRO,
    {
      id: "fit-mentoring",
      kind: "fit",
      groups: [],
      text: "**mentors** the engineers on a small team",
      asks: ["mentoring"],
    },
  ]);

  expect(content.summary).toStrictEqual({
    text: "Senior Frontend Engineer who works in React. Mentors the engineers on a small team.",
    top: {
      sentence: {
        id: "intro",
        text: "Senior Frontend Engineer who works in React.",
        askIds: [1],
        bold: [
          { start: 0, end: 24 },
          { start: 38, end: 43 },
        ],
      },
      fits: [
        {
          id: "fit-mentoring",
          text: "mentors the engineers on a small team",
          askIds: [2],
          bold: [{ start: 0, end: 7 }],
        },
      ],
      results: [],
    },
  });
});

test("has no Summary section when nothing is chosen", () => {
  const content = topContentOf([
    { id: "opening", kind: "opening", groups: [], text: "A {title}." },
  ]);

  expect(content.summary).toStrictEqual({
    text: "",
    top: { fits: [], results: [] },
  });
  expect(
    sheetOf(content, undefined).sections.map(({ heading }) => heading),
  ).not.toContain("Summary");
});

test("stores the spellings the swaps held, and nothing with no swap", () => {
  const bank = bankOf([jobOf("a", [bulletOf("b", "Built apps.")])]);
  const storedWith = (...swaps: TermSwapRow[]) =>
    resumeContentOf({
      bank,
      picked: [],
      matches: new Map(),
      read: readOf(),
      rules: technologyRulesOf([], swaps),
    });
  const swap = {
    id: 1,
    term: "K8s",
    equal_term: "Kubernetes",
    created_at: "2026-12-24T12:00:00.000Z",
  };

  expect(storedWith(swap).swappedSpellings).toEqual(["K8s", "Kubernetes"]);
  expect(storedWith()).not.toHaveProperty("swappedSpellings");
});
