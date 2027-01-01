import {
  NO_ADDRESS_MESSAGE,
  NO_LISTING_MESSAGE,
  OVER_BUDGET_SKIP_MESSAGE,
  SITE_ANSWERED_PREFIX,
} from "@job-finder/database/listing-errors";
import type { UnverifiedPostingRow } from "@job-finder/database/unverified-posting-queries";

type UnreadFields = Pick<
  UnverifiedPostingRow,
  | "url"
  | "read_status"
  | "last_error"
  | "read_task_status"
  | "read_task_run_after"
>;

export type UnreadLine = {
  readonly text: string;
  readonly hasRetry: boolean;
};

const MILLISECONDS_PER_HOUR = 3_600_000;
const HALF_HOUR_MILLISECONDS = MILLISECONDS_PER_HOUR / 2;
const NO_ANSWER_TEXT = "The page could not be read.";
const NO_MORE_TRIES_TEXT = "No more tries.";
const TRYING_SOON_TEXT = "Trying again soon.";
const SITE_NAMES: Readonly<Record<string, string>> = {
  "www.linkedin.com": "LinkedIn",
  "builtin.com": "Built In",
};
const UNKNOWN_SITE_NAME = "The site";

function siteNameOf(url: string | null): string {
  try {
    return SITE_NAMES[new URL(url ?? "").hostname] ?? UNKNOWN_SITE_NAME;
  } catch {
    return UNKNOWN_SITE_NAME;
  }
}

// The stored text is never shown: only these fixed words are.
function reasonOf({
  last_error: stored,
  read_status: status,
  url,
}: UnreadFields): string {
  if (stored === OVER_BUDGET_SKIP_MESSAGE) {
    return stored;
  }
  if (stored === NO_LISTING_MESSAGE) {
    return "The page shows no job.";
  }
  if (stored === NO_ADDRESS_MESSAGE) {
    return "The alert gave no link to the page.";
  }
  if (!stored.startsWith(SITE_ANSWERED_PREFIX)) {
    return NO_ANSWER_TEXT;
  }
  const times = status === "missing" ? " twice" : "";
  return `${siteNameOf(url)} refused the page${times}.`;
}

function nextTryText(runAfter: string, now: Date): string {
  const wait = new Date(runAfter).getTime() - now.getTime();
  if (wait < HALF_HOUR_MILLISECONDS) {
    return "One more try in less than an hour.";
  }
  const hours = Math.round(wait / MILLISECONDS_PER_HOUR);
  const span = hours === 1 ? "an hour" : `${String(hours)} hours`;
  return `One more try in about ${span}.`;
}

function isDue(row: UnreadFields, now: Date): boolean {
  return (
    row.read_task_status === "running" ||
    (row.read_task_run_after !== null &&
      new Date(row.read_task_run_after) <= now)
  );
}

function nextStepOf(row: UnreadFields, now: Date): string | undefined {
  if (row.last_error === NO_ADDRESS_MESSAGE) {
    return undefined;
  }
  if (row.read_task_status === null) {
    const isBudgetSkip = row.last_error === OVER_BUDGET_SKIP_MESSAGE;
    return row.read_status === "missing" && !isBudgetSkip
      ? NO_MORE_TRIES_TEXT
      : undefined;
  }
  if (isDue(row, now) || row.read_task_run_after === null) {
    return TRYING_SOON_TEXT;
  }
  return nextTryText(row.read_task_run_after, now);
}

export function unreadLineOf(row: UnreadFields, now: Date): UnreadLine {
  const nextStep = nextStepOf(row, now);
  return {
    text:
      nextStep === undefined ? reasonOf(row) : `${reasonOf(row)} ${nextStep}`,
    hasRetry:
      row.last_error === OVER_BUDGET_SKIP_MESSAGE &&
      row.read_task_status === null,
  };
}
