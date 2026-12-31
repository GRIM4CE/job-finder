// Which lines of the bank show the duties and people skills a job asks for, or
// the names of the skill list, as a model judges them (records 0137 and 0178).
// No database.
import {
  askClaude,
  UnusableAnswerError,
} from "@job-finder/anthropic-client/ask-claude";
import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { neutralizeTags } from "@job-finder/anthropic-client/prompt-tags";
import type {
  BankBulletRow,
  NewBulletGrade,
} from "@job-finder/database/bullet-grade-queries";
import type { AskRow } from "@job-finder/database/deep-read-queries";
import type { NewSkillRating } from "@job-finder/database/skill-rating-queries";
import type {
  ResumeBank,
  ResumeBullet,
} from "@job-finder/portfolio-client/resume-bank";
import type { Skill } from "@job-finder/posting-reading/skill-list";
import { isObject } from "@job-finder/utilities/type-checks";
import { bankEntriesOf } from "./bank-entries.ts";
import {
  ANSWER_MATCHES,
  GRADING_PROMPT,
  GRADING_SCHEMA,
  SKILL_RATING_PROMPT,
} from "./grading-prompt.ts";

export const BULLET_GRADING_MODEL = "claude-opus-5-6";
const MAX_TOKENS = 32_000;

// What each bullet is compared with: a name, and the lines that say what it
// means.
type AskedLines = {
  readonly name: string;
  readonly lines: readonly string[];
};

// Its lines are the posting's behind the ask.
export type AskToGrade = Pick<AskRow, "id" | "name"> & AskedLines;

export type BulletToGrade = Pick<BankBulletRow, "id" | "text">;

// A grade as picking reads it, the bullet by its id in the file.
export type PickGrade = Omit<NewBulletGrade, "bankBulletId"> & {
  readonly bulletKey: string;
};

export type GradingInput<Ask extends AskedLines = AskToGrade> = {
  readonly asks: readonly Ask[];
  readonly bullets: readonly BulletToGrade[];
};

type PairMatch<Ask> = Pick<
  NewBulletGrade,
  "bankBulletId" | "match" | "reason"
> & {
  readonly ask: Ask;
};

type AnswerMatch = {
  readonly ask: number;
  readonly bullet: number;
  readonly match: (typeof ANSWER_MATCHES)[number];
  readonly reason: string;
};

// The bullets of the bank that can go on a resume: those of the jobs that are
// not one line, and of the projects.
export function gradableBulletsOf(bank: ResumeBank): readonly ResumeBullet[] {
  return bankEntriesOf(bank).flatMap(({ bullets }) => bullets);
}

// The posting's words are untrusted input (record 0004). Both lists are
// numbered from 1.
function userTextOf({ asks, bullets }: GradingInput<AskedLines>): string {
  const safe = (text: string) => neutralizeTags(text, ["asks"]);
  const askLines = asks.flatMap(({ name, lines }, index) => [
    `${String(index + 1)}. ${safe(name)}`,
    ...lines.map((line) => `   - ${safe(line)}`),
  ]);
  const bulletLines = bullets.map(
    ({ text }, index) => `${String(index + 1)}. ${text}`,
  );
  return ["<asks>", ...askLines, "</asks>", "", "BULLETS", ...bulletLines].join(
    "\n",
  );
}

function isAnswerMatch(value: unknown): value is AnswerMatch {
  return (
    isObject(value) &&
    Number.isInteger(value.ask) &&
    Number.isInteger(value.bullet) &&
    ANSWER_MATCHES.some((match) => match === value.match) &&
    typeof value.reason === "string"
  );
}

function isAnswer(
  value: unknown,
): value is { readonly matches: readonly AnswerMatch[] } {
  return (
    isObject(value) &&
    Array.isArray(value.matches) &&
    value.matches.every(isAnswerMatch)
  );
}

// A match for each pair sent: the answer's first for it, or else none. A number
// that was not sent names no pair, so it is dropped.
function pairMatchesOf<Ask extends AskedLines>(
  matches: readonly AnswerMatch[],
  { asks, bullets }: GradingInput<Ask>,
): PairMatch<Ask>[] {
  // A later entry of a map's takes the place of an earlier one.
  const found = new Map(
    matches
      .toReversed()
      .map((match) => [`${match.ask} ${match.bullet}`, match]),
  );
  return asks.flatMap((ask, askIndex) =>
    bullets.map((bullet, bulletIndex) => {
      const match = found.get(`${askIndex + 1} ${bulletIndex + 1}`);
      return {
        ask,
        bankBulletId: bullet.id,
        match: match?.match ?? "none",
        reason: match?.reason ?? null,
      };
    }),
  );
}

// One call for every ask against every bullet given. Throws UnusableAnswerError
// when the answer cannot be used.
async function judgeBullets<Ask extends AskedLines>(
  client: ClaudeClient,
  system: string,
  input: GradingInput<Ask>,
): Promise<PairMatch<Ask>[]> {
  const answer = await askClaude(client, {
    feature: "bullet_grading",
    model: BULLET_GRADING_MODEL,
    effort: "medium",
    maxTokens: MAX_TOKENS,
    system,
    userText: userTextOf(input),
    schema: GRADING_SCHEMA,
  });
  if (!isAnswer(answer)) {
    throw new UnusableAnswerError("Claude's answer is not a grading.");
  }
  return pairMatchesOf(answer.matches, input);
}

export async function gradeBullets(
  client: ClaudeClient,
  input: GradingInput,
): Promise<NewBulletGrade[]> {
  const matches = await judgeBullets(client, GRADING_PROMPT, input);
  return matches.map(({ ask, ...match }) => ({ askId: ask.id, ...match }));
}

// What a stored rating names a skill of the list by: its AskedSkill.key.
export function skillKeyOf(name: string): string {
  return `skill:${name}`;
}

// Each name of the skill list is asked for with its meaning as its one line.
export async function rateBullets(
  client: ClaudeClient,
  {
    skills,
    bullets,
  }: {
    readonly skills: readonly Skill[];
    readonly bullets: readonly BulletToGrade[];
  },
): Promise<NewSkillRating[]> {
  const asks = skills.map(({ name, meaning }) => ({ name, lines: [meaning] }));
  const matches = await judgeBullets(client, SKILL_RATING_PROMPT, {
    asks,
    bullets,
  });
  return matches.map(({ ask, ...match }) => ({
    skillKey: skillKeyOf(ask.name),
    ...match,
  }));
}
