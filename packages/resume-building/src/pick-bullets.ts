// Which bullets of the bank go on the page for a read of a posting, in what
// order and worded how. No database and no model.
import {
  type AskLabel,
  type AskRow,
  type FrameworkLead,
  quotesOf,
} from "@job-finder/database/deep-read-queries";
import type {
  AskCoverage,
  NewResumeBullet,
} from "@job-finder/database/resume-queries";
import {
  bulletsOf,
  type ResumeBank,
} from "@job-finder/portfolio-client/resume-bank";
import {
  isDegreeAskMet,
  type OwnerFacts,
  ownerFactsOf,
} from "@job-finder/posting-reading/knockout-warnings";
import type { TechnologyRules } from "@job-finder/posting-reading/technology-match";
import { bankEntriesOf, type BankEntry } from "./bank-entries.ts";
import {
  type BulletLine,
  byMerit,
  gradedMatchesOf,
  isPaired,
  levelOf,
  type LineContext,
  lineOf,
  type LineMatch,
  matchFor,
  provenAsksOf,
  tagsOf,
} from "./bullet-line.ts";
import {
  askedTechnologiesOf,
  settleBrackets,
  weighedAsksOf,
} from "./bullet-wording.ts";
import type { PickGrade } from "./grade-bullets.ts";
import { orderedLines, withoutRepeats } from "./line-order.ts";
import {
  type PostingSpellings,
  postingSpellingsOf,
  swapTweaksOf,
} from "./posting-spellings.ts";
import { isYearsAskMet } from "./years-ask.ts";

// One for each row of resume_bullet, the bullet named by its id in the file.
export type PickedBullet = Omit<NewResumeBullet, "bankBulletId"> & {
  readonly bulletKey: string;
};

export type PickedAsk = {
  readonly askId: number;
  readonly coverage: AskCoverage;
};

export type PickInput = {
  readonly bank: ResumeBank;
  // Every ask of the save read.
  readonly asks: readonly AskRow[];
  // How the bullets show the duties and people skills asked for.
  readonly grades: readonly PickGrade[];
  readonly rules: TechnologyRules;
  readonly frameworkLead: FrameworkLead | null;
  readonly now: Date;
  // The bullets taken off the page after the pick, by their id in the file.
  readonly cutKeys?: ReadonlySet<string>;
  // The bullets put on the page after the pick, by their id in the file.
  readonly addedKeys?: ReadonlySet<string>;
};

export type Picking = {
  readonly bullets: PickedBullet[];
  readonly asks: PickedAsk[];
  // What each bullet matches, on the page or off it, by its id in the file.
  readonly matches: ReadonlyMap<string, readonly LineMatch[]>;
};

// What a row is picked for, or came closest to.
type RowMatch = Pick<LineMatch, "ask" | "reason"> & {
  readonly match: NonNullable<PickedBullet["match"]>;
};

const MAIN_JOBS = 2;
const MAIN_JOB_LINES = 3;
const SOFT_LEVEL = 1;
const MUST_HAVE_LABELS: ReadonlySet<AskLabel> = new Set([
  "critical",
  "required",
]);
// The two names of the skill list that the bank itself can prove.
const YEARS_ASK = "professional experience";
const DEGREE_ASK = "degree or education";

export const isMustHave = ({ label }: Pick<AskRow, "label">) =>
  MUST_HAVE_LABELS.has(label);

function contextOf(input: PickInput): LineContext {
  return {
    asks: askedTechnologiesOf(input.asks),
    graded: gradedMatchesOf(input.asks, input.grades),
    rules: input.rules,
    frameworkLead: input.frameworkLead,
    thisYear: input.now.getUTCFullYear(),
  };
}

// The entries are in the page's order, which is not the file's.
function linesOfEntries(
  bank: ResumeBank,
  entries: readonly BankEntry[],
  context: LineContext,
): BulletLine[][] {
  const places = new Map(bulletsOf(bank).map(({ id }, place) => [id, place]));
  return entries.map(({ key, bullets }) =>
    bullets.map((bullet) => {
      const order = places.get(bullet.id) ?? 0;
      const tweaks = settleBrackets(bullet.text, tagsOf(bullet), context);
      return lineOf({ bullet, entryKey: key, order }, tweaks, context);
    }),
  );
}

// The best line that matches the ask at least softly.
function bestFor(
  lines: readonly BulletLine[],
  ask: AskRow,
  context: LineContext,
  pickedIds?: ReadonlySet<string>,
): BulletLine | undefined {
  const level = (line: BulletLine) => levelOf(matchFor(line, ask));
  return lines
    .filter((line) => level(line) <= SOFT_LEVEL)
    .toSorted(byMerit(level, context, pickedIds))[0];
}

// The lists of the two latest jobs.
function mainJobsOf<List>(
  lists: readonly List[],
  entries: readonly BankEntry[],
): List[] {
  return lists.filter((_, index) => entries[index].isJob).slice(0, MAIN_JOBS);
}

