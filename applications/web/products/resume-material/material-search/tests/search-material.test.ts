import type { ResumeBullet } from "@job-finder/portfolio-client/resume-bank";
import { describe, expect, it } from "vitest";
import type {
  MaterialContent,
  MaterialPartId,
} from "../../material-list/material-parts";
import { matchCountText, searchMaterial } from "../search-material";

function bullet(
  id: string,
  words: Partial<Omit<ResumeBullet, "id">> = {},
): ResumeBullet {
  return {
    id,
    year: 2024,
    text: "Plain words.",
    technology: [],
    skills: [],
    canLead: false,
    ...words,
  };
}

function group(name: string, bullets: readonly ResumeBullet[]) {
  return { id: name, partId: "all" as const, name, bullets };
}

// Seven bullets, out of the order of their ids, with "react" in three: one
// each in the text, the technology and the skills.
const BULLETS: MaterialContent = {
  kind: "bullets",
  groups: [
    group("Northwind", [
      bullet("n3", { text: "A feed [in REACT]." }),
      bullet("n1", { year: 2019, canLead: true }),
      bullet("n2", { technology: ["Vue", "React"] }),
    ]),
    group("Quiet Co", [bullet("q1", { text: "Mapped the roads." })]),
    group("Acme", [
      bullet("a2", { skills: ["Testing", "Preact hooks"] }),
      bullet("a3"),
      bullet("a1"),
    ]),
  ],
};

function line(id: string, text: string) {
  return { id, text };
}

const SUMMARIES: MaterialContent = {
  kind: "summaries",
  groups: [
    {
      id: "result",
      heading: "Result",
      lines: [
        line("s6", "Doubled it."),
        line("s2", "Halved it."),
        line("s4", "Kept it."),
      ],
    },
    { id: "hook", heading: "Hook", lines: [line("s1", "I like pages.")] },
    {
      id: "role",
      heading: "Role",
      lines: [line("s5", "I build."), line("s3", "I lead.")],
    },
  ],
};

const SKILLS: MaterialContent = {
  kind: "skills",
  rows: [
    {
      name: "Tools",
      tagKind: "technology",
      keywords: ["Vite", "React", "Figma"],
    },
    {
      name: "Ways of working",
      tagKind: "skill",
      keywords: ["Planning", "Mentoring"],
    },
    { name: "Languages", tagKind: "skill", keywords: ["French", "Dutch"] },
  ],
};

const EDUCATION: MaterialContent = {
  kind: "education",
  entries: [
    { degree: "Bachelor of Arts, Design", school: "Lakeside, Madison, WI" },
  ],
};

const LOCATION: MaterialContent = {
  kind: "location",
  line: "Springfield, IL, US",
};

const NO_EDUCATION: MaterialContent = {
  kind: "empty",
  line: "No education in the bank.",
};

const NOTHING = { kind: "empty", line: "Nothing matches." };

// What is left, as each group's heading over its entries.
function shown(content: MaterialContent, searchText: string) {
  const found = searchMaterial(content, searchText);
  switch (found.kind) {
    case "bullets": {
      return found.groups.map(({ name, bullets }) => [
        name,
        bullets.map(({ id }) => id),
      ]);
    }
    case "summaries": {
      return found.groups.map(({ heading, lines }) => [
        heading,
        lines.map(({ id }) => id),
      ]);
    }
    case "skills": {
      return found.rows.map(({ name, tagKind, keywords }) => [
        name,
        tagKind,
        keywords,
      ]);
    }
    default: {
      return found;
    }
  }
}

