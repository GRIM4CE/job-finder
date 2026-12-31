import type { ComponentPropsWithRef } from "react";
import styles from "./button.module.scss";
import { joinClassNames } from "./class-names.ts";

// failed: after a press failed (0140). danger: removes. text: acts in place.
// small-text: at hint size. quiet-text: that in gray (0148). menu: the page
// name. icon: no box. small-icon: in a line. chip: pressable. line: opens a card.
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "failed"
  | "danger"
  | "text"
  | "small-text"
  | "quiet-text"
  | "quiet-text-failed"
  | "menu"
  | "icon"
  | "small-icon"
  | "chip"
  | "line";

const VARIANT_CLASS_NAMES: Readonly<Record<ButtonVariant, string>> = {
  primary: styles.primary,
  secondary: styles.secondary,
  failed: styles.failed,
  danger: styles.danger,
  text: styles.text,
  "small-text": styles.smallText,
  "quiet-text": styles.quietText,
  "quiet-text-failed": styles.quietTextFailed,
  menu: styles.menu,
  icon: styles.icon,
  "small-icon": styles.smallIcon,
  chip: styles.chip,
  line: styles.line,
};

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  readonly variant: ButtonVariant;
};

// A chip's words: a name and, smaller, how many it holds.
export function ChipLabel({
  name,
  count,
}: {
  readonly name: string;
  readonly count: number;
}) {
  return (
    <span>
      {name} <span className={styles.chipCount}>{count}</span>
    </span>
  );
}

// className is for the screen's layout only.
export function Button({
  variant,
  className,
  type = "button",
  ...buttonProps
}: ButtonProps) {
  return (
    <button
      type={type}
      className={joinClassNames(VARIANT_CLASS_NAMES[variant], className)}
      {...buttonProps}
    />
  );
}
