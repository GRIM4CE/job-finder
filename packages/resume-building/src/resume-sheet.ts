// What the sheet of a built resume holds, in its order. A part the resume does
// not have is left out, its heading too.
import type {
  BoldSpan,
  ResumeContent,
  ResumeEntry,
  ResumeTop,
} from "@job-finder/database/resume-queries";
import { paragraphOf } from "./resume-top.ts";

// The two sections that notes add to.
export const SUMMARY_HEADING = "Summary";
export const SKILLS_HEADING = "Skills";

export const CONTACT_SEPARATOR = "\u00a0• ";

export type SkillLine = {
  // The group's name and a colon. Undefined for a resume built before the
  // groups.
  readonly label: string | undefined;
  readonly names: string;
};

// The spans drawn in bold: those of each paragraph and of each result line.
type SheetBold = {
  readonly paragraphs: readonly (readonly BoldSpan[])[];
  readonly bullets: readonly (readonly BoldSpan[])[];
};

export type SheetSection =
  | {
      readonly kind: "paragraphs";
      readonly heading: string;
      readonly paragraphs: readonly string[];
      // The result lines under them. Only the Summary has any.
      readonly bullets?: readonly string[];
      // Only the Summary has any.
      readonly bold?: SheetBold;
    }
  | {
      readonly kind: "entries";
      readonly heading: string;
      readonly entries: readonly ResumeEntry[];
    }
  | {
      readonly kind: "skills";
      readonly heading: typeof SKILLS_HEADING;
      readonly lines: readonly SkillLine[];
    }
  | {
      readonly kind: "roles";
      readonly heading: string;
      // The role and a comma, then its company and location.
      readonly lines: readonly SkillLine[];
    };

export type ResumeSheet = {
  readonly name: string | undefined;
  readonly title: string | undefined;
  // The place, the phone number, then the email, the site and each profile's
  // address.
  readonly contacts: readonly string[];
  readonly sections: readonly SheetSection[];
};

// The words that are there: none when there is nothing to say.
function filled(words: string | undefined): string[] {
  return words ? [words] : [];
}

function paragraphs(
  heading: string,
  lines: readonly string[] = [],
  bullets: readonly string[] = [],
): Extract<SheetSection, { kind: "paragraphs" }> {
  const section = { kind: "paragraphs", heading, paragraphs: lines } as const;
  return bullets.length === 0 ? section : { ...section, bullets };
}

// Undefined for a top with no span, such as one built before them.
function boldOf(top: ResumeTop | undefined): SheetBold | undefined {
  if (top === undefined) {
    return undefined;
  }
  const { text, bold } = paragraphOf(top);
  const paragraphs = text === "" ? [] : [bold];
  const bullets = (top.results ?? []).map((line) => line.bold ?? []);
  const isBold = [...paragraphs, ...bullets].some((spans) => spans.length > 0);
  return isBold ? { paragraphs, bullets } : undefined;
}

function summaryOf({ summary }: ResumeContent): SheetSection {
  const section = paragraphs(
    SUMMARY_HEADING,
    filled(summary?.text),
    summary?.top?.results?.map(({ text }) => text),
  );
  const bold = boldOf(summary?.top);
  return bold === undefined ? section : { ...section, bold };
}

function isFilledSection(section: SheetSection): boolean {
  if (section.kind === "paragraphs") {
    return section.paragraphs.length > 0 || section.bullets !== undefined;
  }
  const items = section.kind === "entries" ? section.entries : section.lines;
  return items.length > 0;
}

function skillLinesOf({
  skillGroups,
  skills = [],
}: ResumeContent): readonly SkillLine[] {
  if (skillGroups !== undefined) {
    return skillGroups.map((group) => ({
      label: `${group.name}:`,
      names: group.skills.join(", "),
    }));
  }
  return skills.length === 0
    ? []
    : [{ label: undefined, names: skills.join(", ") }];
}

// A resume built before the earlier roles keeps them under its education, with
// their dates in parentheses.
function closingSectionsOf({
  education = [],
  earlierJobs = [],
  earlierRoles,
}: ResumeContent): SheetSection[] {
  if (earlierRoles === undefined) {
    const jobLines = earlierJobs.map(({ heading, dates }) =>
      dates === null ? heading : `${heading} (${dates})`,
    );
    return [
      paragraphs("Education & additional experience", [
        ...education,
        ...jobLines,
      ]),
    ];
  }
  const lines = earlierRoles.map(({ role, company }) => ({
    label: `${role},`,
    names: company,
  }));
  return [
    { kind: "roles", heading: "Earlier experience", lines },
    paragraphs("Education", education),
  ];
}

function sectionsOf(content: ResumeContent): SheetSection[] {
  const sections: SheetSection[] = [
    summaryOf(content),
    {
      kind: "entries",
      heading: "Professional experience",
      entries: content.jobs,
    },
    { kind: "entries", heading: "Projects", entries: content.projects },
    { kind: "skills", heading: SKILLS_HEADING, lines: skillLinesOf(content) },
    ...closingSectionsOf(content),
  ];
  return sections.filter(isFilledSection);
}

// A resume with no header shows no number.
function contactsOf(
  header: ResumeContent["header"],
  phone: string | undefined,
): string[] {
  return header === undefined
    ? []
    : [...filled(header.place), ...filled(phone), ...header.links];
}

// The number is not in the content, so the caller gives it.
export function sheetOf(
  content: ResumeContent,
  phone: string | undefined,
): ResumeSheet {
  const { header, title } = content;
  return {
    name: header?.name,
    title: title || undefined,
    contacts: contactsOf(header, phone),
    sections: sectionsOf(content),
  };
}
