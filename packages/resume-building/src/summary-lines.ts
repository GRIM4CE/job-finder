// The summary of a resume, an opening line and the two best results for the job,
// and each job's description, all from the bank's summary lines. No model.
import type {
  FrameworkLead,
  PostingRead,
} from "@job-finder/database/deep-read-queries";
import type { ResumeOpening } from "@job-finder/database/resume-queries";
import {
  bulletsOf,
  type ResumeBank,
  type ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import {
  isSameTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import {
  gradedMatchesOf,
  levelOf,
  type LineContext,
  type LineMatch,
  matchesOf,
  tagsOf,
} from "./bullet-line.ts";
import {
  askedTechnologiesOf,
  isNamedIn,
  LABEL_RANKS,
  settleBrackets,
  swappedWords,
  wordsOf,
} from "./bullet-wording.ts";
import type { PickGrade } from "./grade-bullets.ts";
import { postingSpellingsOf, swapTweaksOf } from "./posting-spellings.ts";
import { listedSkillsOf } from "./skill-names.ts";

export type SummaryInput = {
  readonly bank: ResumeBank;
  // The save read's row and asks.
  readonly read: PostingRead;
  readonly rules: TechnologyRules;
  // How the bullets show the duties and people skills asked for.
  readonly grades: readonly PickGrade[];
  // The bullets on the page, by their id in the file.
  readonly pageIds: ReadonlySet<string>;
  // The resume's title.
  readonly title: string;
};

type SummaryLine = ResumeBank["summaries"][number];

const RESULT_COUNT = 2;
const NOT_A_LETTER = /[^\p{L}]+/u;
const NOT_A_WORD = /[^\p{L}\p{N}]+/u;
const NO_LABEL_RANK = Object.keys(LABEL_RANKS).length;
// The two frameworks a posting's lead puts in order. With neither, the posting's
// own technologies go first and these fill what is missing.
const LED_FRAMEWORKS: Readonly<Record<FrameworkLead, readonly string[]>> = {
  react: ["React", "Vue"],
  vue: ["Vue", "React"],
  both: ["Vue", "React"],
  neither: [],
};
const FILL_FRAMEWORKS = ["Vue", "React"];
const NAMED_FRAMEWORKS = ["React", "Vue"] as const;
const SLOT_NAMES = 2;

// The group's letters, without the word "and".
function lettersOf(group: string): string {
  return group
    .toLowerCase()
    .split(NOT_A_LETTER)
    .filter((word) => word !== "and")
    .join("");
}

// The length of the longest group inside the job group's letters, or 0.
function fitOf({ groups }: SummaryLine, { read }: SummaryInput): number {
  const jobLetters = lettersOf(read.latest.job_group ?? "");
  const fitting = groups
    .map(lettersOf)
    .filter((letters) => jobLetters.includes(letters));
  return Math.max(0, ...fitting.map((letters) => letters.length));
}

// Everything the line requires is asked for by name, and a line about AI is
// only for a posting about AI.
function isUsable(
  { id, groups, requires = [] }: SummaryLine,
  { read, rules }: SummaryInput,
): boolean {
  const asked = read.asks
    .filter(({ label }) => label !== "mentioned")
    .map(({ name }) => name);
  const isAboutAi = [id, ...groups].some((text) =>
    text.toLowerCase().split(NOT_A_WORD).includes("ai"),
  );
  return (
    requires.every((name) =>
      asked.some((other) => isSameTechnology(other, name, rules.swaps)),
    ) &&
    (!isAboutAi || read.latest.is_ai_focused === 1)
  );
}

function linesOfKind(input: SummaryInput, kind: string): SummaryLine[] {
  return input.bank.summaries.filter(
    (line) => line.kind === kind && isUsable(line, input),
  );
}

// The longest fitting group, then the file's order.
function bestFitOf(
  lines: readonly SummaryLine[],
  input: SummaryInput,
): SummaryLine | undefined {
  return lines.toSorted(
    (first, second) => fitOf(second, input) - fitOf(first, input),
  )[0];
}

function openingOf(input: SummaryInput): SummaryLine | undefined {
  return bestFitOf(linesOfKind(input, "opening"), input);
}

// The names the slot takes, spelled as the bank has them: the first is
// {framework}, and both are {frameworks}.
function slotNamesOf({ bank, read, rules }: SummaryInput): readonly string[] {
  const listed = listedSkillsOf(bank);
  const heldAs = (name: string) =>
    listed.find((held) => isSameTechnology(held, name, rules.swaps));
  const led = LED_FRAMEWORKS[read.latest.framework_lead ?? "neither"];
  const wanted =
    led.length > 0
      ? led
      : [
          ...askedTechnologiesOf(read.asks).flatMap(
            ({ name }) => heldAs(name) ?? [],
          ),
          ...FILL_FRAMEWORKS,
        ];
  const spelled = wanted.map((name) => heldAs(name) ?? name);
  return [...new Set(spelled)].slice(0, SLOT_NAMES);
}

// What matches are made by, the same as a bullet's.
function contextOf({ read, rules, grades }: SummaryInput) {
  return {
    asks: askedTechnologiesOf(read.asks),
    graded: gradedMatchesOf(read.asks, grades),
    rules,
    frameworkLead: read.latest.framework_lead,
  } satisfies Omit<LineContext, "thisYear">;
}

type Respell = (words: string) => string;

const asWritten: Respell = (words) => words;

// The line with its technology slots filled, its brackets settled by the names
// alone, with no pair read, and then the title, which is never respelled.
function wordedLine(
  { text }: SummaryLine,
  bullet: ResumeBullet | undefined,
  input: SummaryInput,
  respell: Respell = asWritten,
): string {
  const { bank, title } = input;
  const names = slotNamesOf(input);
  const filled = text
    .replaceAll("{frameworks}", () => names.join(" and "))
    .replaceAll("{framework}", () => names[0]);
  const tags = bullet === undefined ? listedSkillsOf(bank) : tagsOf(bullet);
  const context = contextOf(input);
  const byName = { ...context, rules: { ...context.rules, pairs: [] } };
  const tweaks = settleBrackets(filled, tags, byName);
  return wordsOf(filled, tweaks).split("{title}").map(respell).join(title);
}

function bulletOf(
  { bank }: SummaryInput,
  { bulletId }: SummaryLine,
): ResumeBullet | undefined {
  return bulletsOf(bank).find(({ id }) => id === bulletId);
}

// The bullet's best match, its words settled by its brackets alone: the
// neighbor rule is not used here.
function bestMatchOf(
  bullet: ResumeBullet,
  input: SummaryInput,
): LineMatch | undefined {
  const context = contextOf(input);
  const tweaks = settleBrackets(bullet.text, tagsOf(bullet), context);
  return matchesOf(bullet, wordsOf(bullet.text, tweaks), context)[0];
}

// What orders a result, the smaller the better: its bullet on the page, that
// bullet's best match, that ask's label, a fitting group, a headline.
function ranksOf(line: SummaryLine, input: SummaryInput): number[] {
  const bullet = bulletOf(input, line);
  const best = bullet && bestMatchOf(bullet, input);
  return [
    Number(!input.pageIds.has(line.bulletId ?? "")),
    levelOf(best),
    best === undefined ? NO_LABEL_RANK : LABEL_RANKS[best.ask.label],
    Number(fitOf(line, input) === 0),
    Number(line.isHeadline !== true),
  ];
}

// The two best, never two from one bullet. Equal ones keep the file's order.
function resultsOf(input: SummaryInput): SummaryLine[] {
  const ranked = linesOfKind(input, "result")
    .map((line) => ({ line, ranks: ranksOf(line, input) }))
    .toSorted(
      (first, second) =>
        first.ranks
          .map((rank, index) => rank - second.ranks[index])
          .find((difference) => difference !== 0) ?? 0,
    )
    .map(({ line }) => line);
  return ranked
    .filter(
      ({ bulletId }, index) =>
        bulletId === undefined ||
        ranked.findIndex((other) => other.bulletId === bulletId) === index,
    )
    .slice(0, RESULT_COUNT);
}

// What the resume's screen says of its opening. Undefined with none.
export function openingFactsOf(input: SummaryInput): ResumeOpening | undefined {
  const opening = openingOf(input);
  if (opening === undefined) {
    return undefined;
  }
  const words = wordedLine(opening, undefined, input);
  // As the bank spells them, which is how a slot writes them.
  const listed = listedSkillsOf(input.bank);
  const byName = { ...input.rules, pairs: [] };
  const { job_group: jobGroup, framework_lead: frameworkLead } =
    input.read.latest;
  return {
    jobGroup: fitOf(opening, input) > 0 ? jobGroup : null,
    frameworkLead,
    frameworks: NAMED_FRAMEWORKS.filter((name) =>
      isNamedIn(words, name, listed, byName),
    ),
  };
}

// Words of the summary in the posting's spelling. The names of the skill list
// are the longer ones that stay.
function respellingOf({ bank, read, rules }: SummaryInput): Respell {
  const posting = postingSpellingsOf(read.asks, rules.swaps);
  const listed = listedSkillsOf(bank);
  return (words) =>
    swappedWords(
      words,
      swapTweaksOf(words, listed, posting),
      listed,
      posting.swapped,
    );
}

// One paragraph, the opening first. Empty when no line may be used.
export function summaryOf(input: SummaryInput): string {
  const opening = openingOf(input);
  const respell = respellingOf(input);
  const lines = [
    ...(opening === undefined
      ? []
      : [wordedLine(opening, undefined, input, respell)]),
    ...resultsOf(input).map((line) =>
      wordedLine(line, bulletOf(input, line), input, respell),
    ),
  ];
  return lines.join(" ");
}

// The job's company sentence, then its role sentence for the job's group.
// Undefined with neither.
export function descriptionOf(
  input: SummaryInput,
  workId: string,
): string | undefined {
  const linesOfJob = (kind: string) =>
    linesOfKind(input, kind).filter((line) => line.workId === workId);
  const respell = respellingOf(input);
  const sentences = [
    linesOfJob("company").at(0),
    bestFitOf(linesOfJob("role"), input),
  ].flatMap((line) =>
    line === undefined
      ? []
      : [wordedLine(line, bulletOf(input, line), input, respell)],
  );
  return sentences.length === 0 ? undefined : sentences.join(" ");
}
