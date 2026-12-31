// What is one skill over the saved jobs, what a clear leaves out, the order of
// the list and the closest bullet. No database.
import type { AskLabel } from "@job-finder/database/deep-read-queries";
import type {
  ClearedSkillRow,
  UnprovenAsk,
} from "@job-finder/database/growth-queries";
import type { StrengthDotProps } from "@job-finder/design-system/strength-dot";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import {
  joinedNameOf,
  type TermSwap,
} from "@job-finder/posting-reading/technology-match";
import {
  compareAsks,
  LABEL_RANKS,
} from "@job-finder/resume-building/bullet-wording";

export type RankedSkill = {
  // A technology, or else a duty or people skill.
  readonly kind: StrengthDotProps["kind"];
  // As the tags on the Overview write it.
  readonly name: string;
  // The name its row in cleared_skill holds: the joined name for a technology,
  // the saved name for a skill.
  readonly clearedName: string;
  // One for each job, the ask that counts: by label, then the newest resume
  // first.
  readonly jobs: readonly UnprovenAsk[];
  // The ask whose bullet comes closest. Undefined when none has a bullet.
  readonly closest: UnprovenAsk | undefined;
};

const WEIGHTS: Readonly<Record<AskLabel, number>> = {
  critical: 3,
  required: 2,
  preferred: 1,
  mentioned: 0,
};

function groupedNameOf(
  { kind, name }: UnprovenAsk,
  swaps: readonly TermSwap[],
): string {
  return kind === "technology" ? joinedNameOf(name, swaps) : name;
}

function skillKindOf({ kind }: UnprovenAsk): RankedSkill["kind"] {
  return kind === "technology" ? "technology" : "skill";
}

// One of each skill has one, whatever its asks.
export function keyOf(kind: RankedSkill["kind"], name: string): string {
  return `${kind}:${name}`;
}

function skillKeyOf(ask: UnprovenAsk, swaps: readonly TermSwap[]): string {
  return keyOf(skillKindOf(ask), groupedNameOf(ask, swaps));
}

// Those of a resume built after its skill was cleared, or of a skill never
// cleared. Both times are in one format, so they compare as text.
function unclearedOf(
  asks: readonly UnprovenAsk[],
  swaps: readonly TermSwap[],
  cleared: readonly ClearedSkillRow[],
): UnprovenAsk[] {
  const clearedAt = new Map(
    cleared.map((row) => [keyOf(row.kind, row.name), row.cleared_at]),
  );
  return asks.filter((ask) => {
    const at = clearedAt.get(skillKeyOf(ask, swaps));
    return at === undefined || ask.builtAt > at;
  });
}

function newestFirst(first: UnprovenAsk, second: UnprovenAsk): number {
  return second.resumeId - first.resumeId;
}

// A job counts once: by its heaviest ask, and at a tie the first in the read.
function countedOf(asks: readonly UnprovenAsk[]): UnprovenAsk[] {
  return [...Map.groupBy(asks, ({ resumeId }) => resumeId).values()].map(
    (own) => own.toSorted(compareAsks)[0],
  );
}

// A line on the page, then a missed bullet that comes close, then one that only
// touches.
function distanceOf({ closest }: UnprovenAsk): number {
  if (closest?.placement === "page") {
    return 0;
  }
  return closest?.row.match === "touches" ? 2 : 1;
}

// Over every ask of the skill. At a tie the newest resume's, and within one its
// heaviest ask's.
function closestOf(asks: readonly UnprovenAsk[]): UnprovenAsk | undefined {
  return asks
    .filter(({ closest }) => closest !== undefined)
    .toSorted(
      (first, second) =>
        distanceOf(first) - distanceOf(second) ||
        newestFirst(first, second) ||
        compareAsks(first, second),
    )
    .at(0);
}

function skillOf(
  asks: readonly UnprovenAsk[],
  swaps: readonly TermSwap[],
): RankedSkill {
  const counted = countedOf(asks);
  const newest = counted.toSorted(newestFirst)[0];
  return {
    kind: skillKindOf(newest),
    name: shownNameOf(newest),
    clearedName: groupedNameOf(newest, swaps),
    jobs: counted.toSorted(
      (first, second) =>
        LABEL_RANKS[first.label] - LABEL_RANKS[second.label] ||
        newestFirst(first, second),
    ),
    closest: closestOf(asks),
  };
}

function weightOf({ jobs }: Pick<RankedSkill, "jobs">): number {
  return jobs.reduce((total, { label }) => total + WEIGHTS[label], 0);
}

// The heaviest first, then the one more jobs ask for, then by name.
export function rankedSkillsOf(
  asks: readonly UnprovenAsk[],
  swaps: readonly TermSwap[],
  cleared: readonly ClearedSkillRow[],
): RankedSkill[] {
  const bySkill = Map.groupBy(unclearedOf(asks, swaps, cleared), (ask) =>
    skillKeyOf(ask, swaps),
  );
  const skills = [...bySkill.values()].map((own) => skillOf(own, swaps));
  return skills.toSorted(
    (first, second) =>
      weightOf(second) - weightOf(first) ||
      second.jobs.length - first.jobs.length ||
      first.name.localeCompare(second.name),
  );
}
