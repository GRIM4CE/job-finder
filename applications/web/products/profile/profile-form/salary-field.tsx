"use client";

import { TextField } from "@job-finder/design-system/text-field";
import {
  type ChangeEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  caretAfterFormatting,
  formatSalaryText,
  SALARY_PATTERN,
} from "./salary-text";

type SalaryFieldProps = {
  readonly label: string;
  // The name its text is sent under.
  readonly name: string;
  readonly initialText: string;
};

type FieldState = {
  readonly text: string;
  // Undefined leaves the caret where it is.
  readonly caret: number | undefined;
};

function isForwardDelete(event: ChangeEvent<HTMLInputElement>): boolean {
  return (
    event.nativeEvent instanceof InputEvent &&
    event.nativeEvent.inputType === "deleteContentForward"
  );
}

function useFieldState(
  inputRef: RefObject<HTMLInputElement | null>,
  initialText: string,
) {
  const [state, setState] = useState<FieldState>({
    text: initialText,
    caret: undefined,
  });

  // React puts the caret at the end when it sets a new value, so the caret is
  // set after the render. The state is a new object on every change, so the
  // render happens even when the text came out the same.
  useLayoutEffect(() => {
    if (state.caret !== undefined) {
      inputRef.current?.setSelectionRange(state.caret, state.caret);
    }
  }, [inputRef, state]);

  // React resets the form after a save, which a controlled field ignores. A
  // save that adds no version keeps the form, so nothing else resets this one.
  useEffect(() => {
    const form = inputRef.current?.form;
    function showSavedValue() {
      setState({ text: initialText, caret: undefined });
    }
    form?.addEventListener("reset", showSavedValue);
    return () => form?.removeEventListener("reset", showSavedValue);
  }, [inputRef, initialText]);

  return [state, setState] as const;
}

export function SalaryField({ label, name, initialText }: SalaryFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useFieldState(inputRef, initialText);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const typed = event.target.value;
    const text = formatSalaryText(typed);
    const caret = caretAfterFormatting(
      { text: typed, caret: event.target.selectionStart ?? typed.length },
      text,
      isForwardDelete(event),
    );
    setState({ text, caret });
  }

  return (
    <TextField
      ref={inputRef}
      label={label}
      type="text"
      isShort
      name={name}
      inputMode="numeric"
      autoComplete="off"
      pattern={SALARY_PATTERN}
      title="Enter whole dollars, such as $150,000"
      value={state.text}
      onChange={handleChange}
    />
  );
}
