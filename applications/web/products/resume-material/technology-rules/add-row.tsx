"use client";

import { Text } from "@job-finder/design-system/text";
import { TextField } from "@job-finder/design-system/text-field";
import {
  type ComponentPropsWithRef,
  type RefObject,
  useEffect,
  useRef,
} from "react";
import type { AddState } from "./rule-fields";
import styles from "./technology-rules.module.scss";

// A line that is empty keeps its height, so nothing under it moves.
const EMPTY_LINE = "\u00a0";

// A refused add moves the focus to the first field its line is about. One that
// goes through from a field moves it back to the first, for the next row.
export function useFocusAfterAdd(state: { readonly isRefused: boolean }) {
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const form = first.current?.form;
    const focused = document.activeElement;
    if (state.isRefused) {
      form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    } else if (focused instanceof HTMLInputElement && focused.form === form) {
      first.current?.focus();
    }
  }, [state]);
  return first;
}

type NameFieldProps = Pick<
  ComponentPropsWithRef<"input">,
  "name" | "defaultValue" | "aria-invalid" | "aria-describedby"
> & {
  readonly label: string;
  readonly placeholder: string;
  readonly ref?: RefObject<HTMLInputElement | null>;
};

export function NameField({ label, ...inputProps }: NameFieldProps) {
  return (
    <TextField
      label={label}
      isLabelHidden
      isButtonHeight
      type="text"
      autoComplete="off"
      autoCapitalize="none"
      spellCheck={false}
      className={styles.field}
      {...inputProps}
    />
  );
}

export function RefusalLine<Typed, Field extends string>({
  id,
  state,
}: {
  readonly id: string;
  readonly state: AddState<Typed, Field>;
}) {
  return (
    <Text
      as="p"
      variant="error"
      id={id}
      role="alert"
      className={styles.refusal}
    >
      {state.isRefused ? state.refusal : EMPTY_LINE}
    </Text>
  );
}

// Marks a field the refusal line is about, and ties the line to it.
export function faultOf<Typed, Field extends string>(
  state: AddState<Typed, Field>,
  field: Field,
  refusalId: string,
) {
  const isFaulty = state.isRefused && state.faulty.includes(field);
  return {
    "aria-invalid": isFaulty,
    "aria-describedby": isFaulty ? refusalId : undefined,
  };
}
