// The lines of the app's note on what the top of a resume lacks. No database.
import { quotesOf } from "@job-finder/database/deep-read-queries";
import type {
  ResumeLine,
  ResumeTop,
} from "@job-finder/database/resume-queries";
import type { TopGapRow } from "@job-finder/database/top-gap-queries";
import { shownNameOf } from "@job-finder/posting-reading/ask-name";
import {
  compareAsks,
  wordsOf,
} from "@job-finder/resume-building/bullet-wording";

type AskGapRow = Exclude<TopGapRow, { kind: "few_result_lines" }>;

// The order of one ask's lines.
const KIND_RANKS: Readonly<Record<AskGapRow["kind"], number>> = {
  no_fit_phrase: 0,
  no_result_line: 1,
  no_bullet: 2,
};
// The most lines written out. A longer list counts the rest.
const SHOWN_COUNT = 3;
const SENTENCE_END = /[.!?]$/;

function noFitPhraseLine(name: string, row: AskGapRow): string {
  const said = `No fit phrase answers ${name}`;
  const [quote] = quotesOf(row);
  if (quote === undefined) {
    return `${said}.`;
  }
  // A quote that ends its own sentence ends this one.
  const end = SENTENCE_END.test(quote) ? "" : ".";
  return `${said}, which the posting asks for as “${quote}”${end}`;
}

// A bullet on the page is in the page's words, and one off it in its own with
// every bracket left out.
function askLine(row: AskGapRow, lines: readonly ResumeLine[]): string {
  const name = shownNameOf({ name: row.name, kind: row.ask_kind });
  if (row.kind !== "no_result_line") {
    return row.kind === "no_fit_phrase"
      ? noFitPhraseLine(name, row)
      : `No bullet proves ${name} yet, so no result line can show it.`;
  }
  const onPage = lines.find(
    ({ bankBulletId }) => bankBulletId === row.bank_bullet_id,
  );
  const words = onPage?.text ?? wordsOf(row.text, []);
  return `No result line stands on the bullet that proves ${name}: “${words}”`;
}

// The heaviest ask's lines first, and the count of result lines last.
function allLinesOf(
  rows: readonly TopGapRow[],
  top: ResumeTop | undefined,
  lines: readonly ResumeLine[],
): string[] {
  const ofAsks = rows
    .filter((row) => row.kind !== "few_result_lines")
    .toSorted(
      (first, second) =>
        compareAsks(first, second) ||
        KIND_RANKS[first.kind] - KIND_RANKS[second.kind],
    )
    .map((row) => askLine(row, lines));
  if (ofAsks.length === rows.length) {
    return ofAsks;
  }
  const count = top?.results?.length === 1 ? "Only one" : "No";
  return [...ofAsks, `${count} result line fits this posting.`];
}

export function topGapLinesOf(
  rows: readonly TopGapRow[],
  top: ResumeTop | undefined,
  lines: readonly ResumeLine[],
): string[] {
  const all = allLinesOf(rows, top, lines);
  const rest = all.length - SHOWN_COUNT;
  return rest > 0
    ? [...all.slice(0, SHOWN_COUNT), `And ${String(rest)} more.`]
    : all;
}
