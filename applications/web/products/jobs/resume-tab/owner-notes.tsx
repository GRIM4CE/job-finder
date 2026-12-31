import type {
  NewOwnerNote,
  OwnerNoteRow,
} from "@job-finder/database/owner-note-queries";
import { Button } from "@job-finder/design-system/button";
import { ComposeBox } from "@job-finder/design-system/compose-box";
import { Text } from "@job-finder/design-system/text";
import { serverTimeZone } from "@job-finder/utilities/time-formatting";
import { addOwnerNote } from "./add-owner-note-action";
import { NOTE_CHARACTER_LIMIT, ownerNoteWordsOf } from "./owner-note-words";
import { removeOwnerNote } from "./remove-owner-note-action";
import styles from "./resume-tab.module.scss";

const HEADING_ID = "job-owner-notes";

export function RemoveNote({ noteId }: { readonly noteId: number }) {
  return (
    <form action={removeOwnerNote}>
      <input type="hidden" name="noteId" value={noteId} />
      <Button variant="small-text" type="submit">
        Remove
      </Button>
    </form>
  );
}

type NoteWords = ReturnType<typeof ownerNoteWordsOf>["notes"][number];

function Note({ id, note, dayText }: NoteWords) {
  return (
    <li>
      <Text as="p" variant="small-body" className={styles.words}>
        {note}
      </Text>
      <div className={styles.ownerNoteFoot}>
        <Text as="span" variant="hint">
          {dayText}
        </Text>
        <RemoveNote noteId={id} />
      </div>
    </li>
  );
}

type AddNoteProps = Pick<NewOwnerNote, "resumeId" | "about"> & {
  // A bullet's, and left out for the rest.
  readonly bankBulletId?: number;
  readonly label: string;
  readonly onSubmit?: () => void;
  // The text the box starts with, and each change of it.
  readonly keptText?: string;
  readonly onChange?: (text: string) => void;
};

// The box that writes a note, in the Review card and in a line's card.
export function AddNote({
  resumeId,
  about,
  bankBulletId,
  label,
  onSubmit,
  keptText,
  onChange,
}: AddNoteProps) {
  return (
    <form action={addOwnerNote} onSubmit={onSubmit} className={styles.addNote}>
      <input type="hidden" name="resumeId" value={resumeId} />
      <input type="hidden" name="about" value={about} />
      {bankBulletId === undefined ? null : (
        <input type="hidden" name="bankBulletId" value={bankBulletId} />
      )}
      <ComposeBox
        label={label}
        sendLabel="Add note"
        name="note"
        required
        maxLength={NOTE_CHARACTER_LIMIT}
        defaultValue={keptText}
        // The Review card is drawn on the server, which can pass no handler.
        onChange={
          onChange &&
          (({ currentTarget }) => {
            onChange(currentTarget.value);
          })
        }
      />
    </form>
  );
}

// The owner's notes on the whole of the resume shown, where it has any
// (record 0151).
export function OwnerNotes({
  notes,
}: {
  readonly notes: readonly OwnerNoteRow[];
}) {
  const words = ownerNoteWordsOf(
    notes.filter(({ about }) => about === "resume"),
    serverTimeZone(),
  );
  return words.notes.length === 0 ? null : (
    <section className={styles.reviewPart} aria-labelledby={HEADING_ID}>
      <div className={styles.reviewTop}>
        <Text
          as="h3"
          variant="strong-small-body"
          id={HEADING_ID}
          className={styles.words}
        >
          Your notes
        </Text>
        <Text as="span" variant="small-muted">
          {words.countText}
        </Text>
      </div>
      <ul className={styles.ownerNoteList}>
        {words.notes.map((note) => (
          <Note key={note.id} {...note} />
        ))}
      </ul>
    </section>
  );
}
