// The Check step of a build: what was read back from a PDF, compared with the
// sheet it was drawn from, as words and their order.
import type {
  ResumeSheet,
  SheetSection,
} from "@job-finder/resume-building/resume-sheet";
import { contactLineOf } from "./layout-measures.ts";
import type { PdfLine } from "./read-pdf-lines.ts";

type Part = {
  readonly place: string;
  // Undefined for a part the sheet does not hold.
  readonly text: string | undefined;
};

type Entry = Extract<SheetSection, { kind: "entries" }>["entries"][number];

function entryParts(entry: Entry, of: string): Part[] {
  return [
    { place: `the role ${of}`, text: entry.heading },
    { place: `the dates ${of}`, text: entry.dates ?? undefined },
    { place: `the company line ${of}`, text: entry.company },
    { place: `the description ${of}`, text: entry.description },
    ...entry.lines.map((line, index) => ({
      place: `bullet ${String(index + 1)} ${of}`,
      text: line.text,
    })),
  ];
}

function bodyParts(section: SheetSection, ofSection: string): Part[] {
  if (section.kind === "paragraphs") {
    const paragraphs = section.paragraphs.map((text, index) => ({
      place: `paragraph ${String(index + 1)} ${ofSection}`,
      text,
    }));
    const bullets = (section.bullets ?? []).map((text, index) => ({
      place: `result line ${String(index + 1)} ${ofSection}`,
      text,
    }));
    return [...paragraphs, ...bullets];
  }
  if (section.kind === "entries") {
    return section.entries.flatMap((entry, index) =>
      entryParts(entry, `of entry ${String(index + 1)} ${ofSection}`),
    );
  }
  return section.lines.map(({ label, names }, index) => ({
    place: `${section.kind === "roles" ? "earlier role" : "skill row"} ${String(index + 1)}`,
    text: `${label ?? ""} ${names}`,
  }));
}

// In the order the layout draws them.
function partsOf({ name, title, contacts, sections }: ResumeSheet): Part[] {
  return [
    { place: "the name", text: name },
    { place: "the title", text: title },
    { place: "the contact line", text: contactLineOf(contacts) },
    ...sections.flatMap((section, index) => {
      const number = String(index + 1);
      return [
        {
          place: `the heading of section ${number}`,
          text: section.heading.toUpperCase(),
        },
        ...bodyParts(section, `of section ${number}`),
      ];
    }),
  ];
}

// Every run of spaces, line ends and non-breaking spaces ends a word. NFKC
// first, because the reader gives some characters in that form, such as "µ".
function wordsOf(text: string): string[] {
  return text.normalize("NFKC").split(/\s+/).filter(Boolean);
}

// The place of the first part that did not come next, whole, in what was read.
// Undefined when every part did and nothing is left over.
export function checkPdfText(
  sheet: ResumeSheet,
  lines: readonly PdfLine[],
): string | undefined {
  const read = wordsOf(lines.map(({ text }) => text).join(" "));
  let next = 0;
  for (const { place, text } of partsOf(sheet)) {
    const words = wordsOf(text ?? "");
    if (words.some((word, index) => word !== read[next + index])) {
      return place;
    }
    next += words.length;
  }
  return next < read.length ? "after the last part" : undefined;
}
