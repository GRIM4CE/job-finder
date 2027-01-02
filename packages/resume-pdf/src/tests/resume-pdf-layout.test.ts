import type { ResumeLayout } from "@job-finder/database/resume-layout-queries";
import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import { createHash } from "node:crypto";
import path from "node:path";
import { inflateSync } from "node:zlib";
import PDFDocument from "pdfkit";
import { getDocumentProxy } from "unpdf";
import { describe, expect, test } from "vitest";
import { NO_SHAPING } from "../layout-measures.ts";
import { type PdfLine, readPdfLines } from "../read-pdf-lines.ts";
import { drawResumePdf } from "../resume-pdf-layout.ts";

const CREATED_AT = "2026-01-15T12:00:00.000Z";
const LEFT = 72;
const RIGHT = 540;
const BULLET_LEFT = 82.5;
const RESULT_LEFT = 97.5;

const SKILL_NAMES = Array.from(
  { length: 30 },
  (_, index) => `Invented tool ${String(index + 1)}`,
).join(", ");

const PROJECTS: SheetSection = {
  kind: "entries",
  heading: "Projects",
  entries: [
    {
      heading: "Trail Map",
      dates: null,
      company: "Harbor Print, Springfield",
      description: "An invented map of the trails.",
      lines: [
        { bankBulletId: 1, text: "Drew each trail." },
        { bankBulletId: 2, text: "Marked each gate." },
      ],
    },
    {
      heading: "Bird Log",
      dates: "2021 – 2022",
      lines: [{ bankBulletId: 3, text: "Counted the birds." }],
    },
  ],
};

const SKILLS: SheetSection = {
  kind: "skills",
  heading: "Skills",
  lines: [
    { label: "Languages:", names: SKILL_NAMES },
    { label: "Tools:", names: "Git, Vite" },
  ],
};

function sheetWith(facts: Partial<ResumeSheet> = {}): ResumeSheet {
  return {
    name: "Sample Person",
    title: "Senior Frontend Engineer",
    contacts: ["Springfield, IL", "sample.person@example.com"],
    sections: [PROJECTS, SKILLS],
    ...facts,
  };
}

async function drawn(sheet: ResumeSheet): Promise<Uint8Array> {
  const result = await drawResumePdf({ sheet, createdAt: CREATED_AT });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  return result.pdf;
}

async function linesOf(sheet: ResumeSheet): Promise<readonly PdfLine[]> {
  const read = await readPdfLines(await drawn(sheet));
  return read.lines;
}

function place({ text, left, baseline }: PdfLine) {
  return [text, Number(left.toFixed(2)), Number(baseline.toFixed(2))];
}

// How wide a text is at the size of the body, with no kerning.
function widthOfText(text: string, weight: "regular" | "semi-bold"): number {
  const file = `../../../design-system/fonts/ibm-plex-sans-${weight}.ttf`;
  return new PDFDocument({ font: "" })
    .font(path.join(import.meta.dirname, file))
    .fontSize(9.5)
    .widthOfString(text, {
      features: NO_SHAPING as unknown as PDFKit.Mixins.OpenTypeFeatures[],
    });
}

// Where the text on a baseline of the first page ends, as the reader measures
// it. It gives a line in more than one piece at a wide space.
async function endOf(pdf: Uint8Array, baseline: number): Promise<number> {
  const document = await getDocumentProxy(new Uint8Array(pdf));
  try {
    const page = await document.getPage(1);
    const { items } = await page.getTextContent();
    const ends = items.flatMap((item) => {
      if (!("str" in item) || item.str.trim() === "") {
        return [];
      }
      const [, , , , left, fromBottom] = item.transform as number[];
      const isOnIt = Math.abs(page.view[3] - fromBottom - baseline) < 0.01;
      return isOnIt ? [left + item.width] : [];
    });
    return Math.max(...ends);
  } finally {
    await document.loadingTask.destroy();
  }
}

