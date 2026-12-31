import {
  quotesOf,
  type AskLabel,
  type AskRow,
  type Knockout,
  type KnockoutKind,
  type PostingRead,
} from "@job-finder/database/deep-read-queries";
import type { StrengthDotProps } from "@job-finder/design-system/strength-dot";
import {
  knockoutTextOf,
  type knockoutWarningsOf,
} from "@job-finder/posting-reading/knockout-warnings";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";
import { TOO_LITTLE_TEXT_LINE } from "../score-badge/score-state.ts";

export type AskTag = {
  readonly name: string;
  readonly kind: "technology" | "skill" | "condition" | "warning";
  // The posting's own lines behind the tag.
  readonly lines: readonly string[];
};

export type AsksState =
  | {
      readonly kind: "asks";
      readonly rows: readonly {
        readonly label: string;
        readonly tags: readonly AskTag[];
      }[];
      readonly mentioned: readonly string[];
    }
  | {
      readonly kind: "message";
      readonly text: string;
      readonly isBad: boolean;
      readonly canRetry: boolean;
    };

type AsksInput = {
  // What findPostingRead returns.
  readonly read: PostingRead | undefined;
  // Whether a deep_read_posting task is queued or running.
  readonly isWaiting: boolean;
  // The posting's description, as stored.
  readonly description: string;
  // What knockoutWarningsOf returns. Undefined with no read in use.
  readonly conditions?: ReturnType<typeof knockoutWarningsOf>;
};

type ListedInput = Pick<AsksInput, "description" | "conditions"> & PostingRead;

// The labels that weigh, each with its word, in the order shown.
export const LABEL_ROWS: readonly (readonly [AskLabel, string])[] = [
  ["critical", "Critical"],
  ["required", "Required"],
  ["preferred", "Preferred"],
];

// The shade of a label's strength dot (record 0140).
export const STRENGTH_OF_LABEL: Readonly<
  Record<AskLabel, StrengthDotProps["strength"]>
> = {
  critical: "strong",
  required: "middle",
  preferred: "pale",
  // No resume holds a coverage of an ask only mentioned.
  mentioned: "pale",
};

function tagOf(ask: AskRow, description: string): AskTag {
  return {
    name: shownNameOf(ask),
    kind: ask.kind === "technology" ? "technology" : "skill",
    lines: postingLinesOf(quotesOf(ask), description),
  };
}

// The ask that a condition of this kind says better, so it is left out.
const REPLACED_ASKS: Readonly<Partial<Record<KnockoutKind, string>>> = {
  years: "professional experience",
  degree: "degree or education",
};

function keptAsks({ latest, asks }: PostingRead): readonly AskRow[] {
  const knockouts = JSON.parse(latest.knockouts ?? "[]") as Knockout[];
  const replaced = new Set(knockouts.map(({ kind }) => REPLACED_ASKS[kind]));
  return asks.filter((ask) => !replaced.has(ask.name));
}

// The met conditions, then the warnings. A warning that only Jev found has no
// quote and so no lines.
function conditionTagsOf({
  conditions,
  description,
}: Pick<AsksInput, "description" | "conditions">): AskTag[] {
  const met = (conditions?.settled ?? []).map((knockout) => ({
    name: knockoutTextOf(knockout),
    kind: "condition" as const,
    lines: postingLinesOf([knockout.quote], description),
  }));
  const warnings = (conditions?.warnings ?? []).map(({ text, quote }) => ({
    name: text,
    kind: "warning" as const,
    lines: quote === null ? [] : postingLinesOf([quote], description),
  }));
  return [...met, ...warnings];
}

// A row with no tag is left out.
function listedAsks({
  description,
  conditions,
  ...read
}: ListedInput): AsksState {
  const asks = keptAsks(read);
  const conditionTags = conditionTagsOf({ description, conditions });
  return {
    kind: "asks",
    rows: LABEL_ROWS.map(([wanted, label]) => ({
      label,
      tags: [
        ...asks
          .filter((ask) => ask.label === wanted)
          .map((ask) => tagOf(ask, description)),
        ...(wanted === "required" ? conditionTags : []),
      ],
    })).filter((row) => row.tags.length > 0),
    mentioned: asks.filter((ask) => ask.label === "mentioned").map(shownNameOf),
  };
}

function message(
  text: string,
  { isBad = false, canRetry = false } = {},
): AsksState {
  return { kind: "message", text, isBad, canRetry };
}

// Undefined when there is no card: no read and no open task. A read in use
// wins over the rest.
export function asksStateOf({
  read,
  isWaiting,
  description,
  conditions,
}: AsksInput): AsksState | undefined {
  if (read?.latest.state === "done") {
    return listedAsks({ ...read, description, conditions });
  }
  const state = read?.latest.state;
  if (isWaiting) {
    return message("Waiting to be read.");
  }
  if (state === "too_short") {
    return message(TOO_LITTLE_TEXT_LINE);
  }
  if (state === "over_budget") {
    return message("Skipped: over the model budget.", { canRetry: true });
  }
  return state === "failed"
    ? message("The job could not be read.", { isBad: true, canRetry: true })
    : undefined;
}
