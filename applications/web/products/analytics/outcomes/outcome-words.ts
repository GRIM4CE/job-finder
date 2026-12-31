import type {
  OutcomeStanding,
  OutcomeSummary,
} from "@job-finder/database/application-outcomes";
import type { CountBarRow } from "@job-finder/design-system/count-bars";

// The words of a sentence in two pieces, so the card can set the first in bold.
export type OutcomeSentence = {
  readonly strongPart: string;
  readonly rest: string;
};

export type OutcomeRate = {
  readonly figure: string;
  readonly words: string;
  readonly countText: string;
};

const MINIMUM_SENT_FOR_PERCENTAGES = 10;
const MINIMUM_REPLIES_FOR_REPLY_TIME = 10;
const QUICK_REPLY_DAYS = 14;
const PERCENT = 100;

export function sentSentence(sent: number, waiting: number): OutcomeSentence {
  const word = sent === 1 ? "application" : "applications";
  const waitingText =
    waiting === 0
      ? ""
      : ` ${waiting === 1 ? "1 is" : `${String(waiting)} are`} still waiting for a reply, so these rates can still rise.`;
  return {
    strongPart: `${String(sent)} ${word}`,
    rest: ` sent in this range.${waitingText}`,
  };
}

function percentText(count: number, sent: number): string {
  return `${String(Math.round((count / sent) * PERCENT))}%`;
}

function shareOf(count: number, sent: number): string | undefined {
  return sent >= MINIMUM_SENT_FOR_PERCENTAGES
    ? percentText(count, sent)
    : undefined;
}

function rateOf(count: number, sent: number, words: string): OutcomeRate {
  return {
    figure: shareOf(count, sent) ?? String(count),
    words,
    countText: `${String(count)} of ${String(sent)}`,
  };
}

export function outcomeRates(summary: OutcomeSummary): OutcomeRate[] {
  const { sent } = summary;
  return [
    rateOf(summary.replied, sent, "got a reply"),
    rateOf(summary.interviewed, sent, "reached an interview"),
    rateOf(summary.rejected, sent, "were rejected"),
    rateOf(summary.offered, sent, "became an offer"),
  ];
}

type StandingRow = {
  readonly label: string;
  readonly count: (standing: OutcomeStanding) => number;
  readonly isStrong: boolean;
  // A row of a status the owner may never reach shows only while it holds a
  // job.
  readonly isShownWhenEmpty: boolean;
};

const STANDING_ROWS: readonly StandingRow[] = [
  {
    label: "Interviewing now",
    count: (standing) => standing.interviewing,
    isStrong: true,
    isShownWhenEmpty: true,
  },
  {
    label: "Offer",
    count: (standing) => standing.offer,
    isStrong: false,
    isShownWhenEmpty: false,
  },
  {
    label: "Accepted",
    count: (standing) => standing.accepted,
    isStrong: false,
    isShownWhenEmpty: false,
  },
  {
    label: "Still waiting",
    count: (standing) => standing.applied,
    isStrong: false,
    isShownWhenEmpty: true,
  },
  {
    label: "No response",
    count: (standing) => standing.noResponse,
    isStrong: false,
    isShownWhenEmpty: true,
  },
  {
    label: "Rejected, no interview",
    count: (standing) => standing.rejectedWithoutInterview,
    isStrong: false,
    isShownWhenEmpty: true,
  },
  {
    label: "Rejected after one",
    count: (standing) => standing.rejectedAfterInterview,
    isStrong: false,
    isShownWhenEmpty: true,
  },
  {
    label: "Withdrawn",
    count: (standing) => standing.withdrawn,
    isStrong: false,
    isShownWhenEmpty: false,
  },
];

export function standingRows(summary: OutcomeSummary): CountBarRow[] {
  return STANDING_ROWS.flatMap((row) => {
    const count = row.count(summary.standing);
    return count > 0 || row.isShownWhenEmpty
      ? [
          {
            label: row.label,
            count,
            shareText: shareOf(count, summary.sent),
            isStrong: row.isStrong,
          },
        ]
      : [];
  });
}

// The smallest number of days within which at least half of the replies came.
function medianDays(replyDays: readonly number[]): number {
  const sorted = [...replyDays].sort((first, second) => first - second);
  return sorted[Math.ceil(sorted.length / 2) - 1] ?? 0;
}

function withinText(days: number): string {
  if (days === 0) {
    return "the same day";
  }
  return `within ${String(days)} ${days === 1 ? "day" : "days"}`;
}

export function replyTimeSentence(
  replyDays: readonly number[],
): OutcomeSentence {
  if (replyDays.length < MINIMUM_REPLIES_FOR_REPLY_TIME) {
    return {
      strongPart: "",
      rest: `Reply times show after ${String(MINIMUM_REPLIES_FOR_REPLY_TIME)} replies. This range has ${String(replyDays.length)}.`,
    };
  }
  const quickCount = replyDays.filter(
    (days) => days <= QUICK_REPLY_DAYS,
  ).length;
  return {
    strongPart: `Half of replies came ${withinText(medianDays(replyDays))}`,
    rest: `, and ${String(quickCount)} of ${String(replyDays.length)} within two weeks.`,
  };
}