describe("a sheet with projects and two skill groups", () => {
  test("has the layout's distances between the parts of an entry", async () => {
    const lines = await linesOf(sheetWith());

    const projects = lines.slice(
      lines.findIndex((line) => line.text === "PROJECTS"),
      lines.findIndex((line) => line.text === "SKILLS"),
    );
    const dates = projects.find((line) => line.text.startsWith("2021"));

    expect(projects.filter((line) => line !== dates).map(place)).toEqual([
      ["PROJECTS", LEFT, 186.57],
      ["Trail Map", LEFT, 215.2],
      ["Harbor Print, Springfield", LEFT, 233.8],
      ["An invented map of the trails.", LEFT, 253.93],
      ["Drew each trail.", BULLET_LEFT, 275.74],
      ["Marked each gate.", BULLET_LEFT, 295.55],
      ["Bird Log", LEFT, 329.62],
      ["Counted the birds.", BULLET_LEFT, 349.75],
    ]);
    expect(dates?.baseline).toBeCloseTo(329.62 - 1.19, 2);
    expect(projects.indexOf(dates as PdfLine)).toBe(7);
  });

  test("ends the dates at the right edge", async () => {
    const end = await endOf(await drawn(sheetWith()), 329.62 - 1.19);

    expect(end).toBeCloseTo(RIGHT, 1);
  });

  test("puts a skill row's label and names on one line, and the later ones at the left", async () => {
    const lines = await linesOf(sheetWith());

    const skills = lines.slice(
      lines.findIndex((line) => line.text === "SKILLS"),
    );
    const [heading, languages, names, ...rest] = skills;
    const tools = rest.findIndex((line) => line.text === "Tools:");
    const wrapped = rest.slice(0, tools);
    const [toolsLabel, toolsNames] = rest.slice(tools);

    expect(heading.baseline).toBeCloseTo(349.75 + 33.1, 2);
    expect(place(languages)).toEqual(["Languages:", LEFT, 409.21]);
    expect(names.baseline).toBe(languages.baseline);
    expect(names.left).toBeCloseTo(
      LEFT +
        widthOfText("Languages:", "semi-bold") +
        widthOfText(" ", "regular"),
      2,
    );
    expect(wrapped.length).toBeGreaterThan(0);
    for (const [index, line] of wrapped.entries()) {
      expect(line.left).toBe(LEFT);
      expect(line.baseline).toBeCloseTo(
        names.baseline + 15.81 * (index + 1),
        2,
      );
    }
    const lastBaseline = wrapped.at(-1)?.baseline ?? 0;
    expect(toolsLabel.baseline).toBeCloseTo(lastBaseline + 20.81, 2);
    expect(toolsNames.baseline).toBe(toolsLabel.baseline);
  });
});

test("puts earlier roles a paragraph apart at the left, each role before its company", async () => {
  const roles: SheetSection = {
    kind: "roles",
    heading: "Earlier experience",
    lines: [
      { label: "Developer,", names: "Harbor Print" },
      { label: "Designer,", names: "Lumen Audio" },
    ],
  };

  const lines = await linesOf(sheetWith({ sections: [roles] }));

  const [heading, developer, print, designer, lumen] = lines.slice(
    lines.findIndex((line) => line.text === "EARLIER EXPERIENCE"),
  );
  expect([developer, designer].map(({ left }) => left)).toEqual([LEFT, LEFT]);
  expect(developer.baseline).toBeCloseTo(heading.baseline + 26.36, 2);
  expect(designer.baseline).toBeCloseTo(developer.baseline + 19.8, 2);
  expect([print, lumen].map(({ text, baseline }) => [text, baseline])).toEqual([
    ["Harbor Print", developer.baseline],
    ["Lumen Audio", designer.baseline],
  ]);
});

describe("a part that may not wrap", () => {
  test("draws a role too wide for its room smaller, and ends it before the dates", async () => {
    const role =
      "Principal Frontend Engineer, Design Systems, Accessibility and Web";
    const sheet = sheetWith({
      sections: [
        {
          kind: "entries",
          heading: "Professional experience",
          entries: [
            {
              heading: role,
              dates: "March 2022 – Present",
              lines: [{ bankBulletId: 1, text: "Built the editor." }],
            },
          ],
        },
      ],
    });
    const pdf = await drawn(sheet);
    const { lines } = await readPdfLines(pdf);

    const heading = lines.find((line) => line.text === role);
    const dates = lines.find((line) => line.text.startsWith("March"));

    expect(heading?.size).toBeLessThan(12);
    expect(heading?.size).toBeGreaterThanOrEqual(12 * 0.82);
    const roleEnd = await endOf(pdf, heading?.baseline ?? 0);
    expect(roleEnd).toBeCloseTo((dates?.left ?? 0) - 12, 1);
  });

  test("stops the PDF when the contact line is too wide at its smallest size", async () => {
    const contacts = Array.from(
      { length: 5 },
      () => "sample.person@example.com",
    );

    const result = await drawResumePdf({
      sheet: sheetWith({ contacts }),
      createdAt: CREATED_AT,
    });

    expect(result).toEqual({
      kind: "stopped",
      stop: { reason: "line_too_wide", part: "contact" },
    });
  });
});

async function madeOf(sheet: ResumeSheet) {
  const result = await drawResumePdf({ sheet, createdAt: CREATED_AT });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  return result;
}

