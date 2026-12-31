// What the section "Your notes" says, and what a note box sends. No database.
import type {
  NewOwnerNote,
  OwnerNoteRow,
} from "@job-finder/database/owner-note-queries";
import { shortDateText } from "@job-finder/utilities/time-formatting";
import { cleanedText, readFormText } from "../../../request/read-form-text";
import { readRecordId } from "../../../request/read-record-id";

export const NOTE_CHARACTER_LIMIT = 1000;

// Undefined with no note.
function countTextOf(count: number): string | undefined {
  if (count === 0) {
    return undefined;
  }
  return count === 1 ? "1 note" : `${String(count)} notes`;
}

// The notes in the order given.
export function ownerNoteWordsOf(
  notes: readonly Pick<OwnerNoteRow, "id" | "note" | "created_at">[],
  timeZone: string,
) {
  return {
    countText: countTextOf(notes.length),
    notes: notes.map(({ id, note, created_at: createdAt }) => ({
      id,
      note,
      dayText: shortDateText(createdAt, timeZone),
    })),
  };
}

// The note to save: undefined for a blank one and for one over the limit.
export function readTypedNote(
  typed: FormDataEntryValue | null,
): string | undefined {
  const note = cleanedText(readFormText(typed));
  return note === "" || note.length > NOTE_CHARACTER_LIMIT ? undefined : note;
}

// What a typed note is about, from its box's hidden fields. Undefined for an
// unknown subject, and for a bullet with no line.
export function readNoteSubject(
  about: FormDataEntryValue | null,
  bankBulletId: FormDataEntryValue | null,
): Pick<NewOwnerNote, "about" | "bankBulletId"> | undefined {
  const subject = readFormText(about);
  if (subject === "resume" || subject === "summary") {
    return { about: subject, bankBulletId: null };
  }
  const line = readRecordId(bankBulletId);
  return subject === "bullet" && line !== undefined
    ? { about: subject, bankBulletId: line }
    : undefined;
}
