// The browser draws this too, so it imports nothing that runs only on the
// server.
import {
  countBullets,
  type ResumeBank,
  type ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import { markedWordsOf } from "@job-finder/resume-building/bold-spans";
import { capitalizeFirstLetter } from "@job-finder/utilities/sentence-words";

export type MaterialPartId =
  | "all"
  | `job-${string}`
  | "projects"
  | "summaries"
  | "skills"
  | "education"
  | "location";

export type MaterialPart = {
  readonly id: MaterialPartId;
  readonly name: string;
  readonly count: number;
};

// The list always starts with All bullets.
export type MaterialParts = readonly [MaterialPart, ...MaterialPart[]];

type BulletGroup = {
  readonly id: string;
  readonly partId: MaterialPartId;
  readonly name: string;
  readonly bullets: readonly ResumeBullet[];
};

type SummaryGroup = {
  readonly id: string;
  readonly heading: string;
  readonly lines: readonly { readonly id: string; readonly text: string }[];
};

type SkillRow = {
  readonly name: string;
  readonly tagKind: "technology" | "skill";
  readonly keywords: readonly string[];
};

type EducationEntry = { readonly degree: string; readonly school: string };

export type MaterialContent =
  | { readonly kind: "empty"; readonly line: string }
  | { readonly kind: "bullets"; readonly groups: readonly BulletGroup[] }
  | { readonly kind: "summaries"; readonly groups: readonly SummaryGroup[] }
  | { readonly kind: "skills"; readonly rows: readonly SkillRow[] }
  | { readonly kind: "education"; readonly entries: readonly EducationEntry[] }
  | { readonly kind: "location"; readonly line: string };

// Jobs, then projects, each only when it has bullets.
function bulletGroupsOf(bank: ResumeBank): readonly BulletGroup[] {
  const jobs = bank.work.map((job) => ({
    id: `job-${job.id}`,
    partId: `job-${job.id}` as const,
    name: job.name,
    bullets: job.bullets,
  }));
  const projects = bank.projects.map((project, index) => ({
    id: `project-${String(index)}`,
    partId: "projects" as const,
    name: project.name,
    bullets: project.bullets,
  }));
  return [...jobs, ...projects].filter((group) => group.bullets.length > 0);
}

function jobParts(bank: ResumeBank): readonly MaterialPart[] {
  return bulletGroupsOf(bank)
    .filter((group) => group.partId !== "projects")
    .map((group) => ({
      id: group.partId,
      name: group.name,
      count: group.bullets.length,
    }));
}

function projectParts(bank: ResumeBank): readonly MaterialPart[] {
  const count = countBullets({ ...bank, work: [] });
  return count === 0 ? [] : [{ id: "projects", name: "Projects", count }];
}

export function listMaterialParts(bank: ResumeBank): MaterialParts {
  const skillCount = bank.skills.reduce(
    (count, row) => count + row.keywords.length,
    0,
  );
  return [
    { id: "all", name: "All bullets", count: countBullets(bank) },
    ...jobParts(bank),
    ...projectParts(bank),
    { id: "summaries", name: "Summaries", count: bank.summaries.length },
    { id: "skills", name: "Skills", count: skillCount },
    { id: "education", name: "Education", count: bank.education.length },
    { id: "location", name: "Location", count: 1 },
  ];
}

// A value that names no listed part shows All bullets.
export function readMaterialPart(
  parts: MaterialParts,
  value: string | string[] | undefined,
): MaterialPart {
  return parts.find((part) => part.id === value) ?? parts[0];
}

function bulletContent(
  bank: ResumeBank,
  partId: MaterialPartId,
): MaterialContent {
  const groups = bulletGroupsOf(bank).filter(
    (group) => partId === "all" || group.partId === partId,
  );
  return groups.length === 0
    ? { kind: "empty", line: "No bullets in the bank." }
    : { kind: "bullets", groups };
}

// The kinds whose words may mark a keyword.
const MARKED_KINDS: ReadonlySet<string> = new Set(["fit", "proof"]);

// One group for each kind, in the order the file first uses each.
function summaryContent({ summaries }: ResumeBank): MaterialContent {
  if (summaries.length === 0) {
    return { kind: "empty", line: "No summaries in the bank." };
  }
  const byKind = Map.groupBy(summaries, (summary) => summary.kind);
  const groups = [...byKind].map(([kind, lines]) => ({
    id: kind,
    heading: capitalizeFirstLetter(kind),
    lines: lines.map(({ id, text }) => ({
      id,
      text: MARKED_KINDS.has(kind) ? markedWordsOf(text).words : text,
    })),
  }));
  return { kind: "summaries", groups };
}

// The file does not mark a row as technologies, so the first row is taken as
// that one.
function skillContent({ skills }: ResumeBank): MaterialContent {
  if (skills.length === 0) {
    return { kind: "empty", line: "No skills in the bank." };
  }
  const rows = skills.map(({ name, keywords }, index) => ({
    name,
    keywords,
    tagKind: index === 0 ? ("technology" as const) : ("skill" as const),
  }));
  return { kind: "skills", rows };
}

function educationContent({ education }: ResumeBank): MaterialContent {
  if (education.length === 0) {
    return { kind: "empty", line: "No education in the bank." };
  }
  const entries = education.map((school) => ({
    degree: `${school.studyType}, ${school.area}`,
    school: `${school.institution}, ${school.location}`,
  }));
  return { kind: "education", entries };
}

function locationContent({ location }: ResumeBank): MaterialContent {
  const { city, region, countryCode } = location;
  return { kind: "location", line: `${city}, ${region}, ${countryCode}` };
}

export function contentOfPart(
  bank: ResumeBank,
  part: MaterialPart,
): MaterialContent {
  switch (part.id) {
    case "summaries": {
      return summaryContent(bank);
    }
    case "skills": {
      return skillContent(bank);
    }
    case "education": {
      return educationContent(bank);
    }
    case "location": {
      return locationContent(bank);
    }
    default: {
      return bulletContent(bank, part.id);
    }
  }
}
