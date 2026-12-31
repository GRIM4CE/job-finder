"use client";

import type { ComponentPropsWithRef, KeyboardEvent } from "react";
import styles from "./compose-box.module.scss";

export type ComposeBoxProps = Omit<
  ComponentPropsWithRef<"textarea">,
  "className" | "rows" | "placeholder" | "aria-label" | "onKeyDown"
> & {
  // The text area's name for a screen reader.
  readonly label: string;
  // The send button's.
  readonly sendLabel: string;
};

// Where the browser has no `field-sizing`; with it, the box grows with its text.
const ROWS_WITHOUT_SIZING = 3;

// Enter presses send. On a touch screen it makes a new line, as Shift does.
function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (
    event.key !== "Enter" ||
    event.shiftKey ||
    event.nativeEvent.isComposing ||
    window.matchMedia("(pointer: coarse)").matches
  ) {
    return;
  }
  event.preventDefault();
  // An empty box would only be told it is required.
  if (event.currentTarget.value !== "") {
    event.currentTarget.form?.requestSubmit();
  }
}

// A box that sends what is typed in it, from a button inside it.
export function ComposeBox({
  label,
  sendLabel,
  ...textAreaProps
}: ComposeBoxProps) {
  return (
    <div className={styles.box}>
      {/* The placeholder also tells the styles that the box is empty. */}
      <textarea
        {...textAreaProps}
        rows={ROWS_WITHOUT_SIZING}
        placeholder="Add note"
        aria-label={label}
        className={styles.text}
        onKeyDown={sendOnEnter}
      />
      <button type="submit" aria-label={sendLabel} className={styles.send}>
        <svg viewBox="0 0 16 16" aria-hidden="true" className={styles.arrow}>
          <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
        </svg>
      </button>
    </div>
  );
}
