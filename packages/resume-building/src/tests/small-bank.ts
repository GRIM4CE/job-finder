// A small bank of invented jobs, the asks of a read, and what picking them
// gives.
import type {
  AskRow,
  DeepReadRow,
  PostingRead,
} from "@job-finder/database/deep-read-queries";
import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import {
  type TechnologyPair,
  technologyRulesOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import type { PickGrade } from "../grade-bullets.ts";
import { type PickInput, type Picking, pickBullets } from "../pick-bullets.ts";

export const NOW = new Date("2026-12-23T12:00:00.000Z");

export function bulletOf(
  id: string,
  text: string,
  facts: Partial<Omit<ResumeBullet, "id" | "text">> = {},
): ResumeBullet {
  return {
    id,
    text,
    year: 2020,
    technology: [],
    skills: [],
    canLead: false,
    ...facts,
  };
}

// A full match for each technology named.
export function namingOf(
  id: string,
  names: readonly string[],
  facts: Parameters<typeof bulletOf>[2] = {},
): ResumeBullet {
  return bulletOf(id, `Worked in ${names.join(" and ")}.`, {
    technology: [...names],
    ...facts,
  });
}

// The bullet with these named as ones it may not share a page with.
export function barring(
  bullet: ResumeBullet,
  ...notWith: string[]
): ResumeBullet {
  return { ...bullet, notWith };
}

export function jobOf(
  id: string,
  bullets: readonly ResumeBullet[],
  facts: Partial<ResumeBank["work"][number]> = {},
): ResumeBank["work"][number] {
  return {
    id,
    name: `The ${id} company`,
    position: "Engineer",
    startDate: "2020-01",
    isOneLine: false,
    bullets,
    ...facts,
  };
}

export function bankOf(
  work: ResumeBank["work"],
  projects: ResumeBank["projects"] = [],
): ResumeBank {
  return {
    version: "1.0.0",
    modifiedAt: "2026-11-02",
    location: { city: "Springfield", region: "IL", countryCode: "US" },
    work,
    projects,
    summaries: [],
    skills: [],
    education: [],
  };
}

export function askOf(
  id: number,
  name: string,
  label: AskRow["label"],
  kind: AskRow["kind"] = "technology",
): AskRow {
  return {
    id,
    deep_read_id: 1,
    position: id,
    name,
    is_other: 0,
    kind,
    label,
    quotes: "[]",
  };
}

// A done save read with these asks, and its facts.
export function readOf(
  asks: readonly AskRow[] = [],
  facts: Partial<DeepReadRow> = {},
): PostingRead {
  return {
    latest: {
      id: 1,
      posting_id: 1,
      kind: "save",
      state: "done",
      model: "claude-opus-5-6",
      skill_list_version: 1,
      text_hash: "hash",
      is_ai_focused: 0,
      knockouts: "[]",
      instructions: "[]",
      last_error: null,
      framework_lead: "react",
      job_group: "senior_frontend",
      clean_title: "Senior Frontend Engineer",
      created_at: "2026-12-23T12:00:00.000Z",
      ...facts,
    },
    asks,
  };
}

// The reason says which pair it is of.
export function gradeOf(
  askId: number,
  bulletKey: string,
  match: PickGrade["match"],
): PickGrade {
  const reason =
    match === "none" ? null : `${bulletKey} is ${match} for ${String(askId)}.`;
  return { askId, bulletKey, match, reason };
}

export function proofOf(technology: string, countsFor: string): TechnologyPair {
  return { technology, countsFor, strength: "proof", isBothWays: false };
}

export function closeOf(technology: string, countsFor: string): TechnologyPair {
  return { technology, countsFor, strength: "close", isBothWays: false };
}

export function rulesOf(...pairs: TechnologyPair[]): TechnologyRules {
  return { pairs, swaps: [] };
}

export function inputOf(
  bank: ResumeBank,
  asks: readonly AskRow[],
  grades: readonly PickGrade[] = [],
  rules: TechnologyRules = technologyRulesOf([]),
): PickInput {
  return { bank, asks, grades, rules, frameworkLead: "react", now: NOW };
}

export function pick(...parts: Parameters<typeof inputOf>): Picking {
  return pickBullets(inputOf(...parts));
}

// The bullets on the page, in order, each once.
export function pageOf({ bullets }: Picking): string[] {
  const keys = bullets
    .filter(({ placement }) => placement === "page")
    .map(({ bulletKey }) => bulletKey);
  return [...new Set(keys)];
}

export function rowsOf({ bullets }: Picking, bulletKey: string) {
  return bullets.filter((row) => row.bulletKey === bulletKey);
}
