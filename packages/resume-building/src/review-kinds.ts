// The words for a kind of a review's comment, which the Review card shows and
// App quality reads too (record 0150).
import type { ReviewKind } from "@job-finder/database/review-finding-queries";

const KIND_NAMES: Readonly<Record<ReviewKind, string>> = {
  awkward_wording: "Awkward wording",
  weak_fit: "Weak fit",
  missing_keyword: "Missing keyword",
  repetition: "Repetition",
};

export function reviewKindName(kind: ReviewKind): string {
  return KIND_NAMES[kind];
}