describe("the layout of a drawn sheet", () => {
  test("has a section for each of the sheet's, with its paragraphs, entries, bullets and rows", async () => {
    const summary: SheetSection = {
      kind: "paragraphs",
      heading: "Summary",
      paragraphs: ["Builds screens.", "Tests them."],
    };
    const roles: SheetSection = {
      kind: "roles",
      heading: "Earlier experience",
      lines: [{ label: "Developer,", names: "Harbor Print" }],
    };
    const sections = [summary, PROJECTS, SKILLS, roles];

    const { layout } = await madeOf(sheetWith({ sections }));

    expect(layout).toEqual({
      sections: [
        {
          kind: "paragraphs",
          paragraphs: [["Builds screens."], ["Tests them."]],
        },
        {
          kind: "entries",
          entries: [
            {
              description: ["An invented map of the trails."],
              bullets: [["Drew each trail."], ["Marked each gate."]],
            },
            { bullets: [["Counted the birds."]] },
          ],
        },
        {
          kind: "rows",
          rows: [expect.any(Array), ["Git, Vite"]],
        },
        { kind: "rows", rows: [["Harbor Print"]] },
      ],
    });
  });

  test("has the lines the PDF itself reads for each text that wraps", async () => {
    const words = (of: string) =>
      Array.from({ length: 30 }, (_, at) => `${of} ${String(at + 1)}`).join(
        " ",
      );
    const sheet = sheetWith({
      sections: [
        {
          kind: "paragraphs",
          heading: "Summary",
          paragraphs: [words("summary")],
        },
        {
          kind: "entries",
          heading: "Projects",
          entries: [
            {
              heading: "Trail Map",
              dates: null,
              company: "Harbor Print",
              description: words("description"),
              lines: [{ bankBulletId: 1, text: words("bullet") }],
            },
          ],
        },
        {
          kind: "skills",
          heading: "Skills",
          lines: [{ label: "Tools:", names: SKILL_NAMES }],
        },
      ],
    });

    const { pdf, layout } = await madeOf(sheet);

    const { lines } = await readPdfLines(pdf);
    const after = (text: string) =>
      lines.slice(lines.findIndex((line) => line.text === text) + 1);
    const until = (of: readonly PdfLine[], isEnd: (line: PdfLine) => boolean) =>
      of
        .slice(0, Math.max(of.findIndex(isEnd), 0) || of.length)
        .map(({ text }) => text);
    const read = {
      summary: until(after("SUMMARY"), (line) => line.text === "PROJECTS"),
      description: until(
        after("Harbor Print"),
        (line) => line.left === BULLET_LEFT,
      ),
      bullet: until(
        after("Harbor Print").filter((line) => line.left === BULLET_LEFT),
        (line) => line.text === "SKILLS",
      ),
      row: until(after("Tools:"), () => false),
    };
    const [summary, projects, skills] = layout.sections;
    const entry =
      projects?.kind === "entries" ? projects.entries[0] : undefined;
    expect({
      summary:
        summary?.kind === "paragraphs" ? summary.paragraphs[0] : undefined,
      description: entry?.description,
      bullet: entry?.bullets[0],
      row: skills?.kind === "rows" ? skills.rows[0] : undefined,
    }).toEqual(read);
    for (const text of Object.values(read)) {
      expect(text.length).toBeGreaterThan(1);
    }
  });

  test("gives the share of a role drawn smaller, and no number to a part at full size", async () => {
    const role =
      "Principal Frontend Engineer, Design Systems, Accessibility and Web";
    const sheet = sheetWith({
      sections: [
        {
          kind: "entries",
          heading: "Professional experience",
          entries: [
            {
              heading: role,
              dates: "March 2022 – Present",
              company: "Lumen Audio",
              lines: [],
            },
            {
              heading: "Developer",
              dates: null,
              company: "Harbor Print",
              lines: [],
            },
          ],
        },
      ],
    });

    const { pdf, layout } = await madeOf(sheet);

    const { lines } = await readPdfLines(pdf);
    const drawnSize = lines.find((line) => line.text === role)?.size ?? 0;
    const [section] = layout.sections;
    const [wide, narrow] = section?.kind === "entries" ? section.entries : [];
    expect(wide?.role).toBeLessThan(1);
    expect(wide?.role).toBeCloseTo(drawnSize / 12, 6);
    expect(
      [
        layout.name,
        layout.title,
        layout.contact,
        wide?.company,
        narrow?.role,
        narrow?.company,
      ].filter((share) => share !== undefined),
    ).toEqual([]);
  });
});

