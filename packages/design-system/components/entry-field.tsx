"use client";

import {
  type Dispatch,
  type KeyboardEvent,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ENTRY_CHARACTER_LIMIT,
  isEntryListFull,
  removeEntryName,
  withEntry,
} from "@job-finder/utilities/entry-list";
import { Chip } from "./chip.tsx";
import styles from "./entry-field.module.scss";
import { Text } from "./text.tsx";

export type EntryFieldProps = {
  readonly label: string;
  // Each entry is sent as a form value under this name.
  readonly name: string;
  readonly savedEntries: readonly string[];
  // For a screen that reads the list or adds to it: it keeps the entries.
  readonly held?: HeldEntries;
  // The input's, for a screen that moves the focus to it.
  readonly inputId?: string;
};

export type HeldEntries = readonly [
  readonly string[],
  Dispatch<SetStateAction<readonly string[]>>,
];

// A press on a submit button keeps the focus in the input, and so does one on a
// button marked data-keeps-typed-entry: adding the entry then could wrap the
// box, move the button away and lose the press.
function useFormEvents(
  inputRef: RefObject<HTMLInputElement | null>,
  reset: () => void,
) {
  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    function holdFocus(event: MouseEvent) {
      if (
        document.activeElement === input &&
        event.target instanceof Element &&
        event.target.closest('[type="submit"], [data-keeps-typed-entry]') !==
          null
      ) {
        event.preventDefault();
      }
    }
    // React resets the form after a save, which a controlled field ignores.
    form?.addEventListener("reset", reset);
    form?.addEventListener("mousedown", holdFocus);
    return () => {
      form?.removeEventListener("reset", reset);
      form?.removeEventListener("mousedown", holdFocus);
    };
  }, [inputRef, reset]);
}

function useEntries(savedEntries: readonly string[], held?: HeldEntries) {
  const inputRef = useRef<HTMLInputElement>(null);
  const shouldFocus = useRef(false);
  const own = useState(savedEntries);
  const [entries, setEntries] = held ?? own;
  // What is in the input and not yet an entry.
  const [typed, setTyped] = useState("");
  const reset = useCallback(() => {
    setEntries(savedEntries);
    setTyped("");
  }, [setEntries, savedEntries]);
  useFormEvents(inputRef, reset);

  // A full list has a disabled input, so it takes the focus after the render.
  useLayoutEffect(() => {
    if (shouldFocus.current) {
      shouldFocus.current = false;
      inputRef.current?.focus();
    }
  }, [entries, typed]);

  function addTyped() {
    setEntries((current) => withEntry(current, typed));
    setTyped("");
  }

  // A comma adds what is before it.
  function type(text: string) {
    const parts = text.split(",");
    const last = parts.pop() ?? "";
    const next = parts.reduce(withEntry, entries);
    const rest = parts.length === 0 ? last : last.trimStart();
    setEntries(next);
    // A full list's input is disabled, so it keeps no text.
    setTyped(isEntryListFull(next) ? "" : rest);
  }

  function remove(removed: string) {
    shouldFocus.current = true;
    setEntries((current) => current.filter((entry) => entry !== removed));
  }

  return { inputRef, entries, typed, addTyped, type, remove };
}

// Enter never sends the form, and one that ends a composition adds nothing.
function addOnEnter(event: KeyboardEvent<HTMLInputElement>, add: () => void) {
  if (event.key === "Enter") {
    event.preventDefault();
    if (!event.nativeEvent.isComposing) {
      add();
    }
  }
}

function Entry({
  name,
  entry,
  onRemove,
}: {
  readonly name: string;
  readonly entry: string;
  readonly onRemove: (entry: string) => void;
}) {
  return (
    <Chip variant="condition" className={styles.entry}>
      <span className={styles.words}>{entry}</span>
      <input type="hidden" name={name} value={entry} />
      <button
        type="button"
        aria-label={removeEntryName(entry)}
        className={styles.remove}
        // The focus stays where it is, so that nothing is added and nothing moves.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onRemove(entry)}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.cross}>
          <path d="m5 5 6 6m0-6-6 6" />
        </svg>
      </button>
    </Chip>
  );
}

function TypedInput({
  id,
  name,
  list,
}: {
  readonly id: string;
  readonly name: string;
  readonly list: ReturnType<typeof useEntries>;
}) {
  const { inputRef, entries, typed, addTyped, type } = list;
  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      name={typed.trim() === "" ? undefined : name}
      autoComplete="off"
      // The width where field-sizing is not supported, which ignores this.
      size={typed.length + 1}
      enterKeyHint="enter"
      maxLength={ENTRY_CHARACTER_LIMIT}
      disabled={isEntryListFull(entries)}
      className={styles.input}
      value={typed}
      onChange={(event) => type(event.target.value)}
      onKeyDown={(event) => addOnEnter(event, addTyped)}
      onBlur={addTyped}
    />
  );
}

// A labeled box of entries that are typed in and removed. Enter, a comma and
// leaving the input each add what is typed.
export function EntryField({
  label,
  name,
  savedEntries,
  held,
  inputId,
}: EntryFieldProps) {
  const ownId = useId();
  const id = inputId ?? ownId;
  const list = useEntries(savedEntries, held);

  return (
    <div className={styles.field}>
      <label htmlFor={id}>
        <Text as="span" variant="strong-body">
          {label}
        </Text>
      </label>
      <div className={styles.box}>
        {list.entries.map((entry) => (
          <Entry key={entry} name={name} entry={entry} onRemove={list.remove} />
        ))}
        {/* Text still in the input is sent too, as the entry it would be. */}
        <TypedInput id={id} name={name} list={list} />
      </div>
    </div>
  );
}