describe("searchMaterial", () => {
  it("matches a bullet's text, technology and skills in any letter case, and drops a group with none", () => {
    expect(shown(BULLETS, "rEaCt")).toEqual([
      ["Northwind", ["n3", "n2"]],
      ["Acme", ["a2"]],
    ]);
  });

  it("matches a bullet's brackets as written", () => {
    expect(shown(BULLETS, "[in react]")).toEqual([["Northwind", ["n3"]]]);
  });

  it("trims what was typed", () => {
    expect(shown(BULLETS, "  roads. \n")).toEqual([["Quiet Co", ["q1"]]]);
  });

  it.each([
    ["nothing", ""],
    ["only spaces", "   "],
  ])("keeps everything when %s was typed", (_name, searchText) => {
    expect(searchMaterial(BULLETS, searchText)).toEqual(BULLETS);
  });

  it.each([
    ["a bullet's year", "2019"],
    ["Can lead", "can lead"],
    ["a job's name", "northwind"],
  ])("does not match %s", (_name, searchText) => {
    expect(searchMaterial(BULLETS, searchText)).toEqual(NOTHING);
  });

  it("matches a summary's text, under its heading", () => {
    expect(shown(SUMMARIES, "ED IT")).toEqual([["Result", ["s6", "s2"]]]);
  });

  it.each(["result", "hook"])(
    "does not match the summary kind %s",
    (searchText) => {
      expect(searchMaterial(SUMMARIES, searchText)).toEqual(NOTHING);
    },
  );

  it("keeps the skill names that match, each row with its tag kind", () => {
    expect(shown(SKILLS, "n")).toEqual([
      ["Ways of working", "skill", ["Planning", "Mentoring"]],
      ["Languages", "skill", ["French"]],
    ]);
  });

  it.each(["tools", "ways of"])(
    "does not match the skill row's name in %s",
    (searchText) => {
      expect(searchMaterial(SKILLS, searchText)).toEqual(NOTHING);
    },
  );

  it.each(["design", "madison"])(
    "keeps an education entry that holds %s on either line",
    (searchText) => {
      expect(searchMaterial(EDUCATION, searchText)).toEqual(EDUCATION);
    },
  );

  it("drops an education entry that holds it on neither", () => {
    expect(searchMaterial(EDUCATION, "zebra")).toEqual(NOTHING);
  });

  it("leaves the location as it is", () => {
    expect(searchMaterial(LOCATION, "zebra")).toEqual(LOCATION);
  });

  it.each(["zebra", "education"])(
    "leaves an empty part with its own line when %s is typed",
    (searchText) => {
      expect(searchMaterial(NO_EDUCATION, searchText)).toEqual(NO_EDUCATION);
    },
  );
});

describe("matchCountText", () => {
  it.each<[MaterialPartId, MaterialContent, string, string]>([
    ["all", BULLETS, "react", "3 of 7 bullets"],
    ["job-north", BULLETS, "react", "3 of 7 bullets"],
    ["projects", BULLETS, "react", "3 of 7 bullets"],
    ["summaries", SUMMARIES, "pages", "1 of 6 summaries"],
    ["skills", SKILLS, "en", "2 of 7 skills"],
    ["education", EDUCATION, "arts", "1 of 1 education entries"],
  ])("counts the matches of %s", (partId, content, searchText, text) => {
    expect(matchCountText(partId, content, searchText)).toBe(text);
  });

  it.each<[MaterialPartId, MaterialContent, string]>([
    ["all", BULLETS, "7 of 7 bullets"],
    ["summaries", SUMMARIES, "6 of 6 summaries"],
    ["skills", SKILLS, "7 of 7 skills"],
    ["education", EDUCATION, "1 of 1 education entries"],
    ["education", NO_EDUCATION, "0 of 0 education entries"],
  ])("counts all of %s with no search", (partId, content, text) => {
    expect(matchCountText(partId, content, "")).toBe(text);
  });

  it("counts none when nothing matches", () => {
    expect(matchCountText("all", BULLETS, "zebra")).toBe("0 of 7 bullets");
  });

  it("gives the location no count", () => {
    expect(matchCountText("location", LOCATION, "")).toBeUndefined();
    expect(matchCountText("location", LOCATION, "il")).toBeUndefined();
  });
});
