// The misses of a built resume that show under a line of its sheet (record
// 0151). No database.
import type { OwnerNoteRow } from "@job-finder/database/owner-note-queries";
import type { ReviewFindingRow } from "@job-finder/database/review-finding-queries";
import { reviewKindName } from "@job-finder/resume-building/review-kinds";
import { shortDateText } from "@job-finder/utilities/time-formatting";

export type Miss = {
  readonly key: string;
  readonly label: string;
  readonly detail: string;
  readonly words: string;
  // The owner's note, which can be removed. Absent for a review comment.
  readonly noteId?: number;
};

export type SheetMisses = {
  // By the id of the line's wording.
  readonly lines: Readonly<Record<number, readonly Miss[]>>;
  readonly summary: readonly Miss[];
};

type Finding = Pick<
  ReviewFindingRow,
  "id" | "kind" | "about" | "bank_bullet_id" | "note"
>;

function missOf({ id, kind, note }: Finding): Miss {
  return {
    key: `review-${String(id)}`,
    label: "Review",
    detail: reviewKindName(kind),
    words: note,
  };
}

type Note = Pick<
  OwnerNoteRow,
  "id" | "about" | "bank_bullet_id" | "note" | "created_at"
>;

function noteMissOf(
  { id, note, created_at: createdAt }: Note,
  timeZone: string,
): Miss {
  return {
    key: `owner-${String(id)}`,
    label: "Your note",
    detail: shortDateText(createdAt, timeZone),
    words: note,
    noteId: id,
  };
}

// The findings are in the Review card's order and the notes the oldest first,
// and each line keeps both, the comments first. One about a keyword or the whole
// resume is about no line.
export function sheetMissesOf(
  findings: readonly Finding[],
  ownerNotes: readonly Note[],
  timeZone: string,
): SheetMisses {
  const lines: Record<number, Miss[]> = {};
  const summary: Miss[] = [];
  const put = (
    { about, bank_bullet_id: line }: Finding | Note,
    miss: Miss,
  ): void => {
    if (about === "summary") {
      summary.push(miss);
    } else if (about === "bullet" && line !== null) {
      (lines[line] ??= []).push(miss);
    }
  };
  for (const finding of findings) {
    put(finding, missOf(finding));
  }
  for (const note of ownerNotes) {
    put(note, noteMissOf(note, timeZone));
  }
  return { lines, summary };
}