// Fills each of the two latest jobs up to three with its best other bullets
// that match an ask. One that would have no bullet keeps its best.
function fillMainJobs(
  lists: readonly (readonly BulletLine[])[],
  entries: readonly BankEntry[],
  context: LineContext,
  pickedIds: Set<string>,
): void {
  const level = (line: BulletLine) => levelOf(line.matches[0]);
  for (const lines of mainJobsOf(lists, entries)) {
    const others = lines
      .filter(({ bullet }) => !pickedIds.has(bullet.id))
      .toSorted(byMerit(level, context));
    const matching = others.filter((line) => level(line) <= SOFT_LEVEL);
    const picked = lines.length - others.length;
    const wanted = Math.max(0, MAIN_JOB_LINES - picked);
    const added = matching.slice(0, wanted);
    const hasNone = picked === 0 && added.length === 0;
    for (const { bullet } of hasNone ? others.slice(0, 1) : added) {
      pickedIds.add(bullet.id);
    }
  }
}

function pickedIdsOf(
  lists: readonly (readonly BulletLine[])[],
  entries: readonly BankEntry[],
  asks: readonly AskRow[],
  context: LineContext,
): ReadonlySet<string> {
  const lines = lists.flat();
  const pickedIds = new Set<string>();
  for (const ask of asks) {
    const best = bestFor(lines, ask, context, pickedIds);
    if (best !== undefined) {
      pickedIds.add(best.bullet.id);
    }
  }
  fillMainJobs(lists, entries, context, pickedIds);
  return pickedIds;
}

function rowOf(
  line: BulletLine,
  placement: PickedBullet["placement"],
  position: number,
  match: RowMatch | undefined,
): PickedBullet {
  return {
    bulletKey: line.bullet.id,
    entryKey: line.entryKey,
    placement,
    position,
    tweaks: line.tweaks,
    askId: match?.ask.id ?? null,
    match: match?.match ?? null,
    reason: match?.reason ?? null,
  };
}

// A line on the page has a row for each ask it matches, its own first, or one
// row with none.
function pageRows(lists: readonly (readonly BulletLine[])[]): PickedBullet[] {
  return lists.flatMap((lines) =>
    lines.flatMap((line, index) => {
      const matches = line.matches.length > 0 ? line.matches : [undefined];
      return matches.map((match) => rowOf(line, "page", index + 1, match));
    }),
  );
}

// The best line that only touches the ask, with its grade's words.
function touchingRow(
  lines: readonly BulletLine[],
  ask: AskRow,
  grades: readonly PickGrade[],
  context: LineContext,
): PickedBullet[] {
  const reasons = new Map(
    grades
      .filter(({ askId, match }) => askId === ask.id && match === "touches")
      .map(({ bulletKey, reason }) => [bulletKey, reason]),
  );
  const best = lines
    .filter(({ bullet }) => reasons.has(bullet.id))
    .toSorted(byMerit(() => 0, context))
    .at(0);
  if (best === undefined) {
    return [];
  }
  const reason = reasons.get(best.bullet.id) ?? null;
  return [rowOf(best, "missed", 0, { ask, match: "touches", reason })];
}

// For each ask, the best bullet left off the page that matches it, or else the
// best that touches it.
function missedRows(
  lines: readonly BulletLine[],
  asks: readonly AskRow[],
  grades: readonly PickGrade[],
  context: LineContext,
): PickedBullet[] {
  return asks.flatMap((ask) => {
    const best = bestFor(lines, ask, context);
    return best === undefined
      ? touchingRow(lines, ask, grades, context)
      : [rowOf(best, "missed", 0, matchFor(best, ask))];
  });
}

// Job dates prove the years an ask states, and education proves a degree, or
// years where the posting accepts them. Every other ask goes by its bullets.
function isShownByBank(ask: AskRow, facts: OwnerFacts): boolean {
  if (ask.kind === "technology" || ask.is_other === 1) {
    return false;
  }
  if (ask.name === YEARS_ASK) {
    return isYearsAskMet(quotesOf(ask), facts.yearsOfExperience);
  }
  return ask.name === DEGREE_ASK && isDegreeAskMet(quotesOf(ask), facts);
}

function coverageOf(
  ask: AskRow,
  page: readonly BulletLine[],
  facts: OwnerFacts,
): AskCoverage {
  const matches = page.flatMap((line) =>
    line.matches.filter((match) => match.ask.id === ask.id),
  );
  const isProven =
    matches.some(({ match }) => match === "full") || isShownByBank(ask, facts);
  if (isProven) {
    return "proven";
  }
  return matches.length > 0 ? "soft" : "none";
}

