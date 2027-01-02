import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, it } from "vitest";
import {
  contentOfPart,
  listMaterialParts,
  type MaterialPartId,
  readMaterialPart,
} from "../material-parts";

// The year follows the id's number, so a list sorted by either differs from the
// order it is given in.
function bullet(id: string): ResumeBullet {
  return {
    id,
    year: 2020 + Number(id.slice(1)),
    text: `The words of ${id}.`,
    technology: ["React"],
    skills: ["Testing"],
    canLead: false,
  };
}

function job(id: string, name: string, bulletIds: readonly string[]) {
  return {
    id,
    name,
    position: "Engineer",
    isOneLine: bulletIds.length === 0,
    bullets: bulletIds.map((bulletId) => bullet(bulletId)),
  };
}

function project(name: string, bulletIds: readonly string[]) {
  return { name, bullets: bulletIds.map((bulletId) => bullet(bulletId)) };
}

function summary(id: string, kind: string) {
  return { id, kind, groups: ["frontend"], text: `The words of ${id}.` };
}

const BANK: ResumeBank = {
  version: "1.0.0",
  modifiedAt: "2026-12-01",
  location: { city: "Springfield", region: "IL", countryCode: "US" },
  work: [
    job("north", "Northwind", ["n3", "n1", "n2"]),
    job("quiet", "Quiet Co", []),
    job("acme", "Acme", ["a1"]),
  ],
  projects: [
    project("Kite", ["k2", "k1"]),
    project("Empty Project", []),
    project("Atlas", ["t1"]),
  ],
  // Kinds first used in an order that is neither the alphabet's nor the file's
  // usual one.
  summaries: [
    summary("s9", "result"),
    summary("s5", "role"),
    summary("s2", "result"),
    summary("s7", "opening"),
    summary("s1", "awards"),
    summary("s4", "company"),
    summary("s3", "hook"),
  ],
  skills: [
    { name: "Tools", keywords: ["React", "Vue", "Vite"] },
    { name: "Ways of working", keywords: ["Planning", "Mentoring"] },
    { name: "Languages", keywords: ["French"] },
  ],
  education: [
    {
      institution: "Northfield State University",
      area: "Graphic design",
      studyType: "Bachelor of Fine Arts",
      location: "Springfield, IL",
    },
    {
      institution: "Lakeside College",
      area: "Computing",
      studyType: "Associate of Science",
      location: "Madison, WI",
    },
  ],
};

function partOf(bank: ResumeBank, id: MaterialPartId) {
  return readMaterialPart(listMaterialParts(bank), id);
}

function contentOf(id: MaterialPartId, bank: ResumeBank = BANK) {
  return contentOfPart(bank, { id, name: "", count: 0 });
}

// Each group as its heading over its bullets' ids.
function bulletGroups(id: MaterialPartId, bank: ResumeBank = BANK) {
  const content = contentOf(id, bank);
  if (content.kind !== "bullets") {
    throw new Error(`The part shows ${content.kind}.`);
  }
  return content.groups.map((group) => [
    group.name,
    group.bullets.map((each) => each.id),
  ]);
}

describe("listMaterialParts", () => {
  it("gives the parts in order with their counts, without a job that has no bullets", () => {
    expect(listMaterialParts(BANK)).toEqual([
      { id: "all", name: "All bullets", count: 7 },
      { id: "job-north", name: "Northwind", count: 3 },
      { id: "job-acme", name: "Acme", count: 1 },
      { id: "projects", name: "Projects", count: 3 },
      { id: "summaries", name: "Summaries", count: 7 },
      { id: "skills", name: "Skills", count: 6 },
      { id: "education", name: "Education", count: 2 },
      { id: "location", name: "Location", count: 1 },
    ]);
  });

  it("leaves out Projects when no project has a bullet", () => {
    const bank = { ...BANK, projects: [project("Empty Project", [])] };

    expect(listMaterialParts(bank).map((part) => part.name)).toEqual([
      "All bullets",
      "Northwind",
      "Acme",
      "Summaries",
      "Skills",
      "Education",
      "Location",
    ]);
  });

  it("still lists the parts that are always there when they hold nothing", () => {
    const bank = {
      ...BANK,
      work: [],
      projects: [],
      summaries: [],
      skills: [],
      education: [],
    };

    expect(listMaterialParts(bank)).toEqual([
      { id: "all", name: "All bullets", count: 0 },
      { id: "summaries", name: "Summaries", count: 0 },
      { id: "skills", name: "Skills", count: 0 },
      { id: "education", name: "Education", count: 0 },
      { id: "location", name: "Location", count: 1 },
    ]);
  });
});

describe("readMaterialPart", () => {
  const parts = listMaterialParts(BANK);

  it.each([
    ["no value", undefined],
    ["all", "all"],
    ["an unknown value", "nonsense"],
    ["a job that is not listed", "job-quiet"],
    ["a value given twice", ["skills", "skills"]],
  ])("gives All bullets for %s", (_name, value) => {
    expect(readMaterialPart(parts, value).name).toBe("All bullets");
  });

  it.each([
    ["job-north", "Northwind"],
    ["job-acme", "Acme"],
    ["projects", "Projects"],
    ["summaries", "Summaries"],
    ["skills", "Skills"],
    ["education", "Education"],
    ["location", "Location"],
  ])("gives the part of %s", (value, name) => {
    expect(readMaterialPart(parts, value).name).toBe(name);
  });
});