describe("the result lines under the summary", () => {
  const LONG = Array.from(
    { length: 30 },
    (_, at) => `result ${String(at + 1)}`,
  ).join(" ");
  const PARAGRAPH = "Builds screens.";
  const summaryOf = (paragraphs: readonly string[]): SheetSection => ({
    kind: "paragraphs",
    heading: "Summary",
    paragraphs,
    bullets: [LONG, "Replaced the portal."],
  });

  // The lines between two headings, and the layout's summary.
  async function drawnWith(paragraphs: readonly string[]) {
    const sections = [summaryOf(paragraphs), PROJECTS];
    const { pdf, layout } = await madeOf(sheetWith({ sections }));
    const { lines } = await readPdfLines(pdf);
    const at = (text: string) => lines.findIndex((line) => line.text === text);
    const between = lines.slice(at("SUMMARY") + 1, at("PROJECTS"));
    const [summary] = layout.sections;
    const heading = lines[at("SUMMARY")];
    const next = lines[at("PROJECTS")];
    return { heading, next, between, summary };
  }

  test("are drawn further in, below the paragraph and above the next heading", async () => {
    const { next, between, summary } = await drawnWith([PARAGRAPH]);

    const [paragraph, ...results] = between;
    expect([paragraph.text, paragraph.left]).toEqual([PARAGRAPH, LEFT]);
    expect(results.length).toBeGreaterThan(2);
    for (const line of results) {
      expect(Math.abs(line.left - RESULT_LEFT)).toBeLessThanOrEqual(0.5);
      expect(line.baseline).toBeGreaterThan(paragraph.baseline);
      expect(line.baseline).toBeLessThan(next.baseline);
    }
    const kept =
      summary?.kind === "paragraphs" ? (summary.bullets ?? []) : undefined;
    expect(kept).toHaveLength(2);
    expect(kept?.[0].length).toBeGreaterThan(1);
    expect(kept?.flat()).toEqual(results.map(({ text }) => text));
  });

  test("stand a job's bullet gap apart, and the next heading as far as after a paragraph", async () => {
    const { next, between } = await drawnWith([PARAGRAPH]);

    const gaps = between
      .slice(1)
      .map((line, at) => line.baseline - between[at].baseline);
    const wraps = gaps.length - 2;
    expect([gaps[0], ...gaps.slice(1, -1), gaps.at(-1)]).toEqual(
      [19.81, ...Array.from({ length: wraps }, () => 15.81), 19.81].map(
        (gap) => expect.closeTo(gap, 2) as number,
      ),
    );
    expect(next.baseline - (between.at(-1)?.baseline ?? 0)).toBeCloseTo(
      29.1,
      2,
    );
  });

  test("start where a paragraph would when there is none", async () => {
    const { heading, between } = await drawnWith([]);

    expect(between[0].left).toBeCloseTo(RESULT_LEFT, 2);
    expect(between[0].baseline - heading.baseline).toBeCloseTo(26.36, 2);
  });
});

test("gives the same bytes for the same input", async () => {
  const first = await drawn(sheetWith());
  const second = await drawn(sheetWith());

  expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);
});

// Short paragraphs that leave the heading after them room for itself alone at
// the foot of the first page.
function notes(heading: string) {
  const paragraphs = Array.from(
    { length: 23 },
    (_, at) => `Invented note ${String(at + 1)}.`,
  );
  return { kind: "paragraphs", heading, paragraphs } as const;
}

// The page and the baseline of each of the texts.
function placesOf(lines: readonly PdfLine[], texts: readonly string[]) {
  return texts.map((text) => {
    const line = lines.find((read) => read.text === text);
    return [line?.page, Number(line?.baseline.toFixed(2))];
  });
}

// The layout's parts, of a sheet of notes, one project and the skills.
function partsOf({ sections }: ResumeLayout) {
  const [summary, projects, skills, ...more] = sections;
  if (
    summary?.kind !== "paragraphs" ||
    projects?.kind !== "entries" ||
    skills?.kind !== "rows"
  ) {
    throw new Error("The layout's sections are not the sheet's.");
  }
  const { paragraphs } = summary;
  return { paragraphs, entries: projects.entries, rows: skills.rows, more };
}

// Every stream of a PDF, unpacked, so that the value does not depend on how a
// machine packs them.
function streamsHashOf(pdf: Uint8Array): string {
  const hash = createHash("sha256");
  const raw = Buffer.from(pdf).toString("latin1");
  for (const [, packed] of raw.matchAll(/\nstream\n([\s\S]*?)\nendstream/g)) {
    hash.update(inflateSync(Buffer.from(packed, "latin1")));
  }
  return hash.digest("hex");
}

