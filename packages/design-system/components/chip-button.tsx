import type { ComponentPropsWithRef } from "react";
import type { ChipVariant } from "./chip.tsx";
import styles from "./chip.module.scss";
import { joinClassNames } from "./class-names.ts";

export type ChipButtonProps = Omit<
  ComponentPropsWithRef<"button">,
  "aria-expanded" | "type"
> & {
  readonly variant: Extract<
    ChipVariant,
    "technology" | "skill" | "condition" | "warning"
  >;
  // Whether what the tag opens is showing.
  readonly isOpen: boolean;
};

// A Chip that is a button. className is for the screen's layout only.
export function ChipButton({
  variant,
  isOpen,
  className,
  ...buttonProps
}: ChipButtonProps) {
  return (
    <button
      type="button"
      className={joinClassNames(styles[variant], styles.button, className)}
      aria-expanded={isOpen}
      {...buttonProps}
    />
  );
}
