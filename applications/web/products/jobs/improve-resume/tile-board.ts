// Which tiles show, their order and their size, and the board's sentences. No
// database, and only types from the packages, so the browser can run it.
import type { TileBoxes } from "@job-finder/design-system/tile";
import type {
  AskedSkill,
  AskedSkillGroup,
} from "@job-finder/posting-reading/asked-skills";
import { PERCENT, tileBoxesOf } from "../skill-tiles/tile-rows.ts";

// What a tile needs of an asked skill.
export type BoardSkill = Pick<AskedSkill, "key" | "name" | "group"> & {
  readonly asks: readonly { readonly postingId: number }[];
};

export type BoardTile = {
  readonly key: string;
  readonly name: string;
  // The counted postings that ask for the skill.
  readonly jobCount: number;
  // As written, such as "64%".
  readonly share: string;
};

export type LargeBoardTile = BoardTile & { readonly boxes: TileBoxes };

export type BoardGroup = {
  readonly group: AskedSkillGroup;
  readonly title: string;
  readonly large: readonly LargeBoardTile[];
  // Empty unless everything shows.
  readonly small: readonly BoardTile[];
};

export type TileBoard = {
  readonly countedCount: number;
  // Only the groups with a tile showing.
  readonly groups: readonly BoardGroup[];
  // Whether showing everything would add a tile.
  readonly hasSmallTiles: boolean;
};

const GROUP_TITLES: readonly (readonly [AskedSkillGroup, string])[] = [
  ["work", "The work"],
  ["people", "How you work"],
  ["technology", "Technologies"],
  ["background", "Background"],
];

// A large tile's share is this or more.
const LEAST_LARGE_SHARE = 0.1;

// Multiplied before it is divided, so that a half is exact and rounds up.
function shareTextOf(jobCount: number, countedCount: number): string {
  const percent = Math.round((jobCount * PERCENT) / countedCount);
  return percent === 0 ? "Under 1%" : `${String(percent)}%`;
}

type CountedSkill = BoardSkill & { readonly jobCount: number };

function tileOf(
  { key, name, jobCount }: CountedSkill,
  countedCount: number,
): BoardTile {
  return { key, name, jobCount, share: shareTextOf(jobCount, countedCount) };
}

function largeTilesOf(
  skills: readonly CountedSkill[],
  countedCount: number,
): LargeBoardTile[] {
  const boxes = tileBoxesOf(
    skills.map(({ jobCount }) => jobCount / countedCount),
  );
  return skills.map((skill, place) => ({
    ...tileOf(skill, countedCount),
    boxes: boxes[place],
  }));
}

// Each skill a counted posting asks for, the most asked first, then by name.
function countedSkillsOf(
  skills: readonly BoardSkill[],
  countedPostingIds: readonly number[],
): CountedSkill[] {
  const counted = new Set(countedPostingIds);
  return skills
    .map((skill) => {
      const asking = new Set(skill.asks.map(({ postingId }) => postingId));
      const jobCount = [...asking].filter((id) => counted.has(id)).length;
      return { ...skill, jobCount };
    })
    .filter(({ jobCount }) => jobCount > 0)
    .toSorted(
      (first, second) =>
        second.jobCount - first.jobCount ||
        first.name.localeCompare(second.name),
    );
}

export function tileBoardOf(
  skills: readonly BoardSkill[],
  countedPostingIds: readonly number[],
  isShowingEverything: boolean,
): TileBoard {
  const countedCount = countedPostingIds.length;
  const isLarge = ({ jobCount }: CountedSkill) =>
    jobCount / countedCount >= LEAST_LARGE_SHARE;
  const counted = countedSkillsOf(skills, countedPostingIds);
  const shown = isShowingEverything ? counted : counted.filter(isLarge);
  const groups = GROUP_TITLES.map(([group, title]) => {
    const own = shown.filter((skill) => skill.group === group);
    return {
      group,
      title,
      large: largeTilesOf(own.filter(isLarge), countedCount),
      small: own
        .filter((skill) => !isLarge(skill))
        .map((skill) => tileOf(skill, countedCount)),
    };
  }).filter(({ large, small }) => large.length + small.length > 0);
  const hasSmallTiles = !counted.every(isLarge);
  return { countedCount, groups, hasSmallTiles };
}

const jobNounOf = (count: number): string => (count === 1 ? "job" : "jobs");

// The words after the count, which is set in bold.
export function boardLineWordsOf(countedCount: number): string {
  return `${jobNounOf(countedCount)}. Bigger tiles are asked for more.`;
}

export function askingLineOf(jobCount: number, countedCount: number): string {
  const verb = jobCount === 1 ? "asks" : "ask";
  return `${String(jobCount)} of ${String(countedCount)} ${jobNounOf(countedCount)} ${verb} for it.`;
}
