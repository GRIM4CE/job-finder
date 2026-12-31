// What Improve your skills shows: a sentence on its card, or the tiles in their
// two groups, and what an open tile says of its jobs. No database.
import { quotesOf } from "@job-finder/database/deep-read-queries";
import type { StrengthDotProps } from "@job-finder/design-system/strength-dot";
import type { TileBoxes } from "@job-finder/design-system/tile";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";
import { LABEL_ROWS, STRENGTH_OF_LABEL } from "../posting-asks/asks-state.ts";
import { type BulletTags, missedWordsOf } from "../resume-tab/resume-gaps.ts";
import { tileBoxesOf } from "../skill-tiles/tile-rows.ts";
import { keyOf, type RankedSkill } from "./growth-ranking.ts";

export const GROWTH_PATH = "/profile/growth";
export const NO_RESUMES_TEXT = "No resumes built yet.";
export const NOTHING_MISSING_TEXT = "Nothing is missing on your resumes.";
// A skill more jobs than this ask for shows counts, not dots (record 0168).
const MOST_JOBS_SHOWN_AS_DOTS = 10;
// A skill this many jobs or more ask for is a large tile.
const LEAST_JOBS_FOR_A_LARGE_TILE = 2;

type Strength = StrengthDotProps["strength"];

const GROUPS = [
  ["technology", "Learn on your own"],
  ["skill", "Learn on the job"],
] as const;

const LABEL_WORDS = new Map(LABEL_ROWS);

// The three labels, each with its dot's shade and its word.
export const LABEL_DOTS = LABEL_ROWS.map(([label, word]) => ({
  strength: STRENGTH_OF_LABEL[label],
  word,
}));

export type LabelCount = (typeof LABEL_DOTS)[number] & {
  readonly count: number;
};

export type Dot = {
  readonly postingId: number;
  readonly strength: Strength;
  // The first of its label, after another label's.
  readonly isNewLabel: boolean;
};

export type SkillTile = {
  readonly key: string;
  readonly skill: RankedSkill;
  // Only a large tile has boxes.
  readonly boxes: TileBoxes | undefined;
  // One for each job, those of one label together.
  readonly dots: readonly Dot[];
  // Shown in place of the dots, and undefined when the dots are shown.
  readonly counts: readonly LabelCount[] | undefined;
  // The name, and the dots or counts in words.
  readonly spokenName: string;
};

export type SkillGroup = {
  readonly kind: RankedSkill["kind"];
  readonly title: string;
  readonly large: readonly SkillTile[];
  readonly small: readonly SkillTile[];
};

export type GrowthState =
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "tiles"; readonly groups: readonly SkillGroup[] };

export type JobRow = {
  readonly postingId: number;
  readonly title: string;
  readonly company: string;
  readonly strength: Strength;
  readonly labelWord: string;
  // The posting's first line behind the ask.
  readonly line: string | undefined;
};

// A label with no job is left out.
export function labelCountsOf({ jobs }: RankedSkill): LabelCount[] {
  return LABEL_DOTS.map((entry) => ({
    ...entry,
    count: jobs.filter(
      ({ label }) => STRENGTH_OF_LABEL[label] === entry.strength,
    ).length,
  })).filter(({ count }) => count > 0);
}

function dotsOf({ jobs }: RankedSkill): Dot[] {
  return jobs.map(({ postingId, label }, place) => ({
    postingId,
    strength: STRENGTH_OF_LABEL[label],
    isNewLabel: place > 0 && jobs[place - 1].label !== label,
  }));
}

function skillTileOf(
  skill: RankedSkill,
  boxes: TileBoxes | undefined,
): SkillTile {
  const counts = labelCountsOf(skill);
  const words = counts.map(({ count, word }) => `${String(count)} ${word}`);
  return {
    key: keyOf(skill.kind, skill.clearedName),
    skill,
    boxes,
    dots: dotsOf(skill),
    counts: skill.jobs.length > MOST_JOBS_SHOWN_AS_DOTS ? counts : undefined,
    spokenName: [skill.name, ...words].join(", "),
  };
}

// The skills of one group, each size in the order given. A large tile's share
// is its jobs out of all those counted.
function skillGroupOf(
  skills: readonly RankedSkill[],
  jobCount: number,
): Pick<SkillGroup, "large" | "small"> {
  const isLarge = ({ jobs }: RankedSkill) =>
    jobs.length >= LEAST_JOBS_FOR_A_LARGE_TILE;
  const large = skills.filter(isLarge);
  const boxes = tileBoxesOf(large.map(({ jobs }) => jobs.length / jobCount));
  return {
    large: large.map((skill, place) => skillTileOf(skill, boxes[place])),
    small: skills
      .filter((skill) => !isLarge(skill))
      .map((skill) => skillTileOf(skill, undefined)),
  };
}

type GrowthInput = {
  // What rankedSkillsOf returns.
  readonly skills: readonly RankedSkill[];
  // The saved jobs with a built resume, those dismissed left out.
  readonly jobCount: number;
};

export function growthStateOf({ skills, jobCount }: GrowthInput): GrowthState {
  if (skills.length === 0) {
    const text = jobCount > 0 ? NOTHING_MISSING_TEXT : NO_RESUMES_TEXT;
    return { kind: "message", text };
  }
  // A group with no skill is left out.
  const groups = GROUPS.map(([kind, title]) => {
    const own = skills.filter((skill) => skill.kind === kind);
    return { kind, title, ...skillGroupOf(own, jobCount) };
  }).filter(({ large, small }) => large.length + small.length > 0);
  return { kind: "tiles", groups };
}

// The words after the count, which is set in bold.
export function countLineWordsOf(jobCount: number): string {
  const noun = jobCount === 1 ? "job" : "jobs";
  return `saved ${noun}. Each dot is a job that asks for it.`;
}

export function jobRowsOf({ jobs }: RankedSkill): JobRow[] {
  return jobs.map((job) => ({
    postingId: job.postingId,
    title: job.title,
    company: job.company,
    strength: STRENGTH_OF_LABEL[job.label],
    labelWord: LABEL_WORDS.get(job.label) ?? "",
    line: postingLinesOf(quotesOf(job), job.description).at(0),
  }));
}

// The words the closest bullet has on its resume, or would have. The tags are
// those of the copy of the bank that resume was built from.
export function closestWordsOf(
  { closest }: RankedSkill,
  tags: BulletTags,
): string | undefined {
  const near = closest?.closest;
  if (closest === undefined || near === undefined) {
    return undefined;
  }
  return near.placement === "page"
    ? near.words
    : missedWordsOf(near.row, closest, tags);
}
