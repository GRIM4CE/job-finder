import {
  askClaude,
  type ClaudeRequest,
  UnusableAnswerError,
} from "@job-finder/anthropic-client/ask-claude";
import type { ClaudeClient } from "@job-finder/anthropic-client/claude-client";
import { neutralizeTags } from "@job-finder/anthropic-client/prompt-tags";
import type {
  AskKind,
  AskLabel,
  Instruction,
  Knockout,
  KnockoutKind,
  NewAsk,
} from "@job-finder/database/deep-read-queries";
import type { PostingReader } from "@job-finder/database/posting-reader-queries";
import { isObject, isTextList } from "@job-finder/utilities/type-checks";
import { isOnlyAnExample, labelOf, placesOf } from "./ask-label.ts";
import { findQuote } from "./posting-text.ts";
import {
  ASK_TYPES,
  KNOCKOUT_KINDS,
  READER_LABELS,
  READING_SCHEMA,
  SKILL_VALUES,
  SYSTEM_PROMPT,
} from "./reading-prompt.ts";

export const POSTING_READER_MODELS: Readonly<Record<PostingReader, string>> = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-6",
};
// In the tests of the wording the largest read took 16,645.
const MAX_TOKENS = 32_000;

type ReaderLabel = (typeof READER_LABELS)[number];
type AskType = (typeof ASK_TYPES)[number];

const KINDS: Readonly<Record<AskType, AskKind>> = {
  technology: "technology",
  experience: "duty",
  people: "people",
};

// An ask with the label the reader gave it.
export type ReaderAsk = {
  readonly name: string;
  readonly kind: AskKind;
  readonly isOther: boolean;
  readonly label: ReaderLabel;
  readonly quotes: readonly string[];
};

export type PostingReading = {
  readonly asks: readonly NewAsk[];
  readonly isAiFocused: boolean;
  readonly knockouts: readonly Knockout[];
  readonly instructions: readonly Instruction[];
};

export type ReadablePosting = {
  readonly title: string;
  readonly company: string;
  readonly description: string;
};

type AnswerAsk = {
  readonly name: string;
  readonly label: ReaderLabel;
  readonly type: AskType;
  readonly quotes: readonly string[];
  readonly skill: string;
};

type AnswerKnockout = {
  readonly kind: KnockoutKind;
  readonly requirement: string;
  readonly years: number;
  readonly quote: string;
};

// The AI flag keeps the schema's name, so the type does not name it.
type Answer = Readonly<Record<string, unknown>> & {
  readonly asks: readonly AnswerAsk[];
  readonly knockouts: readonly AnswerKnockout[];
  readonly apply_directions: readonly string[];
  readonly shady_requests: readonly string[];
};

export function isOneOf(values: readonly string[], value: unknown): boolean {
  return typeof value === "string" && values.includes(value);
}

function isAnswerAsk(value: unknown): value is AnswerAsk {
  return (
    isObject(value) &&
    typeof value.name === "string" &&
    isOneOf(READER_LABELS, value.label) &&
    isOneOf(ASK_TYPES, value.type) &&
    isTextList(value.quotes) &&
    isOneOf(SKILL_VALUES, value.skill)
  );
}

function isAnswerKnockout(value: unknown): value is AnswerKnockout {
  return (
    isObject(value) &&
    isOneOf(KNOCKOUT_KINDS, value.kind) &&
    typeof value.requirement === "string" &&
    Number.isInteger(value.years) &&
    typeof value.quote === "string"
  );
}

function isAnswer(value: unknown): value is Answer {
  return (
    isObject(value) &&
    Array.isArray(value.asks) &&
    value.asks.every(isAnswerAsk) &&
    Array.isArray(value.knockouts) &&
    value.knockouts.every(isAnswerKnockout) &&
    typeof value.cares_about_ai === "boolean" &&
    isTextList(value.apply_directions) &&
    isTextList(value.shady_requests)
  );
}

// The description's own text for a quote, or nothing when it is not in it.
function ownTextsOf(description: string, quote: string): string[] {
  const found = findQuote(description, quote);
  return found === undefined ? [] : [found.ownText];
}

function readerAskOf(ask: AnswerAsk, description: string): ReaderAsk[] {
  const kind = KINDS[ask.type];
  const isOther =
    kind !== "technology" &&
    (ask.skill === "other" || ask.skill === "technology");
  const name = kind === "technology" || isOther ? ask.name.trim() : ask.skill;
  const quotes = [
    ...new Set(ask.quotes.flatMap((quote) => ownTextsOf(description, quote))),
  ];
  return name === "" || quotes.length === 0
    ? []
    : [{ name, kind, isOther, label: ask.label, quotes }];
}

