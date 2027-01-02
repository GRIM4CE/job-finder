// Each job's description, from the bank's summary lines, and what the top of a
// resume shares with it. No model.
import type {
  FrameworkLead,
  PostingRead,
} from "@job-finder/database/deep-read-queries";
import {
  bulletsOf,
  type ResumeBank,
  type ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import {
  isSameTechnology,
  type TechnologyRules,
} from "@job-finder/posting-reading/technology-match";
import { tagsOf } from "./bullet-line.ts";
import {
  askedTechnologiesOf,
  settleBrackets,
  swappedWords,
  type WordingContext,
  wordsOf,
} from "./bullet-wording.ts";
import { postingSpellingsOf, swapTweaksOf } from "./posting-spellings.ts";
import { listedSkillsOf } from "./skill-names.ts";

export type SummaryInput = {
  readonly bank: ResumeBank;
  // The save read's row and asks.
  readonly read: PostingRead;
  readonly rules: TechnologyRules;
  // The resume's title.
  readonly title: string;
};

type SummaryLine = ResumeBank["summaries"][number];
// What says which lines a posting may use.
type UseInput = Pick<SummaryInput, "bank" | "read" | "rules">;

const NOT_A_LETTER = /[^\p{L}]+/u;
const NOT_A_WORD = /[^\p{L}\p{N}]+/u;
// The two frameworks a posting's lead puts in order. With neither, the posting's
// own technologies go first and these fill what is missing.
const LED_FRAMEWORKS: Readonly<Record<FrameworkLead, readonly string[]>> = {
  react: ["React", "Vue"],
  vue: ["Vue", "React"],
  both: ["Vue", "React"],
  neither: [],
};
const FILL_FRAMEWORKS = ["Vue", "React"];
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

// A piece about AI is only for a posting about AI.
export function isAiAllowed(
  { id, groups }: SummaryLine,
  read: PostingRead,
): boolean {
  const isAboutAi = [id, ...groups].some((text) =>
    text.toLowerCase().split(NOT_A_WORD).includes("ai"),
  );
  return !isAboutAi || read.latest.is_ai_focused === 1;
}

// Everything the line requires is asked for by name.
function isUsable(line: SummaryLine, { read, rules }: UseInput): boolean {
  const asked = read.asks
    .filter(({ label }) => label !== "mentioned")
    .map(({ name }) => name);
  return (
    (line.requires ?? []).every((name) =>
      asked.some((other) => isSameTechnology(other, name, rules.swaps)),
    ) && isAiAllowed(line, read)
  );
}

export function linesOfKind(input: UseInput, kind: string): SummaryLine[] {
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

// The name as the skill list spells it. Undefined when the list does not hold it.
export function heldSkillOf(
  bank: ResumeBank,
  name: string,
  { swaps }: TechnologyRules,
): string | undefined {
  return listedSkillsOf(bank).find((held) =>
    isSameTechnology(held, name, swaps),
  );
}

// The names the slot takes, spelled as the bank has them: the first is
// {framework}, and both are {frameworks}.
function slotNamesOf({ bank, read, rules }: SummaryInput): readonly string[] {
  const heldAs = (name: string) => heldSkillOf(bank, name, rules);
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

// What brackets are settled by, the same as a bullet's.
function contextOf({ read, rules }: SummaryInput): WordingContext {
  return {
    asks: askedTechnologiesOf(read.asks),
    rules,
    frameworkLead: read.latest.framework_lead,
  };
}

type Respell = (words: string) => string;

// The line with its technology slots filled, its brackets settled by the names
// alone, with no pair read, and then the title, which is never respelled.
function wordedLine(
  { text }: SummaryLine,
  bullet: ResumeBullet | undefined,
  input: SummaryInput,
  respell: Respell,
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

// Words from the bank in the posting's spelling. The names of the skill list
// are the longer ones that stay.
export function respellingOf({
  bank,
  read,
  rules,
}: Pick<SummaryInput, "bank" | "read" | "rules">): Respell {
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
