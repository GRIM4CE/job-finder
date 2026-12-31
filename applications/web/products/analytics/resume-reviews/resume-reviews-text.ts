// What the Resume reviews part says, and what Copy copies (records 0150, 0152).
// No database.
import type {
  FeedbackEntry,
  FeedbackLine,
} from "@job-finder/database/resume-feedback-queries";
import type { ReviewArchive } from "@job-finder/database/review-archive-queries";
import { reviewKindName } from "@job-finder/resume-building/review-kinds";
import {
  readZoneParts,
  shortDateText,
} from "@job-finder/utilities/time-formatting";

export const REVIEWS_AND_NOTES_HEADING = "Resume reviews and your notes";

// The two subjects that have no words of their own.
const SUBJECT_NAMES: Partial<Record<FeedbackEntry["subject"], string>> = {
  summary: "Summary",
  resume: "Whole resume",
};
const KINDS_OF_FEEDBACK =
  "It mixes two kinds. The wording of a bullet or a summary is fixed in the resume bank. Which lines were picked, and their order, is fixed in the app. Act only on your kind.";
const LINE_BREAK = /\r\n|\r|\n/g;
const DIGITS_OF_A_MONTH_OR_DAY = 2;

export type ShownEntry = {
  // Its first line's key, which no other entry has.
  readonly id: string;
  readonly words: string;
  readonly countText: string;
  // Undefined unless the entry has archived lines that are back.
  readonly seenAgainText: string | undefined;
  readonly lines: readonly {
    // A comment and a note can have the same id.
    readonly key: string;
    readonly text: string;
    readonly title: string;
    readonly company: string;
  }[];
};

export type ResumeReviewsWords =
  // With nothing on the list there is nothing for Copy to copy.
  | { readonly kind: "nothing"; readonly text: string }
  | {
      readonly kind: "list";
      readonly entries: readonly ShownEntry[];
      readonly copyText: string;
    };

// The day the copied document names, such as "2026-12-26".
export function documentDayText(moment: Date, timeZone: string): string {
  const { year, month, day } = readZoneParts(moment, timeZone);
  return [year, month, day]
    .map((part) => String(part).padStart(DIGITS_OF_A_MONTH_OR_DAY, "0"))
    .join("-");
}

function lineTextOf({ kind, note }: FeedbackLine): string {
  return kind === null
    ? `You: ${note}`
    : `Review, ${reviewKindName(kind).toLowerCase()}: ${note}`;
}

function shownEntryOf(
  { words, resumeCount, lines, seenAgainAt }: FeedbackEntry,
  timeZone: string,
): ShownEntry {
  const shownLines = lines.map((line) => ({
    key: `${line.from} ${String(line.id)}`,
    text: lineTextOf(line),
    title: line.title,
    company: line.company,
  }));
  return {
    id: shownLines[0].key,
    words,
    countText: `${String(resumeCount)} ${resumeCount === 1 ? "resume" : "resumes"}`,
    seenAgainText:
      seenAgainAt === null
        ? undefined
        : `Seen again since it was archived ${shortDateText(seenAgainAt, timeZone)}.`,
    lines: shownLines,
  };
}

// The most resumes first, then by the words.
function orderedEntriesOf(entries: readonly FeedbackEntry[]): FeedbackEntry[] {
  return entries
    .map((entry) => ({
      ...entry,
      words: SUBJECT_NAMES[entry.subject] ?? entry.words,
    }))
    .toSorted(
      (first, second) =>
        second.resumeCount - first.resumeCount ||
        first.words.localeCompare(second.words),
    );
}

function shownEntriesOf(
  entries: readonly FeedbackEntry[],
  timeZone: string,
): ShownEntry[] {
  return orderedEntriesOf(entries).map((entry) =>
    shownEntryOf(entry, timeZone),
  );
}

// Each comment and note keeps to one line.
function copiedEntryOf({
  words,
  countText,
  seenAgainText,
  lines,
}: ShownEntry): string {
  return [
    `${words} (${countText})`,
    ...(seenAgainText === undefined ? [] : [seenAgainText]),
    ...lines.map(
      ({ text, title, company }) =>
        `- ${text.replaceAll(LINE_BREAK, " ")} (${title}, ${company})`,
    ),
  ].join("\n");
}

// Its first line ends with which day the entries are of.
function copiedDocumentOf(
  entries: readonly ShownEntry[],
  dayWords: string,
): string {
  const opening = `Feedback on built resumes from Job Finder, ${dayWords}.\n${KINDS_OF_FEEDBACK}`;
  return [opening, ...entries.map(copiedEntryOf)].join("\n\n");
}

export function resumeReviewsWordsOf(
  feedback: readonly FeedbackEntry[],
  day: string,
  timeZone: string,
): ResumeReviewsWords {
  if (feedback.length === 0) {
    return { kind: "nothing", text: "Nothing new to go through." };
  }
  const entries = shownEntriesOf(feedback, timeZone);
  return {
    kind: "list",
    entries,
    copyText: copiedDocumentOf(entries, `as of ${day}`),
  };
}

// The card of one batch on the Archived page.
export function archivedBatchWordsOf(
  { created_at, entries }: ReviewArchive,
  timeZone: string,
) {
  const shown = shownEntriesOf(entries, timeZone);
  const day = documentDayText(new Date(created_at), timeZone);
  return {
    heading: `Archived ${shortDateText(created_at, timeZone)}`,
    entries: shown,
    copyText: copiedDocumentOf(shown, `archived ${day}`),
  };
}
