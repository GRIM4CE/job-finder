import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import path from "node:path";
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

test("gives the same bytes for the same input", async () => {
  const first = await drawn(sheetWith());
  const second = await drawn(sheetWith());

  expect(Buffer.from(second).equals(Buffer.from(first))).toBe(true);
});