describe("contentOfPart for bullets", () => {
  it("gives every job and then every project that has bullets, in the file's order", () => {
    expect(bulletGroups("all")).toEqual([
      ["Northwind", ["n3", "n1", "n2"]],
      ["Acme", ["a1"]],
      ["Kite", ["k2", "k1"]],
      ["Atlas", ["t1"]],
    ]);
  });

  it.each<[MaterialPartId, string, string[]]>([
    ["job-north", "Northwind", ["n3", "n1", "n2"]],
    ["job-acme", "Acme", ["a1"]],
  ])("gives %s its own group only", (id, name, bulletIds) => {
    expect(bulletGroups(id)).toEqual([[name, bulletIds]]);
  });

  it("gives Projects the projects' groups only, without one that has no bullets", () => {
    expect(bulletGroups("projects")).toEqual([
      ["Kite", ["k2", "k1"]],
      ["Atlas", ["t1"]],
    ]);
  });

  it("keeps all that a bullet shows", () => {
    expect(contentOf("job-acme")).toMatchObject({
      groups: [
        {
          bullets: [
            {
              text: "The words of a1.",
              year: 2021,
              technology: ["React"],
              skills: ["Testing"],
              canLead: false,
            },
          ],
        },
      ],
    });
  });
});

describe("contentOfPart for the other parts", () => {
  it("groups summary lines by kind, in the order each is first used, under a capital", () => {
    const group = (id: string, heading: string, lineIds: string[]) => ({
      id,
      heading,
      lines: lineIds.map((line) => ({
        id: line,
        text: `The words of ${line}.`,
      })),
    });

    expect(contentOf("summaries")).toEqual({
      kind: "summaries",
      groups: [
        group("result", "Result", ["s9", "s2"]),
        group("role", "Role", ["s5"]),
        group("opening", "Opening", ["s7"]),
        group("awards", "Awards", ["s1"]),
        group("company", "Company", ["s4"]),
        group("hook", "Hook", ["s3"]),
      ],
    });
  });

  it("has the groups of the top's pieces, and prints a marked phrase without its asterisks", () => {
    const pieces = [
      ["intro", "{title}, lately in {technologies}."],
      ["fit", "**mentors** the engineers on a **small team**"],
      ["proof", "Cut **page weight** by 40%"],
    ].map(([kind = "", text = ""]) => ({ id: kind, kind, groups: [], text }));
    const content = contentOf("summaries", { ...BANK, summaries: pieces });
    const group = (id: string, heading: string, text: string) => ({
      id,
      heading,
      lines: [{ id, text }],
    });

    expect(content).toEqual({
      kind: "summaries",
      groups: [
        group("intro", "Intro", "{title}, lately in {technologies}."),
        group("fit", "Fit", "mentors the engineers on a small team"),
        group("proof", "Proof", "Cut page weight by 40%"),
      ],
    });
  });

  it("tags the first skills row as technologies and the second and third as skills", () => {
    expect(contentOf("skills")).toEqual({
      kind: "skills",
      rows: [
        {
          name: "Tools",
          tagKind: "technology",
          keywords: ["React", "Vue", "Vite"],
        },
        {
          name: "Ways of working",
          tagKind: "skill",
          keywords: ["Planning", "Mentoring"],
        },
        { name: "Languages", tagKind: "skill", keywords: ["French"] },
      ],
    });
  });

  it("gives each school its two lines", () => {
    expect(contentOf("education")).toEqual({
      kind: "education",
      entries: [
        {
          degree: "Bachelor of Fine Arts, Graphic design",
          school: "Northfield State University, Springfield, IL",
        },
        {
          degree: "Associate of Science, Computing",
          school: "Lakeside College, Madison, WI",
        },
      ],
    });
  });

  it("writes the location in one line", () => {
    expect(contentOf("location")).toEqual({
      kind: "location",
      line: "Springfield, IL, US",
    });
  });
});

describe("contentOfPart for a part with nothing in it", () => {
  const noBullets: ResumeBank = {
    ...BANK,
    work: [job("quiet", "Quiet Co", [])],
    projects: [project("Empty Project", [])],
  };

  it.each<[MaterialPartId, ResumeBank, string]>([
    ["all", noBullets, "No bullets in the bank."],
    ["summaries", { ...BANK, summaries: [] }, "No summaries in the bank."],
    ["skills", { ...BANK, skills: [] }, "No skills in the bank."],
    ["education", { ...BANK, education: [] }, "No education in the bank."],
  ])("says so for %s", (id, bank, line) => {
    expect(contentOfPart(bank, partOf(bank, id))).toEqual({
      kind: "empty",
      line,
    });
  });
});
