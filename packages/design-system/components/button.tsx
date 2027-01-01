import type { ComponentPropsWithRef } from "react";
import styles from "./button.module.scss";
import { joinClassNames } from "./class-names.ts";

// failed: a press failed. danger: removes. text: acts in place; small-text and
// quiet-text are smaller and gray, inline-text as big as its line. menu: the page
// name. icon, small-icon: no box. chip: pressable. line, disclosure: they open.
export type ButtonVariant =
  | "primary"
  | "secondary"
  | "failed"
  | "danger"
  | "text"
  | "small-text"
  | "inline-text"
  | "quiet-text"
  | "quiet-text-failed"
  | "menu"
  | "icon"
  | "small-icon"
  | "chip"
  | "line"
  | "disclosure";

const VARIANT_CLASS_NAMES: Readonly<Record<ButtonVariant, string>> = {
  primary: styles.primary,
  secondary: styles.secondary,
  failed: styles.failed,
  danger: styles.danger,
  text: styles.text,
  "small-text": styles.smallText,
  "inline-text": styles.inlineText,
  "quiet-text": styles.quietText,
  "quiet-text-failed": styles.quietTextFailed,
  menu: styles.menu,
  icon: styles.icon,
  "small-icon": styles.smallIcon,
  chip: styles.chip,
  line: styles.line,
  disclosure: styles.disclosure,
};

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  readonly variant: ButtonVariant;
  // At phone width it takes presses in at least 44px each way around its words.
  readonly hasTouchArea?: boolean;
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
  hasTouchArea = false,
  ...buttonProps
}: ButtonProps) {
  return (
    <button
      type={type}
      className={joinClassNames(
        VARIANT_CLASS_NAMES[variant],
        hasTouchArea ? styles.touchArea : undefined,
        className,
      )}
      {...buttonProps}
    />
  );
}
