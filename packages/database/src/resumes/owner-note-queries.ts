// The owner's notes on a built resume, one row for each (record 0151). A note
// is added and removed, and never changed.
import type { Database } from "../database-connection.ts";
import { storedLineOf } from "./stored-resume-content.ts";

// The whole resume, its summary or one bullet of it.
export type NoteSubject = "resume" | "summary" | "bullet";

export type OwnerNoteRow = {
  readonly id: number;
  readonly resume_id: number;
  readonly note: string;
  readonly created_at: string;
  readonly about: NoteSubject;
  // Null unless it is about a bullet.
  readonly bank_bullet_id: number | null;
  // The batch it is archived in, null while it is not.
  readonly archive_id: number | null;
};

export type NewOwnerNote = {
  readonly resumeId: number;
  readonly note: string;
  readonly about: NoteSubject;
  // Null unless it is about a bullet.
  readonly bankBulletId: number | null;
};

function isLineOfResume(
  database: Database,
  resumeId: number,
  bankBulletId: number | null,
): boolean {
  const row = database
    .prepare("SELECT content FROM resume WHERE id = ? AND state = 'built'")
    .get(resumeId) as { content: string } | undefined;
  return (
    row !== undefined && storedLineOf(row.content, bankBulletId) !== undefined
  );
}

// Adds nothing unless the resume is built, and for a note on a bullet unless
// the resume has that line.
export function addOwnerNote(
  database: Database,
  { resumeId, note, about, bankBulletId }: NewOwnerNote,
  now: Date,
): void {
  if (about === "bullet" && !isLineOfResume(database, resumeId, bankBulletId)) {
    return;
  }
  database
    .prepare(
      `INSERT INTO owner_note
         (resume_id, note, created_at, about, bank_bullet_id)
       SELECT id, ?, ?, ?, ? FROM resume WHERE id = ? AND state = 'built'`,
    )
    .run(note, now.toISOString(), about, bankBulletId, resumeId);
}

export function removeOwnerNote(database: Database, id: number): void {
  database.prepare("DELETE FROM owner_note WHERE id = ?").run(id);
}

// The oldest first.
export function listOwnerNotes(
  database: Database,
  resumeId: number,
): OwnerNoteRow[] {
  return database
    .prepare("SELECT * FROM owner_note WHERE resume_id = ? ORDER BY id")
    .all(resumeId) as OwnerNoteRow[];
}
