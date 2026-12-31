// What the Review card says for each state of a review. No database.
import type {
  ReviewFindingRow,
  ReviewState,
} from "@job-finder/database/review-finding-queries";
import { reviewKindName } from "@job-finder/resume-building/review-kinds";

// The line of a review with no comment to show.
const LINES: Readonly<
  Record<ReviewState, { text: string; isBad: boolean; canRetry: boolean }>
> = {
  waiting: { text: "Reviewing the resume.", isBad: false, canRetry: false },
  done: { text: "No comments.", isBad: false, canRetry: false },
  over_budget: {
    text: "Skipped: over the model budget.",
    isBad: false,
    canRetry: true,
  },
  failed: {
    text: "The review could not be done.",
    isBad: true,
    canRetry: true,
  },
};

export type ReviewWords =
  | {
      readonly kind: "comments";
      readonly countText: string;
      readonly comments: readonly {
        readonly id: number;
        readonly kindName: string;
        readonly note: string;
      }[];
    }
  | {
      readonly kind: "line";
      readonly text: string;
      readonly isBad: boolean;
      readonly canRetry: boolean;
    };

// The comments are in the card's order. Only a done review has any.
export function reviewWordsOf(
  state: ReviewState,
  findings: readonly Pick<ReviewFindingRow, "id" | "kind" | "note">[],
): ReviewWords {
  if (state !== "done" || findings.length === 0) {
    return { kind: "line", ...LINES[state] };
  }
  const noun = findings.length === 1 ? "comment" : "comments";
  return {
    kind: "comments",
    countText: `${String(findings.length)} ${noun}`,
    comments: findings.map(({ id, kind, note }) => ({
      id,
      kindName: reviewKindName(kind),
      note,
    })),
  };
}