// The line with the swaps after its brackets. Its words stay those it was picked
// and ordered by.
function withSwapTweaks(
  line: BulletLine,
  posting: PostingSpellings,
): BulletLine {
  const swapped = swapTweaksOf(line.words, tagsOf(line.bullet), posting);
  return { ...line, tweaks: [...line.tweaks, ...swapped] };
}

// What the page of a set of bullets is made from.
type Layout = {
  readonly context: LineContext;
  readonly entries: readonly BankEntry[];
  readonly lists: readonly (readonly BulletLine[])[];
  readonly facts: OwnerFacts;
  // The Critical and Required asks.
  readonly mustHaves: readonly AskRow[];
};

// Each job's and project's lines of these bullets, in their order on the page.
function pageOfIds(
  { context, lists }: Layout,
  ids: ReadonlySet<string>,
): BulletLine[][] {
  const isOnPage = ({ bullet }: BulletLine) => ids.has(bullet.id);
  return withoutRepeats({
    lists: lists.map((lines) => orderedLines(lines.filter(isOnPage), context)),
    context,
  });
}

// Whether a build never takes the bullet off a page of these: it is the
// last of one of the two latest jobs, or a must-have is proven only with it.
function isNeverCut(
  layout: Layout,
  ids: ReadonlySet<string>,
  bulletId: string,
): boolean {
  const { entries, facts, mustHaves } = layout;
  const page = pageOfIds(layout, ids);
  const without = new Set([...ids].filter((id) => id !== bulletId));
  const left = pageOfIds(layout, without).flat();
  const isProven = (ask: AskRow, lines: readonly BulletLine[]) =>
    coverageOf(ask, lines, facts) === "proven";
  return (
    mainJobsOf(page, entries).some(
      (lines) => lines.length === 1 && lines[0].bullet.id === bulletId,
    ) ||
    mustHaves.some((ask) => isProven(ask, page.flat()) && !isProven(ask, left))
  );
}

// The one that fully proves more asks first, then the picker's order of merit.
function byStrength(
  context: LineContext,
): (first: BulletLine, second: BulletLine) => number {
  const merit = byMerit(() => 0, context);
  return (first, second) =>
    provenAsksOf(second).length - provenAsksOf(first).length ||
    merit(first, second);
}

// The pick with its pairs settled, from the strongest bullet down: one goes when
// a bullet it is paired with has stayed, unless it is never cut.
function withoutPairs(
  layout: Layout,
  pickedIds: ReadonlySet<string>,
): ReadonlySet<string> {
  const left = new Set(pickedIds);
  const kept: BulletLine["bullet"][] = [];
  const picked = layout.lists
    .flat()
    .filter(({ bullet }) => pickedIds.has(bullet.id));
  for (const { bullet } of picked.toSorted(byStrength(layout.context))) {
    const hasKeptPair = kept.some((other) => isPaired(bullet, other));
    if (hasKeptPair && !isNeverCut(layout, left, bullet.id)) {
      left.delete(bullet.id);
    } else {
      kept.push(bullet);
    }
  }
  return left;
}

// The lines of the page, a list for each job and project: the pick with its
// pairs settled, with those added and without those cut.
export function pageLinesOf(input: PickInput) {
  const context = contextOf(input);
  const asks = weighedAsksOf(input.asks);
  const entries = bankEntriesOf(input.bank);
  const lists = linesOfEntries(input.bank, entries, context);
  const facts = ownerFactsOf(input.bank, input.now);
  const mustHaves = asks.filter(isMustHave);
  const layout = { context, entries, lists, facts, mustHaves };
  const picked = pickedIdsOf(lists, entries, asks, context);
  const settled = withoutPairs(layout, picked);
  const ids = new Set(
    [...settled, ...(input.addedKeys ?? [])].filter(
      (id) => input.cutKeys?.has(id) !== true,
    ),
  );
  const page = pageOfIds(layout, ids);
  const lines = lists.flat();
  return {
    context,
    asks,
    facts,
    // Each bullet's line as it was matched, before any page.
    lines,
    page,
    offPage: lines.filter(({ bullet }) => !ids.has(bullet.id)),
    // Of this page.
    isNeverCut: (bulletId: string) => isNeverCut(layout, ids, bulletId),
  };
}

export function pickBullets(input: PickInput): Picking {
  const { context, asks, facts, lines, page, offPage } = pageLinesOf(input);
  const posting = postingSpellingsOf(input.asks, input.rules.swaps);
  const spelled = (line: BulletLine) => withSwapTweaks(line, posting);
  return {
    bullets: [
      ...pageRows(page.map((lines) => lines.map(spelled))),
      ...missedRows(offPage.map(spelled), asks, input.grades, context),
    ],
    asks: input.asks
      .filter(({ label }) => label !== "mentioned")
      .map((ask) => ({
        askId: ask.id,
        coverage: coverageOf(ask, page.flat(), facts),
      })),
    matches: new Map(lines.map((line) => [line.bullet.id, line.matches])),
  };
}
