// The order of a job's lines, and the neighbors that may not repeat each other.
import {
  isSameTechnology,
  swappedSpellingsOf,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import {
  type BulletLine,
  byMerit,
  compareMatches,
  levelOf,
  type LineContext,
  lineOf,
  matchFor,
  numbersIn,
  tagsOf,
} from "./bullet-line.ts";
import { isWritten } from "./bullet-wording.ts";

// By the line's own ask, then by merit. Of those equal for the first place by
// match and ask, one that can lead goes first.
export function orderedLines(
  lines: readonly BulletLine[],
  context: LineContext,
): BulletLine[] {
  const merit = byMerit(() => 0, context);
  const sorted = lines.toSorted(
    (first, second) =>
      compareMatches(first.matches[0], second.matches[0]) ||
      merit(first, second),
  );
  const leader = sorted.findIndex(
    ({ bullet, matches }) =>
      bullet.canLead && compareMatches(matches[0], sorted[0].matches[0]) === 0,
  );
  return leader > 0 ? [sorted[leader], ...sorted.toSpliced(leader, 1)] : sorted;
}

type Held = {
  // The bullet's own technology tags that the words name.
  readonly technologies: readonly string[];
  readonly numbers: readonly string[];
};

function heldIn(
  words: string,
  { bullet }: BulletLine,
  rules: TechnologyRules,
): Held {
  return {
    technologies: bullet.technology.filter((tag) =>
      isWritten(words, tag, rules),
    ),
    numbers: numbersIn(words, [
      ...tagsOf(bullet),
      ...swappedSpellingsOf(rules.swaps),
    ]),
  };
}

// Whether words of the line hold something the line above holds.
function isRepeating(
  words: string,
  line: BulletLine,
  above: BulletLine,
  { rules }: LineContext,
): boolean {
  const held = heldIn(words, line, rules);
  const heldAbove = heldIn(above.words, above, rules);
  return (
    held.numbers.some((number) => heldAbove.numbers.includes(number)) ||
    held.technologies.some((technology) =>
      heldAbove.technologies.some((other) =>
        isSameTechnology(other, technology, rules.swaps),
      ),
    )
  );
}

// Every ask the line proves is still proven, by it or by another on the page.
function keepsProofs(
  line: BulletLine,
  shorter: BulletLine,
  page: readonly BulletLine[],
): boolean {
  return line.matches
    .filter(({ match }) => match === "full")
    .every(({ ask }) =>
      [shorter, ...page.filter((other) => other !== line)].some(
        (other) => levelOf(matchFor(other, ask)) === 0,
      ),
    );
}

// The line without its optional phrases that hold what is repeated. Undefined
// when that cannot be done.
function shortenedLine(
  line: BulletLine,
  above: BulletLine,
  page: readonly BulletLine[],
  context: LineContext,
): BulletLine | undefined {
  const tweaks = line.tweaks.map((tweak) =>
    tweak.kind === "bracket_kept" &&
    isRepeating(tweak.after, line, above, context)
      ? {
          ...tweak,
          kind: "bracket_dropped" as const,
          after: "",
          cause: "repeated" as const,
        }
      : tweak,
  );
  const shorter = lineOf(line, tweaks, context);
  const isDone =
    !isRepeating(shorter.words, shorter, above, context) &&
    keepsProofs(line, shorter, page);
  return isDone ? shorter : undefined;
}

type Page = {
  // Every job's and project's lines, in the order of the resume.
  readonly lists: readonly (readonly BulletLine[])[];
  readonly context: LineContext;
};

// Goes down one list once: a line that repeats the one above drops the phrase
// that does, or else changes places with the next, or else stays.
function settleList(
  list: BulletLine[],
  others: () => readonly BulletLine[],
  context: LineContext,
): void {
  for (let index = 1; index < list.length; index += 1) {
    const [above, line, next] = [
      list[index - 1],
      list[index],
      list.at(index + 1),
    ];
    if (!isRepeating(line.words, line, above, context)) {
      continue;
    }
    const shorter = shortenedLine(line, above, others(), context);
    if (shorter !== undefined) {
      list[index] = shorter;
    } else if (
      next !== undefined &&
      !isRepeating(next.words, next, above, context)
    ) {
      list[index] = next;
      list[index + 1] = line;
    }
  }
}

export function withoutRepeats({ lists, context }: Page): BulletLine[][] {
  const settled = lists.map((list) => [...list]);
  for (const list of settled) {
    settleList(list, () => settled.flat(), context);
  }
  return settled;
}
