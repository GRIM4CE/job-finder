import { OVER_BUDGET_SKIP_MESSAGE } from "@job-finder/database/listing-errors";
import type { NewPostingRow } from "@job-finder/database/posting-queries";

// `waiting` includes a score that cannot be made until a profile is saved.
export type CardScore =
  | {
      readonly kind: "scored";
      readonly canDo: number;
      readonly wantIt: number;
      readonly worthApplying: number;
    }
  | { readonly kind: "waiting"; readonly note: string | undefined }
  | { readonly kind: "not-scored"; readonly reason: string | undefined };

export const NO_PROFILE_NOTE = "Save a profile to score this job.";
export const FAILED_REASON = "The score could not be made.";

type ScoreFields = Pick<
  NewPostingRow,
  "can_do" | "want_it" | "worth_applying" | "score_task_status" | "has_profile"
>;

// A done task with no score was skipped over the model budget (record 0082).
function stateOfTask(status: ScoreFields["score_task_status"]): CardScore {
  if (status === "queued" || status === "running") {
    return { kind: "waiting", note: undefined };
  }
  if (status === "failed") {
    return { kind: "not-scored", reason: FAILED_REASON };
  }
  return {
    kind: "not-scored",
    reason: status === "done" ? OVER_BUDGET_SKIP_MESSAGE : undefined,
  };
}

export function cardScoreOf(row: ScoreFields): CardScore {
  if (
    row.can_do !== null &&
    row.want_it !== null &&
    row.worth_applying !== null
  ) {
    return {
      kind: "scored",
      canDo: row.can_do,
      wantIt: row.want_it,
      worthApplying: row.worth_applying,
    };
  }
  return row.has_profile === 0
    ? { kind: "waiting", note: NO_PROFILE_NOTE }
    : stateOfTask(row.score_task_status);
}

export const TOO_LITTLE_TEXT_LINE = "Too little text to trust the score.";

// Model output: show it as text only.
export type CardDescription = {
  readonly summary: string | undefined;
  // The summary is the line that says the posting has too little text.
  readonly isTooShort?: boolean;
};

export function cardDescriptionOf(
  row: Pick<NewPostingRow, "summary" | "posting_read">,
): CardDescription {
  // The score's summary came from the same few words, so it does not show.
  if (row.posting_read?.isTooShort === true) {
    return { summary: TOO_LITTLE_TEXT_LINE, isTooShort: true };
  }
  const summary = row.summary?.trim();
  return {
    summary: summary === undefined || summary === "" ? undefined : summary,
  };
}
