// Which bullet a resume that is too long gives up next (record 0147), and which
// ones a resume with room may be given (record 0158). No database and no model.
import type { AskRow } from "@job-finder/database/deep-read-queries";
import {
  byMerit,
  type BulletLine,
  isPaired,
  type LineContext,
  provenAsksOf,
} from "./bullet-line.ts";
import { compareAsks } from "./bullet-wording.ts";
import { isMustHave, type PickInput, pageLinesOf } from "./pick-bullets.ts";

// The classes in the order they are cut.
const CUT_CLASSES = { allSoft: 0, provesPreferred: 1, provesMustHave: 2 };

function classOf(line: BulletLine): number {
  const proven = provenAsksOf(line);
  if (proven.length === 0) {
    return CUT_CLASSES.allSoft;
  }
  return proven.some(isMustHave)
    ? CUT_CLASSES.provesMustHave
    : CUT_CLASSES.provesPreferred;
}

// Of the line's matches, full or soft.
function heaviestAskOf({ matches }: BulletLine): AskRow {
  return matches.map(({ ask }) => ask).toSorted(compareAsks)[0];
}

// By class, then the lighter ask, then the picker's order of merit reversed.
function byCutOrder(
  context: LineContext,
): (first: BulletLine, second: BulletLine) => number {
  const merit = byMerit(() => 0, context);
  return (first, second) =>
    classOf(first) - classOf(second) ||
    compareAsks(heaviestAskOf(second), heaviestAskOf(first)) ||
    merit(second, first);
}

// The file's id of the weakest bullet on the page that may still be cut. A
// latest job's last bullet stays, and so does the only proof of a must-have.
export function nextCutOf(input: PickInput): string | undefined {
  const { context, page, isNeverCut } = pageLinesOf(input);
  return page
    .flat()
    .filter(({ matches }) => matches.length > 0)
    .toSorted(byCutOrder(context))
    .find(({ bullet }) => !isNeverCut(bullet.id))?.bullet.id;
}

// Whether a bullet off the page has one it is paired with on the page, so that
// a resume with room may not be given it (record 0159).
export function isPairOnPage(input: PickInput, bulletId: string): boolean {
  const { page, offPage } = pageLinesOf(input);
  return offPage.some(
    ({ bullet }) =>
      bullet.id === bulletId &&
      page.flat().some((line) => isPaired(line.bullet, bullet)),
  );
}

// The most asks fully proven, then the heavier of the heaviest ones, then the
// picker's order of merit. Both lines prove one or more.
function byFillOrder(
  context: LineContext,
): (first: BulletLine, second: BulletLine) => number {
  const merit = byMerit(() => 0, context);
  const heaviestOf = (asks: readonly AskRow[]) => asks.toSorted(compareAsks)[0];
  return (first, second) => {
    const mine = provenAsksOf(first);
    const theirs = provenAsksOf(second);
    return (
      theirs.length - mine.length ||
      compareAsks(heaviestOf(mine), heaviestOf(theirs)) ||
      merit(first, second)
    );
  };
}

// The file's ids of the bullets off the page that fully prove an ask, the first
// to add first.
export function fillOrderOf(input: PickInput): string[] {
  const { context, offPage } = pageLinesOf(input);
  return offPage
    .filter((line) => provenAsksOf(line).length > 0)
    .toSorted(byFillOrder(context))
    .map(({ bullet }) => bullet.id);
}