function strongerLabel(first: ReaderLabel, second: ReaderLabel): ReaderLabel {
  return READER_LABELS.indexOf(second) < READER_LABELS.indexOf(first)
    ? second
    : first;
}

// One ask for each skill, separately for technologies and for the rest. It
// keeps the first one's place, name and kind.
function mergedBySkill(asks: readonly ReaderAsk[]): ReaderAsk[] {
  const bySkill = new Map<string, ReaderAsk>();
  for (const ask of asks) {
    const skill = `${String(ask.kind === "technology")} ${ask.name.toLowerCase()}`;
    const first = bySkill.get(skill);
    bySkill.set(
      skill,
      first === undefined
        ? ask
        : {
            ...first,
            label: strongerLabel(first.label, ask.label),
            quotes: [...new Set([...first.quotes, ...ask.quotes])],
          },
    );
  }
  return [...bySkill.values()];
}

// When a line names tools as examples and no skill was read from it, the tools
// stand for it, though never as Critical.
function labeledAsks(
  asks: readonly ReaderAsk[],
  description: string,
): NewAsk[] {
  const skillPlaces = new Set(
    asks
      .filter((ask) => ask.kind !== "technology")
      .flatMap((ask) => [...placesOf(ask, description).keys()]),
  );
  const labelFor = (ask: ReaderAsk): AskLabel => {
    const isStandingForLine =
      isOnlyAnExample(ask, description) &&
      [...placesOf(ask, description).keys()].some(
        (place) => !skillPlaces.has(place),
      );
    if (!isStandingForLine) {
      return labelOf(ask, description);
    }
    return ask.label === "mentioned" ? "required" : ask.label;
  };
  return asks.map((ask) => ({ ...ask, label: labelFor(ask) }));
}

function knockoutsOf(
  knockouts: readonly AnswerKnockout[],
  description: string,
): Knockout[] {
  return knockouts.flatMap(({ kind, requirement, years, quote }) =>
    ownTextsOf(description, quote).map((ownText) => ({
      kind,
      asked: requirement,
      minimumYears: kind === "years" && years !== 0 ? years : null,
      quote: ownText,
    })),
  );
}

function instructionsOf(
  kind: Instruction["kind"],
  quotes: readonly string[],
  description: string,
): Instruction[] {
  return quotes
    .flatMap((quote) => ownTextsOf(description, quote))
    .map((quote) => ({ kind, quote }));
}

function readingOf(answer: unknown, description: string): PostingReading {
  if (!isAnswer(answer)) {
    throw new UnusableAnswerError("Claude's answer is not a posting read.");
  }
  const asks = labeledAsks(
    mergedBySkill(answer.asks.flatMap((ask) => readerAskOf(ask, description))),
    description,
  );
  if (asks.length === 0) {
    throw new UnusableAnswerError(
      "Claude's answer has no ask that is in the posting.",
    );
  }
  return {
    asks,
    isAiFocused: answer.cares_about_ai === true,
    knockouts: knockoutsOf(answer.knockouts, description),
    instructions: [
      ...instructionsOf("how_to_apply", answer.apply_directions, description),
      ...instructionsOf("suspicious", answer.shady_requests, description),
    ],
  };
}

// The posting as every prompt about one holds it.
export function postingBlockOf({
  title,
  company,
  description,
}: ReadablePosting): string {
  const text = `Title: ${title}\nCompany: ${company}\n\n${description}`;
  return `<posting>\n${neutralizeTags(text, ["posting"])}\n</posting>`;
}

// The one call both reads make. The posting is untrusted input (record 0004).
// Throws UnusableAnswerError when the answer cannot be used.
export async function askForReading(
  client: ClaudeClient,
  posting: ReadablePosting,
  request: Pick<ClaudeRequest, "feature" | "model" | "system" | "schema">,
): Promise<{ answer: unknown; reading: PostingReading }> {
  const answer = await askClaude(client, {
    ...request,
    effort: "medium",
    maxTokens: MAX_TOKENS,
    userText: postingBlockOf(posting),
  });
  return { answer, reading: readingOf(answer, posting.description) };
}

export async function readPosting(
  client: ClaudeClient,
  posting: ReadablePosting,
  model: string,
): Promise<PostingReading> {
  const { reading } = await askForReading(client, posting, {
    feature: "deep_read",
    model,
    system: SYSTEM_PROMPT,
    schema: READING_SCHEMA,
  });
  return reading;
}
