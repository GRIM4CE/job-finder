// An invented sheet for the tests of the drawing, and the ways to draw it.
import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import { drawResumePdf } from "../resume-pdf-layout.ts";

export const CREATED_AT = "2026-01-15T12:00:00.000Z";

export const SKILL_NAMES = Array.from(
  { length: 30 },
  (_, index) => `Invented tool ${String(index + 1)}`,
).join(", ");

export const PROJECTS: SheetSection = {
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

export const SKILLS: SheetSection = {
  kind: "skills",
  heading: "Skills",
  lines: [
    { label: "Languages:", names: SKILL_NAMES },
    { label: "Tools:", names: "Git, Vite" },
  ],
};

export function sheetWith(facts: Partial<ResumeSheet> = {}): ResumeSheet {
  return {
    name: "Sample Person",
    title: "Senior Frontend Engineer",
    contacts: ["Springfield, IL", "sample.person@example.com"],
    sections: [PROJECTS, SKILLS],
    ...facts,
  };
}

export async function drawn(sheet: ResumeSheet): Promise<Uint8Array> {
  const result = await drawResumePdf({ sheet, createdAt: CREATED_AT });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  return result.pdf;
}

export async function madeOf(sheet: ResumeSheet) {
  const result = await drawResumePdf({ sheet, createdAt: CREATED_AT });
  if (result.kind !== "made") {
    throw new Error(`The PDF was stopped: ${result.stop.reason}.`);
  }
  return result;
}
