"use client";

import {
  type Dispatch,
  type KeyboardEvent,
  type RefObject,
  type SetStateAction,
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
};

type FieldState = {
  readonly entries: readonly string[];
  // What is in the input and not yet an entry.
  readonly typed: string;
};

// A press on a submit button keeps the focus in the input: adding the entry
// then could wrap the box, move the button away and lose the press.
function useFormEvents(
  inputRef: RefObject<HTMLInputElement | null>,
  setState: Dispatch<SetStateAction<FieldState>>,
  savedEntries: readonly string[],
) {
  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    function holdFocus(event: MouseEvent) {
      if (
        document.activeElement === input &&
        event.target instanceof Element &&
        event.target.closest('[type="submit"]') !== null
      ) {
        event.preventDefault();
      }
    }
    // React resets the form after a save, which a controlled field ignores.
    function showSavedEntries() {
      setState({ entries: savedEntries, typed: "" });
    }
    form?.addEventListener("reset", showSavedEntries);
    form?.addEventListener("mousedown", holdFocus);
    return () => {
      form?.removeEventListener("reset", showSavedEntries);
      form?.removeEventListener("mousedown", holdFocus);
    };
  }, [inputRef, setState, savedEntries]);
}

function useEntries(savedEntries: readonly string[]) {
  const inputRef = useRef<HTMLInputElement>(null);
  const shouldFocus = useRef(false);
  const [state, setState] = useState<FieldState>({
    entries: savedEntries,
    typed: "",
  });
  useFormEvents(inputRef, setState, savedEntries);

  // A full list has a disabled input, so it takes the focus after the render.
  useLayoutEffect(() => {
    if (shouldFocus.current) {
      shouldFocus.current = false;
      inputRef.current?.focus();
    }
  }, [state]);

  function addTyped() {
    setState(({ entries, typed }) => ({
      entries: withEntry(entries, typed),
      typed: "",
    }));
  }

  // A comma adds what is before it.
  function type(text: string) {
    const parts = text.split(",");
    const last = parts.pop() ?? "";
    setState((state) => {
      const next = parts.reduce(withEntry, state.entries);
      const rest = parts.length === 0 ? last : last.trimStart();
      // A full list's input is disabled, so it keeps no text.
      return { entries: next, typed: isEntryListFull(next) ? "" : rest };
    });
  }

  function remove(removed: string) {
    shouldFocus.current = true;
    setState(({ entries, typed }) => ({
      entries: entries.filter((entry) => entry !== removed),
      typed,
    }));
  }

  return { inputRef, ...state, addTyped, type, remove };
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

// A labeled box of entries that are typed in and removed. Enter, a comma and
// leaving the input each add what is typed.
export function EntryField({ label, name, savedEntries }: EntryFieldProps) {
  const inputId = useId();
  const { inputRef, entries, typed, addTyped, type, remove } =
    useEntries(savedEntries);

  return (
    <div className={styles.field}>
      <label htmlFor={inputId}>
        <Text as="span" variant="strong-body">
          {label}
        </Text>
      </label>
      <div className={styles.box}>
        {entries.map((entry) => (
          <Entry key={entry} name={name} entry={entry} onRemove={remove} />
        ))}
        {/* Text still in the input is sent too, as the entry it would be. */}
        <input
          ref={inputRef}
          id={inputId}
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
      </div>
    </div>
  );
}
