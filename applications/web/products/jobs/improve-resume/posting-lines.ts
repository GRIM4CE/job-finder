// The lines of a panel: the postings' own sentences for one skill. No database.
// They are untrusted text (record 0004), drawn as text only.
import { quotesOf } from "@job-finder/database/deep-read-queries";
import type {
  CountedPosting,
  PostingAsk,
} from "@job-finder/database/posting-ask-queries";
import { postingLinesOf } from "@job-finder/posting-reading/posting-text";
import { LABEL_RANKS } from "@job-finder/resume-building/bullet-wording";
import { MOST_LINES } from "./profile-filters.ts";

export type PanelLine = {
  readonly postingId: number;
  readonly line: string;
  readonly title: string;
  readonly company: string;
};

function byLabel(first: PostingAsk, second: PostingAsk): number {
  return LABEL_RANKS[first.label] - LABEL_RANKS[second.label];
}

// One ask a job: its heaviest, and at a tie the first given.
function heaviestOfEachJob(asks: readonly PostingAsk[]): PostingAsk[] {
  return [...Map.groupBy(asks, ({ postingId }) => postingId).values()].map(
    (own) => own.toSorted(byLabel)[0],
  );
}

// Undefined when the ask's posting gives no line.
function lineOf(
  ask: PostingAsk,
  postings: ReadonlyMap<number, CountedPosting>,
): PanelLine | undefined {
  const posting = postings.get(ask.postingId);
  if (posting === undefined) {
    return undefined;
  }
  const line = postingLinesOf(quotesOf(ask), posting.description).at(0);
  if (line === undefined) {
    return undefined;
  }
  const { id: postingId, title, company } = posting;
  return { postingId, line, title, company };
}

// At most three, by label and then the highest posting id. A job whose posting
// gives no line is passed over. With parts of the jobs given, the first three of
// each are kept, so that the jobs a choice of filters leaves have theirs.
export function panelLinesOf(
  asks: readonly PostingAsk[],
  postings: ReadonlyMap<number, CountedPosting>,
  parts: readonly ReadonlySet<number>[] = [new Set(postings.keys())],
): PanelLine[] {
  const ordered = heaviestOfEachJob(asks).toSorted(
    (first, second) =>
      byLabel(first, second) || second.postingId - first.postingId,
  );
  const wanted = parts.map((ids) => ({ ids, count: 0 }));
  const lines: PanelLine[] = [];
  for (const ask of ordered) {
    const takers = wanted.filter(
      ({ ids, count }) => count < MOST_LINES && ids.has(ask.postingId),
    );
    const line = takers.length === 0 ? undefined : lineOf(ask, postings);
    if (line !== undefined) {
      for (const part of takers) {
        part.count += 1;
      }
      lines.push(line);
    }
  }
  return lines;
}