describe("a heading that would be alone at the foot of a page", () => {
  const sections = [notes("Summary"), PROJECTS, SKILLS];

  test("moves to the next page with its first entry when no page is added", async () => {
    const { pdf, pageCount } = await madeOf(sheetWith({ sections }));

    const { lines } = await readPdfLines(pdf);

    expect(pageCount).toBe(2);
    expect(
      placesOf(lines, ["Invented note 23.", "PROJECTS", "Trail Map"]),
    ).toEqual([
      [1, 648.53],
      [2, 81.74],
      [2, 110.37],
    ]);
  });

  test("stays there, drawn as before, when moving it would add a page", async () => {
    const sheet = sheetWith({
      sections: [notes("Summary"), PROJECTS, notes("Awards")],
    });

    const { pdf, pageCount } = await madeOf(sheet);

    const { lines } = await readPdfLines(pdf);
    expect(pageCount).toBe(2);
    expect(placesOf(lines, ["PROJECTS", "Trail Map"])).toEqual([
      [1, 677.63],
      [2, 81.74],
    ]);
    // Taken from the PDF of the layout that never moved a heading.
    expect(streamsHashOf(pdf)).toBe(
      "30acb499f93c9ea040db4363399cc7648cf28df98072d6c7864f662df35f2210",
    );
  });

  test("comes with a layout of the lines the PDF reads when it moves", async () => {
    const words = (of: string) =>
      Array.from({ length: 30 }, (_, at) => `${of} ${String(at + 1)}`).join(
        " ",
      );
    const entry = {
      heading: "Trail Map",
      dates: null,
      company: "Harbor Print",
      description: words("description"),
      lines: [
        { bankBulletId: 1, text: words("bullet") },
        { bankBulletId: 2, text: words("marker") },
      ],
    };
    const projects = {
      kind: "entries",
      heading: "Projects",
      entries: [entry],
    } as const;
    const sheet = sheetWith({
      sections: [notes("Summary"), projects, SKILLS],
    });

    const { pdf, layout } = await madeOf(sheet);

    const { lines } = await readPdfLines(pdf);
    const { paragraphs, entries, rows, more } = partsOf(layout);
    const [{ description = [], bullets }, ...moreEntries] = entries;
    const [languages, tools, ...moreRows] = rows;
    expect(placesOf(lines, ["PROJECTS"])).toEqual([[2, 81.74]]);
    expect([more, moreEntries, moreRows]).toEqual([[], [], []]);
    expect([paragraphs.length, bullets.length]).toEqual([23, 2]);
    expect(
      Math.min(description.length, ...bullets.map((bullet) => bullet.length)),
    ).toBeGreaterThan(1);
    expect(
      lines
        .slice(lines.findIndex((line) => line.text === "SUMMARY") + 1)
        .map((line) => line.text),
    ).toEqual([
      ...paragraphs.flat(),
      "PROJECTS",
      "Trail Map",
      "Harbor Print",
      ...description,
      ...bullets.flat(),
      "SKILLS",
      "Languages:",
      ...languages,
      "Tools:",
      ...tools,
    ]);
  });

  test("gives the same bytes for the same input when it moves", async () => {
    const first = await drawn(sheetWith({ sections }));
    const second = await drawn(sheetWith({ sections }));

    const { lines } = await readPdfLines(first);
    expect(placesOf(lines, ["PROJECTS"])).toEqual([[2, 81.74]]);
    expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);
  });
});

test("counts the lines in the first page's top third, and no heading, role or company", async () => {
  // With no header, two whole entries lie above 264 points.
  const bare = { name: undefined, title: undefined, contacts: [] };
  const paragraphs = Array.from(
    { length: 40 },
    (_, at) => `Note ${String(at)}.`,
  );
  const summary = { kind: "paragraphs", heading: "S", paragraphs } as const;

  const entries = await madeOf(
    sheetWith({ ...bare, sections: [PROJECTS, SKILLS] }),
  );
  const notes = await madeOf(sheetWith({ sections: [summary] }));

  const first = await readPdfLines(entries.pdf);
  const second = await readPdfLines(notes.pdf);
  expect(placesOf(first.lines, ["Counted the birds."])).toEqual([[1, 261.18]]);
  expect(placesOf(second.lines, ["Note 2.", "Note 3.", "Note 26."])).toEqual([
    [1, 252.53],
    [1, 272.33],
    [2, 81.74],
  ]);
  // The description and three bullets, then three paragraphs of the first page.
  expect([entries.topThirdLines, notes.topThirdLines]).toEqual([4, 3]);
});
